import type { AnalysisRun, MigrationVersion, RolloutStage } from "@mrs/core/features/projects/types";
import type { SchemaModel } from "@mrs/core/features/schema/model";
import type { AppVersionRow } from "@/lib/dto";

export interface MigrationDetail {
  id: string;
  projectId: string;
  name: string;
  status: string;
  currentVersionId: string;
  currentVersion: MigrationVersion | null;
}
export interface WorkbenchData {
  migration: MigrationDetail;
  projectName: string;
  pgVersion: number;
  environment: string;
  versions: MigrationVersion[];
  run: AnalysisRun | null;
  stale: boolean;
  rollout: RolloutStage[];
  appVersions: AppVersionRow[];
  baseline: { id: string; version: number; model: SchemaModel } | null;
  mode: "demo" | "postgres";
  rehearsalsEnabled: boolean;
}
export type TabId = "sql" | "findings" | "diff" | "map" | "deps" | "rollout" | "rollback" | "rehearsal" | "report";
