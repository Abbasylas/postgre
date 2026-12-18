"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEMO_USER_ID = void 0;
exports.resolveActor = resolveActor;
const config_1 = require("./config");
const errors_1 = require("./http/errors");
exports.DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";
/**
 * The single seam for identity. Every service takes an Actor and every repository scopes by
 * `actor.id`, so enabling Better Auth later means changing this function only.
 */
async function resolveActor() {
    if (!(0, config_1.getConfig)().AUTH_ENABLED)
        return { id: exports.DEMO_USER_ID, kind: "demo", name: "Demo user" };
    // Authentication is not implemented yet: refuse rather than silently acting as the demo user.
    throw new errors_1.AppError("UNAUTHENTICATED", "Authentication is enabled but no session provider is configured.");
}
