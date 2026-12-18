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
exports.AnalysisController = void 0;
const common_1 = require("@nestjs/common");
const zod_1 = require("zod");
const actor_guard_1 = require("../http/actor.guard");
const envelope_1 = require("../http/envelope");
const zod_pipe_1 = require("../http/zod.pipe");
const validators_1 = require("../validators");
const analysis_service_1 = require("./analysis.service");
const runQuery = new zod_pipe_1.ZodPipe(zod_1.z.object({ runId: zod_1.z.string().uuid().optional() }));
let AnalysisController = class AnalysisController {
    svc;
    constructor(svc) {
        this.svc = svc;
    }
    /** Synchronous: the analysis is pure CPU and bounded by the SQL size limits. The SQL is parsed, never executed. */
    async analyze(actor, id, b) {
        return (0, envelope_1.ok)(await this.svc.analyzeMigrationVersion(actor, id, b.versionId));
    }
    async latest(actor, id, q) {
        const { run, stale } = await this.svc.getAnalysis(actor, id, q.runId);
        return (0, envelope_1.ok)(run, { stale });
    }
    async part(actor, id, part, runId) {
        const { data, meta } = await this.svc.getAnalysisPart(actor, id, part, runId);
        return (0, envelope_1.ok)(data, meta);
    }
    diff(a, id, q) { return this.part(a, id, "diff", q.runId); }
    risks(a, id, q) { return this.part(a, id, "risks", q.runId); }
    dependencies(a, id, q) { return this.part(a, id, "dependencies", q.runId); }
    rollback(a, id, q) { return this.part(a, id, "rollback", q.runId); }
    compat(a, id, q) { return this.part(a, id, "compat", q.runId); }
};
exports.AnalysisController = AnalysisController;
__decorate([
    (0, common_1.Post)("analyze"),
    (0, common_1.HttpCode)(200),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Body)(new zod_pipe_1.ZodPipe(validators_1.analyzeBody))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], AnalysisController.prototype, "analyze", null);
__decorate([
    (0, common_1.Get)("analysis"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Query)(runQuery)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], AnalysisController.prototype, "latest", null);
__decorate([
    (0, common_1.Get)("diff"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Query)(runQuery)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], AnalysisController.prototype, "diff", null);
__decorate([
    (0, common_1.Get)("risks"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Query)(runQuery)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], AnalysisController.prototype, "risks", null);
__decorate([
    (0, common_1.Get)("dependencies"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Query)(runQuery)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], AnalysisController.prototype, "dependencies", null);
__decorate([
    (0, common_1.Get)("rollback"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Query)(runQuery)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], AnalysisController.prototype, "rollback", null);
__decorate([
    (0, common_1.Get)("compat"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Query)(runQuery)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], AnalysisController.prototype, "compat", null);
exports.AnalysisController = AnalysisController = __decorate([
    (0, common_1.Controller)("migrations/:id"),
    __param(0, (0, common_1.Inject)(analysis_service_1.AnalysisService)),
    __metadata("design:paramtypes", [analysis_service_1.AnalysisService])
], AnalysisController);
