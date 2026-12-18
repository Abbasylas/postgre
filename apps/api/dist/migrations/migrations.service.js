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
exports.MigrationsService = void 0;
const errors_1 = require("../http/errors");
const common_1 = require("@nestjs/common");
const repository_provider_1 = require("../repositories/repository.provider");
const utils_1 = require("../common/utils");
let MigrationsService = class MigrationsService {
    repositories;
    constructor(repositories) {
        this.repositories = repositories;
    }
    async baseFor(actor, projectId, given) {
        const r = await this.repositories.get();
        if (given) {
            const s = (0, utils_1.must)(await r.snapshots.get(actor, given), "Schema snapshot");
            if (s.projectId !== projectId)
                throw new errors_1.AppError("BAD_REQUEST", "The schema snapshot belongs to a different project.");
            return s.id;
        }
        const latest = await r.snapshots.latest(actor, projectId);
        if (!latest)
            throw new errors_1.AppError("BAD_REQUEST", "Import a baseline schema into the project before creating a migration.");
        return latest.id;
    }
    async withLatestRun(actor, m) {
        const r = await this.repositories.get();
        const [version, run] = await Promise.all([r.migrations.getVersion(actor, m.currentVersionId), r.analyses.latestForVersion(actor, m.currentVersionId)]);
        return {
            ...m,
            currentVersion: version,
            latestRun: run && {
                id: run.id,
                status: run.status,
                startedAt: run.startedAt,
                score: run.result?.score.score ?? null,
                band: run.result?.score.band ?? null,
                findings: run.result?.findings.length ?? null,
                error: run.error,
            },
        };
    }
    async listMigrations(actor, projectId, p) {
        const r = await this.repositories.get();
        const page = (0, utils_1.must)(await r.migrations.list(actor, projectId, { ...p, status: p.status }), "Project");
        return { ...page, items: await Promise.all(page.items.map((m) => this.withLatestRun(actor, m))) };
    }
    async getMigration(actor, id) {
        const r = await this.repositories.get();
        return this.withLatestRun(actor, (0, utils_1.must)(await r.migrations.get(actor, id), "Migration"));
    }
    async createMigration(actor, projectId, body) {
        const r = await this.repositories.get();
        (0, utils_1.must)(await r.projects.get(actor, projectId), "Project");
        (0, utils_1.assertSqlSize)(body.sql);
        const base = await this.baseFor(actor, projectId, body.baseSnapshotId);
        const created = (0, utils_1.must)(await r.migrations.create(actor, projectId, { name: body.name, sql: body.sql, baseSnapshotId: base }), "Project");
        await r.activity.record(actor, projectId, { type: "migration.created", subjectType: "migration", subjectId: created.migration.id, message: `Created migration “${created.migration.name}”` });
        return this.withLatestRun(actor, created.migration);
    }
    async updateMigration(actor, id, body) {
        const r = await this.repositories.get();
        let m = (0, utils_1.must)(await r.migrations.get(actor, id), "Migration");
        if (body.name !== undefined && body.name !== m.name)
            m = (0, utils_1.must)(await r.migrations.rename(actor, id, body.name), "Migration");
        if (body.sql !== undefined || body.baseSnapshotId !== undefined) {
            const current = (0, utils_1.must)(await r.migrations.getVersion(actor, m.currentVersionId), "Migration version");
            const sql = body.sql ?? current.sql;
            (0, utils_1.assertSqlSize)(sql);
            const base = await this.baseFor(actor, m.projectId, body.baseSnapshotId ?? current.baseSnapshotId);
            if (sql !== current.sql || base !== current.baseSnapshotId) {
                m = (0, utils_1.must)((await r.migrations.addVersion(actor, id, { sql, baseSnapshotId: base }))?.migration, "Migration");
                await r.activity.record(actor, m.projectId, { type: "migration.versioned", subjectType: "migration", subjectId: id, message: `Saved a new version of “${m.name}”` });
            }
        }
        return this.withLatestRun(actor, m);
    }
    async deleteMigration(actor, id) {
        const r = await this.repositories.get();
        const m = (0, utils_1.must)(await r.migrations.get(actor, id), "Migration");
        await r.migrations.delete(actor, id);
        await r.activity.record(actor, m.projectId, { type: "migration.deleted", subjectType: "migration", subjectId: id, message: `Deleted migration “${m.name}”` });
    }
    async listVersions(actor, id) {
        const r = await this.repositories.get();
        return (0, utils_1.must)(await r.migrations.versions(actor, id), "Migration");
    }
};
exports.MigrationsService = MigrationsService;
exports.MigrationsService = MigrationsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(repository_provider_1.RepositoryProvider)),
    __metadata("design:paramtypes", [repository_provider_1.RepositoryProvider])
], MigrationsService);
