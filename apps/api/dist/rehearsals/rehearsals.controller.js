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
exports.RehearsalsController = void 0;
const common_1 = require("@nestjs/common");
const actor_guard_1 = require("../http/actor.guard");
const envelope_1 = require("../http/envelope");
const zod_pipe_1 = require("../http/zod.pipe");
const rehearsals_service_1 = require("./rehearsals.service");
let RehearsalsController = class RehearsalsController {
    svc;
    constructor(svc) {
        this.svc = svc;
    }
    /** 503 REHEARSAL_UNAVAILABLE unless rehearsals are enabled. In demo mode no SQL is ever executed. */
    async rehearse(actor, id) {
        return (0, envelope_1.ok)(await this.svc.requestRehearsal(actor, id));
    }
    async list(actor, id) {
        return (0, envelope_1.ok)(await this.svc.listRehearsals(actor, id));
    }
    async get(actor, id) {
        return (0, envelope_1.ok)(await this.svc.getRehearsal(actor, id));
    }
    async cancel(actor, id) {
        return (0, envelope_1.ok)(await this.svc.cancelRehearsal(actor, id));
    }
};
exports.RehearsalsController = RehearsalsController;
__decorate([
    (0, common_1.Post)("migrations/:id/rehearse"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], RehearsalsController.prototype, "rehearse", null);
__decorate([
    (0, common_1.Get)("migrations/:id/rehearsals"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], RehearsalsController.prototype, "list", null);
__decorate([
    (0, common_1.Get)("rehearsals/:id"),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], RehearsalsController.prototype, "get", null);
__decorate([
    (0, common_1.Post)("rehearsals/:id/cancel"),
    (0, common_1.HttpCode)(200),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], RehearsalsController.prototype, "cancel", null);
exports.RehearsalsController = RehearsalsController = __decorate([
    (0, common_1.Controller)(),
    __param(0, (0, common_1.Inject)(rehearsals_service_1.RehearsalsService)),
    __metadata("design:paramtypes", [rehearsals_service_1.RehearsalsService])
], RehearsalsController);
