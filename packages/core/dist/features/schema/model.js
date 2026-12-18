"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.qn = void 0;
exports.emptyModel = emptyModel;
exports.cloneModel = cloneModel;
exports.newId = newId;
exports.findColumn = findColumn;
exports.findConstraint = findConstraint;
exports.primaryKey = primaryKey;
exports.allIds = allIds;
exports.modelStats = modelStats;
function emptyModel() {
    return { nextId: 1, schemas: ["public"], tables: {}, views: {}, enums: {}, sequences: {}, indexes: {} };
}
function cloneModel(m) {
    return structuredClone(m);
}
function newId(m, prefix) {
    return `${prefix}${m.nextId++}`;
}
const qn = (schema, name) => `${schema}.${name}`;
exports.qn = qn;
function findColumn(t, name) {
    return t.columns.find((c) => c.name === name);
}
function findConstraint(t, name) {
    return t.constraints.find((c) => c.name === name);
}
function primaryKey(t) {
    return t.constraints.find((c) => c.kind === "p");
}
/** Every object id present in a model, used to decide whether an object "existed in the baseline". */
function allIds(m) {
    const ids = new Set();
    for (const t of Object.values(m.tables)) {
        ids.add(t.id);
        t.columns.forEach((c) => ids.add(c.id));
        t.constraints.forEach((c) => ids.add(c.id));
    }
    for (const group of [m.views, m.enums, m.sequences, m.indexes])
        for (const o of Object.values(group))
            ids.add(o.id);
    return ids;
}
function modelStats(m) {
    const tables = Object.values(m.tables);
    return {
        schemas: m.schemas.length,
        tables: tables.length,
        columns: tables.reduce((n, t) => n + t.columns.length, 0),
        views: Object.keys(m.views).length,
        enums: Object.keys(m.enums).length,
        sequences: Object.keys(m.sequences).length,
        indexes: Object.keys(m.indexes).length,
        foreignKeys: tables.reduce((n, t) => n + t.constraints.filter((c) => c.kind === "f").length, 0),
    };
}
