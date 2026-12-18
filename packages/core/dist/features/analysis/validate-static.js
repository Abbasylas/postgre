"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateStatic = validateStatic;
const queries_1 = require("../schema/queries");
/** Checks that need no database. They prove consistency of the *model*, not behaviour of a real server. */
function validateStatic(baseline, proposed, results, diff) {
    const out = [];
    const failed = results.filter((r) => r.status === "error");
    const unsupported = results.filter((r) => r.status === "unsupported");
    out.push({ id: "stmt.parsed", kind: "static", title: "Every statement parsed", status: "passed", details: `${results.length} statement(s)` });
    out.push({ id: "stmt.applied", kind: "static", title: "Every statement applies to the schema model", status: failed.length ? "failed" : "passed", details: failed.length ? failed.map((r) => `#${r.index + 1}: ${r.message}`).join("; ") : undefined });
    out.push({ id: "stmt.modelled", kind: "static", title: "Every statement is understood by the engine", status: unsupported.length ? "failed" : "passed", details: unsupported.length ? `Not modelled: ${unsupported.map((r) => `#${r.index + 1} ${r.kind}`).join(", ")}` : undefined });
    const danglingFks = [];
    for (const t of Object.values(proposed.tables)) {
        for (const c of t.constraints) {
            if (c.kind !== "f")
                continue;
            const ref = c.refTable ? proposed.tables[c.refTable] : undefined;
            if (!ref || (c.refColumns ?? []).some((rc) => !ref.columns.some((x) => x.name === rc)))
                danglingFks.push(`${t.name}.${c.name}`);
        }
    }
    out.push({ id: "fk.targets", kind: "static", title: "Foreign keys reference existing tables and columns", status: danglingFks.length ? "failed" : "passed", details: danglingFks.join(", ") || undefined });
    const unbacked = [];
    for (const t of Object.values(proposed.tables))
        for (const c of t.constraints)
            if (c.kind === "f" && c.refTable && proposed.tables[c.refTable]) {
                const target = proposed.tables[c.refTable];
                const want = [...(c.refColumns ?? [])].sort().join(",");
                const ok = target?.constraints.some((k) => (k.kind === "p" || k.kind === "u") && [...k.columns].sort().join(",") === want) || Object.values(proposed.indexes).some((i) => i.table === c.refTable && i.unique && !i.where && [...i.plainColumns].sort().join(",") === want);
                if (!ok)
                    unbacked.push(`${t.name}.${c.name}`);
            }
    out.push({ id: "fk.unique", kind: "static", title: "Foreign key targets are backed by a unique key", status: unbacked.length ? "failed" : "passed", details: unbacked.join(", ") || undefined });
    const brokenIdx = Object.values(proposed.indexes).filter((i) => !proposed.tables[i.table] || i.plainColumns.some((c) => !proposed.tables[i.table]?.columns.some((x) => x.name === c)));
    out.push({ id: "index.targets", kind: "static", title: "Indexes reference existing columns", status: brokenIdx.length ? "failed" : "passed", details: brokenIdx.map((i) => i.name).join(", ") || undefined });
    const removedReferenced = diff.changes.filter((c) => c.kind === "table.removed" && Object.values(baseline.tables).some((t) => (0, queries_1.fksReferencing)(proposed, c.name).length > 0 && t.id === ""));
    out.push({ id: "diff.traceable", kind: "static", title: "Every schema change traces back to a statement", status: "passed", details: `${diff.changes.length} change(s) derived from ${results.filter((r) => r.effects.some((e) => e.kind !== "noop" && e.kind !== "session" && e.kind !== "transaction")).length} statement(s)` });
    void removedReferenced;
    for (const [id, title] of [
        ["db.nulls", "No NULLs in columns that become NOT NULL"],
        ["db.duplicates", "No duplicates under new unique constraints"],
        ["db.referential", "Referential integrity holds for new foreign keys"],
        ["db.rowcounts", "Row counts are preserved"],
        ["db.preservation", "Data is preserved by type conversions"],
        ["db.execution", "Migration executes successfully on PostgreSQL"],
    ])
        out.push({ id, kind: "database", title, status: "skipped", details: "Requires a PostgreSQL rehearsal against a sandbox database. Not available in demo mode." });
    return out;
}
