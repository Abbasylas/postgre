"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseRenderedType = exports.columnsOfType = exports.alterTable = exports.renameStmt = exports.createTable = void 0;
exports.dropTables = dropTables;
const ast_1 = require("../../../lib/sql/ast");
Object.defineProperty(exports, "parseRenderedType", { enumerable: true, get: function () { return ast_1.parseRenderedType; } });
const model_1 = require("../../schema/model");
const queries_1 = require("../../schema/queries");
Object.defineProperty(exports, "columnsOfType", { enumerable: true, get: function () { return queries_1.columnsOfType; } });
const context_1 = require("./context");
const FK_ACTIONS = { a: "NO ACTION", r: "RESTRICT", c: "CASCADE", n: "SET NULL", d: "SET DEFAULT" };
function buildColumn(ctx, t, def) {
    const names = (0, ast_1.nameParts)(def.typeName?.names);
    const serial = names.length === 1 && (0, ast_1.isSerialName)(names[0] ?? "");
    const tr = (0, ast_1.typeFromAst)(def.typeName);
    tr.base = (0, context_1.qualifyUserType)(ctx, tr.base);
    const column = { id: (0, model_1.newId)(ctx.model, "c"), name: def.colname, type: (0, ast_1.renderType)(tr), nullable: true };
    const constraints = [];
    let serialSeq;
    if (serial) {
        serialSeq = `${t.name}_${column.name}_seq`;
        column.nullable = false;
        column.default = `nextval('${serialSeq}'::regclass)`;
    }
    if (def.is_from_type || def.storage_name)
        (0, context_1.unsupported)("typed-table or storage options on a column are not modelled");
    for (const wrapped of def.constraints ?? []) {
        const c = (0, ast_1.nodeBody)(wrapped);
        switch (c.contype) {
            case "CONSTR_NOTNULL":
                column.nullable = false;
                break;
            case "CONSTR_NULL":
                column.nullable = true;
                break;
            case "CONSTR_DEFAULT":
                column.default = (0, ast_1.renderExpr)(c.raw_expr);
                column.defaultVolatile = (0, ast_1.isVolatileExpr)(c.raw_expr);
                break;
            case "CONSTR_IDENTITY":
                column.identity = c.generated_when === "a" ? "always" : "by default";
                column.nullable = false;
                break;
            case "CONSTR_GENERATED":
                column.generated = (0, ast_1.renderExpr)(c.raw_expr);
                break;
            case "CONSTR_PRIMARY":
            case "CONSTR_UNIQUE":
            case "CONSTR_CHECK":
            case "CONSTR_FOREIGN":
                constraints.push({ ...c, __column: column.name });
                break;
            case "CONSTR_ATTR_DEFERRABLE":
            case "CONSTR_ATTR_NOT_DEFERRABLE":
            case "CONSTR_ATTR_DEFERRED":
            case "CONSTR_ATTR_IMMEDIATE":
                break;
            default:
                (0, context_1.unsupported)(`column constraint ${c.contype} is not modelled`);
        }
    }
    return { column, constraints, serialSeq };
}
/** Builds a Constraint from a parser Constraint node and attaches it to the table. */
function addConstraint(ctx, t, c, cascadedFrom) {
    void cascadedFrom;
    const used = new Set(t.constraints.map((x) => x.name));
    const explicitCols = c.__column ? [c.__column] : [];
    const notValid = Boolean(c.skip_validation);
    let constraint;
    switch (c.contype) {
        case "CONSTR_PRIMARY":
        case "CONSTR_UNIQUE": {
            if (c.indexname)
                (0, context_1.unsupported)("ADD CONSTRAINT ... USING INDEX is not modelled");
            if (c.access_method && c.access_method !== "btree")
                (0, context_1.unsupported)("non-btree constraint index is not modelled");
            const cols = explicitCols.length ? explicitCols : (0, ast_1.nameParts)(c.keys);
            (0, context_1.assertColumns)(t, cols);
            const kind = c.contype === "CONSTR_PRIMARY" ? "p" : "u";
            if (kind === "p" && (0, model_1.primaryKey)(t))
                (0, context_1.fail)(`multiple primary keys for table "${t.name}" are not allowed`);
            const name = c.conname || (0, context_1.defaultConstraintName)(t, kind, cols, used);
            if (used.has(name))
                (0, context_1.fail)(`constraint "${name}" for relation "${t.name}" already exists`);
            constraint = { id: (0, model_1.newId)(ctx.model, "k"), name, kind, columns: cols, notValid: false };
            if (kind === "p")
                for (const col of cols)
                    (0, model_1.findColumn)(t, col).nullable = false;
            break;
        }
        case "CONSTR_CHECK": {
            const refs = [...new Set((0, ast_1.columnRefs)(c.raw_expr).map((p) => p[p.length - 1] ?? ""))];
            const cols = refs.filter((r) => (0, model_1.findColumn)(t, r));
            const name = c.conname || (0, context_1.defaultConstraintName)(t, "c", explicitCols.length ? explicitCols : cols, used);
            if (used.has(name))
                (0, context_1.fail)(`constraint "${name}" for relation "${t.name}" already exists`);
            constraint = { id: (0, model_1.newId)(ctx.model, "k"), name, kind: "c", columns: cols, expr: (0, ast_1.renderExpr)(c.raw_expr), exprColumns: cols, notValid };
            break;
        }
        case "CONSTR_FOREIGN": {
            const cols = explicitCols.length ? explicitCols : (0, ast_1.nameParts)(c.fk_attrs);
            (0, context_1.assertColumns)(t, cols);
            const ref = (0, ast_1.rangeVar)(c.pktable);
            const refKey = (0, context_1.lookupTable)(ctx, ref) ?? (ref.name === t.name && (!ref.schema || ref.schema === t.schema) ? (0, context_1.tableKey)(t) : undefined);
            const refTable = refKey ? (refKey === (0, context_1.tableKey)(t) ? t : ctx.model.tables[refKey]) : undefined;
            if (!refKey || !refTable)
                (0, context_1.fail)(`relation "${ref.name}" does not exist`);
            const refCols = (0, ast_1.nameParts)(c.pk_attrs).length ? (0, ast_1.nameParts)(c.pk_attrs) : ((0, model_1.primaryKey)(refTable)?.columns ?? []);
            if (!refCols.length)
                (0, context_1.fail)(`there is no primary key for referenced table "${refTable.name}"`);
            (0, context_1.assertColumns)(refTable, refCols);
            if (refCols.length !== cols.length)
                (0, context_1.fail)("number of referencing and referenced columns for foreign key disagree");
            if (!(0, context_1.hasUniqueFor)(ctx.model, refTable, refCols))
                (0, context_1.fail)(`there is no unique constraint matching given keys for referenced table "${refTable.name}"`);
            const name = c.conname || (0, context_1.defaultConstraintName)(t, "f", cols, used);
            if (used.has(name))
                (0, context_1.fail)(`constraint "${name}" for relation "${t.name}" already exists`);
            constraint = {
                id: (0, model_1.newId)(ctx.model, "k"),
                name,
                kind: "f",
                columns: cols,
                refTable: refKey,
                refColumns: refCols,
                onDelete: FK_ACTIONS[c.fk_del_action ?? "a"] ?? "NO ACTION",
                onUpdate: FK_ACTIONS[c.fk_upd_action ?? "a"] ?? "NO ACTION",
                notValid,
            };
            break;
        }
        default:
            return (0, context_1.unsupported)(`table constraint ${c.contype} is not modelled`);
    }
    t.constraints.push(constraint);
    return { constraint, usesExistingIndex: false };
}
function createSequence(ctx, schema, name, owner) {
    const seq = { id: (0, model_1.newId)(ctx.model, "q"), schema, name, ownedBy: owner };
    ctx.model.sequences[(0, model_1.qn)(schema, name)] = seq;
    return { kind: "sequence.create", stmt: ctx.stmt, sequence: structuredClone(seq) };
}
const createTable = (node, ctx) => {
    const body = node;
    if (body.partbound || body.partspec || (body.inhRelations ?? []).length)
        (0, context_1.unsupported)("partitioned or inherited tables are not modelled");
    if (body.ofTypename)
        (0, context_1.unsupported)("typed tables (CREATE TABLE ... OF type) are not modelled");
    const ref = (0, ast_1.rangeVar)(body.relation);
    const schema = (0, context_1.creationSchema)(ctx, ref.schema);
    const key = (0, model_1.qn)(schema, ref.name);
    const exists = Boolean(ctx.model.tables[key]);
    if (exists) {
        if (body.if_not_exists)
            return [{ kind: "noop", stmt: ctx.stmt, note: `table ${key} already exists (IF NOT EXISTS)` }];
        (0, context_1.fail)(`relation "${ref.name}" already exists`);
    }
    const table = { id: (0, model_1.newId)(ctx.model, "t"), schema, name: ref.name, columns: [], constraints: [] };
    const effects = [];
    const inline = [];
    const tableLevel = [];
    const seqs = [];
    for (const elt of body.tableElts ?? []) {
        const k = (0, ast_1.nodeKind)(elt);
        if (k === "ColumnDef") {
            const b = buildColumn(ctx, table, elt.ColumnDef);
            if (table.columns.some((c) => c.name === b.column.name))
                (0, context_1.fail)(`column "${b.column.name}" specified more than once`);
            table.columns.push(b.column);
            inline.push(...b.constraints);
            if (b.serialSeq)
                seqs.push({ name: b.serialSeq, column: b.column.name });
        }
        else if (k === "Constraint")
            tableLevel.push(elt.Constraint);
        else
            (0, context_1.unsupported)(`${k} in CREATE TABLE (LIKE / inheritance) is not modelled`);
    }
    ctx.model.tables[key] = table;
    // Primary key first so FKs declared in the same statement can reference it.
    const order = [...inline, ...tableLevel].sort((a, b) => Number(b.contype === "CONSTR_PRIMARY") - Number(a.contype === "CONSTR_PRIMARY"));
    for (const c of order)
        addConstraint(ctx, table, c);
    for (const s of seqs)
        effects.push(createSequence(ctx, schema, s.name, { table: key, column: s.column }));
    effects.unshift({ kind: "table.create", stmt: ctx.stmt, table: key, tableId: table.id, snapshot: structuredClone(table) });
    return effects;
};
exports.createTable = createTable;
/** Collects objects PostgreSQL removes with a table-level object: its indexes, owned sequences, dependent FKs and views. */
function dropTableCascade(ctx, t, cascade) {
    const key = (0, context_1.tableKey)(t);
    const out = [];
    for (const i of (0, queries_1.indexesOn)(ctx.model, key)) {
        delete ctx.model.indexes[(0, model_1.qn)(i.schema, i.name)];
        out.push({ kind: "index", name: i.name, reason: "automatic" });
    }
    for (const s of Object.values(ctx.model.sequences)) {
        if (s.ownedBy?.table === key) {
            delete ctx.model.sequences[(0, model_1.qn)(s.schema, s.name)];
            out.push({ kind: "sequence", name: s.name, reason: "automatic" });
        }
    }
    const dependentFks = (0, queries_1.fksReferencing)(ctx.model, key).filter((f) => f.table.id !== t.id);
    const dependentViews = (0, queries_1.viewsUsing)(ctx.model, key);
    if (!cascade && (dependentFks.length || dependentViews.length)) {
        const what = [...dependentFks.map((f) => `constraint ${f.constraint.name} on table ${f.table.name}`), ...dependentViews.map((v) => `view ${v.name}`)];
        const err = new context_1.StatementError(`cannot drop table ${t.name} because other objects depend on it: ${what.join(", ")}`);
        err.attemptedDrops = [key];
        throw err;
    }
    for (const f of dependentFks) {
        f.table.constraints = f.table.constraints.filter((c) => c.id !== f.constraint.id);
        out.push({ kind: "constraint", name: `${f.table.name}.${f.constraint.name}`, reason: "cascade" });
    }
    for (const v of dependentViews) {
        delete ctx.model.views[(0, model_1.qn)(v.schema, v.name)];
        out.push({ kind: "view", name: v.name, reason: "cascade" });
    }
    return out;
}
function dropTables(keys, cascade, ifExists, ctx, names) {
    const effects = [];
    keys.forEach((_, i) => {
        const ref = names[i];
        const key = (0, context_1.lookupTable)(ctx, ref);
        const t = key ? ctx.model.tables[key] : undefined;
        if (!key || !t) {
            if (ifExists) {
                effects.push({ kind: "noop", stmt: ctx.stmt, note: `table ${ref.name} does not exist (IF EXISTS)` });
                return;
            }
            (0, context_1.fail)(`table "${ref.name}" does not exist`);
        }
        const snapshot = structuredClone(t);
        const cascaded = dropTableCascade(ctx, t, cascade);
        delete ctx.model.tables[key];
        effects.push({ kind: "table.drop", stmt: ctx.stmt, table: key, tableId: t.id, snapshot, cascade, cascaded, ifExists });
    });
    return effects;
}
function renameColumnRefs(ctx, t, from, to) {
    const key = (0, context_1.tableKey)(t);
    for (const c of t.constraints) {
        c.columns = c.columns.map((x) => (x === from ? to : x));
        if (c.exprColumns)
            c.exprColumns = c.exprColumns.map((x) => (x === from ? to : x));
        if (c.expr)
            c.expr = c.expr.replace(new RegExp(`\\b${from}\\b`, "g"), to);
    }
    for (const i of (0, queries_1.indexesOn)(ctx.model, key)) {
        i.columns = i.columns.map((x) => (x === from ? to : x.replace(new RegExp(`\\b${from}\\b`, "g"), to)));
        i.plainColumns = i.plainColumns.map((x) => (x === from ? to : x));
        if (i.where)
            i.where = i.where.replace(new RegExp(`\\b${from}\\b`, "g"), to);
    }
    for (const f of (0, queries_1.fksReferencing)(ctx.model, key, from))
        f.constraint.refColumns = (f.constraint.refColumns ?? []).map((x) => (x === from ? to : x));
    // PostgreSQL tracks view columns by attribute number, so a column rename flows into dependent views.
    for (const v of (0, queries_1.viewsUsing)(ctx.model, key, from))
        for (const d of v.deps)
            if (d.table === key && d.column === from)
                d.column = to;
}
const renameStmt = (node, ctx) => {
    const type = node.renameType;
    switch (type) {
        case "OBJECT_TABLE": {
            const t = (0, context_1.requireTable)(ctx, node.relation);
            const from = (0, context_1.tableKey)(t);
            const to = (0, model_1.qn)(t.schema, node.newname);
            if (ctx.model.tables[to] || ctx.model.views[to])
                (0, context_1.fail)(`relation "${node.newname}" already exists`);
            delete ctx.model.tables[from];
            const oldName = t.name;
            t.name = node.newname;
            ctx.model.tables[to] = t;
            for (const other of Object.values(ctx.model.tables))
                for (const c of other.constraints)
                    if (c.refTable === from)
                        c.refTable = to;
            for (const i of Object.values(ctx.model.indexes))
                if (i.table === from)
                    i.table = to;
            for (const v of Object.values(ctx.model.views))
                for (const d of v.deps)
                    if (d.table === from)
                        d.table = to;
            for (const s of Object.values(ctx.model.sequences))
                if (s.ownedBy?.table === from)
                    s.ownedBy.table = to;
            return [{ kind: "table.rename", stmt: ctx.stmt, table: to, tableId: t.id, from: oldName, to: node.newname }];
        }
        case "OBJECT_COLUMN": {
            if (node.relationType && node.relationType !== "OBJECT_TABLE")
                (0, context_1.unsupported)("renaming columns of views or other relations is not modelled");
            const t = (0, context_1.requireTable)(ctx, node.relation);
            const col = (0, model_1.findColumn)(t, node.subname);
            if (!col)
                (0, context_1.fail)(`column "${node.subname}" does not exist`);
            if ((0, model_1.findColumn)(t, node.newname))
                (0, context_1.fail)(`column "${node.newname}" of relation "${t.name}" already exists`);
            col.name = node.newname;
            renameColumnRefs(ctx, t, node.subname, node.newname);
            return [{ kind: "column.rename", stmt: ctx.stmt, table: (0, context_1.tableKey)(t), tableId: t.id, columnId: col.id, from: node.subname, to: node.newname }];
        }
        case "OBJECT_TABCONSTRAINT": {
            const t = (0, context_1.requireTable)(ctx, node.relation);
            const c = (0, model_1.findConstraint)(t, node.subname);
            if (!c)
                (0, context_1.fail)(`constraint "${node.subname}" for table "${t.name}" does not exist`);
            if ((0, model_1.findConstraint)(t, node.newname))
                (0, context_1.fail)(`constraint "${node.newname}" for relation "${t.name}" already exists`);
            c.name = node.newname;
            return [{ kind: "constraint.rename", stmt: ctx.stmt, table: (0, context_1.tableKey)(t), tableId: t.id, from: node.subname, to: node.newname }];
        }
        default:
            return (0, context_1.unsupported)(`RENAME of ${type} is not modelled`);
    }
};
exports.renameStmt = renameStmt;
function dropColumnCascade(ctx, t, col, cascade) {
    const key = (0, context_1.tableKey)(t);
    const out = [];
    const foreignFks = (0, queries_1.fksReferencing)(ctx.model, key, col.name).filter((f) => f.table.id !== t.id);
    const views = (0, queries_1.viewsUsing)(ctx.model, key, col.name);
    if (!cascade && (foreignFks.length || views.length)) {
        const what = [...foreignFks.map((f) => `constraint ${f.constraint.name} on table ${f.table.name}`), ...views.map((v) => `view ${v.name}`)];
        (0, context_1.fail)(`cannot drop column ${col.name} of table ${t.name} because other objects depend on it: ${what.join(", ")}`);
    }
    for (const f of foreignFks) {
        f.table.constraints = f.table.constraints.filter((c) => c.id !== f.constraint.id);
        out.push({ kind: "constraint", name: `${f.table.name}.${f.constraint.name}`, reason: "cascade" });
    }
    for (const v of views) {
        delete ctx.model.views[(0, model_1.qn)(v.schema, v.name)];
        out.push({ kind: "view", name: v.name, reason: "cascade" });
    }
    // Indexes and constraints on this table that involve the column are dropped automatically.
    for (const i of (0, queries_1.indexesOn)(ctx.model, key, col.name)) {
        delete ctx.model.indexes[(0, model_1.qn)(i.schema, i.name)];
        out.push({ kind: "index", name: i.name, reason: "automatic" });
    }
    const own = t.constraints.filter((c) => c.columns.includes(col.name) || (c.exprColumns ?? []).includes(col.name));
    t.constraints = t.constraints.filter((c) => !own.includes(c));
    for (const c of own)
        out.push({ kind: "constraint", name: c.name, reason: "automatic" });
    // Constraints elsewhere that referenced this column through a self-referencing FK are covered by `own`.
    for (const s of Object.values(ctx.model.sequences)) {
        if (s.ownedBy?.table === key && s.ownedBy.column === col.name) {
            delete ctx.model.sequences[(0, model_1.qn)(s.schema, s.name)];
            out.push({ kind: "sequence", name: s.name, reason: "automatic" });
        }
    }
    return out;
}
const alterTable = (node, ctx) => {
    const ref = (0, ast_1.rangeVar)(node.relation);
    const tk = (0, context_1.lookupTable)(ctx, ref);
    if (!tk) {
        if (node.missing_ok)
            return [{ kind: "noop", stmt: ctx.stmt, note: `table ${ref.name} does not exist (IF EXISTS)` }];
        (0, context_1.fail)(`relation "${ref.name}" does not exist`);
    }
    if (node.objtype && node.objtype !== "OBJECT_TABLE")
        (0, context_1.unsupported)(`ALTER ${String(node.objtype).replace("OBJECT_", "")} is not modelled`);
    const t = ctx.model.tables[tk];
    const effects = [];
    const base = { stmt: ctx.stmt, table: tk, tableId: t.id };
    for (const wrapped of node.cmds ?? []) {
        const cmd = (0, ast_1.nodeBody)(wrapped);
        switch (cmd.subtype) {
            case "AT_AddColumn": {
                const def = cmd.def.ColumnDef;
                if ((0, model_1.findColumn)(t, def.colname)) {
                    if (cmd.missing_ok) {
                        effects.push({ kind: "noop", stmt: ctx.stmt, note: `column ${def.colname} already exists (IF NOT EXISTS)` });
                        break;
                    }
                    (0, context_1.fail)(`column "${def.colname}" of relation "${t.name}" already exists`);
                }
                const b = buildColumn(ctx, t, def);
                t.columns.push(b.column);
                effects.push({ ...base, kind: "column.add", column: structuredClone(b.column), ifNotExists: Boolean(cmd.missing_ok) });
                for (const c of b.constraints) {
                    const made = addConstraint(ctx, t, c);
                    effects.push({ ...base, kind: "constraint.add", constraint: structuredClone(made.constraint), usesExistingIndex: false });
                }
                if (b.serialSeq)
                    effects.push(createSequence(ctx, t.schema, b.serialSeq, { table: tk, column: b.column.name }));
                break;
            }
            case "AT_DropColumn": {
                const col = (0, model_1.findColumn)(t, cmd.name);
                if (!col) {
                    if (cmd.missing_ok) {
                        effects.push({ kind: "noop", stmt: ctx.stmt, note: `column ${cmd.name} does not exist (IF EXISTS)` });
                        break;
                    }
                    (0, context_1.fail)(`column "${cmd.name}" of relation "${t.name}" does not exist`);
                }
                const cascade = cmd.behavior === "DROP_CASCADE";
                const cascaded = dropColumnCascade(ctx, t, col, cascade);
                t.columns = t.columns.filter((c) => c.id !== col.id);
                effects.push({ ...base, kind: "column.drop", column: structuredClone(col), cascade, cascaded });
                break;
            }
            case "AT_AlterColumnType": {
                const col = (0, model_1.findColumn)(t, cmd.name);
                if (!col)
                    (0, context_1.fail)(`column "${cmd.name}" of relation "${t.name}" does not exist`);
                const views = (0, queries_1.viewsUsing)(ctx.model, tk, col.name);
                if (views.length)
                    (0, context_1.fail)(`cannot alter type of a column used by a view or rule (view ${views[0]?.name})`);
                const tr = (0, ast_1.typeFromAst)(cmd.def.ColumnDef.typeName);
                tr.base = (0, context_1.qualifyUserType)(ctx, tr.base);
                const to = (0, ast_1.renderType)(tr);
                const using = cmd.def.ColumnDef.raw_default ? (0, ast_1.renderExpr)(cmd.def.ColumnDef.raw_default) : undefined;
                const from = col.type;
                col.type = to;
                // The old default may no longer be valid for the new type; PostgreSQL re-checks it, we keep it and let rules flag the risk.
                effects.push({ ...base, kind: "column.type", columnId: col.id, column: col.name, from, to, using });
                break;
            }
            case "AT_SetNotNull":
            case "AT_DropNotNull": {
                const col = (0, model_1.findColumn)(t, cmd.name);
                if (!col)
                    (0, context_1.fail)(`column "${cmd.name}" of relation "${t.name}" does not exist`);
                const value = cmd.subtype === "AT_SetNotNull";
                if (!value && (0, model_1.primaryKey)(t)?.columns.includes(col.name))
                    (0, context_1.fail)(`column "${col.name}" is in a primary key`);
                const hadValidNotNullCheck = t.constraints.some((c) => c.kind === "c" && !c.notValid && c.expr === `${col.name} IS NOT NULL`);
                col.nullable = !value;
                effects.push({ ...base, kind: "column.notnull", columnId: col.id, column: col.name, value, hadValidNotNullCheck });
                break;
            }
            case "AT_ColumnDefault": {
                const col = (0, model_1.findColumn)(t, cmd.name);
                if (!col)
                    (0, context_1.fail)(`column "${cmd.name}" of relation "${t.name}" does not exist`);
                const from = col.default;
                const to = cmd.def ? (0, ast_1.renderExpr)(cmd.def) : undefined;
                const volatile = cmd.def ? (0, ast_1.isVolatileExpr)(cmd.def) : false;
                if (to === undefined) {
                    delete col.default;
                    delete col.defaultVolatile;
                }
                else {
                    col.default = to;
                    col.defaultVolatile = volatile;
                }
                effects.push({ ...base, kind: "column.default", columnId: col.id, column: col.name, from, to, volatile });
                break;
            }
            case "AT_AddConstraint": {
                const made = addConstraint(ctx, t, cmd.def.Constraint);
                effects.push({ ...base, kind: "constraint.add", constraint: structuredClone(made.constraint), usesExistingIndex: made.usesExistingIndex });
                break;
            }
            case "AT_DropConstraint": {
                const c = (0, model_1.findConstraint)(t, cmd.name);
                if (!c) {
                    if (cmd.missing_ok) {
                        effects.push({ kind: "noop", stmt: ctx.stmt, note: `constraint ${cmd.name} does not exist (IF EXISTS)` });
                        break;
                    }
                    (0, context_1.fail)(`constraint "${cmd.name}" of relation "${t.name}" does not exist`);
                }
                const cascaded = [];
                if (c.kind === "p" || c.kind === "u") {
                    const dependents = (0, queries_1.fksReferencing)(ctx.model, tk).filter((f) => f.constraint.refColumns?.slice().sort().join(",") === [...c.columns].sort().join(",") && f.constraint.id !== c.id);
                    if (dependents.length && cmd.behavior !== "DROP_CASCADE")
                        (0, context_1.fail)(`cannot drop constraint ${c.name} on table ${t.name} because other objects depend on it`);
                    for (const d of dependents) {
                        d.table.constraints = d.table.constraints.filter((x) => x.id !== d.constraint.id);
                        cascaded.push({ kind: "constraint", name: `${d.table.name}.${d.constraint.name}`, reason: "cascade" });
                    }
                }
                t.constraints = t.constraints.filter((x) => x.id !== c.id);
                effects.push({ ...base, kind: "constraint.drop", constraint: structuredClone(c), cascaded });
                break;
            }
            case "AT_ValidateConstraint": {
                const c = (0, model_1.findConstraint)(t, cmd.name);
                if (!c)
                    (0, context_1.fail)(`constraint "${cmd.name}" of relation "${t.name}" does not exist`);
                c.notValid = false;
                effects.push({ ...base, kind: "constraint.validate", constraint: structuredClone(c) });
                break;
            }
            case "AT_ChangeOwner":
                effects.push({ kind: "noop", stmt: ctx.stmt, note: "ownership change: owners and privileges are not modelled" });
                break;
            default:
                (0, context_1.unsupported)(`ALTER TABLE subcommand ${cmd.subtype} is not modelled`);
        }
    }
    return effects;
};
exports.alterTable = alterTable;
