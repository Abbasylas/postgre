import type { AnalysisResult } from "../analysis/pipeline";
import type { AppVersion, CompatResult, RolloutStage } from "../compat/simulate";
import type { RuleConfig } from "../analysis/rules/types";
import type { ImportWarning } from "../schema/import";
import type { SchemaModel } from "../schema/model";
import type { RehearsalResult } from "../rehearsal/types";

export type Environment = "development" | "staging" | "production" | "other";
export const ENVIRONMENTS: Environment[] = ["development", "staging", "production", "other"];

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  pgVersion: number;
  environment: Environment;
  archivedAt: string | null;
  ruleConfig: RuleConfig;
  createdAt: string;
  updatedAt: string;
}

export type SnapshotSource = "paste" | "upload" | "example" | "introspection";

export interface SchemaSnapshot {
  id: string;
  projectId: string;
  version: number;
  source: SnapshotSource;
  rawSql: string;
  model: SchemaModel;
  checksum: string;
  warnings: ImportWarning[];
  createdAt: string;
}

export type MigrationStatus =
  | "draft"
  | "analyzing"
  | "analyzed"
  | "analysis_failed"
  | "awaiting_rehearsal"
  | "rehearsing"
  | "rehearsal_passed"
  | "rehearsal_failed"
  | "cancelled";

export interface Migration {
  id: string;
  projectId: string;
  name: string;
  status: MigrationStatus;
  currentVersionId: string;
  createdAt: string;
  updatedAt: string;
}

/** Immutable: editing the SQL creates a new version. */
export interface MigrationVersion {
  id: string;
  migrationId: string;
  version: number;
  sql: string;
  baseSnapshotId: string;
  createdBy: string;
  createdAt: string;
}

export interface ProjectAppVersion extends AppVersion {
  projectId: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

/** Immutable record of one analysis. `result` is the real engine output; nothing here is hand-written. */
export interface AnalysisRun {
  id: string;
  migrationVersionId: string;
  status: "succeeded" | "failed";
  engineVersion: string;
  rulesetVersion: string;
  ruleConfig: RuleConfig;
  result: AnalysisResult | null;
  compat: CompatResult | null;
  error: { code: string; message: string; line?: number; column?: number } | null;
  startedAt: string;
  finishedAt: string;
}

export type RehearsalStatus = "queued" | "running" | "passed" | "failed" | "cancelled" | "error";

export interface RehearsalRun {
  id: string;
  migrationVersionId: string;
  status: RehearsalStatus;
  requestedBy: string;
  cancelRequestedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  /** Measured by the worker only. Never estimated. */
  durationMs: number | null;
  error: { code: string; message: string } | null;
  /** What the worker observed. Null until the run finishes. */
  result: RehearsalResult | null;
  createdAt: string;
}

export interface ActivityEvent {
  id: string;
  projectId: string;
  actorId: string;
  type: string;
  subjectType: "project" | "schema" | "migration" | "analysis" | "app_version" | "rehearsal";
  subjectId: string;
  message: string;
  createdAt: string;
}

export type { RolloutStage };
