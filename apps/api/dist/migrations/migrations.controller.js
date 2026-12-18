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
exports.MigrationsController = void 0;
const common_1 = require("@nestjs/common");
const analysis_service_1 = require("../analysis/analysis.service");
const actor_guard_1 = require("../http/actor.guard");
const envelope_1 = require("../http/envelope");
const zod_pipe_1 = require("../http/zod.pipe");
const validators_1 = require("../validators");
const migrations_service_1 = require("./migrations.service");
let MigrationsController = class MigrationsController {
    svc;
    analysis;
    constructor(svc, analysis) {
        this.svc = svc;
        this.analysis = analysis;
    }
    async list(actor, id, q) {
        const { items, ...meta } = await this.svc.listMigrations(actor, id, { page: q.page, pageSize: q.pageSize, q: q.q, status: q.status });
        return (0, envelope_1.ok)(items, meta);
    }
    async create(actor, id, b) {
        return (0, envelope_1.ok)(await this.svc.createMigration(actor, id, b));
    }
    async get(actor, id) {
        return (0, envelope_1.ok)(await this.svc.getMigration(actor, id));
    }
    /** A new `sql` never edits history: it appends an immutable version. */
    async patch(actor, id, b) {
        return (0, envelope_1.ok)(await this.svc.updateMigration(actor, id, b));
    }
    async remove(actor, id) {
        await this.svc.deleteMigration(actor, id);
        return (0, envelope_1.ok)({ deleted: true });
    }
    async versions(actor, id) {
        return (0, envelope_1.ok)(await this.svc.listVersions(actor, id));
    }
    async rollout(actor, id) {
        return (0, envelope_1.ok)(await this.analysis.getRolloutPlan(actor, id));
    }
    async setRollout(actor, id, b) {
        return (0, envelope_1.ok)(await this.analysis.setRollout(actor, id, b.stages));
    }
};
exports.MigrationsController = MigrationsController;
__decorate([
    (0, common_1.Get)("projects/:id/migrations"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Query)(new zod_pipe_1.ZodPipe(validators_1.listQuery))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], MigrationsController.prototype, "list", null);
__decorate([
    (0, common_1.Post)("projects/:id/migrations"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Body)(new zod_pipe_1.ZodPipe(validators_1.migrationCreate))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], MigrationsController.prototype, "create", null);
__decorate([
    (0, common_1.Get)("migrations/:id"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], MigrationsController.prototype, "get", null);
__decorate([
    (0, common_1.Patch)("migrations/:id"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Body)(new zod_pipe_1.ZodPipe(validators_1.migrationPatch))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], MigrationsController.prototype, "patch", null);
__decorate([
    (0, common_1.Delete)("migrations/:id"),
    (0, common_1.HttpCode)(200),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], MigrationsController.prototype, "remove", null);
__decorate([
    (0, common_1.Get)("migrations/:id/versions"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], MigrationsController.prototype, "versions", null);
__decorate([
    (0, common_1.Get)("migrations/:id/rollout"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], MigrationsController.prototype, "rollout", null);
__decorate([
    (0, common_1.Put)("migrations/:id/rollout"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Body)(new zod_pipe_1.ZodPipe(validators_1.rolloutBody))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], MigrationsController.prototype, "setRollout", null);
exports.MigrationsController = MigrationsController = __decorate([
    (0, common_1.Controller)(),
    __param(0, (0, common_1.Inject)(migrations_service_1.MigrationsService)),
    __param(1, (0, common_1.Inject)(analysis_service_1.AnalysisService)),
    __metadata("design:paramtypes", [migrations_service_1.MigrationsService,
        analysis_service_1.AnalysisService])
], MigrationsController);
