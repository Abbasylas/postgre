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
