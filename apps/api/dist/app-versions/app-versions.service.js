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
exports.AppVersionsService = void 0;
const common_1 = require("@nestjs/common");
const repository_provider_1 = require("../repositories/repository.provider");
const utils_1 = require("../common/utils");
let AppVersionsService = class AppVersionsService {
    repositories;
    constructor(repositories) {
        this.repositories = repositories;
    }
    async listAppVersions(actor, projectId) {
        return (0, utils_1.must)(await (await this.repositories.get()).appVersions.list(actor, projectId), "Project");
    }
    async createAppVersion(actor, projectId, input) {
        return (0, utils_1.must)(await (await this.repositories.get()).appVersions.create(actor, projectId, input), "Project");
    }
    async updateAppVersion(actor, id, patch) {
        return (0, utils_1.must)(await (await this.repositories.get()).appVersions.update(actor, id, patch), "App version");
    }
    async deleteAppVersion(actor, id) {
        (0, utils_1.must)((await (await this.repositories.get()).appVersions.delete(actor, id)) || null, "App version");
    }
};
exports.AppVersionsService = AppVersionsService;
exports.AppVersionsService = AppVersionsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(repository_provider_1.RepositoryProvider)),
    __metadata("design:paramtypes", [repository_provider_1.RepositoryProvider])
], AppVersionsService);
