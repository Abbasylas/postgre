"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DashboardService = void 0;
const common_1 = require("@nestjs/common");
const repository_provider_1 = require("../repositories/repository.provider");
let DashboardService = class DashboardService {
    repositories;
    constructor(repositories) {
        this.repositories = repositories;
    }
    /** Everything here is derived from stored analysis runs. Counts are real; nothing is invented. */
    async getDashboard(actor) {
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
        for (const x of rows)
            band[x.band ?? "unanalysed"]++;
        const status = {};
        for (const m of migrations)
            status[m.status] = (status[m.status] ?? 0) + 1;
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
};
exports.DashboardService = DashboardService;
exports.DashboardService = DashboardService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(repository_provider_1.RepositoryProvider)),
    __metadata("design:paramtypes", [repository_provider_1.RepositoryProvider])
], DashboardService);
