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
exports.SchemasService = exports.summarise = exports.listExampleSchemas = void 0;
const errors_1 = require("../http/errors");
const common_1 = require("@nestjs/common");
const repository_provider_1 = require("../repositories/repository.provider");
const schemas_1 = require("@mrs/core/features/fixtures/schemas");
const import_1 = require("@mrs/core/features/schema/import");
const model_1 = require("@mrs/core/features/schema/model");
const utils_1 = require("../common/utils");
const listExampleSchemas = () => schemas_1.EXAMPLE_SCHEMAS.map(({ id, name, description, pgVersion }) => ({ id, name, description, pgVersion }));
exports.listExampleSchemas = listExampleSchemas;
const summarise = (s) => ({ ...s, stats: (0, model_1.modelStats)(s.model) });
exports.summarise = summarise;
let SchemasService = class SchemasService {
    repositories;
    constructor(repositories) {
        this.repositories = repositories;
    }
    async importSnapshot(actor, projectId, body) {
        const r = await this.repositories.get();
        const project = (0, utils_1.must)(await r.projects.get(actor, projectId), "Project");
        let sql;
        if (body.source === "example") {
            sql = (0, utils_1.must)((0, schemas_1.getExampleSchema)(body.exampleId), "Example schema").sql;
        }
        else {
            sql = body.sql;
            (0, utils_1.assertSqlSize)(sql);
        }
        const out = await (0, import_1.importSchema)(sql, project.pgVersion, (0, utils_1.limits)());
        if (!out.ok)
            throw new errors_1.AppError("PARSE_ERROR", out.error.message, { code: out.error.code, line: out.error.line, column: out.error.column });
        const snap = (0, utils_1.must)(await r.snapshots.create(actor, projectId, { source: body.source, rawSql: sql, model: out.model, checksum: (0, utils_1.checksum)(sql), warnings: out.warnings }), "Project");
        await r.activity.record(actor, projectId, { type: "schema.imported", subjectType: "schema", subjectId: snap.id, message: `Imported schema v${snap.version} (${Object.keys(snap.model.tables).length} tables)` });
        return (0, exports.summarise)(snap);
    }
    async listSnapshots(actor, projectId) {
        const r = await this.repositories.get();
        const all = (0, utils_1.must)(await r.snapshots.list(actor, projectId), "Project");
        // The list omits the (large) model and raw SQL; fetch one snapshot for those.
        return all.map(({ model, rawSql, ...rest }) => ({ ...rest, bytes: Buffer.byteLength(rawSql), stats: (0, model_1.modelStats)(model) }));
    }
    async getSnapshot(actor, projectId, id) {
        const r = await this.repositories.get();
        const s = (0, utils_1.must)(await r.snapshots.get(actor, id), "Schema snapshot");
        if (s.projectId !== projectId)
            throw (0, utils_1.must)(null, "Schema snapshot");
        return (0, exports.summarise)(s);
    }
};
exports.SchemasService = SchemasService;
exports.SchemasService = SchemasService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(repository_provider_1.RepositoryProvider)),
    __metadata("design:paramtypes", [repository_provider_1.RepositoryProvider])
], SchemasService);
