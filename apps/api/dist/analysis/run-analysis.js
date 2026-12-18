"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runAnalysis = runAnalysis;
const errors_1 = require("../http/errors");
const pipeline_1 = require("@mrs/core/features/analysis/pipeline");
const score_1 = require("@mrs/core/features/analysis/score");
const simulate_1 = require("@mrs/core/features/compat/simulate");
const parse_1 = require("@mrs/core/lib/sql/parse");
const utils_1 = require("../common/utils");
/** Takes the repositories explicitly so the demo seeder can call it while the repositories are still being built. */
async function runAnalysis(r, actor, migrationId, versionId) {
    const migration = (0, utils_1.must)(await r.migrations.get(actor, migrationId), "Migration");
    const version = (0, utils_1.must)(await r.migrations.getVersion(actor, versionId ?? migration.currentVersionId), "Migration version");
    if (version.migrationId !== migrationId)
        throw new errors_1.AppError("NOT_FOUND", "Migration version not found.");
    const project = (0, utils_1.must)(await r.projects.get(actor, migration.projectId), "Project");
    const base = (0, utils_1.must)(await r.snapshots.get(actor, version.baseSnapshotId), "Baseline schema");
    await r.migrations.setStatus(actor, migrationId, "analyzing");
    const startedAt = new Date().toISOString();
    const common = { migrationVersionId: version.id, engineVersion: pipeline_1.ENGINE_VERSION, rulesetVersion: score_1.RULESET_VERSION, ruleConfig: project.ruleConfig, startedAt };
    const parsed = await (0, parse_1.parseSql)(version.sql, (0, utils_1.limits)());
    let run;
    if (!parsed.ok) {
        run = await r.analyses.create(actor, { ...common, status: "failed", result: null, compat: null, error: parsed.error, finishedAt: new Date().toISOString() });
        await r.migrations.setStatus(actor, migrationId, "analysis_failed");
    }
    else {
        const result = (0, pipeline_1.analyzeMigration)({ baseline: base.model, statements: parsed.statements, pgVersion: project.pgVersion, ruleConfig: project.ruleConfig });
        let compat = null;
        const [stages, appVersions] = await Promise.all([r.migrations.getRollout(actor, version.id), r.appVersions.list(actor, project.id)]);
        if (stages && stages.length && appVersions && appVersions.length) {
            compat = await (0, simulate_1.simulateRollout)(base.model, parsed.statements, appVersions, stages, project.pgVersion);
        }
        run = await r.analyses.create(actor, { ...common, status: "succeeded", result, compat, error: null, finishedAt: new Date().toISOString() });
        await r.migrations.setStatus(actor, migrationId, "analyzed");
        await r.activity.record(actor, project.id, {
            type: "analysis.completed",
            subjectType: "analysis",
            subjectId: run.id,
            message: `Analysed “${migration.name}”: risk ${result.score.score}/100 (${result.score.band}), ${result.findings.length} finding(s)`,
        });
    }
    return (0, utils_1.must)(run, "Migration");
}
