"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notFound = exports.AppError = exports.STATUS = void 0;
exports.STATUS = {
    BAD_REQUEST: 400,
    UNAUTHENTICATED: 401,
    FORBIDDEN_ORIGIN: 403,
    NOT_FOUND: 404,
    CONFLICT: 409,
    PAYLOAD_TOO_LARGE: 413,
    VALIDATION_FAILED: 422,
    PARSE_ERROR: 422,
    REHEARSAL_UNAVAILABLE: 503,
    DATABASE_UNAVAILABLE: 503,
    INTERNAL: 500,
};
/** An error whose message is safe to show to the client. Anything else becomes INTERNAL. */
class AppError extends Error {
    code;
    details;
    constructor(code, message, details) {
        super(message);
        this.code = code;
        this.details = details;
        this.name = "AppError";
    }
    get status() {
        return exports.STATUS[this.code];
    }
}
exports.AppError = AppError;
const notFound = (what) => new AppError("NOT_FOUND", `${what} not found.`);
exports.notFound = notFound;
