"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dropStmt = exports.noop = exports.variableSet = exports.transaction = exports.dml = exports.truncate = exports.createSchema = exports.alterSeq = exports.createSeq = exports.alterEnum = exports.createEnum = exports.viewStmt = exports.indexStmt = void 0;
const ast_1 = require("../../../lib/sql/ast");
const model_1 = require("../../schema/model");
const queries_1 = require("../../schema/queries");
const context_1 = require("./context");
const table_1 = require("./table");
const indexStmt = (node, ctx) => {
    if (node.indexIncludingParams?.length)
        (0, context_1.unsupported)("INCLUDE columns in indexes are not modelled");
    const t = (0, context_1.requireTable)(ctx, node.relation);
    const tk = (0, context_1.tableKey)(t);
    const columns = [];
    const plain = [];
    for (const wrapped of node.indexParams ?? []) {
        const e = (0, ast_1.nodeBody)(wrapped);
        if (e.name) {
            columns.push(e.name);
            plain.push(e.name);
        }
        else if (e.expr)
            columns.push((0, ast_1.renderExpr)(e.expr));
        else
            (0, context_1.unsupported)("index element form is not modelled");
    }
    (0, context_1.assertColumns)(t, plain);
    const name = node.idxname || `${t.name}_${columns.map((c) => c.replace(/\W+/g, "_")).join("_")}_idx`;
    const key = (0, model_1.qn)(t.schema, name);
    if (ctx.model.indexes[key] || ctx.model.tables[key]) {
        if (node.if_not_exists)
            return [{ kind: "noop", stmt: ctx.stmt, note: `index ${name} already exists (IF NOT EXISTS)` }];
        (0, context_1.fail)(`relation "${name}" already exists`);
    }
    const index = { id: (0, model_1.newId)(ctx.model, "i"), schema: t.schema, name, table: tk, columns, plainColumns: plain, unique: Boolean(node.unique), method: node.accessMethod || "btree", where: node.whereClause ? (0, ast_1.renderExpr)(node.whereClause) : undefined };
    ctx.model.indexes[key] = index;
    return [{ kind: "index.create", stmt: ctx.stmt, index: structuredClone(index), concurrently: Boolean(node.concurrent), tableId: t.id }];
};
exports.indexStmt = indexStmt;
/** Builds view dependencies by resolving FROM-clause relations and the column references in the query. */
function viewDeps(ctx, query) {
    const ctes = new Set();
    const relations = [];
    (0, ast_1.walk)(query, (b, kind) => {
        if (kind === "CommonTableExpr")
            ctes.add(b.ctename);
    });
    (0, ast_1.walk)(query, (b, kind) => {
        if (kind !== "RangeVar")
            return;
        const ref = (0, ast_1.rangeVar)(b);
        if (!ref.schema && ctes.has(ref.name))
            return;
        const tk = (0, context_1.lookupTable)(ctx, ref);
        const vk = ref.schema ? (0, model_1.qn)(ref.schema, ref.name) : ctx.state.searchPath.map((s) => (0, model_1.qn)(s, ref.name)).find((k) => ctx.model.views[k]);
        const key = tk ?? (vk && ctx.model.views[vk] ? vk : undefined);
        if (!key)
            (0, context_1.fail)(`relation "${ref.name}" does not exist`);
        relations.push({ key, alias: b.alias?.aliasname ?? ref.name });
    });
    const deps = new Map();
    const addDep = (table, column) => void deps.set(`${table}.${column ?? "*"}`, { table, column });
    const columnsOf = (key) => ctx.model.tables[key]?.columns.map((c) => c.name) ?? [];
    (0, ast_1.walk)(query, (b, kind) => {
        if (kind !== "ColumnRef")
            return;
        const fields = b.fields ?? [];
        const parts = (0, ast_1.nameParts)(fields);
        const isStar = fields.some((f) => (0, ast_1.nodeKind)(f) === "A_Star");
        if (isStar) {
            const rels = parts.length ? relations.filter((r) => r.alias === parts[0]) : relations;
            for (const r of rels)
                for (const c of columnsOf(r.key))
                    addDep(r.key, c);
            return;
        }
        if (parts.length >= 2) {
            const r = relations.find((x) => x.alias === parts[parts.length - 2]);
            if (r)
                addDep(r.key, parts[parts.length - 1]);
        }
        else if (parts.length === 1) {
            const owners = relations.filter((r) => columnsOf(r.key).includes(parts[0]));
            if (owners.length === 1)
                addDep(owners[0].key, parts[0]);
        }
    });
    for (const r of relations)
        addDep(r.key);
    return [...deps.values()];
}
const viewStmt = (node, ctx) => {
    const ref = (0, ast_1.rangeVar)(node.view);
    const schema = (0, context_1.creationSchema)(ctx, ref.schema);
    const key = (0, model_1.qn)(schema, ref.name);
    const existing = ctx.model.views[key];
    if (ctx.model.tables[key])
        (0, context_1.fail)(`relation "${ref.name}" already exists`);
    if (existing && !node.replace)
        (0, context_1.fail)(`relation "${ref.name}" already exists`);
    const deps = viewDeps(ctx, node.query);
    const view = { id: existing?.id ?? (0, model_1.newId)(ctx.model, "v"), schema, name: ref.name, sql: ctx.text, deps };
    ctx.model.views[key] = view;
    return [{ kind: "view.create", stmt: ctx.stmt, view: structuredClone(view), replaced: existing ? structuredClone(existing) : undefined }];
};
exports.viewStmt = viewStmt;
const createEnum = (node, ctx) => {
    const ref = (0, context_1.qualifiedFromList)(node.typeName);
    const schema = (0, context_1.creationSchema)(ctx, ref.schema);
    const key = (0, model_1.qn)(schema, ref.name);
    if (ctx.model.enums[key] || ctx.model.tables[key])
        (0, context_1.fail)(`type "${ref.name}" already exists`);
    const e = { id: (0, model_1.newId)(ctx.model, "e"), schema, name: ref.name, values: (0, ast_1.nameParts)(node.vals) };
    ctx.model.enums[key] = e;
    return [{ kind: "enum.create", stmt: ctx.stmt, enum: structuredClone(e) }];
};
exports.createEnum = createEnum;
const alterEnum = (node, ctx) => {
    if (node.oldVal)
        (0, context_1.unsupported)("renaming enum values is not modelled");
    const key = (0, context_1.lookupEnum)(ctx, (0, context_1.qualifiedFromList)(node.typeName));
    const e = key ? ctx.model.enums[key] : undefined;
    if (!e)
        (0, context_1.fail)(`type "${(0, context_1.qualifiedFromList)(node.typeName).name}" does not exist`);
    if (e.values.includes(node.newVal)) {
        if (node.skipIfNewValExists)
            return [{ kind: "noop", stmt: ctx.stmt, note: `enum label ${node.newVal} already exists` }];
        (0, context_1.fail)(`enum label "${node.newVal}" already exists`);
    }
    e.values.push(node.newVal);
    return [{ kind: "enum.addValue", stmt: ctx.stmt, enum: structuredClone(e), value: node.newVal }];
};
exports.alterEnum = alterEnum;
function ownedBy(opts) {
    for (const o of opts ?? []) {
        const d = (0, ast_1.nodeBody)(o);
        if (d.defname === "owned_by") {
            const parts = (0, ast_1.nameParts)(d.arg);
            if (parts.length === 1 && parts[0] === "none")
                return "none";
            const col = parts.pop();
            const q = (0, ast_1.partsToQualified)(parts);
            return { table: q.schema ? (0, model_1.qn)(q.schema, q.name) : q.name, column: col };
        }
    }
    return undefined;
}
const createSeq = (node, ctx) => {
    const ref = (0, ast_1.rangeVar)(node.sequence);
    const schema = (0, context_1.creationSchema)(ctx, ref.schema);
    const key = (0, model_1.qn)(schema, ref.name);
    if (ctx.model.sequences[key] || ctx.model.tables[key]) {
        if (node.if_not_exists)
            return [{ kind: "noop", stmt: ctx.stmt, note: `sequence ${ref.name} already exists` }];
        (0, context_1.fail)(`relation "${ref.name}" already exists`);
    }
    const ob = ownedBy(node.options);
    let owner;
    if (ob && ob !== "none") {
        const tk = (0, context_1.lookupTable)(ctx, (0, ast_1.partsToQualified)(ob.table.split(".")));
        if (!tk)
            (0, context_1.fail)(`relation "${ob.table}" does not exist`);
        owner = { table: tk, column: ob.column };
    }
    const seq = { id: (0, model_1.newId)(ctx.model, "q"), schema, name: ref.name, ownedBy: owner };
    ctx.model.sequences[key] = seq;
    return [{ kind: "sequence.create", stmt: ctx.stmt, sequence: structuredClone(seq) }];
};
exports.createSeq = createSeq;
const alterSeq = (node, ctx) => {
    const ref = (0, ast_1.rangeVar)(node.sequence);
    const key = ref.schema ? (0, model_1.qn)(ref.schema, ref.name) : ctx.state.searchPath.map((s) => (0, model_1.qn)(s, ref.name)).find((k) => ctx.model.sequences[k]);
    const seq = key ? ctx.model.sequences[key] : undefined;
    if (!seq) {
        if (node.missing_ok)
            return [{ kind: "noop", stmt: ctx.stmt, note: `sequence ${ref.name} does not exist (IF EXISTS)` }];
        (0, context_1.fail)(`relation "${ref.name}" does not exist`);
    }
    const ob = ownedBy(node.options);
    if (ob === "none")
        delete seq.ownedBy;
    else if (ob) {
        const tk = (0, context_1.lookupTable)(ctx, (0, ast_1.partsToQualified)(ob.table.split(".")));
        if (!tk)
            (0, context_1.fail)(`relation "${ob.table}" does not exist`);
        seq.ownedBy = { table: tk, column: ob.column };
    }
    return [{ kind: "noop", stmt: ctx.stmt, note: "sequence options other than OWNED BY are not modelled" }];
};
exports.alterSeq = alterSeq;
const createSchema = (node, ctx) => {
    if ((node.schemaElts ?? []).length)
        (0, context_1.unsupported)("CREATE SCHEMA with embedded objects is not modelled");
    const name = node.schemaname;
    if (ctx.model.schemas.includes(name)) {
        if (node.if_not_exists)
            return [{ kind: "noop", stmt: ctx.stmt, note: `schema ${name} already exists` }];
        (0, context_1.fail)(`schema "${name}" already exists`);
    }
    ctx.model.schemas.push(name);
    return [{ kind: "schema.create", stmt: ctx.stmt, schema: name }];
};
exports.createSchema = createSchema;
const truncate = (node, ctx) => {
    const targets = (node.relations ?? []).map((r) => (0, context_1.requireTable)(ctx, (0, ast_1.nodeBody)(r)));
    const cascade = node.behavior === "DROP_CASCADE";
    const ids = new Set(targets.map((t) => t.id));
    for (const t of targets) {
        const outsiders = (0, queries_1.fksReferencing)(ctx.model, (0, context_1.tableKey)(t)).filter((f) => !ids.has(f.table.id));
        if (outsiders.length && !cascade)
            (0, context_1.fail)(`cannot truncate a table referenced in a foreign key constraint (${outsiders[0]?.table.name}.${outsiders[0]?.constraint.name})`);
    }
    return targets.map((t) => ({ kind: "table.truncate", stmt: ctx.stmt, table: (0, context_1.tableKey)(t), tableId: t.id, cascade }));
};
exports.truncate = truncate;
const dml = (op) => (node, ctx) => {
    const t = (0, context_1.requireTable)(ctx, node.relation);
    return [{ kind: "dml", stmt: ctx.stmt, op, table: (0, context_1.tableKey)(t), hasWhere: op === "insert" ? true : Boolean(node.whereClause) }];
};
exports.dml = dml;
const transaction = (node, ctx) => {
    const k = node.kind;
    const action = k === "TRANS_STMT_BEGIN" || k === "TRANS_STMT_START" ? "begin" : k === "TRANS_STMT_COMMIT" ? "commit" : k === "TRANS_STMT_ROLLBACK" ? "rollback" : "other";
    return [{ kind: "transaction", stmt: ctx.stmt, action }];
};
exports.transaction = transaction;
const variableSet = (node, ctx) => {
    const name = node.name;
    const args = (node.args ?? []).map((a) => (a?.A_Const?.sval?.sval ?? (0, ast_1.renderExpr)(a)));
    if (name === "search_path" && node.kind === "VAR_SET_VALUE") {
        ctx.state.searchPath = args.length ? args : ["public"];
        for (const s of ctx.state.searchPath)
            if (!ctx.model.schemas.includes(s) && s !== "pg_catalog")
                ctx.model.schemas.includes(s);
    }
    return [{ kind: "session", stmt: ctx.stmt, name, value: args.join(", ") || undefined }];
};
exports.variableSet = variableSet;
const noop = (note) => (_node, ctx) => [{ kind: "noop", stmt: ctx.stmt, note }];
exports.noop = noop;
function dropView(ctx, ref, cascade, ifExists) {
    const key = ref.schema ? (0, model_1.qn)(ref.schema, ref.name) : ctx.state.searchPath.map((s) => (0, model_1.qn)(s, ref.name)).find((k) => ctx.model.views[k]);
    const v = key ? ctx.model.views[key] : undefined;
    if (!key || !v) {
        if (ifExists)
            return [{ kind: "noop", stmt: ctx.stmt, note: `view ${ref.name} does not exist (IF EXISTS)` }];
        (0, context_1.fail)(`view "${ref.name}" does not exist`);
    }
    const dependents = (0, queries_1.viewsUsing)(ctx.model, key).filter((x) => x.id !== v.id);
    if (dependents.length && !cascade)
        (0, context_1.fail)(`cannot drop view ${v.name} because other objects depend on it: view ${dependents[0]?.name}`);
    for (const d of dependents)
        delete ctx.model.views[(0, model_1.qn)(d.schema, d.name)];
    delete ctx.model.views[key];
    return [{ kind: "view.drop", stmt: ctx.stmt, view: structuredClone(v) }];
}
const dropStmt = (node, ctx) => {
    const cascade = node.behavior === "DROP_CASCADE";
    const ifExists = Boolean(node.missing_ok);
    const refs = (node.objects ?? []).map((o) => (0, context_1.qualifiedFromList)(o));
    const type = node.removeType;
    switch (type) {
        case "OBJECT_TABLE":
            return (0, table_1.dropTables)(refs.map(() => ""), cascade, ifExists, ctx, refs);
        case "OBJECT_INDEX": {
            const effects = [];
            for (const ref of refs) {
                const i = (0, context_1.lookupIndex)(ctx, ref);
                if (!i) {
                    const owner = Object.values(ctx.model.tables).find((t) => t.constraints.some((c) => c.name === ref.name && (c.kind === "p" || c.kind === "u")));
                    if (owner)
                        (0, context_1.fail)(`cannot drop index ${ref.name} because constraint ${ref.name} on table ${owner.name} requires it`);
                    if (ifExists) {
                        effects.push({ kind: "noop", stmt: ctx.stmt, note: `index ${ref.name} does not exist (IF EXISTS)` });
                        continue;
                    }
                    (0, context_1.fail)(`index "${ref.name}" does not exist`);
                }
                delete ctx.model.indexes[(0, model_1.qn)(i.schema, i.name)];
                effects.push({ kind: "index.drop", stmt: ctx.stmt, index: structuredClone(i), concurrently: Boolean(node.concurrent), tableId: ctx.model.tables[i.table]?.id ?? "" });
            }
            return effects;
        }
        case "OBJECT_VIEW":
            return refs.flatMap((r) => dropView(ctx, r, cascade, ifExists));
        case "OBJECT_TYPE": {
            const effects = [];
            for (const ref of refs) {
                const key = (0, context_1.lookupEnum)(ctx, ref);
                const e = key ? ctx.model.enums[key] : undefined;
                if (!key || !e) {
                    if (ifExists)
                        continue;
                    (0, context_1.fail)(`type "${ref.name}" does not exist`);
                }
                const users = (0, queries_1.columnsOfType)(ctx.model, key);
                if (users.length && !cascade)
                    (0, context_1.fail)(`cannot drop type ${e.name} because other objects depend on it: column ${users[0]?.column} of table ${users[0]?.table.name}`);
                for (const u of users)
                    u.table.columns = u.table.columns.filter((c) => c.name !== u.column);
                delete ctx.model.enums[key];
                effects.push({ kind: "enum.drop", stmt: ctx.stmt, enum: structuredClone(e) });
            }
            return effects;
        }
        case "OBJECT_SEQUENCE": {
            const effects = [];
            for (const ref of refs) {
                const key = ref.schema ? (0, model_1.qn)(ref.schema, ref.name) : ctx.state.searchPath.map((s) => (0, model_1.qn)(s, ref.name)).find((k) => ctx.model.sequences[k]);
                const s = key ? ctx.model.sequences[key] : undefined;
                if (!key || !s) {
                    if (ifExists)
                        continue;
                    (0, context_1.fail)(`sequence "${ref.name}" does not exist`);
                }
                const users = (0, queries_1.columnsUsingSequence)(ctx.model, key);
                if (users.length && !cascade)
                    (0, context_1.fail)(`cannot drop sequence ${s.name} because other objects depend on it: default value for column ${users[0]?.column} of table ${users[0]?.table.name}`);
                const cascaded = [];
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
            return (0, context_1.unsupported)(`DROP ${type.replace("OBJECT_", "")} is not modelled`);
    }
};
exports.dropStmt = dropStmt;
