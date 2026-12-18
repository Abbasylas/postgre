"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.importSchema = importSchema;
const parse_1 = require("../../lib/sql/parse");
const apply_1 = require("../analysis/apply");
const model_1 = require("./model");
/**
 * Builds a schema model from DDL by applying it to an empty model with the same engine used for
 * migrations (one interpreter for import and analysis). Nothing is executed.
 * Data statements and session settings in dumps are ignored without a warning; everything else the
 * engine cannot model is reported rather than skipped silently.
 */
async function importSchema(sql, pgVersion, limits = parse_1.DEFAULT_LIMITS) {
    const parsed = await (0, parse_1.parseSql)(sql, limits);
    if (!parsed.ok)
        return { ok: false, error: parsed.error };
    const { model, results } = (0, apply_1.applyStatements)((0, model_1.emptyModel)(), parsed.statements, pgVersion);
    const warnings = results
        .filter((r) => r.status !== "applied")
        .map((r) => ({ statement: r.index, line: r.startLine, kind: r.kind, message: r.message ?? "", severity: r.status === "error" ? "error" : "unsupported" }));
    return { ok: true, model, warnings, statementCount: results.length };
}
