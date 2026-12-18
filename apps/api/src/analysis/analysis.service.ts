import type { Actor } from "../actor";
import { AppError } from "../http/errors";
import { Inject, Injectable } from "@nestjs/common";
import { RepositoryProvider } from "../repositories/repository.provider";
import { runAnalysis } from "./run-analysis";
import type { AnalysisRun, RolloutStage } from "@mrs/core/features/projects/types";
import { limits, must } from "../common/utils";

export type AnalysisPart = "diff" | "risks" | "dependencies" | "rollback" | "compat";

@Injectable()
export class AnalysisService {
  constructor(@Inject(RepositoryProvider) private readonly repositories: RepositoryProvider) {}

  /**
   * Runs the pure analysis pipeline on the migration's SQL. The SQL is parsed and interpreted as data;
   * it is never executed. A SQL syntax error is a normal, stored outcome (status "failed"), not a 500.
   */
  async analyzeMigrationVersion(actor: Actor, migrationId: string, versionId?: string): Promise<AnalysisRun> {
    return runAnalysis(await this.repositories.get(), actor, migrationId, versionId);
  }


  async getAnalysis(actor: Actor, migrationId: string, runId?: string): Promise<{ run: AnalysisRun; stale: boolean }> {
    const r = await this.repositories.get();
    const migration = must(await r.migrations.get(actor, migrationId), "Migration");
    const run = runId ? await r.analyses.get(actor, runId) : await r.analyses.latestForVersion(actor, migration.currentVersionId);
    if (!run) throw new AppError("NOT_FOUND", "This migration has not been analysed yet.");
    const version = must(await r.migrations.getVersion(actor, run.migrationVersionId), "Migration version");
    if (version.migrationId !== migrationId) throw new AppError("NOT_FOUND", "Analysis not found.");
    return { run, stale: run.migrationVersionId !== migration.currentVersionId };
  }


  async getAnalysisPart(actor: Actor, migrationId: string, part: AnalysisPart, runId?: string) {
    const { run, stale } = await this.getAnalysis(actor, migrationId, runId);
    if (!run.result) throw new AppError("PARSE_ERROR", run.error?.message ?? "The SQL could not be parsed.", run.error);
    const r = run.result;
    const data =
      part === "diff" ? r.diff : part === "risks" ? { findings: r.findings, score: r.score } : part === "dependencies" ? r.dependencies : part === "rollback" ? r.rollback : run.compat;
    return { data, meta: { runId: run.id, stale, evidence: part === "compat" ? "static_simulation" : "static_analysis", limitations: r.limitations } };
  }

  async setRollout(actor: Actor, migrationId: string, stages: RolloutStage[]) {
    const r = await this.repositories.get();
    const m = must(await r.migrations.get(actor, migrationId), "Migration");
    await r.migrations.setRollout(actor, m.currentVersionId, stages);
    return stages;
  }

  async getRolloutPlan(actor: Actor, migrationId: string) {
    const r = await this.repositories.get();
    const m = must(await r.migrations.get(actor, migrationId), "Migration");
    return must(await r.migrations.getRollout(actor, m.currentVersionId), "Migration version");
  }
}
