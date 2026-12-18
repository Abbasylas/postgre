import type { Ast } from "@/lib/sql/ast";
import { nameParts, nodeBody, nodeKind, partsToQualified, rangeVar, renderExpr, walk } from "@/lib/sql/ast";
import type { Index, View, ViewDep } from "@/features/schema/model";
import { newId, qn } from "@/features/schema/model";
import { columnsOfType, columnsUsingSequence, fksReferencing, viewsUsing } from "@/features/schema/queries";
import type { Cascaded, Effect } from "../effects";
import type { Handler, HandlerCtx } from "./context";
import { assertColumns, creationSchema, fail, lookupEnum, lookupIndex, lookupTable, qualifiedFromList, requireTable, tableKey, unsupported } from "./context";
import { dropTables } from "./table";

export const indexStmt: Handler = (node, ctx) => {
  if (node.indexIncludingParams?.length) unsupported("INCLUDE columns in indexes are not modelled");
  const t = requireTable(ctx, node.relation);
  const tk = tableKey(t);
  const columns: string[] = [];
  const plain: string[] = [];
  for (const wrapped of node.indexParams ?? []) {
    const e = nodeBody(wrapped);
    if (e.name) {
      columns.push(e.name);
      plain.push(e.name);
    } else if (e.expr) columns.push(renderExpr(e.expr));
    else unsupported("index element form is not modelled");
  }
  assertColumns(t, plain);
  const name = node.idxname || `${t.name}_${columns.map((c) => c.replace(/\W+/g, "_")).join("_")}_idx`;
  const key = qn(t.schema, name);
  if (ctx.model.indexes[key] || ctx.model.tables[key]) {
    if (node.if_not_exists) return [{ kind: "noop", stmt: ctx.stmt, note: `index ${name} already exists (IF NOT EXISTS)` }];
    fail(`relation "${name}" already exists`);
  }
  const index: Index = { id: newId(ctx.model, "i"), schema: t.schema, name, table: tk, columns, plainColumns: plain, unique: Boolean(node.unique), method: node.accessMethod || "btree", where: node.whereClause ? renderExpr(node.whereClause) : undefined };
  ctx.model.indexes[key] = index;
  return [{ kind: "index.create", stmt: ctx.stmt, index: structuredClone(index), concurrently: Boolean(node.concurrent), tableId: t.id }];
};

/** Builds view dependencies by resolving FROM-clause relations and the column references in the query. */
function viewDeps(ctx: HandlerCtx, query: Ast): ViewDep[] {
  const ctes = new Set<string>();
  const relations: { key: string; alias: string }[] = [];
  walk(query, (b, kind) => {
    if (kind === "CommonTableExpr") ctes.add(b.ctename);
  });
  walk(query, (b, kind) => {
    if (kind !== "RangeVar") return;
    const ref = rangeVar(b);
    if (!ref.schema && ctes.has(ref.name)) return;
    const tk = lookupTable(ctx, ref);
    const vk = ref.schema ? qn(ref.schema, ref.name) : ctx.state.searchPath.map((s) => qn(s, ref.name)).find((k) => ctx.model.views[k]);
    const key = tk ?? (vk && ctx.model.views[vk] ? vk : undefined);
    if (!key) fail(`relation "${ref.name}" does not exist`);
    relations.push({ key, alias: b.alias?.aliasname ?? ref.name });
  });
  const deps = new Map<string, ViewDep>();
  const addDep = (table: string, column?: string): void => void deps.set(`${table}.${column ?? "*"}`, { table, column });
  const columnsOf = (key: string): string[] => ctx.model.tables[key]?.columns.map((c) => c.name) ?? [];
  walk(query, (b, kind) => {
    if (kind !== "ColumnRef") return;
    const fields: Ast[] = b.fields ?? [];
    const parts = nameParts(fields);
    const isStar = fields.some((f) => nodeKind(f) === "A_Star");
    if (isStar) {
      const rels = parts.length ? relations.filter((r) => r.alias === parts[0]) : relations;
      for (const r of rels) for (const c of columnsOf(r.key)) addDep(r.key, c);
      return;
    }
    if (parts.length >= 2) {
      const r = relations.find((x) => x.alias === parts[parts.length - 2]);
      if (r) addDep(r.key, parts[parts.length - 1]);
    } else if (parts.length === 1) {
      const owners = relations.filter((r) => columnsOf(r.key).includes(parts[0] as string));
      if (owners.length === 1) addDep((owners[0] as { key: string }).key, parts[0]);
    }
  });
  for (const r of relations) addDep(r.key);
  return [...deps.values()];
}

export const viewStmt: Handler = (node, ctx) => {
  const ref = rangeVar(node.view);
  const schema = creationSchema(ctx, ref.schema);
  const key = qn(schema, ref.name);
  const existing = ctx.model.views[key];
  if (ctx.model.tables[key]) fail(`relation "${ref.name}" already exists`);
  if (existing && !node.replace) fail(`relation "${ref.name}" already exists`);
  const deps = viewDeps(ctx, node.query);
  const view: View = { id: existing?.id ?? newId(ctx.model, "v"), schema, name: ref.name, sql: ctx.text, deps };
  ctx.model.views[key] = view;
  return [{ kind: "view.create", stmt: ctx.stmt, view: structuredClone(view), replaced: existing ? structuredClone(existing) : undefined }];
};

export const createEnum: Handler = (node, ctx) => {
  const ref = qualifiedFromList(node.typeName);
  const schema = creationSchema(ctx, ref.schema);
  const key = qn(schema, ref.name);
  if (ctx.model.enums[key] || ctx.model.tables[key]) fail(`type "${ref.name}" already exists`);
  const e = { id: newId(ctx.model, "e"), schema, name: ref.name, values: nameParts(node.vals) };
  ctx.model.enums[key] = e;
  return [{ kind: "enum.create", stmt: ctx.stmt, enum: structuredClone(e) }];
};

export const alterEnum: Handler = (node, ctx) => {
  if (node.oldVal) unsupported("renaming enum values is not modelled");
  const key = lookupEnum(ctx, qualifiedFromList(node.typeName));
  const e = key ? ctx.model.enums[key] : undefined;
  if (!e) fail(`type "${qualifiedFromList(node.typeName).name}" does not exist`);
  if (e.values.includes(node.newVal)) {
    if (node.skipIfNewValExists) return [{ kind: "noop", stmt: ctx.stmt, note: `enum label ${node.newVal} already exists` }];
    fail(`enum label "${node.newVal}" already exists`);
  }
  e.values.push(node.newVal);
  return [{ kind: "enum.addValue", stmt: ctx.stmt, enum: structuredClone(e), value: node.newVal }];
};

function ownedBy(opts: Ast[] | undefined): { table: string; column: string } | undefined | "none" {
  for (const o of opts ?? []) {
    const d = nodeBody(o);
    if (d.defname === "owned_by") {
      const parts = nameParts(d.arg);
      if (parts.length === 1 && parts[0] === "none") return "none";
      const col = parts.pop() as string;
      const q = partsToQualified(parts);
      return { table: q.schema ? qn(q.schema, q.name) : q.name, column: col };
    }
  }
  return undefined;
}

export const createSeq: Handler = (node, ctx) => {
  const ref = rangeVar(node.sequence);
  const schema = creationSchema(ctx, ref.schema);
  const key = qn(schema, ref.name);
  if (ctx.model.sequences[key] || ctx.model.tables[key]) {
    if (node.if_not_exists) return [{ kind: "noop", stmt: ctx.stmt, note: `sequence ${ref.name} already exists` }];
    fail(`relation "${ref.name}" already exists`);
  }
  const ob = ownedBy(node.options);
  let owner: { table: string; column: string } | undefined;
  if (ob && ob !== "none") {
    const tk = lookupTable(ctx, partsToQualified(ob.table.split(".")));
    if (!tk) fail(`relation "${ob.table}" does not exist`);
    owner = { table: tk, column: ob.column };
  }
  const seq = { id: newId(ctx.model, "q"), schema, name: ref.name, ownedBy: owner };
  ctx.model.sequences[key] = seq;
  return [{ kind: "sequence.create", stmt: ctx.stmt, sequence: structuredClone(seq) }];
};

export const alterSeq: Handler = (node, ctx) => {
  const ref = rangeVar(node.sequence);
  const key = ref.schema ? qn(ref.schema, ref.name) : ctx.state.searchPath.map((s) => qn(s, ref.name)).find((k) => ctx.model.sequences[k]);
  const seq = key ? ctx.model.sequences[key] : undefined;
  if (!seq) {
    if (node.missing_ok) return [{ kind: "noop", stmt: ctx.stmt, note: `sequence ${ref.name} does not exist (IF EXISTS)` }];
    fail(`relation "${ref.name}" does not exist`);
  }
  const ob = ownedBy(node.options);
  if (ob === "none") delete seq.ownedBy;
  else if (ob) {
    const tk = lookupTable(ctx, partsToQualified(ob.table.split(".")));
    if (!tk) fail(`relation "${ob.table}" does not exist`);
    seq.ownedBy = { table: tk, column: ob.column };
  }
  return [{ kind: "noop", stmt: ctx.stmt, note: "sequence options other than OWNED BY are not modelled" }];
};

export const createSchema: Handler = (node, ctx) => {
  if ((node.schemaElts ?? []).length) unsupported("CREATE SCHEMA with embedded objects is not modelled");
  const name = node.schemaname as string;
  if (ctx.model.schemas.includes(name)) {
    if (node.if_not_exists) return [{ kind: "noop", stmt: ctx.stmt, note: `schema ${name} already exists` }];
    fail(`schema "${name}" already exists`);
  }
  ctx.model.schemas.push(name);
  return [{ kind: "schema.create", stmt: ctx.stmt, schema: name }];
};

export const truncate: Handler = (node, ctx) => {
  const targets = (node.relations ?? []).map((r: Ast) => requireTable(ctx, nodeBody(r)));
  const cascade = node.behavior === "DROP_CASCADE";
  const ids = new Set(targets.map((t: { id: string }) => t.id));
  for (const t of targets) {
    const outsiders = fksReferencing(ctx.model, tableKey(t)).filter((f) => !ids.has(f.table.id));
    if (outsiders.length && !cascade) fail(`cannot truncate a table referenced in a foreign key constraint (${outsiders[0]?.table.name}.${outsiders[0]?.constraint.name})`);
  }
  return targets.map((t: { id: string }) => ({ kind: "table.truncate", stmt: ctx.stmt, table: tableKey(t as never), tableId: t.id, cascade }) satisfies Effect);
};

export const dml =
  (op: "insert" | "update" | "delete"): Handler =>
  (node, ctx) => {
    const t = requireTable(ctx, node.relation);
    return [{ kind: "dml", stmt: ctx.stmt, op, table: tableKey(t), hasWhere: op === "insert" ? true : Boolean(node.whereClause) }];
  };

export const transaction: Handler = (node, ctx) => {
  const k = node.kind as string;
  const action = k === "TRANS_STMT_BEGIN" || k === "TRANS_STMT_START" ? "begin" : k === "TRANS_STMT_COMMIT" ? "commit" : k === "TRANS_STMT_ROLLBACK" ? "rollback" : "other";
  return [{ kind: "transaction", stmt: ctx.stmt, action }];
};

export const variableSet: Handler = (node, ctx) => {
  const name = node.name as string;
  const args: string[] = (node.args ?? []).map((a: Ast) => (a?.A_Const?.sval?.sval ?? renderExpr(a)) as string);
  if (name === "search_path" && node.kind === "VAR_SET_VALUE") {
    ctx.state.searchPath = args.length ? args : ["public"];
    for (const s of ctx.state.searchPath) if (!ctx.model.schemas.includes(s) && s !== "pg_catalog") ctx.model.schemas.includes(s);
  }
  return [{ kind: "session", stmt: ctx.stmt, name, value: args.join(", ") || undefined }];
};

export const noop =
  (note: string): Handler =>
  (_node, ctx) => [{ kind: "noop", stmt: ctx.stmt, note }];

function dropView(ctx: HandlerCtx, ref: { schema?: string; name: string }, cascade: boolean, ifExists: boolean): Effect[] {
  const key = ref.schema ? qn(ref.schema, ref.name) : ctx.state.searchPath.map((s) => qn(s, ref.name)).find((k) => ctx.model.views[k]);
  const v = key ? ctx.model.views[key] : undefined;
  if (!key || !v) {
    if (ifExists) return [{ kind: "noop", stmt: ctx.stmt, note: `view ${ref.name} does not exist (IF EXISTS)` }];
    fail(`view "${ref.name}" does not exist`);
  }
  const dependents = viewsUsing(ctx.model, key).filter((x) => x.id !== v.id);
  if (dependents.length && !cascade) fail(`cannot drop view ${v.name} because other objects depend on it: view ${dependents[0]?.name}`);
  for (const d of dependents) delete ctx.model.views[qn(d.schema, d.name)];
  delete ctx.model.views[key];
  return [{ kind: "view.drop", stmt: ctx.stmt, view: structuredClone(v) }];
}

export const dropStmt: Handler = (node, ctx) => {
  const cascade = node.behavior === "DROP_CASCADE";
  const ifExists = Boolean(node.missing_ok);
  const refs = (node.objects ?? []).map((o: Ast) => qualifiedFromList(o));
  const type = node.removeType as string;
  switch (type) {
    case "OBJECT_TABLE":
      return dropTables(refs.map(() => ""), cascade, ifExists, ctx, refs);
    case "OBJECT_INDEX": {
      const effects: Effect[] = [];
      for (const ref of refs as { schema?: string; name: string }[]) {
        const i = lookupIndex(ctx, ref);
        if (!i) {
          const owner = Object.values(ctx.model.tables).find((t) => t.constraints.some((c) => c.name === ref.name && (c.kind === "p" || c.kind === "u")));
          if (owner) fail(`cannot drop index ${ref.name} because constraint ${ref.name} on table ${owner.name} requires it`);
          if (ifExists) {
            effects.push({ kind: "noop", stmt: ctx.stmt, note: `index ${ref.name} does not exist (IF EXISTS)` });
            continue;
          }
          fail(`index "${ref.name}" does not exist`);
        }
        delete ctx.model.indexes[qn(i.schema, i.name)];
        effects.push({ kind: "index.drop", stmt: ctx.stmt, index: structuredClone(i), concurrently: Boolean(node.concurrent), tableId: ctx.model.tables[i.table]?.id ?? "" });
      }
      return effects;
    }
    case "OBJECT_VIEW":
      return (refs as { schema?: string; name: string }[]).flatMap((r) => dropView(ctx, r, cascade, ifExists));
    case "OBJECT_TYPE": {
      const effects: Effect[] = [];
      for (const ref of refs as { schema?: string; name: string }[]) {
        const key = lookupEnum(ctx, ref);
        const e = key ? ctx.model.enums[key] : undefined;
        if (!key || !e) {
          if (ifExists) continue;
          fail(`type "${ref.name}" does not exist`);
        }
        const users = columnsOfType(ctx.model, key);
        if (users.length && !cascade) fail(`cannot drop type ${e.name} because other objects depend on it: column ${users[0]?.column} of table ${users[0]?.table.name}`);
        for (const u of users) u.table.columns = u.table.columns.filter((c) => c.name !== u.column);
        delete ctx.model.enums[key];
        effects.push({ kind: "enum.drop", stmt: ctx.stmt, enum: structuredClone(e) });
      }
      return effects;
    }
    case "OBJECT_SEQUENCE": {
      const effects: Effect[] = [];
      for (const ref of refs as { schema?: string; name: string }[]) {
        const key = ref.schema ? qn(ref.schema, ref.name) : ctx.state.searchPath.map((s) => qn(s, ref.name)).find((k) => ctx.model.sequences[k]);
        const s = key ? ctx.model.sequences[key] : undefined;
        if (!key || !s) {
          if (ifExists) continue;
          fail(`sequence "${ref.name}" does not exist`);
        }
        const users = columnsUsingSequence(ctx.model, key);
        if (users.length && !cascade) fail(`cannot drop sequence ${s.name} because other objects depend on it: default value for column ${users[0]?.column} of table ${users[0]?.table.name}`);
        const cascaded: Cascaded[] = [];
        for (const u of users) {
          const col = u.table.columns.find((c) => c.name === u.column);
          if (col) {
            delete col.default;
            cascaded.push({ kind: "default", name: `${u.table.name}.${u.column}`, reason: "cascade" });
          }
        }
        delete ctx.model.sequences[key];
        effects.push({ kind: "sequence.drop", stmt: ctx.stmt, sequence: structuredClone(s) });
      }
      return effects;
    }
    default:
      return unsupported(`DROP ${type.replace("OBJECT_", "")} is not modelled`);
  }
};
