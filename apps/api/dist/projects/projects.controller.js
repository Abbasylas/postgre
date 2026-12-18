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
exports.ProjectsController = void 0;
const common_1 = require("@nestjs/common");
const actor_guard_1 = require("../http/actor.guard");
const envelope_1 = require("../http/envelope");
const zod_pipe_1 = require("../http/zod.pipe");
const validators_1 = require("../validators");
const projects_service_1 = require("./projects.service");
let ProjectsController = class ProjectsController {
    svc;
    constructor(svc) {
        this.svc = svc;
    }
    async list(actor, q) {
        const { items, ...meta } = await this.svc.listProjects(actor, { page: q.page, pageSize: q.pageSize, q: q.q, environment: q.environment, archived: q.archived });
        return (0, envelope_1.ok)(items, meta);
    }
    async create(actor, b) {
        return (0, envelope_1.ok)(await this.svc.createProject(actor, { ...b, environment: b.environment }));
    }
    async get(actor, id) {
        return (0, envelope_1.ok)(await this.svc.getProject(actor, id));
    }
    async patch(actor, id, b) {
        return (0, envelope_1.ok)(await this.svc.updateProject(actor, id, { ...b, environment: b.environment }));
    }
    /** Destructive: requires ?confirm=<exact project name>. */
    async remove(actor, id, confirm) {
        await this.svc.deleteProject(actor, id, confirm ?? null);
        return (0, envelope_1.ok)({ deleted: true });
    }
};
exports.ProjectsController = ProjectsController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Query)(new zod_pipe_1.ZodPipe(validators_1.listQuery))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], ProjectsController.prototype, "list", null);
__decorate([
    (0, common_1.Post)(),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Body)(new zod_pipe_1.ZodPipe(validators_1.projectCreate))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], ProjectsController.prototype, "create", null);
__decorate([
    (0, common_1.Get)(":id"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], ProjectsController.prototype, "get", null);
__decorate([
    (0, common_1.Patch)(":id"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Body)(new zod_pipe_1.ZodPipe(validators_1.projectPatch))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], ProjectsController.prototype, "patch", null);
__decorate([
    (0, common_1.Delete)(":id"),
    (0, common_1.HttpCode)(200),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Query)("confirm")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], ProjectsController.prototype, "remove", null);
exports.ProjectsController = ProjectsController = __decorate([
    (0, common_1.Controller)("projects"),
    __param(0, (0, common_1.Inject)(projects_service_1.ProjectsService)),
    __metadata("design:paramtypes", [projects_service_1.ProjectsService])
], ProjectsController);
