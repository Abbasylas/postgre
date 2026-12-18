import "server-only";
import type { Actor } from "../actor";
import { AppError } from "../http/errors";
import { getRepositories } from "../repositories";
import type { Repositories } from "../repositories/types";
import { ENGINE_VERSION, analyzeMigration } from "@/features/analysis/pipeline";
import { RULESET_VERSION } from "@/features/analysis/score";
import { simulateRollout, type CompatResult } from "@/features/compat/simulate";
import { parseSql } from "@/lib/sql/parse";
import type { AnalysisRun } from "@/features/projects/types";
import { limits, must } from "./common";

/**
 * Runs the pure analysis pipeline on the migration's SQL. The SQL is parsed and interpreted as data;
 * it is never executed. A SQL syntax error is a normal, stored outcome (status "failed"), not a 500.
 */
export async function analyzeMigrationVersion(actor: Actor, migrationId: string, versionId?: string): Promise<AnalysisRun> {
  return runAnalysis(await getRepositories(), actor, migrationId, versionId);
}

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

export async function getAnalysis(actor: Actor, migrationId: string, runId?: string): Promise<{ run: AnalysisRun; stale: boolean }> {
  const r = await getRepositories();
  const migration = must(await r.migrations.get(actor, migrationId), "Migration");
  const run = runId ? await r.analyses.get(actor, runId) : await r.analyses.latestForVersion(actor, migration.currentVersionId);
  if (!run) throw new AppError("NOT_FOUND", "This migration has not been analysed yet.");
  const version = must(await r.migrations.getVersion(actor, run.migrationVersionId), "Migration version");
  if (version.migrationId !== migrationId) throw new AppError("NOT_FOUND", "Analysis not found.");
  return { run, stale: run.migrationVersionId !== migration.currentVersionId };
}

export type AnalysisPart = "diff" | "risks" | "dependencies" | "rollback" | "compat";

export async function getAnalysisPart(actor: Actor, migrationId: string, part: AnalysisPart, runId?: string) {
  const { run, stale } = await getAnalysis(actor, migrationId, runId);
  if (!run.result) throw new AppError("PARSE_ERROR", run.error?.message ?? "The SQL could not be parsed.", run.error);
  const r = run.result;
  const data =
    part === "diff" ? r.diff : part === "risks" ? { findings: r.findings, score: r.score } : part === "dependencies" ? r.dependencies : part === "rollback" ? r.rollback : run.compat;
  return { data, meta: { runId: run.id, stale, evidence: part === "compat" ? "static_simulation" : "static_analysis", limitations: r.limitations } };
}

export async function setRollout(actor: Actor, migrationId: string, stages: Parameters<Awaited<ReturnType<typeof getRepositories>>["migrations"]["setRollout"]>[2]) {
  const r = await getRepositories();
  const m = must(await r.migrations.get(actor, migrationId), "Migration");
  await r.migrations.setRollout(actor, m.currentVersionId, stages);
  return stages;
}

export async function getRolloutPlan(actor: Actor, migrationId: string) {
  const r = await getRepositories();
  const m = must(await r.migrations.get(actor, migrationId), "Migration");
  return must(await r.migrations.getRollout(actor, m.currentVersionId), "Migration version");
}
