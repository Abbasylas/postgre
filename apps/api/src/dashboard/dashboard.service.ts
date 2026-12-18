import type { Actor } from "../actor";
import { Inject, Injectable } from "@nestjs/common";
import { RepositoryProvider } from "../repositories/repository.provider";

@Injectable()
export class DashboardService {
  constructor(@Inject(RepositoryProvider) private readonly repositories: RepositoryProvider) {}

  /** Everything here is derived from stored analysis runs. Counts are real; nothing is invented. */
  async getDashboard(actor: Actor) {
    const r = await this.repositories.get();
    const [projects, archived, migrations, runs, activity] = await Promise.all([
      r.projects.list(actor, { page: 1, pageSize: 100 }),
      r.projects.list(actor, { page: 1, pageSize: 1, archived: true }),
      r.migrations.listAll(actor),
      r.analyses.recent(actor, 500),
      r.activity.recent(actor, 12),
    ]);
    const projectName = new Map(projects.items.map((p) => [p.id, p.name]));
    const latestByVersion = new Map(runs.map((x) => [x.migrationVersionId, x]));
    const rows = migrations.map((m) => {
      const run = latestByVersion.get(m.currentVersionId);
      return { id: m.id, name: m.name, projectId: m.projectId, projectName: projectName.get(m.projectId) ?? "", status: m.status, updatedAt: m.updatedAt, score: run?.result?.score.score ?? null, band: run?.result?.score.band ?? null, findings: run?.result?.findings.length ?? 0, rollback: run?.result?.rollback.feasibility ?? null };
    });
    const band = { low: 0, moderate: 0, high: 0, critical: 0, unanalysed: 0 };
    for (const x of rows) band[x.band ?? "unanalysed"]++;
    const status: Record<string, number> = {};
    for (const m of migrations) status[m.status] = (status[m.status] ?? 0) + 1;
    return {
      totals: { projects: projects.total, archivedProjects: archived.total, migrations: migrations.length, analyses: runs.length },
      riskDistribution: band,
      statusCounts: status,
      needsAttention: rows.filter((x) => x.band === "high" || x.band === "critical").sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 6),
      recentMigrations: [...rows].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 8),
      history: runs.slice(0, 30).map((x) => ({ at: x.startedAt, score: x.result?.score.score ?? null, status: x.status })).reverse(),
      recentActivity: activity,
      evidence: "static_analysis",
    };
  }
}
