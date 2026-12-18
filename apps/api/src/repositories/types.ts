import type { Actor } from "../actor";
import type { Page } from "../http/pagination";
import type {
  ActivityEvent,
  AnalysisRun,
  Environment,
  Migration,
  MigrationStatus,
  MigrationVersion,
  Project,
  ProjectAppVersion,
  RehearsalRun,
  RolloutStage,
  SchemaSnapshot,
  SnapshotSource,
} from "@mrs/core/features/projects/types";
import type { AppVersion } from "@mrs/core/features/compat/simulate";
import type { RuleConfig } from "@mrs/core/features/analysis/rules/types";
import type { ImportWarning } from "@mrs/core/features/schema/import";
import type { SchemaModel } from "@mrs/core/features/schema/model";

/**
 * Every method takes the actor and enforces ownership. A resource that exists but belongs to someone
 * else behaves exactly like one that does not exist (null / false), so ids cannot be probed.
 * Implementations must pass tests/integration/repositories.contract.ts.
 */

export interface ListParams {
  page: number;
  pageSize: number;
  q?: string;
}

export interface ProjectInput {
  name: string;
  description: string;
  pgVersion: number;
  environment: Environment;
  ruleConfig: RuleConfig;
}

export interface ProjectRepository {
  list(actor: Actor, p: ListParams & { environment?: Environment; archived?: boolean }): Promise<Page<Project>>;
  get(actor: Actor, id: string): Promise<Project | null>;
  /** Throws AppError CONFLICT when the (case-insensitive) name is taken by this owner. */
  create(actor: Actor, input: ProjectInput): Promise<Project>;
  update(actor: Actor, id: string, patch: Partial<ProjectInput> & { archived?: boolean }): Promise<Project | null>;
  delete(actor: Actor, id: string): Promise<boolean>;
}

export interface SnapshotInput {
  source: SnapshotSource;
  rawSql: string;
  model: SchemaModel;
  checksum: string;
  warnings: ImportWarning[];
}

export interface SnapshotRepository {
  list(actor: Actor, projectId: string): Promise<SchemaSnapshot[] | null>;
  get(actor: Actor, id: string): Promise<SchemaSnapshot | null>;
  latest(actor: Actor, projectId: string): Promise<SchemaSnapshot | null>;
  /** Assigns the next per-project version number. Returns null if the project is not the actor's. */
  create(actor: Actor, projectId: string, input: SnapshotInput): Promise<SchemaSnapshot | null>;
}

export interface MigrationRepository {
  list(actor: Actor, projectId: string, p: ListParams & { status?: MigrationStatus }): Promise<Page<Migration> | null>;
  /** All of the actor's migrations (dashboard). */
  listAll(actor: Actor): Promise<Migration[]>;
  get(actor: Actor, id: string): Promise<Migration | null>;
  /** Creates the migration and its version 1. Throws CONFLICT on a duplicate name within the project. */
  create(actor: Actor, projectId: string, input: { name: string; sql: string; baseSnapshotId: string }): Promise<{ migration: Migration; version: MigrationVersion } | null>;
  rename(actor: Actor, id: string, name: string): Promise<Migration | null>;
  /** Appends an immutable version and makes it current. */
  addVersion(actor: Actor, id: string, input: { sql: string; baseSnapshotId: string }): Promise<{ migration: Migration; version: MigrationVersion } | null>;
  setStatus(actor: Actor, id: string, status: MigrationStatus): Promise<Migration | null>;
  delete(actor: Actor, id: string): Promise<boolean>;
  versions(actor: Actor, id: string): Promise<MigrationVersion[] | null>;
  getVersion(actor: Actor, versionId: string): Promise<MigrationVersion | null>;
  getRollout(actor: Actor, versionId: string): Promise<RolloutStage[] | null>;
  setRollout(actor: Actor, versionId: string, stages: RolloutStage[]): Promise<boolean>;
}

export interface AppVersionRepository {
  list(actor: Actor, projectId: string): Promise<ProjectAppVersion[] | null>;
  get(actor: Actor, id: string): Promise<ProjectAppVersion | null>;
  create(actor: Actor, projectId: string, input: Omit<AppVersion, "id">): Promise<ProjectAppVersion | null>;
  update(actor: Actor, id: string, patch: Partial<Omit<AppVersion, "id">>): Promise<ProjectAppVersion | null>;
  delete(actor: Actor, id: string): Promise<boolean>;
}

export interface AnalysisRepository {
  /** Runs are immutable once stored. */
  create(actor: Actor, run: Omit<AnalysisRun, "id">): Promise<AnalysisRun | null>;
  get(actor: Actor, id: string): Promise<AnalysisRun | null>;
  latestForVersion(actor: Actor, versionId: string): Promise<AnalysisRun | null>;
  listForVersion(actor: Actor, versionId: string): Promise<AnalysisRun[]>;
  /** Newest-first runs across all of the actor's migrations (dashboard). */
  recent(actor: Actor, limit: number): Promise<AnalysisRun[]>;
}

export interface RehearsalRepository {
  /** Queues a rehearsal of this migration version. Null if the version is not the actor's. */
  enqueue(actor: Actor, versionId: string): Promise<RehearsalRun | null>;
  listForMigration(actor: Actor, migrationId: string): Promise<RehearsalRun[] | null>;
  get(actor: Actor, id: string): Promise<RehearsalRun | null>;
  requestCancel(actor: Actor, id: string): Promise<RehearsalRun | null>;
  /** Rehearsals this actor requested that are still queued or running (for the per-user quota). */
  countActive(actor: Actor): Promise<number>;
}

export interface ActivityRepository {
  record(actor: Actor, projectId: string, e: Omit<ActivityEvent, "id" | "projectId" | "actorId" | "createdAt">): Promise<void>;
  recent(actor: Actor, limit: number, projectId?: string): Promise<ActivityEvent[]>;
}

export interface Repositories {
  projects: ProjectRepository;
  snapshots: SnapshotRepository;
  migrations: MigrationRepository;
  appVersions: AppVersionRepository;
  analyses: AnalysisRepository;
  rehearsals: RehearsalRepository;
  activity: ActivityRepository;
}
