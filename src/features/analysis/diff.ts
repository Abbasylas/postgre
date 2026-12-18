import type { Column, Constraint, Index, SchemaModel, Table } from "@/features/schema/model";
import { renderConstraint } from "@/features/schema/render-ddl";

export type ChangeKind =
  | "table.added" | "table.removed" | "table.renamed"
  | "column.added" | "column.removed" | "column.renamed" | "column.type_changed" | "column.default_changed" | "column.nullability_changed"
  | "constraint.added" | "constraint.removed" | "constraint.changed" | "constraint.renamed"
  | "fk.added" | "fk.removed" | "fk.changed"
  | "index.added" | "index.removed" | "index.changed" | "index.renamed"
  | "view.added" | "view.removed" | "view.changed"
  | "enum.added" | "enum.removed" | "enum.value_added"
  | "sequence.added" | "sequence.removed";

export type ChangeStatus = "added" | "removed" | "modified" | "renamed" | "unchanged";

export interface ObjectChange {
  kind: ChangeKind;
  objectKind: "table" | "column" | "constraint" | "index" | "view" | "enum" | "sequence";
  /** Qualified table the change belongs to (proposed name, or baseline name if removed). */
  table?: string;
  name: string;
  before?: string;
  after?: string;
  /** Human-readable one-liner. */
  summary: string;
}

export interface DiffResult {
  changes: ObjectChange[];
  /** Count of changes per kind. */
  counts: Partial<Record<ChangeKind, number>>;
  /** Status of each table, keyed by the qualified name in the baseline (removed/renamed) or proposed (added/modified). */
  tableStatus: Record<string, ChangeStatus>;
  /** Status of each foreign key (relationship edge), keyed by constraint id. */
  fkStatus: Record<string, ChangeStatus>;
}

const tkey = (t: Table): string => `${t.schema}.${t.name}`;
const byId = <T extends { id: string }>(xs: T[]): Map<string, T> => new Map(xs.map((x) => [x.id, x]));

function constraintSig(c: Constraint): string {
  return renderConstraint({ ...c, name: "_" });
}

function indexSig(i: Index): string {
  return `${i.table}|${i.method}|${i.unique}|${i.columns.join(",")}|${i.where ?? ""}`;
}

/**
 * Compares two models by stable object id, not by name, so an explicit RENAME is reported as a
 * rename while an unrelated DROP + CREATE with the same names is reported as remove + add.
 */
export function diffModels(before: SchemaModel, after: SchemaModel): DiffResult {
  const changes: ObjectChange[] = [];
  const tableStatus: Record<string, ChangeStatus> = {};
  const fkStatus: Record<string, ChangeStatus> = {};
  const push = (c: ObjectChange): void => void changes.push(c);

  const bt = byId(Object.values(before.tables));
  const at = byId(Object.values(after.tables));

  for (const t of bt.values()) {
    const next = at.get(t.id);
    if (!next) {
      tableStatus[tkey(t)] = "removed";
      push({ kind: "table.removed", objectKind: "table", table: tkey(t), name: tkey(t), summary: `Table ${tkey(t)} removed (${t.columns.length} columns)` });
      for (const c of t.constraints) if (c.kind === "f") fkStatus[c.id] = "removed";
    }
  }
  for (const t of at.values()) {
    const prev = bt.get(t.id);
    if (!prev) {
      tableStatus[tkey(t)] = "added";
      push({ kind: "table.added", objectKind: "table", table: tkey(t), name: tkey(t), summary: `Table ${tkey(t)} added (${t.columns.length} columns)` });
      for (const c of t.constraints) if (c.kind === "f") fkStatus[c.id] = "added";
      continue;
    }
    let modified = false;
    if (tkey(prev) !== tkey(t)) {
      modified = true;
      tableStatus[tkey(t)] = "renamed";
      push({ kind: "table.renamed", objectKind: "table", table: tkey(t), name: tkey(t), before: tkey(prev), after: tkey(t), summary: `Table ${tkey(prev)} renamed to ${tkey(t)}` });
    }
    const colChanges = diffColumns(prev, t, push);
    const conChanges = diffConstraints(prev, t, push, fkStatus);
    if (colChanges || conChanges) modified = true;
    if (!tableStatus[tkey(t)]) tableStatus[tkey(t)] = modified ? "modified" : "unchanged";
    else if (tableStatus[tkey(t)] === "renamed" && !modified) tableStatus[tkey(t)] = "renamed";
  }

  // Indexes
  const bi = byId(Object.values(before.indexes));
  const ai = byId(Object.values(after.indexes));
  for (const i of bi.values()) if (!ai.has(i.id)) push({ kind: "index.removed", objectKind: "index", table: i.table, name: i.name, summary: `Index ${i.name} on ${i.table} removed` });
  for (const i of ai.values()) {
    const prev = bi.get(i.id);
    if (!prev) push({ kind: "index.added", objectKind: "index", table: i.table, name: i.name, summary: `Index ${i.name} on ${i.table} added (${i.columns.join(", ")})` });
    else {
      if (prev.name !== i.name) push({ kind: "index.renamed", objectKind: "index", table: i.table, name: i.name, before: prev.name, after: i.name, summary: `Index ${prev.name} renamed to ${i.name}` });
      if (indexSig(prev) !== indexSig({ ...i, table: prev.table === i.table ? i.table : i.table }) && prev.columns.join() !== i.columns.join()) {
        push({ kind: "index.changed", objectKind: "index", table: i.table, name: i.name, before: prev.columns.join(", "), after: i.columns.join(", "), summary: `Index ${i.name} columns changed` });
      }
    }
  }

  // Views, enums, sequences
  const bv = byId(Object.values(before.views));
  const av = byId(Object.values(after.views));
  for (const v of bv.values()) if (!av.has(v.id)) push({ kind: "view.removed", objectKind: "view", name: `${v.schema}.${v.name}`, summary: `View ${v.name} removed` });
  for (const v of av.values()) {
    const prev = bv.get(v.id);
    if (!prev) push({ kind: "view.added", objectKind: "view", name: `${v.schema}.${v.name}`, summary: `View ${v.name} added` });
    else if (prev.sql !== v.sql) push({ kind: "view.changed", objectKind: "view", name: `${v.schema}.${v.name}`, summary: `View ${v.name} definition changed` });
  }
  const be = byId(Object.values(before.enums));
  const ae = byId(Object.values(after.enums));
  for (const e of be.values()) if (!ae.has(e.id)) push({ kind: "enum.removed", objectKind: "enum", name: `${e.schema}.${e.name}`, summary: `Enum ${e.name} removed` });
  for (const e of ae.values()) {
    const prev = be.get(e.id);
    if (!prev) push({ kind: "enum.added", objectKind: "enum", name: `${e.schema}.${e.name}`, summary: `Enum ${e.name} added (${e.values.join(", ")})` });
    else for (const v of e.values.filter((x) => !prev.values.includes(x))) push({ kind: "enum.value_added", objectKind: "enum", name: `${e.schema}.${e.name}`, after: v, summary: `Enum ${e.name} gained value '${v}'` });
  }
  const bs = byId(Object.values(before.sequences));
  const as = byId(Object.values(after.sequences));
  for (const s of bs.values()) if (!as.has(s.id)) push({ kind: "sequence.removed", objectKind: "sequence", name: `${s.schema}.${s.name}`, summary: `Sequence ${s.name} removed` });
  for (const s of as.values()) if (!bs.has(s.id)) push({ kind: "sequence.added", objectKind: "sequence", name: `${s.schema}.${s.name}`, summary: `Sequence ${s.name} added` });

  // Unchanged tables get an explicit status so the ER map can style every node.
  for (const t of [...bt.values(), ...at.values()]) if (!tableStatus[tkey(t)]) tableStatus[tkey(t)] = "unchanged";
  for (const t of at.values()) for (const c of t.constraints) if (c.kind === "f" && !fkStatus[c.id]) fkStatus[c.id] = "unchanged";

  const counts: Partial<Record<ChangeKind, number>> = {};
  for (const c of changes) counts[c.kind] = (counts[c.kind] ?? 0) + 1;
  return { changes, counts, tableStatus, fkStatus };
}

function diffColumns(prev: Table, next: Table, push: (c: ObjectChange) => void): boolean {
  const bc = byId<Column>(prev.columns);
  const ac = byId<Column>(next.columns);
  let any = false;
  const t = tkey(next);
  for (const c of bc.values()) {
    if (!ac.has(c.id)) {
      any = true;
      push({ kind: "column.removed", objectKind: "column", table: t, name: `${t}.${c.name}`, before: c.type, summary: `Column ${c.name} (${c.type}) removed from ${next.name}` });
    }
  }
  for (const c of ac.values()) {
    const p = bc.get(c.id);
    const name = `${t}.${c.name}`;
    if (!p) {
      any = true;
      push({ kind: "column.added", objectKind: "column", table: t, name, after: `${c.type}${c.nullable ? "" : " NOT NULL"}${c.default !== undefined ? ` DEFAULT ${c.default}` : ""}`, summary: `Column ${c.name} (${c.type}${c.nullable ? "" : ", NOT NULL"}) added to ${next.name}` });
      continue;
    }
    if (p.name !== c.name) {
      any = true;
      push({ kind: "column.renamed", objectKind: "column", table: t, name, before: p.name, after: c.name, summary: `Column ${p.name} renamed to ${c.name} on ${next.name}` });
    }
    if (p.type !== c.type) {
      any = true;
      push({ kind: "column.type_changed", objectKind: "column", table: t, name, before: p.type, after: c.type, summary: `Column ${c.name} type ${p.type} → ${c.type}` });
    }
    if (p.default !== c.default) {
      any = true;
      push({ kind: "column.default_changed", objectKind: "column", table: t, name, before: p.default, after: c.default, summary: `Column ${c.name} default ${p.default ?? "none"} → ${c.default ?? "none"}` });
    }
    if (p.nullable !== c.nullable) {
      any = true;
      push({ kind: "column.nullability_changed", objectKind: "column", table: t, name, before: p.nullable ? "NULL" : "NOT NULL", after: c.nullable ? "NULL" : "NOT NULL", summary: `Column ${c.name} is now ${c.nullable ? "nullable" : "NOT NULL"}` });
    }
  }
  return any;
}

function diffConstraints(prev: Table, next: Table, push: (c: ObjectChange) => void, fkStatus: Record<string, ChangeStatus>): boolean {
  const bc = byId<Constraint>(prev.constraints);
  const ac = byId<Constraint>(next.constraints);
  let any = false;
  const t = tkey(next);
  for (const c of bc.values()) {
    if (!ac.has(c.id)) {
      any = true;
      if (c.kind === "f") fkStatus[c.id] = "removed";
      push({ kind: c.kind === "f" ? "fk.removed" : "constraint.removed", objectKind: "constraint", table: t, name: `${t}.${c.name}`, before: renderConstraint(c), summary: `${c.kind === "f" ? "Foreign key" : "Constraint"} ${c.name} removed from ${next.name}` });
    }
  }
  for (const c of ac.values()) {
    const p = bc.get(c.id);
    if (!p) {
      any = true;
      if (c.kind === "f") fkStatus[c.id] = "added";
      push({ kind: c.kind === "f" ? "fk.added" : "constraint.added", objectKind: "constraint", table: t, name: `${t}.${c.name}`, after: renderConstraint(c), summary: `${c.kind === "f" ? "Foreign key" : "Constraint"} ${c.name} added to ${next.name}` });
      continue;
    }
    if (p.name !== c.name) {
      any = true;
      push({ kind: "constraint.renamed", objectKind: "constraint", table: t, name: `${t}.${c.name}`, before: p.name, after: c.name, summary: `Constraint ${p.name} renamed to ${c.name}` });
    }
    if (constraintSig(p) !== constraintSig(c)) {
      any = true;
      if (c.kind === "f") fkStatus[c.id] = "modified";
      push({ kind: c.kind === "f" ? "fk.changed" : "constraint.changed", objectKind: "constraint", table: t, name: `${t}.${c.name}`, before: renderConstraint(p), after: renderConstraint(c), summary: `${c.kind === "f" ? "Foreign key" : "Constraint"} ${c.name} changed` });
    }
  }
  return any;
}
