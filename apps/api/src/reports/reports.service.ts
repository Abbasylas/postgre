import type { Actor } from "../actor";
import { flags } from "../config";
import { AppError } from "../http/errors";
import { Inject, Injectable } from "@nestjs/common";
import { RepositoryProvider } from "../repositories/repository.provider";
import { renderReportHtml, renderReportSql, type ReportInput } from "@mrs/core/features/reports/render";
import { must } from "../common/utils";
import { AnalysisService } from "../analysis/analysis.service";

@Injectable()
export class ReportsService {
  constructor(@Inject(RepositoryProvider) private readonly repositories: RepositoryProvider, @Inject(AnalysisService) private readonly analysis: AnalysisService) {}

  async buildReportInput(actor: Actor, migrationId: string, runId?: string): Promise<ReportInput> {
    const r = await this.repositories.get();
    const { run } = await this.analysis.getAnalysis(actor, migrationId, runId);
    if (!run.result) throw new AppError("PARSE_ERROR", run.error?.message ?? "The SQL could not be parsed, so there is no report.", run.error);
    const version = must(await r.migrations.getVersion(actor, run.migrationVersionId), "Migration version");
    const migration = must(await r.migrations.get(actor, migrationId), "Migration");
    const project = must(await r.projects.get(actor, migration.projectId), "Project");
    return {
      projectName: project.name,
      migrationName: migration.name,
      environment: project.environment,
      pgVersion: project.pgVersion,
      versionNumber: version.version,
      sql: version.sql,
      result: run.result,
      compat: run.compat,
      generatedAt: new Date().toISOString(),
      mode: flags().mode,
    };
  }

  async buildReport(actor: Actor, migrationId: string, format: "json" | "sql" | "html", runId?: string) {
    const input = await this.buildReportInput(actor, migrationId, runId);
    const slug = input.migrationName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "migration";
    if (format === "sql") return { contentType: "text/plain; charset=utf-8", filename: `${slug}-v${input.versionNumber}.sql`, body: renderReportSql(input) };
    if (format === "html") return { contentType: "text/html; charset=utf-8", filename: `${slug}-v${input.versionNumber}.html`, body: renderReportHtml(input) };
    const { sql, ...rest } = input;
    return { contentType: "application/json; charset=utf-8", filename: `${slug}-v${input.versionNumber}.json`, body: JSON.stringify({ ...rest, migrationSql: sql, evidence: "static_analysis" }, null, 2) };
  }
}
