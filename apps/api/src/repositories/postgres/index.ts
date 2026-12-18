import { randomUUID } from "node:crypto";
import { Kysely, PostgresDialect, sql, type Selectable, type Transaction } from "kysely";
import { Pool } from "pg";
import type { Actor } from "../../actor";
import { AppError } from "../../http/errors";
import type { Page } from "../../http/pagination";
import type {
  ActivityEvent,
  AnalysisRun,
  Migration,
  MigrationStatus,
  MigrationVersion,
  Project,
  ProjectAppVersion,
  RehearsalRun,
  RolloutStage,
  SchemaSnapshot,
} from "@mrs/core/features/projects/types";
import type { Repositories } from "../types";
import type { Database } from "./schema";

/**
 * PostgreSQL repositories (Kysely + pg). Same behaviour as the memory implementation; both must pass
 * tests/integration/repositories.contract.ts.
 *
 * - Every query is parameterized. Nothing user-supplied is ever interpolated into SQL text.
 * - Ownership is enforced in SQL on every call (projects.owner_id), so a foreign id behaves as "not found".
 * - The pool is created by `connectPostgres` (lazy: importing this module opens nothing).
 */
type Db = Kysely<Database>;
type Q = Db | Transaction<Database>;

export interface PostgresHandle {
  repos: Repositories;
  db: Db;
  /** The same pool, shared with Better Auth so both use one connection budget. */
  pool: Pool;
  close(): Promise<void>;
}

const iso = (d: Date): string => d.toISOString();
const isoOrNull = (d: Date | null): string | null => (d ? d.toISOString() : null);
const json = (v: unknown): string => JSON.stringify(v ?? null);
const likePattern = (q: string): string => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Maps a unique-violation to CONFLICT; everything else is rethrown untouched. */
function conflictOn<T>(message: string, fn: () => Promise<T>): Promise<T> {
  return fn().catch((e: unknown) => {
    if (typeof e === "object" && e !== null && (e as { code?: string }).code === "23505") throw new AppError("CONFLICT", message);
    throw e;
  });
}

const toProject = (r: Selectable<Database["projects"]>): Project => ({
  id: r.id,
  ownerId: r.owner_id,
  name: r.name,
  description: r.description,
  pgVersion: r.pg_version,
  environment: r.environment as Project["environment"],
  archivedAt: isoOrNull(r.archived_at),
  ruleConfig: r.rule_config as Project["ruleConfig"],
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});
const toSnapshot = (r: Selectable<Database["schema_snapshots"]>): SchemaSnapshot => ({
  id: r.id,
  projectId: r.project_id,
  version: r.version,
  source: r.source as SchemaSnapshot["source"],
  rawSql: r.raw_sql,
  model: r.model as SchemaSnapshot["model"],
  checksum: r.checksum,
  warnings: r.warnings as SchemaSnapshot["warnings"],
  createdAt: iso(r.created_at),
});
const toMigration = (r: Selectable<Database["migrations"]>): Migration => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  status: r.status as MigrationStatus,
  currentVersionId: r.current_version_id,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});
const toVersion = (r: Selectable<Database["migration_versions"]>): MigrationVersion => ({
  id: r.id,
  migrationId: r.migration_id,
  version: r.version,
  sql: r.sql,
  baseSnapshotId: r.base_snapshot_id,
  createdBy: r.created_by,
  createdAt: iso(r.created_at),
});
const toAppVersion = (r: Selectable<Database["app_versions"]>): ProjectAppVersion => ({
  id: r.id,
  projectId: r.project_id,
  position: r.position,
  name: r.name,
  ...(r.note !== null ? { note: r.note } : {}),
  queries: r.queries as ProjectAppVersion["queries"],
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});
const toRun = (r: Selectable<Database["analysis_runs"]>): AnalysisRun => ({
  id: r.id,
  migrationVersionId: r.migration_version_id,
  status: r.status as AnalysisRun["status"],
  engineVersion: r.engine_version,
  rulesetVersion: r.ruleset_version,
  ruleConfig: r.rule_config as AnalysisRun["ruleConfig"],
  result: (r.result ?? null) as AnalysisRun["result"],
  compat: (r.compat ?? null) as AnalysisRun["compat"],
  error: (r.error ?? null) as AnalysisRun["error"],
  startedAt: iso(r.started_at),
  finishedAt: iso(r.finished_at),
});
const toRehearsal = (r: Selectable<Database["rehearsal_runs"]>): RehearsalRun => ({
  id: r.id,
  migrationVersionId: r.migration_version_id,
  status: r.status as RehearsalRun["status"],
  requestedBy: r.requested_by,
  cancelRequestedAt: isoOrNull(r.cancel_requested_at),
  startedAt: isoOrNull(r.started_at),
  finishedAt: isoOrNull(r.finished_at),
  durationMs: r.duration_ms,
  error: (r.error ?? null) as RehearsalRun["error"],
  result: (r.result ?? null) as RehearsalRun["result"],
  createdAt: iso(r.created_at),
});
const toEvent = (r: Selectable<Database["activity_events"]>): ActivityEvent => ({
  id: r.id,
  projectId: r.project_id,
  actorId: r.actor_id,
  type: r.type,
  subjectType: r.subject_type as ActivityEvent["subjectType"],
  subjectId: r.subject_id,
  message: r.message,
  createdAt: iso(r.created_at),
});

export function createPostgresRepositories(db: Db): Repositories {
  // --- ownership helpers: each returns the row only when it belongs to the actor ---------------------------------
  const ownedProject = (q: Q, a: Actor, id: string) => q.selectFrom("projects").selectAll().where("id", "=", id).where("owner_id", "=", a.id);
  const ownedMigration = (q: Q, a: Actor, id: string) =>
    q.selectFrom("migrations").innerJoin("projects", "projects.id", "migrations.project_id").selectAll("migrations").where("migrations.id", "=", id).where("projects.owner_id", "=", a.id);
  const ownedVersion = (q: Q, a: Actor, id: string) =>
    q
      .selectFrom("migration_versions")
      .innerJoin("migrations", "migrations.id", "migration_versions.migration_id")
      .innerJoin("projects", "projects.id", "migrations.project_id")
      .selectAll("migration_versions")
      .where("migration_versions.id", "=", id)
      .where("projects.owner_id", "=", a.id);

  async function page<T>(items: Promise<T[]>, total: Promise<number>, p: { page: number; pageSize: number }): Promise<Page<T>> {
    const [i, t] = await Promise.all([items, total]);
    return { items: i, total: t, page: p.page, pageSize: p.pageSize };
  }

  const repos: Repositories = {
    projects: {
      async list(a, p) {
        const base = db
          .selectFrom("projects")
          .where("owner_id", "=", a.id)
          .where((eb) => (p.archived ? eb("archived_at", "is not", null) : eb("archived_at", "is", null)))
          .$if(Boolean(p.environment), (qb) => qb.where("environment", "=", p.environment!))
          .$if(Boolean(p.q), (qb) => qb.where((eb) => eb.or([eb("name", "ilike", likePattern(p.q!)), eb("description", "ilike", likePattern(p.q!))])));
        return page(
          base.selectAll().orderBy("updated_at", "desc").orderBy("seq", "desc").limit(p.pageSize).offset((p.page - 1) * p.pageSize).execute().then((rows) => rows.map(toProject)),
          base.select((eb) => eb.fn.countAll<string>().as("n")).executeTakeFirstOrThrow().then((r) => Number(r.n)),
          p,
        );
      },
      async get(a, id) {
        const r = await ownedProject(db, a, id).executeTakeFirst();
        return r ? toProject(r) : null;
      },
      async create(a, input) {
        const now = new Date();
        const r = await conflictOn("A project with this name already exists.", () =>
          db
            .insertInto("projects")
            .values({ id: randomUUID(), owner_id: a.id, name: input.name, description: input.description, pg_version: input.pgVersion, environment: input.environment, rule_config: json(input.ruleConfig), created_at: now, updated_at: now })
            .returningAll()
            .executeTakeFirstOrThrow(),
        );
        return toProject(r);
      },
      async update(a, id, patch) {
        const set: Record<string, unknown> = { updated_at: new Date() };
        if (patch.name !== undefined) set.name = patch.name;
        if (patch.description !== undefined) set.description = patch.description;
        if (patch.pgVersion !== undefined) set.pg_version = patch.pgVersion;
        if (patch.environment !== undefined) set.environment = patch.environment;
        if (patch.ruleConfig !== undefined) set.rule_config = json(patch.ruleConfig);
        if (patch.archived !== undefined) set.archived_at = patch.archived ? new Date() : null;
        const r = await conflictOn("A project with this name already exists.", () =>
          db.updateTable("projects").set(set).where("id", "=", id).where("owner_id", "=", a.id).returningAll().executeTakeFirst(),
        );
        return r ? toProject(r) : null;
      },
      async delete(a, id) {
        const r = await db.deleteFrom("projects").where("id", "=", id).where("owner_id", "=", a.id).executeTakeFirst();
        return Number(r.numDeletedRows) > 0;
      },
    },

    snapshots: {
      async list(a, projectId) {
        if (!(await ownedProject(db, a, projectId).executeTakeFirst())) return null;
        const rows = await db.selectFrom("schema_snapshots").selectAll().where("project_id", "=", projectId).orderBy("version", "desc").execute();
        return rows.map(toSnapshot);
      },
      async get(a, id) {
        const r = await db
          .selectFrom("schema_snapshots")
          .innerJoin("projects", "projects.id", "schema_snapshots.project_id")
          .selectAll("schema_snapshots")
          .where("schema_snapshots.id", "=", id)
          .where("projects.owner_id", "=", a.id)
          .executeTakeFirst();
        return r ? toSnapshot(r) : null;
      },
      async latest(a, projectId) {
        if (!(await ownedProject(db, a, projectId).executeTakeFirst())) return null;
        const r = await db.selectFrom("schema_snapshots").selectAll().where("project_id", "=", projectId).orderBy("version", "desc").limit(1).executeTakeFirst();
        return r ? toSnapshot(r) : null;
      },
      async create(a, projectId, input) {
        return db.transaction().execute(async (tx) => {
          // Lock the project row so concurrent imports get distinct, gapless version numbers.
          const owned = await ownedProject(tx, a, projectId).forUpdate().executeTakeFirst();
          if (!owned) return null;
          const max = await tx.selectFrom("schema_snapshots").select((eb) => eb.fn.max("version").as("v")).where("project_id", "=", projectId).executeTakeFirst();
          const r = await tx
            .insertInto("schema_snapshots")
            .values({ id: randomUUID(), project_id: projectId, version: (max?.v ?? 0) + 1, source: input.source, raw_sql: input.rawSql, model: json(input.model), checksum: input.checksum, warnings: json(input.warnings), created_at: new Date() })
            .returningAll()
            .executeTakeFirstOrThrow();
          return toSnapshot(r);
        });
      },
    },

    migrations: {
      async list(a, projectId, p) {
        if (!(await ownedProject(db, a, projectId).executeTakeFirst())) return null;
        const base = db
          .selectFrom("migrations")
          .where("project_id", "=", projectId)
          .$if(Boolean(p.status), (qb) => qb.where("status", "=", p.status!))
          .$if(Boolean(p.q), (qb) => qb.where("name", "ilike", likePattern(p.q!)));
        return page(
          base.selectAll().orderBy("updated_at", "desc").orderBy("seq", "desc").limit(p.pageSize).offset((p.page - 1) * p.pageSize).execute().then((rows) => rows.map(toMigration)),
          base.select((eb) => eb.fn.countAll<string>().as("n")).executeTakeFirstOrThrow().then((r) => Number(r.n)),
          p,
        );
      },
      async listAll(a) {
        const rows = await db
          .selectFrom("migrations")
          .innerJoin("projects", "projects.id", "migrations.project_id")
          .selectAll("migrations")
          .where("projects.owner_id", "=", a.id)
          .orderBy("migrations.seq", "asc")
          .execute();
        return rows.map(toMigration);
      },
      async get(a, id) {
        const r = await ownedMigration(db, a, id).executeTakeFirst();
        return r ? toMigration(r) : null;
      },
      async create(a, projectId, input) {
        return conflictOn("A migration with this name already exists in the project.", () =>
          db.transaction().execute(async (tx) => {
            if (!(await ownedProject(tx, a, projectId).executeTakeFirst())) return null;
            const snap = await tx.selectFrom("schema_snapshots").select("id").where("id", "=", input.baseSnapshotId).where("project_id", "=", projectId).executeTakeFirst();
            if (!snap) throw new AppError("BAD_REQUEST", "The base schema snapshot does not belong to this project.");
            const now = new Date();
            const mid = randomUUID();
            const vid = randomUUID();
            // current_version_id references the version row inserted next; the FK is deferred to commit.
            const m = await tx.insertInto("migrations").values({ id: mid, project_id: projectId, name: input.name, status: "draft", current_version_id: vid, created_at: now, updated_at: now }).returningAll().executeTakeFirstOrThrow();
            const v = await tx.insertInto("migration_versions").values({ id: vid, migration_id: mid, version: 1, sql: input.sql, base_snapshot_id: input.baseSnapshotId, created_by: a.id, created_at: now }).returningAll().executeTakeFirstOrThrow();
            return { migration: toMigration(m), version: toVersion(v) };
          }),
        );
      },
      async rename(a, id, name) {
        const owned = await ownedMigration(db, a, id).executeTakeFirst();
        if (!owned) return null;
        const r = await conflictOn("A migration with this name already exists in the project.", () =>
          db.updateTable("migrations").set({ name, updated_at: new Date() }).where("id", "=", id).returningAll().executeTakeFirstOrThrow(),
        );
        return toMigration(r);
      },
      async addVersion(a, id, input) {
        return db.transaction().execute(async (tx) => {
          const m = await ownedMigration(tx, a, id).forUpdate().executeTakeFirst();
          if (!m) return null;
          const snap = await tx.selectFrom("schema_snapshots").select("id").where("id", "=", input.baseSnapshotId).where("project_id", "=", m.project_id).executeTakeFirst();
          if (!snap) throw new AppError("BAD_REQUEST", "The base schema snapshot does not belong to this project.");
          const max = await tx.selectFrom("migration_versions").select((eb) => eb.fn.max("version").as("v")).where("migration_id", "=", id).executeTakeFirst();
          const now = new Date();
          const v = await tx.insertInto("migration_versions").values({ id: randomUUID(), migration_id: id, version: (max?.v ?? 0) + 1, sql: input.sql, base_snapshot_id: input.baseSnapshotId, created_by: a.id, created_at: now }).returningAll().executeTakeFirstOrThrow();
          const updated = await tx.updateTable("migrations").set({ current_version_id: v.id, status: "draft", updated_at: now }).where("id", "=", id).returningAll().executeTakeFirstOrThrow();
          return { migration: toMigration(updated), version: toVersion(v) };
        });
      },
      async setStatus(a, id, status) {
        if (!(await ownedMigration(db, a, id).executeTakeFirst())) return null;
        const r = await db.updateTable("migrations").set({ status, updated_at: new Date() }).where("id", "=", id).returningAll().executeTakeFirstOrThrow();
        return toMigration(r);
      },
      async delete(a, id) {
        if (!(await ownedMigration(db, a, id).executeTakeFirst())) return false;
        const r = await db.deleteFrom("migrations").where("id", "=", id).executeTakeFirst();
        return Number(r.numDeletedRows) > 0;
      },
      async versions(a, id) {
        if (!(await ownedMigration(db, a, id).executeTakeFirst())) return null;
        const rows = await db.selectFrom("migration_versions").selectAll().where("migration_id", "=", id).orderBy("version", "desc").execute();
        return rows.map(toVersion);
      },
      async getVersion(a, id) {
        const r = await ownedVersion(db, a, id).executeTakeFirst();
        return r ? toVersion(r) : null;
      },
      async getRollout(a, id) {
        const r = await ownedVersion(db, a, id).executeTakeFirst();
        return r ? ((r.rollout ?? []) as RolloutStage[]) : null;
      },
      async setRollout(a, id, stages) {
        if (!(await ownedVersion(db, a, id).executeTakeFirst())) return false;
        await db.updateTable("migration_versions").set({ rollout: json(stages) }).where("id", "=", id).execute();
        return true;
      },
    },

    appVersions: {
      async list(a, projectId) {
        if (!(await ownedProject(db, a, projectId).executeTakeFirst())) return null;
        const rows = await db.selectFrom("app_versions").selectAll().where("project_id", "=", projectId).orderBy("position", "asc").orderBy("created_at", "asc").execute();
        return rows.map(toAppVersion);
      },
      async get(a, id) {
        const r = await db
          .selectFrom("app_versions")
          .innerJoin("projects", "projects.id", "app_versions.project_id")
          .selectAll("app_versions")
          .where("app_versions.id", "=", id)
          .where("projects.owner_id", "=", a.id)
          .executeTakeFirst();
        return r ? toAppVersion(r) : null;
      },
      async create(a, projectId, input) {
        return conflictOn("An app version with this name already exists.", () =>
          db.transaction().execute(async (tx) => {
            if (!(await ownedProject(tx, a, projectId).forUpdate().executeTakeFirst())) return null;
            const max = await tx.selectFrom("app_versions").select((eb) => eb.fn.max("position").as("p")).where("project_id", "=", projectId).executeTakeFirst();
            const now = new Date();
            const r = await tx
              .insertInto("app_versions")
              .values({ id: randomUUID(), project_id: projectId, position: max?.p === null || max?.p === undefined ? 0 : max.p + 1, name: input.name, note: input.note ?? null, queries: json(input.queries), created_at: now, updated_at: now })
              .returningAll()
              .executeTakeFirstOrThrow();
            return toAppVersion(r);
          }),
        );
      },
      async update(a, id, patch) {
        const cur = await repos.appVersions.get(a, id);
        if (!cur) return null;
        const set: Record<string, unknown> = { updated_at: new Date() };
        if (patch.name !== undefined) set.name = patch.name;
        if (patch.note !== undefined) set.note = patch.note;
        if (patch.queries !== undefined) set.queries = json(patch.queries);
        const r = await conflictOn("An app version with this name already exists.", () => db.updateTable("app_versions").set(set).where("id", "=", id).returningAll().executeTakeFirstOrThrow());
        return toAppVersion(r);
      },
      async delete(a, id) {
        if (!(await repos.appVersions.get(a, id))) return false;
        const r = await db.deleteFrom("app_versions").where("id", "=", id).executeTakeFirst();
        return Number(r.numDeletedRows) > 0;
      },
    },

    analyses: {
      async create(a, run) {
        if (!(await ownedVersion(db, a, run.migrationVersionId).executeTakeFirst())) return null;
        const r = await db
          .insertInto("analysis_runs")
          .values({
            id: randomUUID(),
            migration_version_id: run.migrationVersionId,
            status: run.status,
            engine_version: run.engineVersion,
            ruleset_version: run.rulesetVersion,
            rule_config: json(run.ruleConfig),
            result: run.result === null ? null : json(run.result),
            compat: run.compat === null ? null : json(run.compat),
            error: run.error === null ? null : json(run.error),
            started_at: new Date(run.startedAt),
            finished_at: new Date(run.finishedAt),
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        return toRun(r);
      },
      async get(a, id) {
        const r = await db
          .selectFrom("analysis_runs")
          .innerJoin("migration_versions", "migration_versions.id", "analysis_runs.migration_version_id")
          .innerJoin("migrations", "migrations.id", "migration_versions.migration_id")
          .innerJoin("projects", "projects.id", "migrations.project_id")
          .selectAll("analysis_runs")
          .where("analysis_runs.id", "=", id)
          .where("projects.owner_id", "=", a.id)
          .executeTakeFirst();
        return r ? toRun(r) : null;
      },
      async latestForVersion(a, versionId) {
        if (!(await ownedVersion(db, a, versionId).executeTakeFirst())) return null;
        const r = await db.selectFrom("analysis_runs").selectAll().where("migration_version_id", "=", versionId).orderBy("started_at", "desc").orderBy("seq", "desc").limit(1).executeTakeFirst();
        return r ? toRun(r) : null;
      },
      async listForVersion(a, versionId) {
        if (!(await ownedVersion(db, a, versionId).executeTakeFirst())) return [];
        const rows = await db.selectFrom("analysis_runs").selectAll().where("migration_version_id", "=", versionId).orderBy("started_at", "desc").orderBy("seq", "desc").execute();
        return rows.map(toRun);
      },
      async recent(a, limit) {
        const rows = await db
          .selectFrom("analysis_runs")
          .innerJoin("migration_versions", "migration_versions.id", "analysis_runs.migration_version_id")
          .innerJoin("migrations", "migrations.id", "migration_versions.migration_id")
          .innerJoin("projects", "projects.id", "migrations.project_id")
          .selectAll("analysis_runs")
          .where("projects.owner_id", "=", a.id)
          .orderBy("analysis_runs.started_at", "desc")
          .orderBy("analysis_runs.seq", "desc")
          .limit(limit)
          .execute();
        return rows.map(toRun);
      },
    },

    rehearsals: {
      async enqueue(a, versionId) {
        if (!(await ownedVersion(db, a, versionId).executeTakeFirst())) return null;
        const r = await db.insertInto("rehearsal_runs").values({ id: randomUUID(), migration_version_id: versionId, status: "queued", requested_by: a.id, created_at: new Date() }).returningAll().executeTakeFirstOrThrow();
        return toRehearsal(r);
      },
      async countActive(a) {
        const r = await db
          .selectFrom("rehearsal_runs")
          .select((eb) => eb.fn.countAll<string>().as("n"))
          .where("requested_by", "=", a.id)
          .where("status", "in", ["queued", "running"])
          .executeTakeFirstOrThrow();
        return Number(r.n);
      },
      async listForMigration(a, migrationId) {
        if (!(await ownedMigration(db, a, migrationId).executeTakeFirst())) return null;
        const rows = await db
          .selectFrom("rehearsal_runs")
          .innerJoin("migration_versions", "migration_versions.id", "rehearsal_runs.migration_version_id")
          .selectAll("rehearsal_runs")
          .where("migration_versions.migration_id", "=", migrationId)
          .orderBy("rehearsal_runs.created_at", "desc")
          .orderBy("rehearsal_runs.seq", "desc")
          .execute();
        return rows.map(toRehearsal);
      },
      async get(a, id) {
        const r = await db
          .selectFrom("rehearsal_runs")
          .innerJoin("migration_versions", "migration_versions.id", "rehearsal_runs.migration_version_id")
          .innerJoin("migrations", "migrations.id", "migration_versions.migration_id")
          .innerJoin("projects", "projects.id", "migrations.project_id")
          .selectAll("rehearsal_runs")
          .where("rehearsal_runs.id", "=", id)
          .where("projects.owner_id", "=", a.id)
          .executeTakeFirst();
        return r ? toRehearsal(r) : null;
      },
      async requestCancel(a, id) {
        const cur = await repos.rehearsals.get(a, id);
        if (!cur) return null;
        const r = await db
          .updateTable("rehearsal_runs")
          .set({ cancel_requested_at: new Date() })
          .where("id", "=", id)
          .where("status", "in", ["queued", "running"])
          .returningAll()
          .executeTakeFirst();
        return r ? toRehearsal(r) : cur;
      },
    },

    activity: {
      async record(a, projectId, e) {
        if (!(await ownedProject(db, a, projectId).executeTakeFirst())) return;
        await db.insertInto("activity_events").values({ id: randomUUID(), project_id: projectId, actor_id: a.id, type: e.type, subject_type: e.subjectType, subject_id: e.subjectId, message: e.message, created_at: new Date() }).execute();
      },
      async recent(a, limit, projectId) {
        const rows = await db
          .selectFrom("activity_events")
          .innerJoin("projects", "projects.id", "activity_events.project_id")
          .selectAll("activity_events")
          .where("projects.owner_id", "=", a.id)
          .$if(Boolean(projectId), (qb) => qb.where("activity_events.project_id", "=", projectId!))
          .orderBy("activity_events.seq", "desc")
          .limit(limit)
          .execute();
        return rows.map(toEvent);
      },
    },
  };
  return repos;
}

/** Applied migrations the app requires before it will serve data. */
export const REQUIRED_MIGRATION = "0001_init";

/**
 * Opens a pool and verifies the database is reachable and migrated. Any failure becomes DATABASE_UNAVAILABLE
 * with a generic message: connection strings and driver errors (which can contain hostnames or credentials) are never exposed.
 */
export async function connectPostgres(databaseUrl: string): Promise<PostgresHandle> {
  const pool = new Pool({ connectionString: databaseUrl, max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30_000, statement_timeout: 30_000 });
  pool.on("error", () => {
    /* an idle client errored; the pool discards it and the next query reconnects */
  });
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  try {
    await sql`select 1`.execute(db);
    const applied = await db.selectFrom("schema_migrations").select("name").where("name", "=", REQUIRED_MIGRATION).executeTakeFirst();
    if (!applied) throw new AppError("DATABASE_UNAVAILABLE", `The database is reachable but not migrated (${REQUIRED_MIGRATION} has not been applied). Run the migration runner.`);
  } catch (e) {
    await db.destroy().catch(() => undefined);
    if (e instanceof AppError) throw e;
    throw new AppError("DATABASE_UNAVAILABLE", "The database could not be reached or is not initialised. The app does not fall back to demo data.");
  }
  return { repos: createPostgresRepositories(db), db, pool, close: () => db.destroy() };
}
