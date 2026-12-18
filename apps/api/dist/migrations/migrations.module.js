"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MigrationsModule = void 0;
const common_1 = require("@nestjs/common");
const analysis_module_1 = require("../analysis/analysis.module");
const migrations_controller_1 = require("./migrations.controller");
const migrations_service_1 = require("./migrations.service");
let MigrationsModule = class MigrationsModule {
};
exports.MigrationsModule = MigrationsModule;
exports.MigrationsModule = MigrationsModule = __decorate([
    (0, common_1.Module)({ imports: [analysis_module_1.AnalysisModule], controllers: [migrations_controller_1.MigrationsController], providers: [migrations_service_1.MigrationsService] })
], MigrationsModule);
