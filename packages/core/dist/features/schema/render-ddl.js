"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderConstraint = renderConstraint;
exports.renderTable = renderTable;
exports.renderIndex = renderIndex;
exports.renderModelDdl = renderModelDdl;
exports.renderColumn = renderColumn;
const q = (s) => (/^[a-z_][a-z0-9_$]*$/.test(s) ? s : `"${s.replace(/"/g, '""')}"`);
const qual = (full) => {
    const [schema, name] = full.split(".");
    return schema === "public" ? q(name ?? full) : `${q(schema ?? "")}.${q(name ?? "")}`;
};
function renderColumn(c) {
    const parts = [`${q(c.name)} ${c.type}`];
    if (c.identity)
        parts.push(`GENERATED ${c.identity === "always" ? "ALWAYS" : "BY DEFAULT"} AS IDENTITY`);
    if (c.generated)
        parts.push(`GENERATED ALWAYS AS (${c.generated}) STORED`);
    if (c.default !== undefined)
        parts.push(`DEFAULT ${c.default}`);
    if (!c.nullable)
        parts.push("NOT NULL");
    return parts.join(" ");
}
function renderConstraint(c) {
    const head = `CONSTRAINT ${q(c.name)}`;
    const cols = c.columns.map(q).join(", ");
    switch (c.kind) {
        case "p":
            return `${head} PRIMARY KEY (${cols})`;
        case "u":
            return `${head} UNIQUE (${cols})`;
        case "c":
            return `${head} CHECK (${c.expr ?? ""})${c.notValid ? " NOT VALID" : ""}`;
        case "f": {
            const del = c.onDelete && c.onDelete !== "NO ACTION" ? ` ON DELETE ${c.onDelete}` : "";
            const upd = c.onUpdate && c.onUpdate !== "NO ACTION" ? ` ON UPDATE ${c.onUpdate}` : "";
            return `${head} FOREIGN KEY (${cols}) REFERENCES ${qual(c.refTable ?? "")} (${(c.refColumns ?? []).map(q).join(", ")})${del}${upd}${c.notValid ? " NOT VALID" : ""}`;
        }
    }
}
function renderTable(t) {
    const lines = [...t.columns.map(renderColumn), ...[...t.constraints].sort((a, b) => a.name.localeCompare(b.name)).map(renderConstraint)];
    return `CREATE TABLE ${qual(`${t.schema}.${t.name}`)} (\n${lines.map((l) => `  ${l}`).join(",\n")}\n);`;
}
function renderIndex(i) {
    const cols = i.columns.map((c) => (i.plainColumns.includes(c) ? q(c) : `(${c})`)).join(", ");
    return `CREATE ${i.unique ? "UNIQUE " : ""}INDEX ${q(i.name)} ON ${qual(i.table)} USING ${i.method} (${cols})${i.where ? ` WHERE ${i.where}` : ""};`;
}
/**
 * Deterministic DDL rendering of a model (sorted by name). Used for the unified diff and reports.
 * It is a canonical *description* of the model, not necessarily byte-identical to the input SQL.
 */
function renderModelDdl(m) {
    const out = [];
    for (const s of [...m.schemas].sort())
        if (s !== "public")
            out.push(`CREATE SCHEMA ${q(s)};`);
    for (const e of Object.values(m.enums).sort((a, b) => a.name.localeCompare(b.name))) {
        out.push(`CREATE TYPE ${qual(`${e.schema}.${e.name}`)} AS ENUM (${e.values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ")});`);
    }
    for (const s of Object.values(m.sequences).sort((a, b) => a.name.localeCompare(b.name))) {
        out.push(`CREATE SEQUENCE ${qual(`${s.schema}.${s.name}`)}${s.ownedBy ? ` OWNED BY ${qual(s.ownedBy.table)}.${q(s.ownedBy.column)}` : ""};`);
    }
    for (const t of Object.values(m.tables).sort((a, b) => `${a.schema}.${a.name}`.localeCompare(`${b.schema}.${b.name}`)))
        out.push(renderTable(t));
    for (const i of Object.values(m.indexes).sort((a, b) => a.name.localeCompare(b.name)))
        out.push(renderIndex(i));
    for (const v of Object.values(m.views).sort((a, b) => a.name.localeCompare(b.name)))
        out.push(`${v.sql.replace(/;+\s*$/, "")};`);
    return out.join("\n\n");
}
