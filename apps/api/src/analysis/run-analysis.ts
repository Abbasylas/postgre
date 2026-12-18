import type { Actor } from "../actor";
import { AppError } from "../http/errors";
import type { Repositories } from "../repositories/types";
import { ENGINE_VERSION, analyzeMigration } from "@mrs/core/features/analysis/pipeline";
import { RULESET_VERSION } from "@mrs/core/features/analysis/score";
import { simulateRollout, type CompatResult } from "@mrs/core/features/compat/simulate";
import { parseSql } from "@mrs/core/lib/sql/parse";
import type { AnalysisRun } from "@mrs/core/features/projects/types";
import { limits, must } from "../common/utils";

/** Takes the repositories explicitly so the demo seeder can call it while the repositories are still being built. */
export async function runAnalysis(r: Repositories, actor: Actor, migrationId: string, versionId?: string): Promise<AnalysisRun> {
  const migration = must(await r.migrations.get(actor, migrationId), "Migration");
  const version = must(await r.migrations.getVersion(actor, versionId ?? migration.currentVersionId), "Migration version");
  if (version.migrationId !== migrationId) throw new AppError("NOT_FOUND", "Migration version not found.");
  const project = must(await r.projects.get(actor, migration.projectId), "Project");
  const base = must(await r.snapshots.get(actor, version.baseSnapshotId), "Baseline schema");

  await r.migrations.setStatus(actor, migrationId, "analyzing");
  const startedAt = new Date().toISOString();
  const common = { migrationVersionId: version.id, engineVersion: ENGINE_VERSION, rulesetVersion: RULESET_VERSION, ruleConfig: project.ruleConfig, startedAt };

  const parsed = await parseSql(version.sql, limits());
  let run: AnalysisRun | null;
  if (!parsed.ok) {
    run = await r.analyses.create(actor, { ...common, status: "failed", result: null, compat: null, error: parsed.error, finishedAt: new Date().toISOString() });
    await r.migrations.setStatus(actor, migrationId, "analysis_failed");
  } else {
    const result = analyzeMigration({ baseline: base.model, statements: parsed.statements, pgVersion: project.pgVersion, ruleConfig: project.ruleConfig });
    let compat: CompatResult | null = null;
    const [stages, appVersions] = await Promise.all([r.migrations.getRollout(actor, version.id), r.appVersions.list(actor, project.id)]);
    if (stages && stages.length && appVersions && appVersions.length) {
      compat = await simulateRollout(base.model, parsed.statements, appVersions, stages, project.pgVersion);
    }
    run = await r.analyses.create(actor, { ...common, status: "succeeded", result, compat, error: null, finishedAt: new Date().toISOString() });
    await r.migrations.setStatus(actor, migrationId, "analyzed");
    await r.activity.record(actor, project.id, {
      type: "analysis.completed",
      subjectType: "analysis",
      subjectId: run!.id,
      message: `Analysed “${migration.name}”: risk ${result.score.score}/100 (${result.score.band}), ${result.findings.length} finding(s)`,
    });
  }
  return must(run, "Migration");
}
