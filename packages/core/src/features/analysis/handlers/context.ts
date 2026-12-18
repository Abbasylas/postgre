import type { Ast } from "../../../lib/sql/ast";
import { nameParts, partsToQualified, rangeVar } from "../../../lib/sql/ast";
import type { Constraint, Index, SchemaModel, Table } from "../../schema/model";
import { findColumn, qn } from "../../schema/model";
import type { Effect } from "../effects";

/** Mutable state that persists across the statements of one script. */
export interface ScriptState {
  searchPath: string[];
  pgVersion: number;
}

export interface HandlerCtx {
  /** Working copy of the schema. Handlers mutate it; the runner discards it if the handler throws. */
  model: SchemaModel;
  state: ScriptState;
  /** Index of the current statement. */
  stmt: number;
  /** Source text of the current statement. */
  text: string;
}

/** The statement is valid SQL, but this engine does not model it. Reported as indeterminate, never as safe. */
export class UnsupportedError extends Error {}

/** PostgreSQL would reject this statement given the current schema state. */
export class StatementError extends Error {
  /** Tables a rejected DROP TABLE tried to remove (used for ordering hints). */
  attemptedDrops?: string[];
}

export type Handler = (node: Ast, ctx: HandlerCtx) => Effect[];

export function fail(message: string): never {
  throw new StatementError(message);
}

export function unsupported(message: string): never {
  throw new UnsupportedError(message);
}

/** Target schema for CREATE: the explicit schema, else the first search_path entry. */
export function creationSchema(ctx: HandlerCtx, explicit?: string): string {
  const schema = explicit ?? ctx.state.searchPath[0] ?? "public";
  if (!ctx.model.schemas.includes(schema)) fail(`schema "${schema}" does not exist`);
  return schema;
}

/** Resolves a (possibly unqualified) table name to its key, or undefined if it does not exist. */
export function lookupTable(ctx: HandlerCtx, ref: { schema?: string; name: string }): string | undefined {
  if (ref.schema) {
    const key = qn(ref.schema, ref.name);
    return ctx.model.tables[key] ? key : undefined;
  }
  for (const s of ctx.state.searchPath) {
    const key = qn(s, ref.name);
    if (ctx.model.tables[key]) return key;
  }
  return undefined;
}

export function requireTable(ctx: HandlerCtx, rv: Ast): Table {
  const ref = rangeVar(rv);
  const key = lookupTable(ctx, ref);
  const t = key ? ctx.model.tables[key] : undefined;
  if (!t) fail(`relation "${ref.schema ? `${ref.schema}.` : ""}${ref.name}" does not exist`);
  return t;
}

export function tableKey(t: Table): string {
  return qn(t.schema, t.name);
}

export function lookupIndex(ctx: HandlerCtx, ref: { schema?: string; name: string }): Index | undefined {
  if (ref.schema) return ctx.model.indexes[qn(ref.schema, ref.name)];
  for (const s of ctx.state.searchPath) {
    const i = ctx.model.indexes[qn(s, ref.name)];
    if (i) return i;
  }
  return undefined;
}

export function qualifiedFromList(list: Ast): { schema?: string; name: string } {
  return partsToQualified(nameParts(list));
}

/** Resolves an enum type name (as written) to its key. */
export function lookupEnum(ctx: HandlerCtx, ref: { schema?: string; name: string }): string | undefined {
  if (ref.schema) return ctx.model.enums[qn(ref.schema, ref.name)] ? qn(ref.schema, ref.name) : undefined;
  for (const s of ctx.state.searchPath) if (ctx.model.enums[qn(s, ref.name)]) return qn(s, ref.name);
  return undefined;
}

/** Applies search_path resolution to a rendered type base so enum columns carry the qualified name. */
export function qualifyUserType(ctx: HandlerCtx, base: string): string {
  const parts = base.split(".");
  const key = lookupEnum(ctx, parts.length === 2 ? { schema: parts[0], name: parts[1] ?? "" } : { name: base });
  return key ?? base;
}

/** True if the column set is covered by a PRIMARY KEY, UNIQUE constraint or non-partial unique index. */
export function hasUniqueFor(model: SchemaModel, table: Table, cols: string[]): boolean {
  const want = [...cols].sort().join(",");
  if (table.constraints.some((c) => (c.kind === "p" || c.kind === "u") && [...c.columns].sort().join(",") === want)) return true;
  return Object.values(model.indexes).some((i) => i.table === tableKey(table) && i.unique && !i.where && i.plainColumns.length === i.columns.length && [...i.columns].sort().join(",") === want);
}

/** PostgreSQL's default constraint names, made unique within the table. */
export function defaultConstraintName(t: Table, kind: Constraint["kind"], cols: string[], used: Set<string>): string {
  const base =
    kind === "p" ? `${t.name}_pkey` : kind === "u" ? `${t.name}_${cols.join("_")}_key` : kind === "f" ? `${t.name}_${cols.join("_")}_fkey` : `${t.name}_${cols.length === 1 ? `${cols[0]}_` : ""}check`;
  let name = base;
  for (let n = 1; used.has(name); n++) name = `${base}${n}`;
  return name;
}

/** Throws if a column does not exist on the table. */
export function assertColumns(t: Table, cols: string[]): void {
  for (const c of cols) if (!findColumn(t, c)) fail(`column "${c}" does not exist`);
}

export function schemaOfTableKey(key: string): string {
  return key.split(".")[0] ?? "public";
}
