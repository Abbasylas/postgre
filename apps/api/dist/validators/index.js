"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.reportQuery = exports.idParam = exports.listQuery = exports.sqlValidateBody = exports.rolloutBody = exports.appVersionPatch = exports.appVersionCreate = exports.analyzeBody = exports.migrationPatch = exports.migrationCreate = exports.snapshotCreate = exports.projectPatch = exports.projectCreate = exports.ruleConfigSchema = void 0;
const zod_1 = require("zod");
const types_1 = require("@mrs/core/features/projects/types");
const name = zod_1.z.string().trim().min(1, "Name is required").max(120);
const sqlText = zod_1.z.string().min(1, "SQL is required");
exports.ruleConfigSchema = zod_1.z.record(zod_1.z.string().max(20), zod_1.z.object({ enabled: zod_1.z.boolean().optional(), severity: zod_1.z.enum(["info", "low", "medium", "high", "critical"]).optional() }).strict());
exports.projectCreate = zod_1.z.object({
    name,
    description: zod_1.z.string().trim().max(1000).default(""),
    pgVersion: zod_1.z.number().int().min(12).max(18).default(16),
    environment: zod_1.z.enum(types_1.ENVIRONMENTS).default("development"),
    ruleConfig: exports.ruleConfigSchema.default({}),
});
exports.projectPatch = exports.projectCreate.partial().extend({ archived: zod_1.z.boolean().optional() }).strict();
exports.snapshotCreate = zod_1.z.discriminatedUnion("source", [
    zod_1.z.object({ source: zod_1.z.literal("paste"), sql: sqlText }),
    zod_1.z.object({ source: zod_1.z.literal("upload"), sql: sqlText, filename: zod_1.z.string().max(255).optional() }),
    zod_1.z.object({ source: zod_1.z.literal("example"), exampleId: zod_1.z.string().min(1).max(60) }),
]);
exports.migrationCreate = zod_1.z.object({
    name,
    sql: sqlText,
    baseSnapshotId: zod_1.z.string().uuid().optional(),
});
exports.migrationPatch = zod_1.z.object({ name: name.optional(), sql: sqlText.optional(), baseSnapshotId: zod_1.z.string().uuid().optional() }).strict();
exports.analyzeBody = zod_1.z.object({ versionId: zod_1.z.string().uuid().optional() }).default({});
exports.appVersionCreate = zod_1.z.object({
    name,
    note: zod_1.z.string().max(500).optional(),
    queries: zod_1.z.array(zod_1.z.object({ name: zod_1.z.string().trim().min(1).max(80), sql: zod_1.z.string().min(1).max(20_000) })).max(100).default([]),
});
exports.appVersionPatch = exports.appVersionCreate.partial().strict();
exports.rolloutBody = zod_1.z.object({
    stages: zod_1.z
        .array(zod_1.z.object({
        label: zod_1.z.string().trim().min(1).max(120),
        statements: zod_1.z.tuple([zod_1.z.number().int().min(0), zod_1.z.number().int().min(0)]).nullable(),
        active: zod_1.z.array(zod_1.z.string().min(1).max(100)).max(20),
    }))
        .max(30),
});
exports.sqlValidateBody = zod_1.z.object({ sql: zod_1.z.string().max(5_000_000) });
exports.listQuery = zod_1.z.object({
    page: zod_1.z.coerce.number().int().min(1).default(1),
    pageSize: zod_1.z.coerce.number().int().min(1).max(100).default(20),
    q: zod_1.z.string().trim().max(120).optional(),
    status: zod_1.z.string().max(40).optional(),
    environment: zod_1.z.enum(types_1.ENVIRONMENTS).optional(),
    archived: zod_1.z.enum(["true", "false"]).optional().transform((v) => v === "true"),
});
exports.idParam = zod_1.z.string().uuid("Invalid id");
exports.reportQuery = zod_1.z.object({ format: zod_1.z.enum(["json", "sql", "html"]).default("json"), runId: zod_1.z.string().uuid().optional() });
