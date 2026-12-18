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
exports.AnalysisService = void 0;
const errors_1 = require("../http/errors");
const common_1 = require("@nestjs/common");
const repository_provider_1 = require("../repositories/repository.provider");
const run_analysis_1 = require("./run-analysis");
const utils_1 = require("../common/utils");
let AnalysisService = class AnalysisService {
    repositories;
    constructor(repositories) {
        this.repositories = repositories;
    }
    /**
     * Runs the pure analysis pipeline on the migration's SQL. The SQL is parsed and interpreted as data;
     * it is never executed. A SQL syntax error is a normal, stored outcome (status "failed"), not a 500.
     */
    async analyzeMigrationVersion(actor, migrationId, versionId) {
        return (0, run_analysis_1.runAnalysis)(await this.repositories.get(), actor, migrationId, versionId);
    }
    async getAnalysis(actor, migrationId, runId) {
        const r = await this.repositories.get();
        const migration = (0, utils_1.must)(await r.migrations.get(actor, migrationId), "Migration");
        const run = runId ? await r.analyses.get(actor, runId) : await r.analyses.latestForVersion(actor, migration.currentVersionId);
        if (!run)
            throw new errors_1.AppError("NOT_FOUND", "This migration has not been analysed yet.");
        const version = (0, utils_1.must)(await r.migrations.getVersion(actor, run.migrationVersionId), "Migration version");
        if (version.migrationId !== migrationId)
            throw new errors_1.AppError("NOT_FOUND", "Analysis not found.");
        return { run, stale: run.migrationVersionId !== migration.currentVersionId };
    }
    async getAnalysisPart(actor, migrationId, part, runId) {
        const { run, stale } = await this.getAnalysis(actor, migrationId, runId);
        if (!run.result)
            throw new errors_1.AppError("PARSE_ERROR", run.error?.message ?? "The SQL could not be parsed.", run.error);
        const r = run.result;
        const data = part === "diff" ? r.diff : part === "risks" ? { findings: r.findings, score: r.score } : part === "dependencies" ? r.dependencies : part === "rollback" ? r.rollback : run.compat;
        return { data, meta: { runId: run.id, stale, evidence: part === "compat" ? "static_simulation" : "static_analysis", limitations: r.limitations } };
    }
    async setRollout(actor, migrationId, stages) {
        const r = await this.repositories.get();
        const m = (0, utils_1.must)(await r.migrations.get(actor, migrationId), "Migration");
        await r.migrations.setRollout(actor, m.currentVersionId, stages);
        return stages;
    }
    async getRolloutPlan(actor, migrationId) {
        const r = await this.repositories.get();
        const m = (0, utils_1.must)(await r.migrations.get(actor, migrationId), "Migration");
        return (0, utils_1.must)(await r.migrations.getRollout(actor, m.currentVersionId), "Migration version");
    }
};
exports.AnalysisService = AnalysisService;
exports.AnalysisService = AnalysisService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(repository_provider_1.RepositoryProvider)),
    __metadata("design:paramtypes", [repository_provider_1.RepositoryProvider])
], AnalysisService);
