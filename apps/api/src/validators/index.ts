import { z } from "zod";
import { ENVIRONMENTS } from "@mrs/core/features/projects/types";

const name = z.string().trim().min(1, "Name is required").max(120);
const sqlText = z.string().min(1, "SQL is required");

export const ruleConfigSchema = z.record(
  z.string().max(20),
  z.object({ enabled: z.boolean().optional(), severity: z.enum(["info", "low", "medium", "high", "critical"]).optional() }).strict(),
);

export const projectCreate = z.object({
  name,
  description: z.string().trim().max(1000).default(""),
  pgVersion: z.number().int().min(12).max(18).default(16),
  environment: z.enum(ENVIRONMENTS as [string, ...string[]]).default("development"),
  ruleConfig: ruleConfigSchema.default({}),
});
export const projectPatch = projectCreate.partial().extend({ archived: z.boolean().optional() }).strict();

export const snapshotCreate = z.discriminatedUnion("source", [
  z.object({ source: z.literal("paste"), sql: sqlText }),
  z.object({ source: z.literal("upload"), sql: sqlText, filename: z.string().max(255).optional() }),
  z.object({ source: z.literal("example"), exampleId: z.string().min(1).max(60) }),
]);

export const migrationCreate = z.object({
  name,
  sql: sqlText,
  baseSnapshotId: z.string().uuid().optional(),
});
export const migrationPatch = z.object({ name: name.optional(), sql: sqlText.optional(), baseSnapshotId: z.string().uuid().optional() }).strict();

export const analyzeBody = z.object({ versionId: z.string().uuid().optional() }).default({});

export const appVersionCreate = z.object({
  name,
  note: z.string().max(500).optional(),
  queries: z.array(z.object({ name: z.string().trim().min(1).max(80), sql: z.string().min(1).max(20_000) })).max(100).default([]),
});
export const appVersionPatch = appVersionCreate.partial().strict();

export const rolloutBody = z.object({
  stages: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(120),
        statements: z.tuple([z.number().int().min(0), z.number().int().min(0)]).nullable(),
        active: z.array(z.string().min(1).max(100)).max(20),
      }),
    )
    .max(30),
});

export const sqlValidateBody = z.object({ sql: z.string().max(5_000_000) });

export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(120).optional(),
  status: z.string().max(40).optional(),
  environment: z.enum(ENVIRONMENTS as [string, ...string[]]).optional(),
  archived: z.enum(["true", "false"]).optional().transform((v) => v === "true"),
});

export const idParam = z.string().uuid("Invalid id");
export const reportQuery = z.object({ format: z.enum(["json", "sql", "html"]).default("json"), runId: z.string().uuid().optional() });
