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
exports.AppVersionsController = void 0;
const common_1 = require("@nestjs/common");
const actor_guard_1 = require("../http/actor.guard");
const envelope_1 = require("../http/envelope");
const zod_pipe_1 = require("../http/zod.pipe");
const validators_1 = require("../validators");
const app_versions_service_1 = require("./app-versions.service");
let AppVersionsController = class AppVersionsController {
    svc;
    constructor(svc) {
        this.svc = svc;
    }
    async list(actor, id) {
        return (0, envelope_1.ok)(await this.svc.listAppVersions(actor, id));
    }
    async create(actor, id, b) {
        return (0, envelope_1.ok)(await this.svc.createAppVersion(actor, id, b));
    }
    async patch(actor, id, b) {
        return (0, envelope_1.ok)(await this.svc.updateAppVersion(actor, id, b));
    }
    async remove(actor, id) {
        await this.svc.deleteAppVersion(actor, id);
        return (0, envelope_1.ok)({ deleted: true });
    }
};
exports.AppVersionsController = AppVersionsController;
__decorate([
    (0, common_1.Get)("projects/:id/app-versions"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], AppVersionsController.prototype, "list", null);
__decorate([
    (0, common_1.Post)("projects/:id/app-versions"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Body)(new zod_pipe_1.ZodPipe(validators_1.appVersionCreate))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], AppVersionsController.prototype, "create", null);
__decorate([
    (0, common_1.Patch)("app-versions/:id"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Body)(new zod_pipe_1.ZodPipe(validators_1.appVersionPatch))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], AppVersionsController.prototype, "patch", null);
__decorate([
    (0, common_1.Delete)("app-versions/:id"),
    (0, common_1.HttpCode)(200),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], AppVersionsController.prototype, "remove", null);
exports.AppVersionsController = AppVersionsController = __decorate([
    (0, common_1.Controller)(),
    __param(0, (0, common_1.Inject)(app_versions_service_1.AppVersionsService)),
    __metadata("design:paramtypes", [app_versions_service_1.AppVersionsService])
], AppVersionsController);
