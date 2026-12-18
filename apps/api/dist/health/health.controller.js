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
Object.defineProperty(exports, "__esModule", { value: true });
exports.HealthController = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("../config");
const actor_guard_1 = require("../http/actor.guard");
const envelope_1 = require("../http/envelope");
let HealthController = class HealthController {
    /** Reports mode and flags only. Never opens a database connection and never returns URLs or secrets. */
    get() {
        const f = (0, config_1.flags)();
        const cfg = (0, config_1.getConfig)();
        return (0, envelope_1.ok)({
            status: "ok",
            version: "1.0.0",
            mode: f.mode,
            database: f.mode === "demo" ? "not configured (demo mode)" : cfg.DATABASE_URL ? "configured (not checked here)" : "missing DATABASE_URL",
            flags: { rehearsalsEnabled: f.rehearsalsEnabled, introspectionEnabled: f.introspectionEnabled, authEnabled: f.authEnabled },
            limits: f.limits,
            demoNotice: f.mode === "demo" ? "Demo mode: data lives in memory and resets when the server restarts." : null,
        });
    }
};
exports.HealthController = HealthController;
__decorate([
    (0, actor_guard_1.Public)(),
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], HealthController.prototype, "get", null);
exports.HealthController = HealthController = __decorate([
    (0, common_1.Controller)("health")
], HealthController);
