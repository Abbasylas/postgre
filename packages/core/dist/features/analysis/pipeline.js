"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ENGINE_VERSION = void 0;
exports.analyzeMigration = analyzeMigration;
const model_1 = require("../schema/model");
const planner_1 = require("../rollback/planner");
const apply_1 = require("./apply");
const dependencies_1 = require("./dependencies");
const diff_1 = require("./diff");
const lock_1 = require("./lock");
const engine_1 = require("./rules/engine");
const score_1 = require("./score");
const validate_static_1 = require("./validate-static");
exports.ENGINE_VERSION = "1.0.0";
function analyzeMigration({ baseline, statements, pgVersion, ruleConfig = {} }) {
    const { model: proposed, results } = (0, apply_1.applyStatements)(baseline, statements, pgVersion);
    const effects = results.flatMap((r) => r.effects);
    const diff = (0, diff_1.diffModels)(baseline, proposed);
    const dependencies = (0, dependencies_1.analyzeDependencies)(baseline, results);
    const tracker = (0, engine_1.scriptTracker)(results);
    const findings = (0, engine_1.runRules)({ baseline, proposed, statements: results, effects, graph: (0, dependencies_1.buildGraph)(baseline), pgVersion, baselineIds: (0, model_1.allIds)(baseline), ...tracker }, ruleConfig);
    const score = (0, score_1.scoreFindings)(findings);
    const rollback = (0, planner_1.planRollback)(effects);
    const validations = (0, validate_static_1.validateStatic)(baseline, proposed, results, diff);
    const analyzed = results.map((r) => {
        const locks = r.effects.map(lock_1.lockFor).filter((l) => l.mode !== "NONE");
        const top = locks.sort((a, b) => ["NONE", "ROW EXCLUSIVE", "SHARE UPDATE EXCLUSIVE", "SHARE", "SHARE ROW EXCLUSIVE", "EXCLUSIVE", "ACCESS EXCLUSIVE"].indexOf(b.mode) - ["NONE", "ROW EXCLUSIVE", "SHARE UPDATE EXCLUSIVE", "SHARE", "SHARE ROW EXCLUSIVE", "EXCLUSIVE", "ACCESS EXCLUSIVE"].indexOf(a.mode))[0];
        return { ...r, lock: top };
    });
    return { engineVersion: exports.ENGINE_VERSION, rulesetVersion: score_1.RULESET_VERSION, evidence: "static_analysis", pgVersion, statements: analyzed, proposedSchema: proposed, diff, dependencies, findings, score, rollback, validations, limitations: buildLimitations(results) };
}
function buildLimitations(results) {
    const out = [
        "Static analysis only: no SQL was executed and no PostgreSQL server was contacted.",
        "The proposed schema is a simulation computed by this tool's schema model, not the result of running the migration.",
        "Row counts, table sizes, data contents, lock durations and query performance are unknown; findings that depend on them are marked conditional.",
        "The risk score is a heuristic ranking, not a guarantee that a migration is safe or unsafe.",
        "Ownership, privileges, extensions, triggers, functions, partitioning and inheritance are not modelled.",
    ];
    const unsupported = results.filter((r) => r.status === "unsupported");
    if (unsupported.length)
        out.push(`${unsupported.length} statement(s) are not modelled and their effects are unknown: ${unsupported.map((r) => `#${r.index + 1} ${r.kind}`).join(", ")}.`);
    const errors = results.filter((r) => r.status === "error");
    if (errors.length)
        out.push(`${errors.length} statement(s) would be rejected by PostgreSQL; the proposed schema was computed without them.`);
    return out;
}
