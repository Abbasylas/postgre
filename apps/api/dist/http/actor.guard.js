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
exports.CurrentActor = exports.ActorGuard = exports.Public = void 0;
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const actor_1 = require("../actor");
const PUBLIC = "mrs:public";
/** Marks a route that needs no actor (health, static examples, stateless validation). */
const Public = () => (0, common_1.SetMetadata)(PUBLIC, true);
exports.Public = Public;
/**
 * The single seam for identity: resolves the Actor once per request. Every service takes it and every
 * repository scopes by actor.id, so enabling Better Auth later changes `resolveActor` only.
 */
let ActorGuard = class ActorGuard {
    reflector;
    constructor(reflector) {
        this.reflector = reflector;
    }
    async canActivate(ctx) {
        if (this.reflector.getAllAndOverride(PUBLIC, [ctx.getHandler(), ctx.getClass()]))
            return true;
        const req = ctx.switchToHttp().getRequest();
        req.actor = await (0, actor_1.resolveActor)();
        return true;
    }
};
exports.ActorGuard = ActorGuard;
exports.ActorGuard = ActorGuard = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(core_1.Reflector)),
    __metadata("design:paramtypes", [core_1.Reflector])
], ActorGuard);
exports.CurrentActor = (0, common_1.createParamDecorator)((_data, ctx) => ctx.switchToHttp().getRequest().actor);
