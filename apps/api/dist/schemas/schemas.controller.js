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
exports.SchemasController = void 0;
const common_1 = require("@nestjs/common");
const actor_guard_1 = require("../http/actor.guard");
const envelope_1 = require("../http/envelope");
const zod_pipe_1 = require("../http/zod.pipe");
const validators_1 = require("../validators");
const migrations_1 = require("@mrs/core/features/fixtures/migrations");
const schemas_service_1 = require("./schemas.service");
let SchemasController = class SchemasController {
    svc;
    constructor(svc) {
        this.svc = svc;
    }
    examples() {
        return (0, envelope_1.ok)((0, schemas_service_1.listExampleSchemas)());
    }
    /** Example migration scripts (scenario descriptions only; what the engine concludes is computed on analysis). */
    exampleMigrations() {
        return (0, envelope_1.ok)(migrations_1.EXAMPLE_MIGRATIONS.map(({ id, name, summary, schemaId, sql }) => ({ id, name, summary, schemaId, sql })));
    }
    async list(actor, id) {
        return (0, envelope_1.ok)(await this.svc.listSnapshots(actor, id));
    }
    async create(actor, id, b) {
        const body = b.source === "example" ? b : { source: b.source, sql: b.sql };
        return (0, envelope_1.ok)(await this.svc.importSnapshot(actor, id, body));
    }
    async get(actor, id, snapshotId) {
        return (0, envelope_1.ok)(await this.svc.getSnapshot(actor, id, snapshotId));
    }
};
exports.SchemasController = SchemasController;
__decorate([
    (0, actor_guard_1.Public)(),
    (0, common_1.Get)("schemas/examples"),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SchemasController.prototype, "examples", null);
__decorate([
    (0, actor_guard_1.Public)(),
    (0, common_1.Get)("examples/migrations"),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SchemasController.prototype, "exampleMigrations", null);
__decorate([
    (0, common_1.Get)("projects/:id/schemas"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], SchemasController.prototype, "list", null);
__decorate([
    (0, common_1.Post)("projects/:id/schemas"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Body)(new zod_pipe_1.ZodPipe(validators_1.snapshotCreate))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], SchemasController.prototype, "create", null);
__decorate([
    (0, common_1.Get)("projects/:id/schemas/:snapshotId"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Param)("snapshotId", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], SchemasController.prototype, "get", null);
exports.SchemasController = SchemasController = __decorate([
    (0, common_1.Controller)(),
    __param(0, (0, common_1.Inject)(schemas_service_1.SchemasService)),
    __metadata("design:paramtypes", [schemas_service_1.SchemasService])
], SchemasController);
