import type { Actor } from "../actor";
import { AppError } from "../http/errors";
import { Inject, Injectable } from "@nestjs/common";
import { RepositoryProvider } from "../repositories/repository.provider";
import type { Migration, MigrationStatus } from "@mrs/core/features/projects/types";
import { assertSqlSize, must } from "../common/utils";

@Injectable()
export class MigrationsService {
  constructor(@Inject(RepositoryProvider) private readonly repositories: RepositoryProvider) {}

  private async baseFor(actor: Actor, projectId: string, given?: string): Promise<string> {
    const r = await this.repositories.get();
    if (given) {
      const s = must(await r.snapshots.get(actor, given), "Schema snapshot");
      if (s.projectId !== projectId) throw new AppError("BAD_REQUEST", "The schema snapshot belongs to a different project.");
      return s.id;
    }
    const latest = await r.snapshots.latest(actor, projectId);
    if (!latest) throw new AppError("BAD_REQUEST", "Import a baseline schema into the project before creating a migration.");
    return latest.id;
  }

  private async withLatestRun(actor: Actor, m: Migration) {
    const r = await this.repositories.get();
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

  async listMigrations(actor: Actor, projectId: string, p: { page: number; pageSize: number; q?: string; status?: string }) {
    const r = await this.repositories.get();
    const page = must(await r.migrations.list(actor, projectId, { ...p, status: p.status as MigrationStatus | undefined }), "Project");
    return { ...page, items: await Promise.all(page.items.map((m) => this.withLatestRun(actor, m))) };
  }

  async getMigration(actor: Actor, id: string) {
    const r = await this.repositories.get();
    return this.withLatestRun(actor, must(await r.migrations.get(actor, id), "Migration"));
  }

  async createMigration(actor: Actor, projectId: string, body: { name: string; sql: string; baseSnapshotId?: string }) {
    const r = await this.repositories.get();
    must(await r.projects.get(actor, projectId), "Project");
    assertSqlSize(body.sql);
    const base = await this.baseFor(actor, projectId, body.baseSnapshotId);
    const created = must(await r.migrations.create(actor, projectId, { name: body.name, sql: body.sql, baseSnapshotId: base }), "Project");
    await r.activity.record(actor, projectId, { type: "migration.created", subjectType: "migration", subjectId: created.migration.id, message: `Created migration “${created.migration.name}”` });
    return this.withLatestRun(actor, created.migration);
  }

  async updateMigration(actor: Actor, id: string, body: { name?: string; sql?: string; baseSnapshotId?: string }) {
    const r = await this.repositories.get();
    let m = must(await r.migrations.get(actor, id), "Migration");
    if (body.name !== undefined && body.name !== m.name) m = must(await r.migrations.rename(actor, id, body.name), "Migration");
    if (body.sql !== undefined || body.baseSnapshotId !== undefined) {
      const current = must(await r.migrations.getVersion(actor, m.currentVersionId), "Migration version");
      const sql = body.sql ?? current.sql;
      assertSqlSize(sql);
      const base = await this.baseFor(actor, m.projectId, body.baseSnapshotId ?? current.baseSnapshotId);
      if (sql !== current.sql || base !== current.baseSnapshotId) {
        m = must((await r.migrations.addVersion(actor, id, { sql, baseSnapshotId: base }))?.migration, "Migration");
        await r.activity.record(actor, m.projectId, { type: "migration.versioned", subjectType: "migration", subjectId: id, message: `Saved a new version of “${m.name}”` });
      }
    }
    return this.withLatestRun(actor, m);
  }

  async deleteMigration(actor: Actor, id: string) {
    const r = await this.repositories.get();
    const m = must(await r.migrations.get(actor, id), "Migration");
    await r.migrations.delete(actor, id);
    await r.activity.record(actor, m.projectId, { type: "migration.deleted", subjectType: "migration", subjectId: id, message: `Deleted migration “${m.name}”` });
  }

  async listVersions(actor: Actor, id: string) {
    const r = await this.repositories.get();
    return must(await r.migrations.versions(actor, id), "Migration");
  }
}
