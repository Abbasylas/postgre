import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import { Client } from "pg";
import { parseSql } from "@mrs/core/lib/sql/parse";
import { checkRehearsalPolicy, type PolicyViolation } from "@mrs/core/features/rehearsal/sql-policy";
import { compareObservedSchema } from "@mrs/core/features/rehearsal/compare";
import { REHEARSAL_DATA_NOTE, type ObservedLock, type ObservedSchema, type RehearsalResult, type RehearsalStatementResult } from "@mrs/core/features/rehearsal/types";
import type { SchemaModel } from "@mrs/core/features/schema/model";

/**
 * THE ONLY PLACE USER SQL IS EXECUTED. It runs here, in a disposable database that this function creates on the
 * sandbox cluster and drops afterwards, inside a transaction that is always rolled back. It is reached only from the
 * rehearsal worker (never from the HTTP API), only when ENABLE_DATABASE_REHEARSALS=true, and only after the static
 * policy in @mrs/core accepted the script.
 */

export class RehearsalRefused extends Error {
  constructor(
    readonly code: "POLICY_REFUSED" | "PARSE_FAILED",
    message: string,
    readonly violations: PolicyViolation[] = [],
  ) {
    super(message);
  }
}

export interface RehearsalInput {
  /** Connection to the SANDBOX cluster (a role that can CREATE DATABASE, not a superuser). */
  sandboxUrl: string;
  baselineSql: string;
  migrationSql: string;
  /** The static simulation's predicted schema, to compare with the real catalog afterwards. */
  predicted: SchemaModel | null;
  limits: { statementTimeoutMs: number; lockTimeoutMs: number; maxBytes: number; maxStatements: number };
  shouldCancel: () => Promise<boolean>;
}

export type RehearsalOutcome = { status: "passed" | "failed"; result: RehearsalResult; durationMs: number } | { status: "cancelled"; result: RehearsalResult; durationMs: number };

const quoteIdent = (s: string): string => `"${s.replace(/"/g, '""')}"`;

function withDatabase(url: string, db: string): string {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
}

const LOCKS_SQL = `
  SELECT n.nspname AS schema, c.relname AS relation, l.mode, l.granted
  FROM pg_locks l
  JOIN pg_class c ON c.oid = l.relation
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE l.pid = pg_backend_pid() AND l.locktype = 'relation'
    AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')`;

const COLUMNS_SQL = `
  SELECT n.nspname AS schema, c.relname AS table, a.attname AS column,
         format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS nullable
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  ORDER BY 1, 2, a.attnum`;

async function observeSchema(client: Client): Promise<ObservedSchema> {
  const { rows } = await client.query<{ schema: string; table: string; column: string; type: string; nullable: boolean }>(COLUMNS_SQL);
  const tables: ObservedSchema["tables"] = {};
  for (const r of rows) (tables[`${r.schema}.${r.table}`] ??= { columns: [] }).columns.push({ name: r.column, type: r.type, nullable: r.nullable });
  return { tables };
}

async function heldLocks(client: Client): Promise<ObservedLock[]> {
  const { rows } = await client.query<{ schema: string; relation: string; mode: string; granted: boolean }>(LOCKS_SQL);
  return rows.map((r) => ({ relation: `${r.schema}.${r.relation}`, mode: r.mode, granted: r.granted }));
}

const lockKey = (l: ObservedLock): string => `${l.relation}|${l.mode}`;

export async function runRehearsal(input: RehearsalInput): Promise<RehearsalOutcome> {
  const parseLimits = { maxBytes: input.limits.maxBytes, maxStatements: input.limits.maxStatements };
  // 1. Parse and apply the static policy to BOTH scripts before anything is created.
  const baseline = await parseSql(input.baselineSql, parseLimits);
  if (!baseline.ok) throw new RehearsalRefused("PARSE_FAILED", `The baseline schema could not be parsed: ${baseline.error.message}`);
  const migration = await parseSql(input.migrationSql, parseLimits);
  if (!migration.ok) throw new RehearsalRefused("PARSE_FAILED", `The migration could not be parsed: ${migration.error.message}`);
  const violations = [...checkRehearsalPolicy(baseline.statements).violations, ...checkRehearsalPolicy(migration.statements).violations];
  if (violations.length) throw new RehearsalRefused("POLICY_REFUSED", "The script contains statements that are not permitted in a rehearsal.", violations);

  const dbName = `mrs_reh_${randomBytes(8).toString("hex")}`; // generated here, never derived from user input
  const admin = new Client({ connectionString: input.sandboxUrl, connectionTimeoutMillis: 5000 });
  const started = performance.now();
  let created = false;
  let client: Client | undefined;
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE ${quoteIdent(dbName)}`);
    created = true;
    client = new Client({ connectionString: withDatabase(input.sandboxUrl, dbName), connectionTimeoutMillis: 5000 });
    await client.connect();
    const serverVersion = (await client.query<{ v: string }>("SHOW server_version")).rows[0]?.v ?? "unknown";
    await client.query(`SET statement_timeout = ${Math.trunc(input.limits.statementTimeoutMs)}`);
    await client.query(`SET lock_timeout = ${Math.trunc(input.limits.lockTimeoutMs)}`);
    await client.query(`SET idle_in_transaction_session_timeout = ${Math.trunc(input.limits.statementTimeoutMs) * 2}`);

    const base: Pick<RehearsalResult, "evidence" | "serverVersion" | "dataNote" | "rolledBack"> = { evidence: "database_rehearsal", serverVersion, dataNote: REHEARSAL_DATA_NOTE, rolledBack: true };

    // 2. Build the baseline (autocommit, outside the measured transaction).
    for (const s of baseline.statements) {
      try {
        await client.query(s.text);
      } catch (e) {
        const err = e as { code?: string; message?: string };
        return {
          status: "failed",
          durationMs: Math.round(performance.now() - started),
          result: { ...base, baselineApplied: false, statements: [{ index: s.index, line: s.startLine, status: "error", durationMs: 0, sqlstate: err.code, message: `Baseline statement ${s.index + 1} failed: ${err.message ?? "error"}`, locks: [] }], observedSchema: null, comparison: null },
        };
      }
    }

    // 3. Run the migration statement by statement inside one transaction, observing each.
    const results: RehearsalStatementResult[] = [];
    const seenLocks = new Set<string>();
    let failed = false;
    let cancelled = false;
    await client.query("BEGIN");
    try {
      for (const s of migration.statements) {
        if (failed || cancelled) {
          results.push({ index: s.index, line: s.startLine, status: "skipped", durationMs: 0, locks: [] });
          continue;
        }
        if (await input.shouldCancel()) {
          cancelled = true;
          results.push({ index: s.index, line: s.startLine, status: "skipped", durationMs: 0, locks: [] });
          continue;
        }
        const t0 = performance.now();
        try {
          await client.query(s.text);
          const durationMs = performance.now() - t0;
          const fresh = (await heldLocks(client)).filter((l) => !seenLocks.has(lockKey(l)));
          for (const l of fresh) seenLocks.add(lockKey(l));
          results.push({ index: s.index, line: s.startLine, status: "ok", durationMs: Math.round(durationMs * 100) / 100, locks: fresh });
        } catch (e) {
          failed = true;
          const err = e as { code?: string; message?: string };
          results.push({ index: s.index, line: s.startLine, status: "error", durationMs: Math.round((performance.now() - t0) * 100) / 100, sqlstate: err.code, message: err.message, locks: [] });
        }
      }
      const observed = failed || cancelled ? null : await observeSchema(client);
      const comparison = observed && input.predicted ? compareObservedSchema(input.predicted, observed) : null;
      const result: RehearsalResult = { ...base, baselineApplied: true, statements: results, observedSchema: observed, comparison };
      const durationMs = Math.round(performance.now() - started);
      return cancelled ? { status: "cancelled", result, durationMs } : { status: failed ? "failed" : "passed", result, durationMs };
    } finally {
      await client.query("ROLLBACK").catch(() => undefined); // always: the rehearsal never commits
    }
  } finally {
    await client?.end().catch(() => undefined);
    if (created) await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(dbName)} WITH (FORCE)`).catch(() => undefined);
    await admin.end().catch(() => undefined);
  }
}
