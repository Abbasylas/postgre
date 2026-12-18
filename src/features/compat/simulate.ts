import type { Ast } from "@/lib/sql/ast";
import { columnRefs, nameParts, nodeBody, nodeKind, rangeVar, walk } from "@/lib/sql/ast";
import { parseSql, type ParsedStatement } from "@/lib/sql/parse";
import { applyStatements } from "@/features/analysis/apply";
import type { ScriptState } from "@/features/analysis/handlers/context";
import { lockFor, strongest, type LockInfo } from "@/features/analysis/lock";
import type { SchemaModel, Table } from "@/features/schema/model";
import { qn } from "@/features/schema/model";

export interface AppVersion {
  id: string;
  name: string;
  note?: string;
  /** Named SQL statements the release runs. Parsed, never executed. */
  queries: { name: string; sql: string }[];
}

export interface RolloutStage {
  label: string;
  /** Inclusive range of migration statement indexes that run in this stage, or null if only the deploy changes. */
  statements: [number, number] | null;
  /** Ids of app versions serving traffic during the stage. */
  active: string[];
}

export type CheckStatus = "pass" | "fail" | "unknown";

/**
 * Result of checking one query against the schema as it would stand at a stage. Everything here is
 * *expected* behaviour derived from the schema model, not an observation from a database.
 */
export interface QueryCheck {
  versionId: string;
  query: string;
  status: CheckStatus;
  /** SQLSTATE PostgreSQL would be expected to raise. */
  sqlstate?: string;
  condition?: string;
  message?: string;
  identifier?: string;
  sql: string;
}

export interface CrossCheck {
  writer: string;
  reader: string;
  status: CheckStatus;
  sqlstate?: string;
  message?: string;
  /** True when the result is a heuristic (a likely NULL read) rather than a certain failure. */
  heuristic?: boolean;
  identifier?: string;
}

export interface StageResult {
  index: number;
  label: string;
  statements: number[];
  active: string[];
  checks: QueryCheck[];
  cross: CrossCheck[];
  lock?: LockInfo & { statements: number[] };
  failed: number;
  total: number;
}

export interface TrackedColumn {
  key: string;
  /** Per stage: is the column present, and is it nullable. */
  stages: { present: boolean; nullable: boolean }[];
}

export interface CompatResult {
  evidence: "static_simulation";
  stages: StageResult[];
  trackedColumns: TrackedColumn[];
  failed: number;
  total: number;
  firstFailingStage: number | null;
  /** Number of stages whose statements take an ACCESS EXCLUSIVE lock (a count of documented lock modes, not a duration). */
  exclusiveLockStages: number;
  unparsedQueries: { versionId: string; query: string; message: string }[];
}

interface Rel { alias: string; key: string; table?: Table }

const FAIL = (sqlstate: string, condition: string, message: string, identifier?: string): Pick<QueryCheck, "status" | "sqlstate" | "condition" | "message" | "identifier"> => ({ status: "fail", sqlstate, condition, message, identifier });

interface Inspect extends Pick<QueryCheck, "status" | "sqlstate" | "condition" | "message" | "identifier"> {
  /** Columns this statement writes (INSERT list). */
  writes?: string[];
  /** Top-level select-list entries, each the columns it needs and whether any one suffices (COALESCE). */
  reads?: { columns: string[]; anyOf: boolean }[];
  table?: string;
}

function inspect(model: SchemaModel, stmt: ParsedStatement, searchPath: string[]): Inspect {
  const body = nodeBody(stmt.node);
  const kind = stmt.kind;
  if (!["SelectStmt", "InsertStmt", "UpdateStmt", "DeleteStmt"].includes(kind)) return { status: "unknown", message: `${kind} is not checked` };
  const ctes = new Set<string>();
  walk(body, (b, k) => { if (k === "CommonTableExpr") ctes.add(b.ctename); });
  const rels: Rel[] = [];
  const lookup = (name: string, schema?: string): { key: string; table?: Table } | undefined => {
    const keys = schema ? [qn(schema, name)] : searchPath.map((s) => qn(s, name));
    const t = keys.find((k) => model.tables[k]);
    if (t) return { key: t, table: model.tables[t] };
    const v = keys.find((k) => model.views[k]);
    return v ? { key: v } : undefined;
  };
  const targetRel = body.relation ? rangeVar(body.relation) : undefined;
  const refs: { name: string; schema?: string; alias: string }[] = [];
  if (targetRel) refs.push({ ...targetRel, alias: body.relation.alias?.aliasname ?? targetRel.name });
  walk(body, (b, k) => { if (k === "RangeVar" && b !== body.relation) { const r = rangeVar(b); if (r.schema || !ctes.has(r.name)) refs.push({ ...r, alias: b.alias?.aliasname ?? r.name }); } });
  for (const r of refs) {
    const hit = lookup(r.name, r.schema);
    if (!hit) return { ...FAIL("42P01", "undefined_table", `relation "${r.name}" does not exist`, r.name) };
    rels.push({ alias: r.alias, key: hit.key, table: hit.table });
  }
  const aliases = new Set<string>();
  walk(body, (b, k) => { if (k === "ResTarget" && b.name) aliases.add(b.name); });
  const missing = (col: string): Inspect => ({ ...FAIL("42703", "undefined_column", `column "${col}" does not exist`, col) });
  const checkRefs = (node: Ast): Inspect | undefined => {
    for (const parts of columnRefs(node)) {
      const col = parts[parts.length - 1] as string;
      if (parts.length >= 2) {
        const rel = rels.find((r) => r.alias === parts[parts.length - 2]);
        if (rel?.table && !rel.table.columns.some((c) => c.name === col)) return missing(col);
      } else {
        const owners = rels.filter((r) => r.table?.columns.some((c) => c.name === col));
        const unknownShape = rels.some((r) => !r.table);
        if (!owners.length && !unknownShape && !aliases.has(col)) return missing(col);
      }
    }
    return undefined;
  };

  if (kind === "InsertStmt") {
    const t = rels[0]?.table;
    if (!t) return { status: "unknown", message: "insert target is not a table" };
    const cols = (body.cols ?? []).map((c: Ast) => nodeBody(c).name as string);
    if (!cols.length) return { status: "unknown", message: "INSERT without a column list cannot be checked" };
    for (const c of cols) if (!t.columns.some((x) => x.name === c)) return missing(c);
    const bad = checkRefs(body.returningList);
    if (bad) return bad;
    for (const c of t.columns) {
      if (!c.nullable && c.default === undefined && !c.identity && !c.generated && !cols.includes(c.name)) return { ...FAIL("23502", "not_null_violation", `null value in column "${c.name}" of relation "${t.name}" violates not-null constraint`, c.name), writes: cols, table: qn(t.schema, t.name) };
    }
    return { status: "pass", writes: cols, table: qn(t.schema, t.name) };
  }
  if (kind === "UpdateStmt") {
    const t = rels[0]?.table;
    for (const target of body.targetList ?? []) { const n = nodeBody(target).name as string; if (t && !t.columns.some((c) => c.name === n)) return missing(n); }
    return checkRefs(body.targetList) ?? checkRefs(body.whereClause) ?? { status: "pass" };
  }
  if (kind === "DeleteStmt") return checkRefs(body.whereClause) ?? { status: "pass" };
  const bad = checkRefs(body.targetList) ?? checkRefs(body.whereClause) ?? checkRefs(body.sortClause) ?? checkRefs(body.groupClause);
  if (bad) return bad;
  const reads = (body.targetList ?? []).map((rt: Ast): { columns: string[]; anyOf: boolean } => {
    const val = nodeBody(rt).val;
    return { columns: [...new Set(columnRefs(val).map((p) => p[p.length - 1] as string))], anyOf: nodeKind(val) === "CoalesceExpr" };
  });
  return { status: "pass", reads };
}

export async function simulateRollout(baseline: SchemaModel, migrationStatements: ParsedStatement[], versions: AppVersion[], stages: RolloutStage[], pgVersion: number): Promise<CompatResult> {
  const parsed = new Map<string, ParsedStatement>();
  const unparsed: CompatResult["unparsedQueries"] = [];
  for (const v of versions) {
    for (const q of v.queries) {
      const r = await parseSql(q.sql);
      const first = r.ok ? r.statements[0] : undefined;
      if (first && r.ok && r.statements.length === 1) parsed.set(`${v.id}:${q.name}`, first);
      else unparsed.push({ versionId: v.id, query: q.name, message: r.ok ? "expected exactly one statement" : r.error.message });
    }
  }
  let model = baseline;
  const state: ScriptState = { searchPath: ["public"], pgVersion };
  const out: StageResult[] = [];
  const snapshots: SchemaModel[] = [];
  for (const [index, stage] of stages.entries()) {
    const idx = stage.statements ? Array.from({ length: stage.statements[1] - stage.statements[0] + 1 }, (_, i) => (stage.statements as [number, number])[0] + i) : [];
    const applied = idx.length ? applyStatements(model, migrationStatements.filter((s) => idx.includes(s.index)), pgVersion, state) : undefined;
    if (applied) model = applied.model;
    snapshots.push(model);
    const lock = applied ? strongest(applied.results.flatMap((r) => r.effects.map(lockFor)).filter((l) => l.mode !== "NONE")) : undefined;
    const checks: QueryCheck[] = [];
    const info = new Map<string, Inspect>();
    for (const vid of stage.active) {
      const v = versions.find((x) => x.id === vid);
      for (const q of v?.queries ?? []) {
        const ps = parsed.get(`${vid}:${q.name}`);
        const res = ps ? inspect(model, ps, state.searchPath) : ({ status: "unknown", message: "query could not be parsed" } as Inspect);
        info.set(`${vid}:${q.name}`, res);
        checks.push({ versionId: vid, query: q.name, status: res.status, sqlstate: res.sqlstate, condition: res.condition, message: res.message, identifier: res.identifier, sql: q.sql });
      }
    }
    const cross: CrossCheck[] = [];
    for (const w of stage.active) for (const r of stage.active) {
      const wq = versions.find((x) => x.id === w)?.queries.find((q) => parsed.get(`${w}:${q.name}`)?.kind === "InsertStmt");
      const rq = versions.find((x) => x.id === r)?.queries.find((q) => q.name === "read") ?? versions.find((x) => x.id === r)?.queries.find((q) => parsed.get(`${r}:${q.name}`)?.kind === "SelectStmt");
      if (!wq || !rq) continue;
      const wi = info.get(`${w}:${wq.name}`);
      const ri = info.get(`${r}:${rq.name}`);
      if (!wi || !ri) continue;
      if (wi.status === "fail") { cross.push({ writer: w, reader: r, status: "fail", sqlstate: wi.sqlstate, message: `Writer ${w} cannot insert: ${wi.message}`, identifier: wi.identifier }); continue; }
      if (ri.status === "fail") { cross.push({ writer: w, reader: r, status: "fail", sqlstate: ri.sqlstate, message: ri.message, identifier: ri.identifier }); continue; }
      const table = wi.table ? model.tables[wi.table] : undefined;
      const written = new Set([...(wi.writes ?? []), ...(table?.columns.filter((c) => c.default !== undefined).map((c) => c.name) ?? [])]);
      const gap = (ri.reads ?? []).find((rd) => rd.columns.length && (rd.anyOf ? !rd.columns.some((c) => written.has(c)) : rd.columns.some((c) => !written.has(c))));
      if (gap) {
        const col = gap.columns.find((c) => !written.has(c)) ?? gap.columns[0];
        cross.push({ writer: w, reader: r, status: "fail", heuristic: true, identifier: col, message: `Reader ${r} selects "${col}", which a row written by ${w} does not set: a NULL read is likely (heuristic).` });
      } else cross.push({ writer: w, reader: r, status: "pass" });
    }
    const failed = checks.filter((c) => c.status === "fail").length + cross.filter((c) => c.status === "fail").length;
    out.push({ index, label: stage.label, statements: idx, active: stage.active, checks, cross, lock: lock ? { ...lock, statements: idx } : undefined, failed, total: checks.filter((c) => c.status !== "unknown").length + cross.length });
  }
  const keys = new Set<string>();
  for (const [id, ps] of parsed) {
    void id;
    walk(ps.node, (b, k) => { if (k === "ColumnRef") { const p = nameParts(b.fields); if (p.length) keys.add(p[p.length - 1] as string); } if (k === "ResTarget" && b.name && ps.kind !== "SelectStmt") keys.add(b.name); });
  }
  const tableKey = Object.keys(baseline.tables).find((k) => parsed.size && [...parsed.values()].some((p) => { let hit = false; walk(p.node, (b, kind) => { if (kind === "RangeVar" && `public.${b.relname}` === k) hit = true; }); return hit; }));
  const tracked: TrackedColumn[] = tableKey ? [...keys].filter((c) => snapshots.some((m) => m.tables[tableKey]?.columns.some((x) => x.name === c)) || baseline.tables[tableKey]?.columns.some((x) => x.name === c)).map((c) => ({
    key: `${tableKey}.${c}`,
    stages: snapshots.map((m) => { const col = m.tables[tableKey]?.columns.find((x) => x.name === c); return { present: Boolean(col), nullable: col?.nullable ?? true }; }),
  })) : [];
  const failed = out.reduce((n, s) => n + s.failed, 0);
  return { evidence: "static_simulation", stages: out, trackedColumns: tracked, failed, total: out.reduce((n, s) => n + s.total, 0), firstFailingStage: out.findIndex((s) => s.failed > 0) >= 0 ? out.findIndex((s) => s.failed > 0) : null, exclusiveLockStages: out.filter((s) => s.lock?.mode === "ACCESS EXCLUSIVE").length, unparsedQueries: unparsed };
}
