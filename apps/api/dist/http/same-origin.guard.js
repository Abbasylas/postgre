"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SameOriginGuard = void 0;
const common_1 = require("@nestjs/common");
const errors_1 = require("./errors");
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
/**
 * Same-origin check for mutations (CSRF defence once cookie sessions exist). The web app proxies /api/*
 * through Next.js, which forwards the public host in X-Forwarded-Host. Requests without an Origin header
 * (curl, server-to-server) pass: browsers always send Origin on cross-site mutations.
 */
let SameOriginGuard = class SameOriginGuard {
    canActivate(ctx) {
        const req = ctx.switchToHttp().getRequest();
        if (!MUTATING.has(req.method))
            return true;
        const origin = req.headers["origin"];
        if (!origin)
            return true;
        const host = req.headers["x-forwarded-host"] ?? req.headers["host"];
        let originHost;
        try {
            originHost = new URL(origin).host;
        }
        catch {
            throw new errors_1.AppError("FORBIDDEN_ORIGIN", "Cross-origin requests are not allowed.");
        }
        if (host && originHost !== host)
            throw new errors_1.AppError("FORBIDDEN_ORIGIN", "Cross-origin requests are not allowed.");
        return true;
    }
};
exports.SameOriginGuard = SameOriginGuard;
exports.SameOriginGuard = SameOriginGuard = __decorate([
    (0, common_1.Injectable)()
], SameOriginGuard);
