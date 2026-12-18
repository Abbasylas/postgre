import type { Constraint, Index, SchemaModel, Table, View } from "./model";
import { qn } from "./model";

export const tableKeyOf = (t: Table): string => qn(t.schema, t.name);

export interface FkRef {
  table: Table;
  constraint: Constraint;
}

/** Foreign keys (on any table) that reference `target`, optionally only those using `column`. */
export function fksReferencing(model: SchemaModel, target: string, column?: string): FkRef[] {
  const out: FkRef[] = [];
  for (const t of Object.values(model.tables)) {
    for (const c of t.constraints) {
      if (c.kind === "f" && c.refTable === target && (!column || (c.refColumns ?? []).includes(column))) out.push({ table: t, constraint: c });
    }
  }
  return out;
}

export function indexesOn(model: SchemaModel, tableKey: string, column?: string): Index[] {
  return Object.values(model.indexes).filter((i) => i.table === tableKey && (!column || i.plainColumns.includes(column) || i.columns.some((c) => new RegExp(`\\b${column}\\b`).test(c)) || (i.where ? new RegExp(`\\b${column}\\b`).test(i.where) : false)));
}

/** Views that reference the table (or the specific column), including views built on other views. */
export function viewsUsing(model: SchemaModel, target: string, column?: string): View[] {
  const direct = Object.values(model.views).filter((v) => v.deps.some((d) => d.table === target && (!column || d.column === column)));
  const seen = new Map(direct.map((v) => [qn(v.schema, v.name), v]));
  const queue = [...seen.keys()];
  while (queue.length) {
    const key = queue.pop() as string;
    for (const v of Object.values(model.views)) {
      const vk = qn(v.schema, v.name);
      if (!seen.has(vk) && v.deps.some((d) => d.table === key)) {
        seen.set(vk, v);
        queue.push(vk);
      }
    }
  }
  return [...seen.values()];
}

/** Columns (table.column) whose type is the given enum key. */
export function columnsOfType(model: SchemaModel, typeKey: string): { table: Table; column: string }[] {
  const out: { table: Table; column: string }[] = [];
  for (const t of Object.values(model.tables)) for (const c of t.columns) if (c.type.replace(/\[\]$/, "") === typeKey) out.push({ table: t, column: c.name });
  return out;
}

/** Columns whose default calls nextval() on the given sequence. */
export function columnsUsingSequence(model: SchemaModel, seq: string): { table: Table; column: string }[] {
  const short = seq.split(".")[1] ?? seq;
  const out: { table: Table; column: string }[] = [];
  for (const t of Object.values(model.tables)) for (const c of t.columns) if (c.default && new RegExp(`nextval\\('(?:[\\w]+\\.)?${short}'`).test(c.default)) out.push({ table: t, column: c.name });
  return out;
}
