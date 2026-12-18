import type { RiskBand } from "@mrs/core/features/analysis/score";
import type { Environment, ActivityEvent } from "@mrs/core/features/projects/types";

/** Shapes returned by the NestJS API that the pages consume. */
export interface DashboardDto {
  totals: { projects: number; archivedProjects: number; migrations: number; analyses: number };
  riskDistribution: Record<RiskBand | "unanalysed", number>;
  statusCounts: Record<string, number>;
  needsAttention: MigrationRow[];
  recentMigrations: MigrationRow[];
  history: { at: string; score: number | null; status: string }[];
  recentActivity: ActivityEvent[];
  evidence: string;
}
export interface MigrationRow {
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  status: string;
  updatedAt: string;
  score: number | null;
  band: RiskBand | null;
  findings: number;
  rollback: "full" | "partial" | "none" | null;
}
export interface ProjectRow {
  id: string;
  name: string;
  description: string;
  pgVersion: number;
  environment: Environment;
  archivedAt: string | null;
  migrationCount: number;
}
export interface HealthDto {
  status: string;
  mode: "demo" | "postgres";
  database: string;
  flags: { rehearsalsEnabled: boolean; introspectionEnabled: boolean; authEnabled: boolean };
  limits: { maxSqlBytes: number; maxStatements: number };
  demoNotice: string | null;
}
export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }

export interface ProjectDetail extends ProjectRow {
  snapshotCount: number;
  appVersionCount: number;
  ruleConfig: Record<string, unknown>;
}
export interface SnapshotRow {
  id: string;
  version: number;
  source: string;
  createdAt: string;
  bytes: number;
  warnings: { statement: number; line: number; kind: string; message: string; severity: "unsupported" | "error" }[];
  stats: { schemas: number; tables: number; columns: number; views: number };
}
export interface MigrationListRow {
  id: string;
  projectId: string;
  name: string;
  status: string;
  updatedAt: string;
  currentVersion: { id: string; version: number } | null;
  latestRun: { id: string; status: "succeeded" | "failed"; score: number | null; band: MigrationRow["band"]; findings: number | null; error: { message: string; line?: number } | null } | null;
}
export interface AppVersionRow {
  id: string;
  name: string;
  note?: string;
  queries: { name: string; sql: string }[];
}
export interface ExampleSchema { id: string; name: string; description: string; pgVersion: number }
export interface ExampleMigration { id: string; name: string; summary: string; schemaId: string; sql: string }

export interface MeDto {
  authEnabled: boolean;
  signupEnabled: boolean;
  googleEnabled: boolean;
  user: { name: string; email: string | null; demo: boolean; twoFactorEnabled: boolean; hasPassword: boolean; providers: string[] } | null;
}
