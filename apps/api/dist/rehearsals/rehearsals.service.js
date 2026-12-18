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
exports.RehearsalsService = void 0;
const config_1 = require("../config");
const errors_1 = require("../http/errors");
const common_1 = require("@nestjs/common");
const repository_provider_1 = require("../repositories/repository.provider");
const utils_1 = require("../common/utils");
let RehearsalsService = class RehearsalsService {
    repositories;
    constructor(repositories) {
        this.repositories = repositories;
    }
    async requestRehearsal(actor, migrationId) {
        const r = await this.repositories.get();
        (0, utils_1.must)(await r.migrations.get(actor, migrationId), "Migration");
        const f = (0, config_1.flags)();
        if (!f.rehearsalsEnabled) {
            throw new errors_1.AppError("REHEARSAL_UNAVAILABLE", f.mode === "demo"
                ? "Database rehearsals are not available in demo mode. Only static analysis and static simulation are shown; no SQL is ever executed here."
                : "Database rehearsals are disabled. They need ENABLE_DATABASE_REHEARSALS=true and a separate sandbox cluster (REHEARSAL_DATABASE_URL).", { mode: f.mode, enabled: false });
        }
        // The queue and worker are prepared but not wired up in this build (see PLAN.md phase 6).
        throw new errors_1.AppError("REHEARSAL_UNAVAILABLE", "The rehearsal worker is not available in this build.", { mode: f.mode, enabled: true });
    }
    async listRehearsals(actor, migrationId) {
        const r = await this.repositories.get();
        return (0, utils_1.must)(await r.rehearsals.listForMigration(actor, migrationId), "Migration");
    }
    async getRehearsal(actor, id) {
        const r = await this.repositories.get();
        return (0, utils_1.must)(await r.rehearsals.get(actor, id), "Rehearsal");
    }
    async cancelRehearsal(actor, id) {
        const r = await this.repositories.get();
        return (0, utils_1.must)(await r.rehearsals.requestCancel(actor, id), "Rehearsal");
    }
};
exports.RehearsalsService = RehearsalsService;
exports.RehearsalsService = RehearsalsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(repository_provider_1.RepositoryProvider)),
    __metadata("design:paramtypes", [repository_provider_1.RepositoryProvider])
], RehearsalsService);
