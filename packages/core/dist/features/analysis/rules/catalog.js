"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DB_INFO = exports.renderColumn = exports.RULES = void 0;
const render_ddl_1 = require("../../schema/render-ddl");
Object.defineProperty(exports, "renderColumn", { enumerable: true, get: function () { return render_ddl_1.renderColumn; } });
const lock_1 = require("../lock");
const type_change_1 = require("../type-change");
const q = (s) => (/^[a-z_][a-z0-9_$]*$/.test(s) ? s : `"${s}"`);
const short = (key) => (key.startsWith("public.") ? key.slice(7) : key);
const DB_INFO = "Impact depends on the data in the table (row count, NULLs, duplicates). No database statistics are available to this analysis.";
exports.DB_INFO = DB_INFO;
const SIZE_INFO = "Duration depends on table size, which is not known to this analysis.";
/** Effects of one kind, narrowed. */
function of(ctx, kind) {
    return ctx.effects.filter((e) => e.kind === kind);
}
const existing = (ctx, id) => ctx.baselineIds.has(id);
// ───────────────────────────── Data loss ─────────────────────────────
const DL001 = {
    id: "DL001", category: "data_loss", title: "Dropping an existing table", defaultSeverity: "critical",
    description: "DROP TABLE on a table that exists in the baseline schema.",
    evaluate: (ctx) => of(ctx, "table.drop").filter((e) => existing(ctx, e.tableId)).map((e) => ({
        stmt: e.stmt, object: { kind: "table", name: e.table }, conditional: true, requiresDatabaseInfo: true, conditionText: "Harmless only if the table is empty or its data is disposable.",
        title: `Drop table ${short(e.table)}`,
        explanation: `The migration removes table ${e.table} with its ${e.snapshot.columns.length} columns, indexes and constraints.`,
        consequences: "Every row in the table is permanently deleted. Re-creating the table does not bring the data back. Application code that reads or writes the table starts failing immediately.",
        recommendation: "Deploy application changes that stop using the table first. Take a backup of the table (pg_dump -t) and keep it until you are sure. Prefer renaming it to a clearly deprecated name and dropping it in a later release.",
        saferSql: `ALTER TABLE ${q(e.snapshot.name)} RENAME TO ${q(`${e.snapshot.name}_deprecated`)};\n-- later, after a retention period and a verified backup:\n-- DROP TABLE ${q(`${e.snapshot.name}_deprecated`)};`,
    })),
};
const DL002 = {
    id: "DL002", category: "data_loss", title: "Dropping an existing column", defaultSeverity: "high",
    description: "ALTER TABLE … DROP COLUMN on a column that exists in the baseline schema.",
    evaluate: (ctx) => of(ctx, "column.drop").filter((e) => existing(ctx, e.column.id)).map((e) => ({
        stmt: e.stmt, object: { kind: "column", name: `${e.table}.${e.column.name}` }, conditional: true, requiresDatabaseInfo: true, conditionText: "Harmless only if the column holds no data you need.",
        title: `Drop column ${short(e.table)}.${e.column.name}`,
        explanation: `The migration removes column ${e.column.name} (${e.column.type}) from ${e.table}.`,
        consequences: "The stored values are permanently lost. Any running application version that still selects or writes this column fails with SQLSTATE 42703 (undefined_column).",
        recommendation: "Use expand/contract: stop all code paths that use the column, deploy, verify, then drop it in a later migration. Back up the column's data first if it may be needed.",
        saferSql: `-- 1) Release application code that no longer uses ${q(e.column.name)}.\n-- 2) Optionally keep a copy:\nCREATE TABLE ${q(`${e.table.split(".")[1]}_${e.column.name}_backup`)} AS SELECT <primary key columns>, ${q(e.column.name)} FROM ${q(short(e.table))};\n-- 3) Only then:\nALTER TABLE ${q(short(e.table))} DROP COLUMN ${q(e.column.name)};`,
    })),
};
const DL003 = {
    id: "DL003", category: "data_loss", title: "TRUNCATE", defaultSeverity: "critical",
    description: "TRUNCATE on an existing table.",
    evaluate: (ctx) => of(ctx, "table.truncate").filter((e) => existing(ctx, e.tableId)).map((e) => ({
        stmt: e.stmt, object: { kind: "table", name: e.table }, conditional: true, requiresDatabaseInfo: true, conditionText: "Harmless only if the table is empty or disposable.",
        title: `Truncate ${short(e.table)}`,
        explanation: `TRUNCATE removes every row from ${e.table}${e.cascade ? " and from every table that references it (CASCADE)" : ""}.`,
        consequences: "All rows are deleted without being logged row by row; the operation takes an ACCESS EXCLUSIVE lock and cannot be undone after commit.",
        recommendation: "Confirm the table is disposable, take a backup first, and run it in a maintenance window. Use DELETE with a WHERE clause if only some rows should go.",
    })),
};
const DL004_005 = {
    id: "DL004", category: "data_loss", title: "Lossy or failing type change", defaultSeverity: "high",
    description: "ALTER COLUMN TYPE that narrows the type, needs a USING clause, or converts values lossily.",
    evaluate: (ctx) => of(ctx, "column.type").filter((e) => existing(ctx, e.columnId)).flatMap((e) => {
        const cls = (0, type_change_1.classifyTypeChange)(e.from, e.to, Boolean(e.using));
        const object = { kind: "column", name: `${e.table}.${e.column}` };
        if (cls === "narrowing") {
            return [{ stmt: e.stmt, object, conditional: true, requiresDatabaseInfo: true, conditionText: "Fails or truncates only if existing values do not fit the new type.", title: `Narrowing type change on ${short(e.table)}.${e.column}: ${e.from} → ${e.to}`,
                    explanation: `${e.from} can hold values that ${e.to} cannot.`, consequences: "If any existing value does not fit, the ALTER fails and rolls back (after holding an ACCESS EXCLUSIVE lock). With a USING clause that truncates, data is silently altered.",
                    recommendation: "Check the current maximum (for example SELECT max(length(col)) or max(col)) before migrating, or add a CHECK … NOT VALID constraint first to find offending rows.",
                    saferSql: `-- Find rows that would not fit before migrating:\nSELECT count(*) FROM ${q(short(e.table))} WHERE /* value does not fit ${e.to} */ false;` }];
        }
        if (cls === "needs_using") {
            return [{ stmt: e.stmt, severity: "high", object, title: `No automatic cast for ${short(e.table)}.${e.column}: ${e.from} → ${e.to}`, explanation: `PostgreSQL has no implicit or assignment cast from ${e.from} to ${e.to}.`,
                    consequences: "The statement fails with SQLSTATE 42804 unless a USING clause is supplied.", recommendation: `Add an explicit conversion, e.g. ALTER COLUMN ${q(e.column)} TYPE ${e.to} USING ${q(e.column)}::${e.to}, after verifying every value converts.`,
                    saferSql: `ALTER TABLE ${q(short(e.table))} ALTER COLUMN ${q(e.column)} TYPE ${e.to} USING ${q(e.column)}::${e.to};` }];
        }
        if (cls === "lossy_conversion" || cls === "unknown") {
            return [{ stmt: e.stmt, object, conditional: true, requiresDatabaseInfo: true, conditionText: "Depends on whether every existing value converts cleanly.", title: `Value conversion on ${short(e.table)}.${e.column}: ${e.from} → ${e.to}`,
                    explanation: cls === "unknown" ? "This conversion is not covered by the engine's type compatibility table." : `Converting ${e.from} to ${e.to}${e.using ? ` using ${e.using}` : ""} may reject values or change their meaning.`,
                    consequences: "A value that cannot be converted aborts the migration. Conversions such as timestamp ↔ timestamptz reinterpret values using the session time zone.",
                    recommendation: "Add a new column, backfill it with the conversion in batches, verify, switch the application, then drop the old column (expand/contract).", indeterminate: cls === "unknown" }];
        }
        return [];
    }),
};
const DL006 = {
    id: "DL006", category: "data_loss", title: "UPDATE or DELETE without WHERE", defaultSeverity: "high",
    description: "A data-modifying statement in a migration that affects every row.",
    evaluate: (ctx) => of(ctx, "dml").filter((e) => e.op !== "insert" && !e.hasWhere && e.table && ctx.baseline.tables[e.table]).map((e) => ({
        stmt: e.stmt, object: { kind: "table", name: e.table ?? "" }, conditional: true, requiresDatabaseInfo: true, conditionText: "Affects every row; harmless only if the table is empty.",
        title: `${e.op.toUpperCase()} without WHERE on ${short(e.table ?? "")}`,
        explanation: `The statement ${e.op === "update" ? "rewrites" : "deletes"} every row of ${e.table}.`,
        consequences: e.op === "delete" ? "All rows are deleted." : "Every row is rewritten, which creates a dead tuple per row (table bloat), holds row locks until commit and generates large WAL.",
        recommendation: "Add a WHERE clause, or batch the change (for example 10,000 rows per transaction) outside the schema migration.",
    })),
};
const DL007 = {
    id: "DL007", category: "data_loss", title: "CASCADE removes objects you did not list", defaultSeverity: "critical",
    description: "DROP … CASCADE that removes dependent objects.",
    evaluate: (ctx) => {
        const out = [];
        for (const e of ctx.effects) {
            const cascaded = e.kind === "table.drop" || e.kind === "column.drop" || e.kind === "constraint.drop" ? e.cascaded.filter((c) => c.reason === "cascade") : [];
            if (!cascaded.length)
                continue;
            const target = e.kind === "table.drop" ? e.table : e.kind === "column.drop" ? `${e.table}.${e.column.name}` : e.kind === "constraint.drop" ? `${e.table}.${e.constraint.name}` : "";
            out.push({ stmt: e.stmt, object: { kind: e.kind.split(".")[0] ?? "object", name: target }, title: `CASCADE also drops ${cascaded.length} dependent object${cascaded.length > 1 ? "s" : ""}`,
                explanation: `Dropping ${target} with CASCADE silently removes: ${cascaded.map((c) => `${c.kind} ${c.name}`).join(", ")}.`,
                consequences: "Foreign keys and views disappear without being named in the migration, which removes integrity guarantees and breaks code that queries those views.",
                recommendation: "Drop the dependent objects explicitly in dependency order (and review each one), then drop the target without CASCADE." });
        }
        return out;
    },
};
// ───────────────────────────── Data integrity ─────────────────────────────
const DI001 = {
    id: "DI001", category: "data_integrity", title: "SET NOT NULL on an existing column", defaultSeverity: "medium",
    description: "Adds a NOT NULL constraint to a column of an existing table.",
    evaluate: (ctx) => of(ctx, "column.notnull").filter((e) => e.value && existing(ctx, e.columnId)).map((e) => {
        const skipsScan = e.hadValidNotNullCheck && ctx.pgVersion >= 12;
        return {
            stmt: e.stmt, severity: skipsScan ? "info" : undefined, object: { kind: "column", name: `${e.table}.${e.column}` }, conditional: !skipsScan, requiresDatabaseInfo: !skipsScan, conditionText: skipsScan ? undefined : "Fails if any row has NULL in this column; scan time depends on table size.",
            title: `SET NOT NULL on ${short(e.table)}.${e.column}`,
            explanation: skipsScan ? "A validated CHECK (column IS NOT NULL) exists, so PostgreSQL 12+ skips the full-table scan." : "PostgreSQL scans the whole table to prove no NULLs exist, while holding an ACCESS EXCLUSIVE lock.",
            consequences: skipsScan ? "Brief lock only." : "If a NULL exists the statement fails and rolls back. On a large table, reads and writes are blocked for the whole scan.",
            recommendation: ctx.pgVersion >= 12 ? "Add CHECK (col IS NOT NULL) NOT VALID, VALIDATE it (does not block writes), then SET NOT NULL (no scan), then drop the check." : "Backfill NULLs first and run during low traffic.",
            saferSql: ctx.pgVersion >= 12 ? `ALTER TABLE ${q(short(e.table))} ADD CONSTRAINT ${q(`${e.column}_not_null`)} CHECK (${q(e.column)} IS NOT NULL) NOT VALID;\nALTER TABLE ${q(short(e.table))} VALIDATE CONSTRAINT ${q(`${e.column}_not_null`)};\nALTER TABLE ${q(short(e.table))} ALTER COLUMN ${q(e.column)} SET NOT NULL;\nALTER TABLE ${q(short(e.table))} DROP CONSTRAINT ${q(`${e.column}_not_null`)};` : undefined,
        };
    }),
};
const DI002 = {
    id: "DI002", category: "data_integrity", title: "ADD COLUMN NOT NULL without a default", defaultSeverity: "high",
    description: "Adds a NOT NULL column with no default to an existing table.",
    evaluate: (ctx) => of(ctx, "column.add").filter((e) => existing(ctx, e.tableId) && !e.column.nullable && e.column.default === undefined && !e.column.identity && !e.column.generated).map((e) => ({
        stmt: e.stmt, object: { kind: "column", name: `${e.table}.${e.column.name}` }, conditional: true, requiresDatabaseInfo: true, conditionText: "Fails only if the table already contains rows.",
        title: `NOT NULL column ${short(e.table)}.${e.column.name} has no default`,
        explanation: "Existing rows would need a value for the new column, but none is provided.",
        consequences: "On a non-empty table the statement fails with SQLSTATE 23502 (not_null_violation) and rolls back.",
        recommendation: "Add the column as nullable, backfill in batches, then SET NOT NULL (see DI001). Or add a constant DEFAULT, which is instant on PostgreSQL 11+.",
        saferSql: `ALTER TABLE ${q(short(e.table))} ADD COLUMN ${q(e.column.name)} ${e.column.type};\n-- backfill in batches, then:\nALTER TABLE ${q(short(e.table))} ALTER COLUMN ${q(e.column.name)} SET NOT NULL;`,
    })),
};
const DI003 = {
    id: "DI003", category: "data_integrity", title: "Foreign key validated against existing rows", defaultSeverity: "medium",
    description: "ADD FOREIGN KEY on an existing table without NOT VALID.",
    evaluate: (ctx) => of(ctx, "constraint.add").filter((e) => e.constraint.kind === "f" && !e.constraint.notValid && existing(ctx, e.tableId)).map((e) => ({
        stmt: e.stmt, object: { kind: "constraint", name: `${e.table}.${e.constraint.name}` }, conditional: true, requiresDatabaseInfo: true, conditionText: "Fails if orphaned rows exist; scan time depends on table size.",
        title: `Foreign key ${e.constraint.name} checks all existing rows`,
        explanation: `Adding the foreign key to ${e.table} scans it and looks up every value in ${e.constraint.refTable}, holding a SHARE ROW EXCLUSIVE lock on both tables.`,
        consequences: "Writes to both tables are blocked during the scan. Any row without a parent makes the statement fail.",
        recommendation: "Add the constraint NOT VALID (instant), then VALIDATE CONSTRAINT separately; validation does not block writes.",
        saferSql: `ALTER TABLE ${q(short(e.table))} ADD ${(0, render_ddl_1.renderConstraint)({ ...e.constraint, notValid: true })};\nALTER TABLE ${q(short(e.table))} VALIDATE CONSTRAINT ${q(e.constraint.name)};`,
    })),
};
const DI004 = {
    id: "DI004", category: "data_integrity", title: "Unique constraint over existing data", defaultSeverity: "medium",
    description: "Adds a UNIQUE/PRIMARY KEY constraint or unique index to an existing table.",
    evaluate: (ctx) => [
        ...of(ctx, "constraint.add").filter((e) => (e.constraint.kind === "u" || e.constraint.kind === "p") && existing(ctx, e.tableId)).map((e) => ({
            stmt: e.stmt, object: { kind: "constraint", name: `${e.table}.${e.constraint.name}` }, conditional: true, requiresDatabaseInfo: true, conditionText: "Fails if duplicate values already exist.",
            title: `${e.constraint.kind === "p" ? "Primary key" : "Unique constraint"} ${e.constraint.name} on (${e.constraint.columns.join(", ")})`,
            explanation: "PostgreSQL builds a unique index over the existing rows while holding an ACCESS EXCLUSIVE lock.",
            consequences: "If duplicates exist the statement fails after the scan. Reads and writes are blocked while the index builds.",
            recommendation: "Create the unique index CONCURRENTLY first, then attach it: ALTER TABLE … ADD CONSTRAINT … UNIQUE USING INDEX …. Check for duplicates beforehand with GROUP BY … HAVING count(*) > 1.",
            saferSql: `CREATE UNIQUE INDEX CONCURRENTLY ${q(e.constraint.name)} ON ${q(short(e.table))} (${e.constraint.columns.map(q).join(", ")});\nALTER TABLE ${q(short(e.table))} ADD CONSTRAINT ${q(e.constraint.name)} ${e.constraint.kind === "p" ? "PRIMARY KEY" : "UNIQUE"} USING INDEX ${q(e.constraint.name)};`,
        })),
        ...of(ctx, "index.create").filter((e) => e.index.unique && existing(ctx, e.tableId)).map((e) => ({
            stmt: e.stmt, object: { kind: "index", name: e.index.name }, conditional: true, requiresDatabaseInfo: true, conditionText: "Fails if duplicate values already exist.",
            title: `Unique index ${e.index.name} over existing data`, explanation: "Building a unique index fails if any duplicate key already exists.",
            consequences: "A failed CREATE UNIQUE INDEX CONCURRENTLY leaves an INVALID index behind that must be dropped manually.", recommendation: "Check for duplicates first (GROUP BY … HAVING count(*) > 1) and clean them up.",
        })),
    ],
};
const DI005 = {
    id: "DI005", category: "data_integrity", title: "Removing a constraint", defaultSeverity: "medium",
    description: "Drops a UNIQUE, FOREIGN KEY or CHECK constraint from an existing table.",
    evaluate: (ctx) => of(ctx, "constraint.drop").filter((e) => e.constraint.kind !== "p" && existing(ctx, e.constraint.id)).map((e) => ({
        stmt: e.stmt, severity: e.constraint.kind === "u" ? "high" : "medium", object: { kind: "constraint", name: `${e.table}.${e.constraint.name}` },
        title: `Drop ${e.constraint.kind === "f" ? "foreign key" : e.constraint.kind === "u" ? "unique constraint" : "check constraint"} ${e.constraint.name}`,
        explanation: `The database stops enforcing: ${(0, render_ddl_1.renderConstraint)(e.constraint)}.`,
        consequences: e.constraint.kind === "f" ? "Orphaned rows can be created and deletes in the parent table no longer cascade or restrict." : e.constraint.kind === "u" ? "Duplicates can be inserted, and re-adding the constraint later fails if they were." : "Invalid values can be written.",
        recommendation: "Confirm the application enforces the rule elsewhere. Keep the constraint as NOT VALID instead of dropping it if only validation cost is the concern.",
    })),
};
const DI006 = {
    id: "DI006", category: "data_integrity", title: "Primary key change", defaultSeverity: "high",
    description: "Drops the primary key of an existing table.",
    evaluate: (ctx) => of(ctx, "constraint.drop").filter((e) => e.constraint.kind === "p" && existing(ctx, e.constraint.id)).map((e) => ({
        stmt: e.stmt, object: { kind: "constraint", name: `${e.table}.${e.constraint.name}` }, title: `Drop primary key of ${short(e.table)}`,
        explanation: `The primary key (${e.constraint.columns.join(", ")}) is removed. Foreign keys that reference it depend on its unique index.`,
        consequences: "Foreign keys referencing it must be dropped first (or CASCADE removes them). Replication tools and ORMs that need a primary key may stop working. Rows can become duplicated.",
        recommendation: "Create the replacement unique index CONCURRENTLY, swap the primary key in one transaction (DROP CONSTRAINT … , ADD PRIMARY KEY USING INDEX …), and re-point foreign keys.",
    })),
};
const DI007 = {
    id: "DI007", category: "data_integrity", title: "CHECK validated against existing rows", defaultSeverity: "low",
    description: "ADD CHECK on an existing table without NOT VALID.",
    evaluate: (ctx) => of(ctx, "constraint.add").filter((e) => e.constraint.kind === "c" && !e.constraint.notValid && existing(ctx, e.tableId)).map((e) => ({
        stmt: e.stmt, object: { kind: "constraint", name: `${e.table}.${e.constraint.name}` }, conditional: true, requiresDatabaseInfo: true, conditionText: "Fails if existing rows violate the check; scan time depends on table size.",
        title: `CHECK ${e.constraint.name} scans the table`, explanation: "PostgreSQL scans every row to validate the expression while holding an ACCESS EXCLUSIVE lock.", consequences: "Reads and writes are blocked during the scan; a violating row aborts the statement.",
        recommendation: "Add it NOT VALID, then VALIDATE CONSTRAINT.", saferSql: `ALTER TABLE ${q(short(e.table))} ADD ${(0, render_ddl_1.renderConstraint)({ ...e.constraint, notValid: true })};\nALTER TABLE ${q(short(e.table))} VALIDATE CONSTRAINT ${q(e.constraint.name)};`,
    })),
};
const INT_TYPES = ["integer", "bigint", "smallint"];
const DI008 = {
    id: "DI008", category: "data_integrity", title: "Default value incompatible with the column type", defaultSeverity: "medium",
    description: "A literal default that cannot be a valid value of the column's type.",
    evaluate: (ctx) => {
        const check = (type, def) => {
            if (!def)
                return undefined;
            const lit = /^'(.*)'$/.exec(def)?.[1];
            if (INT_TYPES.includes(type) && lit !== undefined && !/^\s*-?\d+\s*$/.test(lit))
                return `'${lit}' is not an integer`;
            if (INT_TYPES.includes(type) && /^-?\d+\.\d+$/.test(def))
                return `${def} has a fractional part`;
            if (type === "boolean" && lit !== undefined && !/^(t|true|f|false|y|yes|n|no|on|off|1|0)$/i.test(lit.trim()))
                return `'${lit}' is not a boolean`;
            return undefined;
        };
        const out = [];
        for (const e of of(ctx, "column.add")) {
            const why = check(e.column.type, e.column.default);
            if (why)
                out.push({ stmt: e.stmt, object: { kind: "column", name: `${e.table}.${e.column.name}` }, title: `Default ${e.column.default} does not fit ${e.column.type}`, explanation: why, consequences: "The statement fails with SQLSTATE 22P02 (invalid_text_representation).", recommendation: "Use a literal of the column's type." });
        }
        for (const e of of(ctx, "column.default")) {
            const col = ctx.proposed.tables[e.table]?.columns.find((c) => c.id === e.columnId);
            const why = col ? check(col.type, e.to) : undefined;
            if (why && col)
                out.push({ stmt: e.stmt, object: { kind: "column", name: `${e.table}.${e.column}` }, title: `Default ${e.to} does not fit ${col.type}`, explanation: why, consequences: "The statement fails with SQLSTATE 22P02 (invalid_text_representation).", recommendation: "Use a literal of the column's type." });
        }
        return out;
    },
};
const DI009 = {
    id: "DI009", category: "data_integrity", title: "Renaming a table or column", defaultSeverity: "high",
    description: "Renames break application versions that still use the old name.",
    evaluate: (ctx) => [
        ...of(ctx, "column.rename").filter((e) => existing(ctx, e.columnId)).map((e) => ({
            stmt: e.stmt, object: { kind: "column", name: `${e.table}.${e.from}` }, title: `Rename column ${short(e.table)}.${e.from} → ${e.to}`,
            explanation: "A rename is instant in PostgreSQL but immediately invalidates every query that uses the old name.",
            consequences: "Application instances still running the previous release fail with SQLSTATE 42703 (undefined_column) until they are replaced; rolling deployments always have such an overlap.",
            recommendation: "Use expand/contract: add the new column, dual-write, backfill, move readers, then drop the old column. The Rollout tab simulates this against your registered app versions.",
            saferSql: `ALTER TABLE ${q(short(e.table))} ADD COLUMN ${q(e.to)} <type>;\n-- deploy code that writes both columns, backfill, switch readers, then:\nALTER TABLE ${q(short(e.table))} DROP COLUMN ${q(e.from)};`,
        })),
        ...of(ctx, "table.rename").filter((e) => existing(ctx, e.tableId)).map((e) => ({
            stmt: e.stmt, object: { kind: "table", name: e.table }, title: `Rename table ${e.from} → ${e.to}`,
            explanation: "A table rename is instant but invalidates every query that uses the old name.", consequences: "Running application versions fail with SQLSTATE 42P01 (undefined_table).",
            recommendation: "Create a compatibility view with the old name, or migrate in stages (expand/contract).", saferSql: `ALTER TABLE ${q(e.to)} RENAME TO ${q(e.to)};\nCREATE VIEW ${q(e.from)} AS SELECT * FROM ${q(e.to)}; -- temporary compatibility view`,
        })),
    ],
};
// ───────────────────────────── Performance and locking ─────────────────────────────
const PL001 = {
    id: "PL001", category: "performance", title: "Index created without CONCURRENTLY", defaultSeverity: "medium",
    description: "CREATE INDEX on an existing table without CONCURRENTLY.",
    evaluate: (ctx) => of(ctx, "index.create").filter((e) => !e.concurrently && existing(ctx, e.tableId)).map((e) => ({
        stmt: e.stmt, object: { kind: "index", name: e.index.name }, conditional: true, requiresDatabaseInfo: true, conditionText: SIZE_INFO,
        title: `Index ${e.index.name} blocks writes while building`, explanation: `CREATE INDEX takes a SHARE lock on ${e.index.table} for the whole build.`,
        consequences: "INSERT, UPDATE and DELETE on the table wait until the build finishes. On large tables that can be minutes.",
        recommendation: "Use CREATE INDEX CONCURRENTLY (outside a transaction block). It is slower but does not block writes.", saferSql: (0, render_ddl_1.renderIndex)(e.index).replace("CREATE ", "CREATE ").replace(/^CREATE (UNIQUE )?INDEX/, "CREATE $1INDEX CONCURRENTLY"),
    })),
};
const PL002 = {
    id: "PL002", category: "performance", title: "Column type change rewrites the table", defaultSeverity: "high",
    description: "ALTER COLUMN TYPE that cannot be done without rewriting the table.",
    evaluate: (ctx) => of(ctx, "column.type").filter((e) => existing(ctx, e.columnId)).flatMap((e) => {
        const cls = (0, type_change_1.classifyTypeChange)(e.from, e.to, Boolean(e.using));
        if (!["rewrite_widening", "narrowing", "lossy_conversion", "unknown"].includes(cls))
            return [];
        return [{ stmt: e.stmt, object: { kind: "column", name: `${e.table}.${e.column}` }, conditional: true, requiresDatabaseInfo: true, conditionText: SIZE_INFO,
                title: `${short(e.table)}.${e.column}: ${e.from} → ${e.to} rewrites the table`, explanation: "PostgreSQL rewrites every row (and rebuilds every index on the table) under an ACCESS EXCLUSIVE lock.",
                consequences: "The table is unavailable for reads and writes for the whole rewrite, and disk usage temporarily doubles.",
                recommendation: "Add a new column of the target type, backfill in batches, switch the application, then drop the old column." }];
    }),
};
const PL003 = {
    id: "PL003", category: "performance", title: "ADD COLUMN with a default that rewrites the table", defaultSeverity: "medium",
    description: "A volatile default (or any default before PostgreSQL 11) rewrites the table.",
    evaluate: (ctx) => of(ctx, "column.add").filter((e) => existing(ctx, e.tableId) && e.column.default !== undefined && (e.column.defaultVolatile || ctx.pgVersion < 11)).map((e) => ({
        stmt: e.stmt, object: { kind: "column", name: `${e.table}.${e.column.name}` }, conditional: true, requiresDatabaseInfo: true, conditionText: SIZE_INFO,
        title: `Default ${e.column.default} forces a rewrite of ${short(e.table)}`, explanation: e.column.defaultVolatile ? "Volatile defaults must be evaluated per row, so PostgreSQL rewrites the table." : `PostgreSQL ${ctx.pgVersion} rewrites the table for any default (fast defaults arrived in 11).`,
        consequences: "The table is locked against reads and writes during the rewrite.", recommendation: "Add the column without a default, set the default separately (new rows only), and backfill existing rows in batches.",
        saferSql: `ALTER TABLE ${q(short(e.table))} ADD COLUMN ${q(e.column.name)} ${e.column.type};\nALTER TABLE ${q(short(e.table))} ALTER COLUMN ${q(e.column.name)} SET DEFAULT ${e.column.default};\n-- backfill existing rows in batches`,
    })),
};
const PL004 = {
    id: "PL004", category: "performance", title: "ACCESS EXCLUSIVE lock without lock_timeout", defaultSeverity: "low",
    description: "A statement queues for an ACCESS EXCLUSIVE lock with no lock_timeout set.",
    evaluate: (ctx) => {
        const risky = ctx.effects.filter((e) => "tableId" in e && existing(ctx, e.tableId) && (0, lock_1.lockFor)(e).mode === "ACCESS EXCLUSIVE" && !ctx.lockTimeoutSetBefore(e.stmt));
        const first = risky[0];
        if (!first)
            return [];
        const stmts = [...new Set(risky.map((e) => e.stmt + 1))];
        return [{ stmt: first.stmt, object: { kind: "script", name: "lock_timeout" }, conditional: true, requiresDatabaseInfo: true, conditionText: "Only matters when the table is busy.",
                title: "No lock_timeout before ACCESS EXCLUSIVE statements", explanation: `Statements ${stmts.join(", ")} need an ACCESS EXCLUSIVE lock. While waiting for it they block every query that arrives afterwards (lock queue).`,
                consequences: "One long-running transaction can make the migration wait, and during the wait the table appears frozen to all other sessions.", recommendation: "Set a short lock_timeout and retry on failure.", saferSql: "SET lock_timeout = '2s';" }];
    },
};
const PL005 = {
    id: "PL005", category: "performance", title: "CONCURRENTLY inside a transaction block", defaultSeverity: "high",
    description: "CREATE/DROP INDEX CONCURRENTLY cannot run inside BEGIN … COMMIT.",
    evaluate: (ctx) => [...of(ctx, "index.create"), ...of(ctx, "index.drop")].filter((e) => e.concurrently && ctx.inTransaction(e.stmt)).map((e) => ({
        stmt: e.stmt, object: { kind: "index", name: e.index.name }, title: `${e.index.name}: CONCURRENTLY cannot run in a transaction`, explanation: "The script wraps this statement in BEGIN … COMMIT.",
        consequences: "PostgreSQL rejects it with SQLSTATE 25001 (active_sql_transaction), aborting the whole transaction.", recommendation: "Run concurrent index operations outside the transaction block, as separate migration steps. Many migration tools need a 'no transaction' flag for this.",
    })),
};
const PL006 = {
    id: "PL006", category: "performance", title: "Table-rewriting maintenance command", defaultSeverity: "high",
    description: "VACUUM FULL, CLUSTER or REINDEX without CONCURRENTLY.",
    evaluate: (ctx) => ctx.statements.filter((s) => s.status === "unsupported").flatMap((s) => {
        const t = s.text.replace(/\s+/g, " ");
        const hit = s.kind === "ClusterStmt" ? "CLUSTER" : s.kind === "VacuumStmt" && /^VACUUM\s*(\(.*\bFULL\b.*\)|FULL)/i.test(t) ? "VACUUM FULL" : s.kind === "ReindexStmt" && !/CONCURRENTLY/i.test(t) ? "REINDEX" : undefined;
        return hit ? [{ stmt: s.index, object: { kind: "statement", name: hit }, conditional: true, requiresDatabaseInfo: true, conditionText: SIZE_INFO, title: `${hit} locks the table`, explanation: `${hit} rewrites the table or its indexes under an ACCESS EXCLUSIVE (or SHARE) lock.`, consequences: "The table is unavailable for the duration, and extra disk space equal to the table is needed.", recommendation: hit === "REINDEX" ? "Use REINDEX … CONCURRENTLY (PostgreSQL 12+)." : "Use pg_repack, or schedule a maintenance window." }] : [];
    }),
};
const PL007 = {
    id: "PL007", category: "performance", title: "Several exclusive locks held in one transaction", defaultSeverity: "medium",
    description: "Multiple ACCESS EXCLUSIVE statements inside one explicit transaction hold their locks until commit.",
    evaluate: (ctx) => {
        const locked = ctx.effects.filter((e) => "tableId" in e && existing(ctx, e.tableId) && (0, lock_1.lockFor)(e).mode === "ACCESS EXCLUSIVE" && ctx.inTransaction(e.stmt));
        const tables = new Set(locked.map((e) => e.table));
        return locked.length >= 2 && locked[0] ? [{ stmt: locked[0].stmt, object: { kind: "script", name: "transaction" }, conditional: true, requiresDatabaseInfo: true, conditionText: SIZE_INFO,
                title: `${locked.length} exclusive locks on ${tables.size} table${tables.size > 1 ? "s" : ""} held until COMMIT`, explanation: "Locks acquired by earlier statements are not released until the transaction ends.", consequences: "Each table stays unavailable until the last statement finishes, and lock-ordering conflicts can cause deadlocks.", recommendation: "Split the migration into smaller transactions, one table at a time." }] : [];
    },
};
const PL008 = {
    id: "PL008", category: "performance", title: "Constraint validation scans the table", defaultSeverity: "low",
    description: "VALIDATE CONSTRAINT reads every row.",
    evaluate: (ctx) => of(ctx, "constraint.validate").filter((e) => existing(ctx, e.tableId)).map((e) => ({
        stmt: e.stmt, object: { kind: "constraint", name: `${e.table}.${e.constraint.name}` }, conditional: true, requiresDatabaseInfo: true, conditionText: SIZE_INFO,
        title: `Validating ${e.constraint.name} scans ${short(e.table)}`, explanation: "VALIDATE CONSTRAINT takes a SHARE UPDATE EXCLUSIVE lock and reads the whole table.", consequences: "Normal reads and writes continue, but the scan adds I/O load and DDL on the table waits.", recommendation: "Run it off-peak.",
    })),
};
// ───────────────────────────── Dependencies ─────────────────────────────
const DP001 = {
    id: "DP001", category: "dependencies", title: "Dropping a table that other tables reference", defaultSeverity: "high",
    description: "Dropped/truncated table is the target of foreign keys.",
    evaluate: (ctx) => [...of(ctx, "table.drop"), ...of(ctx, "table.truncate")].filter((e) => existing(ctx, e.tableId)).flatMap((e) => {
        const referrers = Object.values(ctx.baseline.tables).flatMap((t) => t.constraints.filter((c) => c.kind === "f" && c.refTable === e.table && t.id !== e.tableId).map((c) => `${t.name}.${c.name}`));
        if (!referrers.length)
            return [];
        return [{ stmt: e.stmt, object: { kind: "table", name: e.table }, title: `${short(e.table)} is referenced by ${referrers.length} foreign key${referrers.length > 1 ? "s" : ""}`,
                explanation: `Referenced by: ${referrers.join(", ")}.`, consequences: e.kind === "table.drop" ? "Without CASCADE the DROP fails; with CASCADE those constraints are removed and the referencing tables lose integrity checks." : "TRUNCATE fails unless every referencing table is truncated too (or CASCADE is used).",
                recommendation: "Drop the foreign keys explicitly first, in a separate reviewed step, and make sure referencing tables no longer need the relationship." }];
    }),
};
const DP002 = {
    id: "DP002", category: "dependencies", title: "Dropped column is used by other objects", defaultSeverity: "high",
    description: "Dropping a column removes indexes, constraints or views that use it.",
    evaluate: (ctx) => of(ctx, "column.drop").filter((e) => e.cascaded.length > 0 && existing(ctx, e.column.id)).map((e) => ({
        stmt: e.stmt, object: { kind: "column", name: `${e.table}.${e.column.name}` }, title: `Dropping ${e.column.name} also removes ${e.cascaded.length} dependent object${e.cascaded.length > 1 ? "s" : ""}`,
        explanation: e.cascaded.map((c) => `${c.kind} ${c.name} (${c.reason === "cascade" ? "CASCADE" : "dropped automatically"})`).join("; "), consequences: "Queries relying on those indexes may become slow, and constraints stop being enforced.", recommendation: "Review and drop dependent objects explicitly so the effect is visible in code review.",
    })),
};
const DP003 = {
    id: "DP003", category: "dependencies", title: "Renamed column is used by a view", defaultSeverity: "medium",
    description: "A column rename leaves dependent views exposing the old column name.",
    evaluate: (ctx) => of(ctx, "column.rename").filter((e) => existing(ctx, e.columnId)).flatMap((e) => {
        const views = Object.values(ctx.baseline.views).filter((v) => v.deps.some((d) => d.table === e.table && d.column === e.from));
        return views.length ? [{ stmt: e.stmt, object: { kind: "column", name: `${e.table}.${e.from}` }, title: `${views.map((v) => v.name).join(", ")} use${views.length === 1 ? "s" : ""} the renamed column`,
                explanation: "PostgreSQL keeps views working after a rename (they track the column internally), but the view's output column keeps its old name.", consequences: "Queries against the view that reference the new name fail; those using the old name keep working, which can hide the inconsistency.", recommendation: "Recreate the views with the new column name using CREATE OR REPLACE VIEW (or an explicit alias)." }] : [];
    }),
};
const DP004 = {
    id: "DP004", category: "dependencies", title: "Dropping a type or sequence that is in use", defaultSeverity: "high",
    description: "Enum or sequence dropped while columns still use it.",
    evaluate: (ctx) => [
        ...of(ctx, "enum.drop").flatMap((e) => { const users = Object.values(ctx.baseline.tables).flatMap((t) => t.columns.filter((c) => c.type.replace(/\[\]$/, "") === `${e.enum.schema}.${e.enum.name}`).map((c) => `${t.name}.${c.name}`)); return users.length ? [{ stmt: e.stmt, object: { kind: "enum", name: e.enum.name }, title: `Enum ${e.enum.name} is used by ${users.length} column${users.length > 1 ? "s" : ""}`, explanation: users.join(", "), consequences: "With CASCADE those columns (and their data) are dropped.", recommendation: "Convert the columns to another type first." }] : []; }),
        ...of(ctx, "sequence.drop").flatMap((e) => { const users = Object.values(ctx.baseline.tables).flatMap((t) => t.columns.filter((c) => c.default?.includes(`'${e.sequence.name}'`)).map((c) => `${t.name}.${c.name}`)); return users.length ? [{ stmt: e.stmt, object: { kind: "sequence", name: e.sequence.name }, title: `Sequence ${e.sequence.name} feeds ${users.length} column default${users.length > 1 ? "s" : ""}`, explanation: users.join(", "), consequences: "Inserts that rely on the default fail once the sequence is gone.", recommendation: "Drop the defaults first, or switch the columns to identity." }] : []; }),
    ],
};
const DP005 = {
    id: "DP005", category: "dependencies", title: "Change may break a foreign key relationship", defaultSeverity: "high",
    description: "Dropping the key a foreign key depends on, or changing the type of a key column.",
    evaluate: (ctx) => [
        ...of(ctx, "constraint.drop").filter((e) => e.cascaded.length > 0 && existing(ctx, e.constraint.id)).map((e) => ({ stmt: e.stmt, object: { kind: "constraint", name: `${e.table}.${e.constraint.name}` }, title: `Dropping ${e.constraint.name} also drops ${e.cascaded.length} foreign key${e.cascaded.length > 1 ? "s" : ""}`, explanation: e.cascaded.map((c) => c.name).join(", "), consequences: "Referencing tables lose their integrity guarantee.", recommendation: "Re-create the keys against a replacement unique index before removing this one." })),
        ...of(ctx, "column.type").filter((e) => existing(ctx, e.columnId)).flatMap((e) => {
            const t = ctx.baseline.tables[e.table];
            if (!t)
                return [];
            const inFk = t.constraints.some((c) => c.kind === "f" && c.columns.includes(e.column)) || Object.values(ctx.baseline.tables).some((o) => o.constraints.some((c) => c.kind === "f" && c.refTable === e.table && (c.refColumns ?? []).includes(e.column)));
            return inFk ? [{ stmt: e.stmt, severity: "medium", object: { kind: "column", name: `${e.table}.${e.column}` }, title: `${e.column} takes part in a foreign key`, explanation: `Changing its type to ${e.to} requires the other side of the relationship to stay compatible.`, consequences: "A mismatch makes the statement fail, or forces comparisons that cannot use indexes.", recommendation: "Alter both sides in the same migration, referencing side first when widening." }] : [];
        }),
    ],
};
const DP006 = {
    id: "DP006", category: "dependencies", title: "Statement would fail", defaultSeverity: "critical",
    description: "PostgreSQL would reject the statement against the schema as it stands at that point of the script.",
    evaluate: (ctx) => ctx.statements.filter((s) => s.status === "error").map((s) => ({
        stmt: s.index, object: { kind: "statement", name: s.kind }, title: "This statement would fail", explanation: s.message ?? "The statement is invalid for the current schema.",
        consequences: "The migration aborts at this statement (and rolls back, if it runs in a transaction). Later statements were analysed as if this one had not run.", recommendation: "Fix the statement or the order of statements. The analysis continued with the schema unchanged by this statement.",
    })),
};
// ───────────────────────────── General ─────────────────────────────
const OPAQUE_TEXT = { DoStmt: "DO block", CreateFunctionStmt: "CREATE FUNCTION / PROCEDURE", CallStmt: "CALL", CreateTrigStmt: "CREATE TRIGGER", CreateExtensionStmt: "CREATE EXTENSION", CopyStmt: "COPY" };
const GEN002 = {
    id: "GEN002", category: "general", title: "Code or extension that cannot be analysed", defaultSeverity: "medium",
    description: "DO blocks, functions, triggers, extensions and COPY run arbitrary logic.",
    evaluate: (ctx) => ctx.statements.filter((s) => OPAQUE_TEXT[s.kind]).map((s) => ({
        stmt: s.index, object: { kind: "statement", name: OPAQUE_TEXT[s.kind] ?? s.kind }, indeterminate: true, title: `${OPAQUE_TEXT[s.kind]} cannot be analysed statically`,
        explanation: "Its effect depends on code or data that static analysis does not execute.", consequences: "Any schema change, data change or lock it causes is invisible to this analysis. It is not assumed to be safe.", recommendation: "Review it manually, and test it in a real PostgreSQL rehearsal once one is available.",
    })),
};
const GEN001 = {
    id: "GEN001", category: "general", title: "Unsupported statement", defaultSeverity: "medium",
    description: "Valid SQL that this engine does not model; its effect is unknown.",
    evaluate: (ctx) => ctx.statements.filter((s) => s.status === "unsupported" && !OPAQUE_TEXT[s.kind] && !["ClusterStmt", "VacuumStmt", "ReindexStmt"].includes(s.kind)).map((s) => ({
        stmt: s.index, object: { kind: "statement", name: s.kind }, indeterminate: true, title: `${s.kind} is not analysed`, explanation: s.message ?? "The engine does not model this statement.",
        consequences: "Its effect on the schema, data and locks is unknown, so the proposed schema may differ from what PostgreSQL would produce. It is not assumed to be safe.", recommendation: "Review manually. Statements unsupported by the engine are listed in the report's limitations.",
    })),
};
const INF001 = {
    id: "INF001", category: "general", title: "Low-risk pattern", defaultSeverity: "info",
    description: "Additive changes that are generally safe on PostgreSQL 11+.",
    evaluate: (ctx) => [
        ...of(ctx, "column.add").filter((e) => existing(ctx, e.tableId) && e.column.nullable && !e.column.defaultVolatile && (e.column.default === undefined || ctx.pgVersion >= 11)).map((e) => ({ stmt: e.stmt, severity: "info", object: { kind: "column", name: `${e.table}.${e.column.name}` }, title: `Add nullable column ${e.column.name}`, explanation: "Adding a nullable column (with or without a constant default) is a catalog-only change on PostgreSQL 11+.", consequences: "A very brief ACCESS EXCLUSIVE lock; it still queues behind long-running transactions.", recommendation: "Set a lock_timeout so the statement fails fast instead of queueing." })),
        ...of(ctx, "index.create").filter((e) => e.concurrently && existing(ctx, e.tableId)).map((e) => ({ stmt: e.stmt, severity: "info", object: { kind: "index", name: e.index.name }, title: `Index ${e.index.name} built concurrently`, explanation: "CREATE INDEX CONCURRENTLY does not block writes.", consequences: "Takes longer and leaves an INVALID index if it fails.", recommendation: "Check for invalid indexes afterwards (pg_index.indisvalid)." })),
        ...of(ctx, "constraint.add").filter((e) => e.constraint.notValid && existing(ctx, e.tableId)).map((e) => ({ stmt: e.stmt, severity: "info", object: { kind: "constraint", name: `${e.table}.${e.constraint.name}` }, title: `${e.constraint.name} added NOT VALID`, explanation: "Existing rows are not checked; only new writes are.", consequences: "Run VALIDATE CONSTRAINT later to verify existing rows.", recommendation: "Schedule the validation." })),
        ...of(ctx, "table.create").map((e) => ({ stmt: e.stmt, severity: "info", object: { kind: "table", name: e.table }, title: `Create table ${short(e.table)}`, explanation: "A new table cannot affect existing data.", consequences: "None for existing workloads.", recommendation: "—" })),
    ],
};
exports.RULES = [DL001, DL002, DL003, DL004_005, DL006, DL007, DI001, DI002, DI003, DI004, DI005, DI006, DI007, DI008, DI009, PL001, PL002, PL003, PL004, PL005, PL006, PL007, PL008, DP001, DP002, DP003, DP004, DP005, DP006, GEN001, GEN002, INF001];
