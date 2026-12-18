"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tableKeyOf = void 0;
exports.fksReferencing = fksReferencing;
exports.indexesOn = indexesOn;
exports.viewsUsing = viewsUsing;
exports.columnsOfType = columnsOfType;
exports.columnsUsingSequence = columnsUsingSequence;
const model_1 = require("./model");
const tableKeyOf = (t) => (0, model_1.qn)(t.schema, t.name);
exports.tableKeyOf = tableKeyOf;
/** Foreign keys (on any table) that reference `target`, optionally only those using `column`. */
function fksReferencing(model, target, column) {
    const out = [];
    for (const t of Object.values(model.tables)) {
        for (const c of t.constraints) {
            if (c.kind === "f" && c.refTable === target && (!column || (c.refColumns ?? []).includes(column)))
                out.push({ table: t, constraint: c });
        }
    }
    return out;
}
function indexesOn(model, tableKey, column) {
    return Object.values(model.indexes).filter((i) => i.table === tableKey && (!column || i.plainColumns.includes(column) || i.columns.some((c) => new RegExp(`\\b${column}\\b`).test(c)) || (i.where ? new RegExp(`\\b${column}\\b`).test(i.where) : false)));
}
/** Views that reference the table (or the specific column), including views built on other views. */
function viewsUsing(model, target, column) {
    const direct = Object.values(model.views).filter((v) => v.deps.some((d) => d.table === target && (!column || d.column === column)));
    const seen = new Map(direct.map((v) => [(0, model_1.qn)(v.schema, v.name), v]));
    const queue = [...seen.keys()];
    while (queue.length) {
        const key = queue.pop();
        for (const v of Object.values(model.views)) {
            const vk = (0, model_1.qn)(v.schema, v.name);
            if (!seen.has(vk) && v.deps.some((d) => d.table === key)) {
                seen.set(vk, v);
                queue.push(vk);
            }
        }
    }
    return [...seen.values()];
}
/** Columns (table.column) whose type is the given enum key. */
function columnsOfType(model, typeKey) {
    const out = [];
    for (const t of Object.values(model.tables))
        for (const c of t.columns)
            if (c.type.replace(/\[\]$/, "") === typeKey)
                out.push({ table: t, column: c.name });
    return out;
}
/** Columns whose default calls nextval() on the given sequence. */
function columnsUsingSequence(model, seq) {
    const short = seq.split(".")[1] ?? seq;
    const out = [];
    for (const t of Object.values(model.tables))
        for (const c of t.columns)
            if (c.default && new RegExp(`nextval\\('(?:[\\w]+\\.)?${short}'`).test(c.default))
                out.push({ table: t, column: c.name });
    return out;
}
