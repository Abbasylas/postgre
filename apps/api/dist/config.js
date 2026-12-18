"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getConfig = getConfig;
exports.resetConfigForTests = resetConfigForTests;
exports.flags = flags;
const zod_1 = require("zod");
/**
 * The ONLY module that reads process.env. Validation is lazy (first call), so importing this file
 * never throws and `next build` needs no environment. Secrets never leave this module: callers get
 * booleans (`flags()`) or the validated object on the server only.
 */
const bool = zod_1.z
    .enum(["true", "false", "1", "0", ""])
    .optional()
    .transform((v) => v === "true" || v === "1");
const schema = zod_1.z.object({
    APP_MODE: zod_1.z.enum(["demo", "postgres"]).default("demo"),
    DATABASE_URL: zod_1.z.string().optional(),
    REHEARSAL_DATABASE_URL: zod_1.z.string().optional(),
    ENABLE_DATABASE_REHEARSALS: bool,
    ENABLE_SCHEMA_INTROSPECTION: bool,
    AUTH_ENABLED: bool,
    BETTER_AUTH_SECRET: zod_1.z.string().optional(),
    API_PORT: zod_1.z.coerce.number().int().min(1).max(65535).default(4000),
    API_HOST: zod_1.z.string().default("127.0.0.1"),
    MAX_SQL_BYTES: zod_1.z.coerce.number().int().min(1024).max(8_388_608).default(524_288),
    MAX_STATEMENTS: zod_1.z.coerce.number().int().min(1).max(20_000).default(2000),
    REHEARSAL_STATEMENT_TIMEOUT_MS: zod_1.z.coerce.number().int().min(100).default(30_000),
    REHEARSAL_LOCK_TIMEOUT_MS: zod_1.z.coerce.number().int().min(100).default(5_000),
    REHEARSAL_MAX_CONCURRENCY: zod_1.z.coerce.number().int().min(1).max(16).default(1),
});
let cached;
function getConfig() {
    if (!cached) {
        const raw = Object.fromEntries(Object.keys(schema.shape).map((k) => [k, emptyToUndefined(process.env[k])]));
        const parsed = schema.safeParse(raw);
        if (!parsed.success) {
            // Name the offending variables only. Never echo values (they may be secrets).
            const names = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))].join(", ");
            throw new Error(`Invalid configuration: ${names}`);
        }
        cached = parsed.data;
    }
    return cached;
}
/** Test helper. */
function resetConfigForTests() {
    cached = undefined;
}
function emptyToUndefined(v) {
    return v === undefined || v === "" ? undefined : v;
}
function flags() {
    const c = getConfig();
    return {
        mode: c.APP_MODE,
        rehearsalsEnabled: c.APP_MODE === "postgres" && c.ENABLE_DATABASE_REHEARSALS && Boolean(c.REHEARSAL_DATABASE_URL),
        introspectionEnabled: c.APP_MODE === "postgres" && c.ENABLE_SCHEMA_INTROSPECTION,
        authEnabled: c.AUTH_ENABLED,
        limits: { maxSqlBytes: c.MAX_SQL_BYTES, maxStatements: c.MAX_STATEMENTS },
    };
}
