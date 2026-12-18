import type { Actor } from "../actor";
import { AppError } from "../http/errors";
import { Inject, Injectable } from "@nestjs/common";
import { RepositoryProvider } from "../repositories/repository.provider";
import { getExampleSchema, EXAMPLE_SCHEMAS } from "@mrs/core/features/fixtures/schemas";
import { importSchema } from "@mrs/core/features/schema/import";
import { modelStats } from "@mrs/core/features/schema/model";
import { assertSqlSize, checksum, limits, must } from "../common/utils";

export const listExampleSchemas = () => EXAMPLE_SCHEMAS.map(({ id, name, description, pgVersion }) => ({ id, name, description, pgVersion }));

export const summarise = <T extends { model: Parameters<typeof modelStats>[0] }>(s: T) => ({ ...s, stats: modelStats(s.model) });

export type SnapshotBody = { source: "paste" | "upload"; sql: string } | { source: "example"; exampleId: string };

@Injectable()
export class SchemasService {
  constructor(@Inject(RepositoryProvider) private readonly repositories: RepositoryProvider) {}

  async importSnapshot(actor: Actor, projectId: string, body: SnapshotBody) {
    const r = await this.repositories.get();
    const project = must(await r.projects.get(actor, projectId), "Project");
    let sql: string;
    if (body.source === "example") {
      sql = must(getExampleSchema(body.exampleId), "Example schema").sql;
    } else {
      sql = body.sql;
      assertSqlSize(sql);
    }
    const out = await importSchema(sql, project.pgVersion, limits());
    if (!out.ok) throw new AppError("PARSE_ERROR", out.error.message, { code: out.error.code, line: out.error.line, column: out.error.column });
    const snap = must(await r.snapshots.create(actor, projectId, { source: body.source, rawSql: sql, model: out.model, checksum: checksum(sql), warnings: out.warnings }), "Project");
    await r.activity.record(actor, projectId, { type: "schema.imported", subjectType: "schema", subjectId: snap.id, message: `Imported schema v${snap.version} (${Object.keys(snap.model.tables).length} tables)` });
    return summarise(snap);
  }


  async listSnapshots(actor: Actor, projectId: string) {
    const r = await this.repositories.get();
    const all = must(await r.snapshots.list(actor, projectId), "Project");
    // The list omits the (large) model and raw SQL; fetch one snapshot for those.
    return all.map(({ model, rawSql, ...rest }) => ({ ...rest, bytes: Buffer.byteLength(rawSql), stats: modelStats(model) }));
  }

  async getSnapshot(actor: Actor, projectId: string, id: string) {
    const r = await this.repositories.get();
    const s = must(await r.snapshots.get(actor, id), "Schema snapshot");
    if (s.projectId !== projectId) throw must(null, "Schema snapshot");
    return summarise(s);
  }
}
