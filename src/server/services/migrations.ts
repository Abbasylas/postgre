import "server-only";
import type { Actor } from "../actor";
import { AppError } from "../http/errors";
import { getRepositories } from "../repositories";
import type { Migration, MigrationStatus } from "@/features/projects/types";
import { assertSqlSize, must } from "./common";

async function baseFor(actor: Actor, projectId: string, given?: string): Promise<string> {
  const r = await getRepositories();
  if (given) {
    const s = must(await r.snapshots.get(actor, given), "Schema snapshot");
    if (s.projectId !== projectId) throw new AppError("BAD_REQUEST", "The schema snapshot belongs to a different project.");
    return s.id;
  }
  const latest = await r.snapshots.latest(actor, projectId);
  if (!latest) throw new AppError("BAD_REQUEST", "Import a baseline schema into the project before creating a migration.");
  return latest.id;
}

async function withLatestRun(actor: Actor, m: Migration) {
  const r = await getRepositories();
  const [version, run] = await Promise.all([r.migrations.getVersion(actor, m.currentVersionId), r.analyses.latestForVersion(actor, m.currentVersionId)]);
  return {
    ...m,
    currentVersion: version,
    latestRun: run && {
      id: run.id,
      status: run.status,
      startedAt: run.startedAt,
      score: run.result?.score.score ?? null,
      band: run.result?.score.band ?? null,
      findings: run.result?.findings.length ?? null,
      error: run.error,
    },
  };
}

export async function listMigrations(actor: Actor, projectId: string, p: { page: number; pageSize: number; q?: string; status?: string }) {
  const r = await getRepositories();
  const page = must(await r.migrations.list(actor, projectId, { ...p, status: p.status as MigrationStatus | undefined }), "Project");
  return { ...page, items: await Promise.all(page.items.map((m) => withLatestRun(actor, m))) };
}

export async function getMigration(actor: Actor, id: string) {
  const r = await getRepositories();
  return withLatestRun(actor, must(await r.migrations.get(actor, id), "Migration"));
}

export async function createMigration(actor: Actor, projectId: string, body: { name: string; sql: string; baseSnapshotId?: string }) {
  const r = await getRepositories();
  must(await r.projects.get(actor, projectId), "Project");
  assertSqlSize(body.sql);
  const base = await baseFor(actor, projectId, body.baseSnapshotId);
  const created = must(await r.migrations.create(actor, projectId, { name: body.name, sql: body.sql, baseSnapshotId: base }), "Project");
  await r.activity.record(actor, projectId, { type: "migration.created", subjectType: "migration", subjectId: created.migration.id, message: `Created migration “${created.migration.name}”` });
  return withLatestRun(actor, created.migration);
}

export async function updateMigration(actor: Actor, id: string, body: { name?: string; sql?: string; baseSnapshotId?: string }) {
  const r = await getRepositories();
  let m = must(await r.migrations.get(actor, id), "Migration");
  if (body.name !== undefined && body.name !== m.name) m = must(await r.migrations.rename(actor, id, body.name), "Migration");
  if (body.sql !== undefined || body.baseSnapshotId !== undefined) {
    const current = must(await r.migrations.getVersion(actor, m.currentVersionId), "Migration version");
    const sql = body.sql ?? current.sql;
    assertSqlSize(sql);
    const base = await baseFor(actor, m.projectId, body.baseSnapshotId ?? current.baseSnapshotId);
    if (sql !== current.sql || base !== current.baseSnapshotId) {
      m = must((await r.migrations.addVersion(actor, id, { sql, baseSnapshotId: base }))?.migration, "Migration");
      await r.activity.record(actor, m.projectId, { type: "migration.versioned", subjectType: "migration", subjectId: id, message: `Saved a new version of “${m.name}”` });
    }
  }
  return withLatestRun(actor, m);
}

export async function deleteMigration(actor: Actor, id: string) {
  const r = await getRepositories();
  const m = must(await r.migrations.get(actor, id), "Migration");
  await r.migrations.delete(actor, id);
  await r.activity.record(actor, m.projectId, { type: "migration.deleted", subjectType: "migration", subjectId: id, message: `Deleted migration “${m.name}”` });
}

export async function listVersions(actor: Actor, id: string) {
  const r = await getRepositories();
  return must(await r.migrations.versions(actor, id), "Migration");
}
