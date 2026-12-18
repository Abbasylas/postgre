import type { ColumnType, Generated } from "kysely";

/** Table shapes for Kysely. jsonb values are written as JSON strings (node-pg would turn arrays into PG arrays) and read back parsed. */
type Ts = ColumnType<Date, Date | undefined, Date>;
type TsRequired = ColumnType<Date, Date, Date>;
type Json = ColumnType<unknown, string, string>;
type JsonOpt = ColumnType<unknown, string | null | undefined, string | null>;

export interface ProjectsTable {
  id: Generated<string>;
  seq: Generated<string>;
  owner_id: string;
  name: string;
  description: string;
  pg_version: number;
  environment: string;
  rule_config: Json;
  archived_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  created_at: Ts;
  updated_at: Ts;
}
export interface SnapshotsTable {
  id: string;
  project_id: string;
  version: number;
  source: string;
  raw_sql: string;
  model: Json;
  checksum: string;
  warnings: Json;
  created_at: Ts;
}
export interface MigrationsTable {
  id: string;
  seq: Generated<string>;
  project_id: string;
  name: string;
  status: string;
  current_version_id: string;
  created_at: Ts;
  updated_at: Ts;
}
export interface VersionsTable {
  id: string;
  migration_id: string;
  version: number;
  sql: string;
  base_snapshot_id: string;
  rollout: ColumnType<unknown, string | undefined, string>;
  created_by: string;
  created_at: Ts;
}
export interface AppVersionsTable {
  id: string;
  project_id: string;
  position: number;
  name: string;
  note: ColumnType<string | null, string | null | undefined, string | null>;
  queries: Json;
  created_at: Ts;
  updated_at: Ts;
}
export interface AnalysisRunsTable {
  id: string;
  seq: Generated<string>;
  migration_version_id: string;
  status: string;
  engine_version: string;
  ruleset_version: string;
  rule_config: Json;
  result: JsonOpt;
  compat: JsonOpt;
  error: JsonOpt;
  started_at: TsRequired;
  finished_at: TsRequired;
}
export interface RehearsalRunsTable {
  id: Generated<string>;
  seq: Generated<string>;
  migration_version_id: string;
  status: string;
  requested_by: string;
  cancel_requested_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  started_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  finished_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  duration_ms: ColumnType<number | null, number | null | undefined, number | null>;
  error: JsonOpt;
  result: JsonOpt;
  created_at: Ts;
}
export interface ActivityTable {
  id: string;
  seq: Generated<string>;
  project_id: string;
  actor_id: string;
  type: string;
  subject_type: string;
  subject_id: string;
  message: string;
  created_at: Ts;
}
export interface SchemaMigrationsTable {
  name: string;
  applied_at: Generated<Date>;
}

export interface Database {
  projects: ProjectsTable;
  schema_snapshots: SnapshotsTable;
  migrations: MigrationsTable;
  migration_versions: VersionsTable;
  app_versions: AppVersionsTable;
  analysis_runs: AnalysisRunsTable;
  rehearsal_runs: RehearsalRunsTable;
  activity_events: ActivityTable;
  schema_migrations: SchemaMigrationsTable;
}
