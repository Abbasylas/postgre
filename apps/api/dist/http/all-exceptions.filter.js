"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AllExceptionsFilter = void 0;
exports.toAppError = toAppError;
const common_1 = require("@nestjs/common");
const zod_1 = require("zod");
const errors_1 = require("./errors");
const BY_STATUS = { 400: "BAD_REQUEST", 401: "UNAUTHENTICATED", 403: "FORBIDDEN_ORIGIN", 404: "NOT_FOUND", 409: "CONFLICT", 413: "PAYLOAD_TOO_LARGE" };
/** Maps every failure to the documented envelope. Stack traces and internal messages never reach the client. */
let AllExceptionsFilter = class AllExceptionsFilter {
    catch(e, host) {
        const res = host.switchToHttp().getResponse();
        const err = toAppError(e);
        res.status(err.status).set("Cache-Control", "no-store").json({ error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) } });
    }
};
exports.AllExceptionsFilter = AllExceptionsFilter;
exports.AllExceptionsFilter = AllExceptionsFilter = __decorate([
    (0, common_1.Catch)()
], AllExceptionsFilter);
function toAppError(e) {
    if (e instanceof errors_1.AppError)
        return e;
    if (e instanceof zod_1.ZodError)
        return new errors_1.AppError("VALIDATION_FAILED", "The request is not valid.", e.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
    // body-parser errors (express): too large / malformed JSON
    const bp = e;
    if (bp?.type === "entity.too.large")
        return new errors_1.AppError("PAYLOAD_TOO_LARGE", "The request body is too large.");
    if (bp?.type === "entity.parse.failed")
        return new errors_1.AppError("BAD_REQUEST", "The request body is not valid JSON.");
    if (e instanceof common_1.HttpException) {
        const status = e.getStatus();
        if (status === common_1.HttpStatus.NOT_FOUND)
            return new errors_1.AppError("NOT_FOUND", "Unknown resource.");
        const code = BY_STATUS[status];
        if (code)
            return new errors_1.AppError(code, status === 400 ? "The request is malformed." : "The request was rejected.");
    }
    console.error("[api] unhandled error:", e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 300) : "non-error thrown");
    return new errors_1.AppError("INTERNAL", "Something went wrong on the server.");
}
