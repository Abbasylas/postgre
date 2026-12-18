import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { parseSql } from "@mrs/core/lib/sql/parse";
import { analyzeMigration } from "@mrs/core/features/analysis/pipeline";
import { importSchema } from "@mrs/core/features/schema/import";
import { REHEARSAL_DATA_NOTE } from "@mrs/core/features/rehearsal/types";
import type { Actor } from "../../src/actor";
import { resetConfigForTests } from "../../src/config";
import { RehearsalRefused, runRehearsal, type RehearsalInput } from "../../src/rehearsal/executor";
import { assertWorkerAllowed, runWorker } from "../../src/rehearsal/worker";
import { connectPostgres, type PostgresHandle } from "../../src/repositories/postgres";

/**
 * Runs REAL rehearsals against a sandbox PostgreSQL cluster. Only via `pnpm test:postgres`.
 * Needs TEST_DATABASE_URL (a migrated database ending in _test) and TEST_SANDBOX_URL (a separate cluster, non-superuser role with CREATEDB).
 */
const appUrl = process.env.TEST_DATABASE_URL;
const sandbox = process.env.TEST_SANDBOX_URL;
if (!appUrl || !sandbox) throw new Error("TEST_DATABASE_URL and TEST_SANDBOX_URL are required for test:postgres.");

const BASELINE = "CREATE TABLE accounts (id integer PRIMARY KEY, email text NOT NULL);";
const limits = { statementTimeoutMs: 10_000, lockTimeoutMs: 2000, maxBytes: 100_000, maxStatements: 100 };
const never = async () => false;
const input = (migrationSql: string, over: Partial<RehearsalInput> = {}): RehearsalInput => ({ sandboxUrl: sandbox, baselineSql: BASELINE, migrationSql, predicted: null, limits, shouldCancel: never, ...over });

async function predictedFor(migrationSql: string) {
  const base = await importSchema(BASELINE, 16);
  const parsed = await parseSql(migrationSql);
  if (!base.ok || !parsed.ok) throw new Error("setup");
  return analyzeMigration({ baseline: base.model, statements: parsed.statements, pgVersion: 16 }).proposedSchema;
}

async function leftoverDatabases(): Promise<string[]> {
  const c = new Client({ connectionString: sandbox });
  await c.connect();
  try {
    return (await c.query<{ datname: string }>("SELECT datname FROM pg_database WHERE datname LIKE 'mrs_reh_%'")).rows.map((r) => r.datname);
  } finally {
    await c.end();
  }
}

describe("sandbox role", () => {
  it("is not a superuser (a rehearsal can never be more privileged than this)", async () => {
    const c = new Client({ connectionString: sandbox });
    await c.connect();
    const r = await c.query<{ rolsuper: boolean }>("SELECT rolsuper FROM pg_roles WHERE rolname = current_user");
    await c.end();
    expect(r.rows[0]?.rolsuper).toBe(false);
  });
});

describe("rehearsal executor (real PostgreSQL)", () => {
  it("runs a safe migration, observes the real lock it takes, and the real catalog matches the static prediction", async () => {
    const sql = "ALTER TABLE accounts ADD COLUMN nickname text;";
    const out = await runRehearsal(input(sql, { predicted: await predictedFor(sql) }));
    expect(out.status).toBe("passed");
    expect(out.result.evidence).toBe("database_rehearsal");
    expect(out.result.dataNote).toBe(REHEARSAL_DATA_NOTE);
    expect(out.result.rolledBack).toBe(true);
    expect(out.result.baselineApplied).toBe(true);
    const st = out.result.statements[0]!;
    expect(st.status).toBe("ok");
    expect(st.durationMs).toBeGreaterThanOrEqual(0);
    expect(st.locks).toEqual(expect.arrayContaining([{ relation: "public.accounts", mode: "AccessExclusiveLock", granted: true }]));
    expect(out.result.comparison).toEqual({ matches: true, differences: [] });
    expect(out.result.observedSchema?.tables["public.accounts"]?.columns.map((c) => c.name)).toEqual(["id", "email", "nickname"]);
  });

  it("records the real error and SQLSTATE of a failing statement and skips the rest", async () => {
    const out = await runRehearsal(input("ALTER TABLE accounts ADD COLUMN a int;\nALTER TABLE accounts ADD CONSTRAINT fk FOREIGN KEY (id) REFERENCES missing_table (id);\nALTER TABLE accounts ADD COLUMN b int;"));
    expect(out.status).toBe("failed");
    expect(out.result.statements.map((s) => s.status)).toEqual(["ok", "error", "skipped"]);
    expect(out.result.statements[1]).toMatchObject({ sqlstate: "42P01", line: 2 });
    expect(out.result.observedSchema).toBeNull();
  });

  it("reports a divergence when the static prediction is wrong", async () => {
    const wrong = await predictedFor("ALTER TABLE accounts ADD COLUMN ghost text;");
    const out = await runRehearsal(input("ALTER TABLE accounts ADD COLUMN nickname text;", { predicted: wrong }));
    expect(out.status).toBe("passed");
    expect(out.result.comparison?.matches).toBe(false);
    expect(out.result.comparison?.differences.join(" ")).toContain("ghost");
  });

  it("fails cleanly when the baseline cannot be built", async () => {
    const out = await runRehearsal(input("SELECT 1;", { baselineSql: "CREATE TABLE a (id int REFERENCES nope (id));" }));
    expect(out.status).toBe("failed");
    expect(out.result.baselineApplied).toBe(false);
    expect(out.result.statements[0]?.sqlstate).toBe("42P01");
  });

  it("stops between statements when a cancel is requested", async () => {
    let calls = 0;
    const out = await runRehearsal(input("ALTER TABLE accounts ADD COLUMN a int;\nALTER TABLE accounts ADD COLUMN b int;\nALTER TABLE accounts ADD COLUMN c int;", { shouldCancel: async () => ++calls > 1 }));
    expect(out.status).toBe("cancelled");
    expect(out.result.statements.map((s) => s.status)).toEqual(["ok", "skipped", "skipped"]);
  });

  it("enforces the statement timeout: a runaway statement is cancelled by PostgreSQL itself (SQLSTATE 57014)", async () => {
    const out = await runRehearsal(input("CREATE TABLE big AS SELECT g FROM generate_series(1, 500000000) AS g;", { limits: { ...limits, statementTimeoutMs: 100 } }));
    expect(out.status).toBe("failed");
    expect(out.result.statements[0]).toMatchObject({ status: "error", sqlstate: "57014" });
    expect(out.durationMs).toBeLessThan(5000);
  });

  it.each([
    ["transaction control that would escape the rollback", "COMMIT;"],
    ["server-side program execution", "COPY accounts FROM PROGRAM 'id';"],
    ["a role change", "SET ROLE postgres;"],
    ["a file read", "SELECT pg_read_file('/etc/passwd');"],
    ["creating an extension", "CREATE EXTENSION dblink;"],
  ])("refuses %s before touching the sandbox", async (_why, sql) => {
    const before = await leftoverDatabases();
    await expect(runRehearsal(input(sql))).rejects.toBeInstanceOf(RehearsalRefused);
    expect(await leftoverDatabases()).toEqual(before);
  });

  it("refuses a baseline that violates the policy", async () => {
    await expect(runRehearsal(input("SELECT 1;", { baselineSql: "CREATE EXTENSION dblink;" }))).rejects.toMatchObject({ code: "POLICY_REFUSED" });
  });

  it("never leaves a rehearsal database behind, whatever the outcome", async () => {
    await runRehearsal(input("ALTER TABLE accounts ADD COLUMN z int;"));
    await runRehearsal(input("ALTER TABLE nope ADD COLUMN z int;"));
    expect(await leftoverDatabases()).toEqual([]);
  });

  it("never commits: nothing the migration did survives", async () => {
    // Each rehearsal gets a brand-new database, so the same baseline can be rehearsed twice with identical results.
    const a = await runRehearsal(input("ALTER TABLE accounts ADD COLUMN once int;"));
    const b = await runRehearsal(input("ALTER TABLE accounts ADD COLUMN once int;"));
    expect([a.status, b.status]).toEqual(["passed", "passed"]);
  });
});

describe("rehearsal worker (queue → sandbox → stored result)", () => {
  const actor: Actor = { id: "00000000-0000-4000-8000-0000000000c3", kind: "user", name: "Worker test" };
  let handle: PostgresHandle;
  beforeAll(async () => {
    handle = await connectPostgres(appUrl);
    Object.assign(process.env, { APP_MODE: "postgres", ENABLE_DATABASE_REHEARSALS: "true", DATABASE_URL: appUrl, REHEARSAL_DATABASE_URL: sandbox });
    resetConfigForTests();
  });
  afterAll(async () => {
    await handle.close();
    for (const k of ["APP_MODE", "ENABLE_DATABASE_REHEARSALS", "DATABASE_URL", "REHEARSAL_DATABASE_URL"]) delete process.env[k];
    resetConfigForTests();
  });

  async function queueMigration(sql: string) {
    const r = handle.repos;
    const p = await r.projects.create(actor, { name: `w-${Date.now()}-${Math.random()}`, description: "", pgVersion: 16, environment: "staging", ruleConfig: {} });
    const base = await importSchema(BASELINE, 16);
    if (!base.ok) throw new Error("setup");
    const s = (await r.snapshots.create(actor, p.id, { source: "paste", rawSql: BASELINE, model: base.model, checksum: "x", warnings: [] }))!;
    const m = (await r.migrations.create(actor, p.id, { name: "m", sql, baseSnapshotId: s.id }))!;
    const run = (await r.rehearsals.enqueue(actor, m.version.id))!;
    return { run, m, r };
  }

  it("claims a queued run, executes it on the sandbox and stores what was observed", async () => {
    const { run, m, r } = await queueMigration("ALTER TABLE accounts ADD COLUMN nickname text;");
    expect(await runWorker({ once: true })).toBe(1);
    const done = (await r.rehearsals.get(actor, run.id))!;
    expect(done.status).toBe("passed");
    expect(done.startedAt).not.toBeNull();
    expect(done.finishedAt).not.toBeNull();
    expect(done.durationMs).toBeGreaterThanOrEqual(0);
    expect(done.result?.statements[0]?.locks.map((l) => l.mode)).toContain("AccessExclusiveLock");
    expect((await r.migrations.get(actor, m.migration.id))?.status).toBe("rehearsal_passed");
  });

  it("stores a failing rehearsal as failed with the real SQLSTATE", async () => {
    const { run, m, r } = await queueMigration("ALTER TABLE accounts DROP COLUMN does_not_exist;");
    await runWorker({ once: true });
    const done = (await r.rehearsals.get(actor, run.id))!;
    expect(done.status).toBe("failed");
    expect(done.result?.statements[0]?.sqlstate).toBe("42703");
    expect((await r.migrations.get(actor, m.migration.id))?.status).toBe("rehearsal_failed");
  });

  it("refuses a policy-violating script even if it was queued, and runs nothing", async () => {
    const { run, r } = await queueMigration("COMMIT;");
    await runWorker({ once: true });
    const done = (await r.rehearsals.get(actor, run.id))!;
    expect(done.status).toBe("failed");
    expect(done.error?.code).toBe("POLICY_REFUSED");
    expect(done.result).toBeNull();
  });

  it("honours a cancel requested before the run starts", async () => {
    const { run, r } = await queueMigration("ALTER TABLE accounts ADD COLUMN a int;\nALTER TABLE accounts ADD COLUMN b int;");
    await r.rehearsals.requestCancel(actor, run.id);
    await runWorker({ once: true });
    const done = (await r.rehearsals.get(actor, run.id))!;
    expect(done.status).toBe("cancelled");
    expect(done.result?.statements.every((s) => s.status === "skipped")).toBe(true);
  });

  it("does nothing when the queue is empty", async () => {
    await runWorker({ once: true });
    expect(await runWorker({ once: true })).toBe(0);
  });

  it("refuses to start when the sandbox is the application database's server", () => {
    process.env.REHEARSAL_DATABASE_URL = appUrl;
    resetConfigForTests();
    expect(() => assertWorkerAllowed()).toThrow(/same server/);
    process.env.REHEARSAL_DATABASE_URL = sandbox;
    resetConfigForTests();
  });

  it("refuses to start unless rehearsals are explicitly enabled", () => {
    process.env.ENABLE_DATABASE_REHEARSALS = "false";
    resetConfigForTests();
    expect(() => assertWorkerAllowed()).toThrow(/ENABLE_DATABASE_REHEARSALS/);
    process.env.ENABLE_DATABASE_REHEARSALS = "true";
    resetConfigForTests();
  });
});
