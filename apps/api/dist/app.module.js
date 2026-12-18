"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const all_exceptions_filter_1 = require("./http/all-exceptions.filter");
const actor_guard_1 = require("./http/actor.guard");
const same_origin_guard_1 = require("./http/same-origin.guard");
const repository_provider_1 = require("./repositories/repository.provider");
const analysis_module_1 = require("./analysis/analysis.module");
const app_versions_module_1 = require("./app-versions/app-versions.module");
const dashboard_module_1 = require("./dashboard/dashboard.module");
const health_module_1 = require("./health/health.module");
const migrations_module_1 = require("./migrations/migrations.module");
const projects_module_1 = require("./projects/projects.module");
const rehearsals_module_1 = require("./rehearsals/rehearsals.module");
const reports_module_1 = require("./reports/reports.module");
const schemas_module_1 = require("./schemas/schemas.module");
const sql_module_1 = require("./sql/sql.module");
/** One RepositoryProvider per application instance, shared by every feature module. */
let PersistenceModule = class PersistenceModule {
};
PersistenceModule = __decorate([
    (0, common_1.Global)(),
    (0, common_1.Module)({ providers: [repository_provider_1.RepositoryProvider], exports: [repository_provider_1.RepositoryProvider] })
], PersistenceModule);
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [PersistenceModule, health_module_1.HealthModule, dashboard_module_1.DashboardModule, projects_module_1.ProjectsModule, schemas_module_1.SchemasModule, app_versions_module_1.AppVersionsModule, migrations_module_1.MigrationsModule, analysis_module_1.AnalysisModule, reports_module_1.ReportsModule, rehearsals_module_1.RehearsalsModule, sql_module_1.SqlModule],
        providers: [
            { provide: core_1.APP_FILTER, useClass: all_exceptions_filter_1.AllExceptionsFilter },
            { provide: core_1.APP_GUARD, useClass: same_origin_guard_1.SameOriginGuard },
            { provide: core_1.APP_GUARD, useClass: actor_guard_1.ActorGuard },
        ],
    })
], AppModule);
