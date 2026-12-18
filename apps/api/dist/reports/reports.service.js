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
exports.ReportsService = void 0;
const config_1 = require("../config");
const errors_1 = require("../http/errors");
const common_1 = require("@nestjs/common");
const repository_provider_1 = require("../repositories/repository.provider");
const render_1 = require("@mrs/core/features/reports/render");
const utils_1 = require("../common/utils");
const analysis_service_1 = require("../analysis/analysis.service");
let ReportsService = class ReportsService {
    repositories;
    analysis;
    constructor(repositories, analysis) {
        this.repositories = repositories;
        this.analysis = analysis;
    }
    async buildReportInput(actor, migrationId, runId) {
        const r = await this.repositories.get();
        const { run } = await this.analysis.getAnalysis(actor, migrationId, runId);
        if (!run.result)
            throw new errors_1.AppError("PARSE_ERROR", run.error?.message ?? "The SQL could not be parsed, so there is no report.", run.error);
        const version = (0, utils_1.must)(await r.migrations.getVersion(actor, run.migrationVersionId), "Migration version");
        const migration = (0, utils_1.must)(await r.migrations.get(actor, migrationId), "Migration");
        const project = (0, utils_1.must)(await r.projects.get(actor, migration.projectId), "Project");
        return {
            projectName: project.name,
            migrationName: migration.name,
            environment: project.environment,
            pgVersion: project.pgVersion,
            versionNumber: version.version,
            sql: version.sql,
            result: run.result,
            compat: run.compat,
            generatedAt: new Date().toISOString(),
            mode: (0, config_1.flags)().mode,
        };
    }
    async buildReport(actor, migrationId, format, runId) {
        const input = await this.buildReportInput(actor, migrationId, runId);
        const slug = input.migrationName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "migration";
        if (format === "sql")
            return { contentType: "text/plain; charset=utf-8", filename: `${slug}-v${input.versionNumber}.sql`, body: (0, render_1.renderReportSql)(input) };
        if (format === "html")
            return { contentType: "text/html; charset=utf-8", filename: `${slug}-v${input.versionNumber}.html`, body: (0, render_1.renderReportHtml)(input) };
        const { sql, ...rest } = input;
        return { contentType: "application/json; charset=utf-8", filename: `${slug}-v${input.versionNumber}.json`, body: JSON.stringify({ ...rest, migrationSql: sql, evidence: "static_analysis" }, null, 2) };
    }
};
exports.ReportsService = ReportsService;
exports.ReportsService = ReportsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(repository_provider_1.RepositoryProvider)),
    __param(1, (0, common_1.Inject)(analysis_service_1.AnalysisService)),
    __metadata("design:paramtypes", [repository_provider_1.RepositoryProvider, analysis_service_1.AnalysisService])
], ReportsService);
