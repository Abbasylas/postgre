"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.StatementError = exports.UnsupportedError = void 0;
exports.fail = fail;
exports.unsupported = unsupported;
exports.creationSchema = creationSchema;
exports.lookupTable = lookupTable;
exports.requireTable = requireTable;
exports.tableKey = tableKey;
exports.lookupIndex = lookupIndex;
exports.qualifiedFromList = qualifiedFromList;
exports.lookupEnum = lookupEnum;
exports.qualifyUserType = qualifyUserType;
exports.hasUniqueFor = hasUniqueFor;
exports.defaultConstraintName = defaultConstraintName;
exports.assertColumns = assertColumns;
exports.schemaOfTableKey = schemaOfTableKey;
const ast_1 = require("../../../lib/sql/ast");
const model_1 = require("../../schema/model");
/** The statement is valid SQL, but this engine does not model it. Reported as indeterminate, never as safe. */
class UnsupportedError extends Error {
}
exports.UnsupportedError = UnsupportedError;
/** PostgreSQL would reject this statement given the current schema state. */
class StatementError extends Error {
    /** Tables a rejected DROP TABLE tried to remove (used for ordering hints). */
    attemptedDrops;
}
exports.StatementError = StatementError;
function fail(message) {
    throw new StatementError(message);
}
function unsupported(message) {
    throw new UnsupportedError(message);
}
/** Target schema for CREATE: the explicit schema, else the first search_path entry. */
function creationSchema(ctx, explicit) {
    const schema = explicit ?? ctx.state.searchPath[0] ?? "public";
    if (!ctx.model.schemas.includes(schema))
        fail(`schema "${schema}" does not exist`);
    return schema;
}
/** Resolves a (possibly unqualified) table name to its key, or undefined if it does not exist. */
function lookupTable(ctx, ref) {
    if (ref.schema) {
        const key = (0, model_1.qn)(ref.schema, ref.name);
        return ctx.model.tables[key] ? key : undefined;
    }
    for (const s of ctx.state.searchPath) {
        const key = (0, model_1.qn)(s, ref.name);
        if (ctx.model.tables[key])
            return key;
    }
    return undefined;
}
function requireTable(ctx, rv) {
    const ref = (0, ast_1.rangeVar)(rv);
    const key = lookupTable(ctx, ref);
    const t = key ? ctx.model.tables[key] : undefined;
    if (!t)
        fail(`relation "${ref.schema ? `${ref.schema}.` : ""}${ref.name}" does not exist`);
    return t;
}
function tableKey(t) {
    return (0, model_1.qn)(t.schema, t.name);
}
function lookupIndex(ctx, ref) {
    if (ref.schema)
        return ctx.model.indexes[(0, model_1.qn)(ref.schema, ref.name)];
    for (const s of ctx.state.searchPath) {
        const i = ctx.model.indexes[(0, model_1.qn)(s, ref.name)];
        if (i)
            return i;
    }
    return undefined;
}
function qualifiedFromList(list) {
    return (0, ast_1.partsToQualified)((0, ast_1.nameParts)(list));
}
/** Resolves an enum type name (as written) to its key. */
function lookupEnum(ctx, ref) {
    if (ref.schema)
        return ctx.model.enums[(0, model_1.qn)(ref.schema, ref.name)] ? (0, model_1.qn)(ref.schema, ref.name) : undefined;
    for (const s of ctx.state.searchPath)
        if (ctx.model.enums[(0, model_1.qn)(s, ref.name)])
            return (0, model_1.qn)(s, ref.name);
    return undefined;
}
/** Applies search_path resolution to a rendered type base so enum columns carry the qualified name. */
function qualifyUserType(ctx, base) {
    const parts = base.split(".");
    const key = lookupEnum(ctx, parts.length === 2 ? { schema: parts[0], name: parts[1] ?? "" } : { name: base });
    return key ?? base;
}
/** True if the column set is covered by a PRIMARY KEY, UNIQUE constraint or non-partial unique index. */
function hasUniqueFor(model, table, cols) {
    const want = [...cols].sort().join(",");
    if (table.constraints.some((c) => (c.kind === "p" || c.kind === "u") && [...c.columns].sort().join(",") === want))
        return true;
    return Object.values(model.indexes).some((i) => i.table === tableKey(table) && i.unique && !i.where && i.plainColumns.length === i.columns.length && [...i.columns].sort().join(",") === want);
}
/** PostgreSQL's default constraint names, made unique within the table. */
function defaultConstraintName(t, kind, cols, used) {
    const base = kind === "p" ? `${t.name}_pkey` : kind === "u" ? `${t.name}_${cols.join("_")}_key` : kind === "f" ? `${t.name}_${cols.join("_")}_fkey` : `${t.name}_${cols.length === 1 ? `${cols[0]}_` : ""}check`;
    let name = base;
    for (let n = 1; used.has(name); n++)
        name = `${base}${n}`;
    return name;
}
/** Throws if a column does not exist on the table. */
function assertColumns(t, cols) {
    for (const c of cols)
        if (!(0, model_1.findColumn)(t, c))
            fail(`column "${c}" does not exist`);
}
function schemaOfTableKey(key) {
    return key.split(".")[0] ?? "public";
}
