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
exports.ProjectsService = void 0;
const errors_1 = require("../http/errors");
const common_1 = require("@nestjs/common");
const repository_provider_1 = require("../repositories/repository.provider");
const utils_1 = require("../common/utils");
let ProjectsService = class ProjectsService {
    repositories;
    constructor(repositories) {
        this.repositories = repositories;
    }
    async listProjects(actor, p) {
        const r = await this.repositories.get();
        const page = await r.projects.list(actor, p);
        const migrations = await r.migrations.listAll(actor);
        return { ...page, items: page.items.map((x) => ({ ...x, migrationCount: migrations.filter((m) => m.projectId === x.id).length })) };
    }
    async getProject(actor, id) {
        const r = await this.repositories.get();
        const p = (0, utils_1.must)(await r.projects.get(actor, id), "Project");
        const [snapshots, appVersions, migrations] = await Promise.all([r.snapshots.list(actor, id), r.appVersions.list(actor, id), r.migrations.list(actor, id, { page: 1, pageSize: 1 })]);
        return { ...p, snapshotCount: snapshots?.length ?? 0, appVersionCount: appVersions?.length ?? 0, migrationCount: migrations?.total ?? 0 };
    }
    async createProject(actor, input) {
        const r = await this.repositories.get();
        const p = await r.projects.create(actor, input);
        await r.activity.record(actor, p.id, { type: "project.created", subjectType: "project", subjectId: p.id, message: `Created project “${p.name}”` });
        return p;
    }
    async updateProject(actor, id, patch) {
        const r = await this.repositories.get();
        const p = (0, utils_1.must)(await r.projects.update(actor, id, patch), "Project");
        const what = patch.archived === true ? "Archived" : patch.archived === false ? "Restored" : "Updated";
        await r.activity.record(actor, id, { type: "project.updated", subjectType: "project", subjectId: id, message: `${what} project “${p.name}”` });
        return p;
    }
    /** Deleting is destructive: the caller must repeat the project's exact name. */
    async deleteProject(actor, id, confirm) {
        const r = await this.repositories.get();
        const p = (0, utils_1.must)(await r.projects.get(actor, id), "Project");
        if (confirm !== p.name)
            throw new errors_1.AppError("BAD_REQUEST", "To delete a project, pass ?confirm=<exact project name>.");
        await r.projects.delete(actor, id);
    }
};
exports.ProjectsService = ProjectsService;
exports.ProjectsService = ProjectsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(repository_provider_1.RepositoryProvider)),
    __metadata("design:paramtypes", [repository_provider_1.RepositoryProvider])
], ProjectsService);
