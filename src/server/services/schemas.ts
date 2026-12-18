import "server-only";
import type { Actor } from "../actor";
import { AppError } from "../http/errors";
import { getRepositories } from "../repositories";
import { getExampleSchema, EXAMPLE_SCHEMAS } from "@/features/fixtures/schemas";
import { importSchema } from "@/features/schema/import";
import { modelStats } from "@/features/schema/model";
import { assertSqlSize, checksum, limits, must } from "./common";

export const listExampleSchemas = () => EXAMPLE_SCHEMAS.map(({ id, name, description, pgVersion }) => ({ id, name, description, pgVersion }));

export type SnapshotBody = { source: "paste" | "upload"; sql: string } | { source: "example"; exampleId: string };

export async function importSnapshot(actor: Actor, projectId: string, body: SnapshotBody) {
  const r = await getRepositories();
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

export const summarise = <T extends { model: Parameters<typeof modelStats>[0] }>(s: T) => ({ ...s, stats: modelStats(s.model) });

export async function listSnapshots(actor: Actor, projectId: string) {
  const r = await getRepositories();
  const all = must(await r.snapshots.list(actor, projectId), "Project");
  // The list omits the (large) model and raw SQL; fetch one snapshot for those.
  return all.map(({ model, rawSql, ...rest }) => ({ ...rest, bytes: Buffer.byteLength(rawSql), stats: modelStats(model) }));
}

export async function getSnapshot(actor: Actor, projectId: string, id: string) {
  const r = await getRepositories();
  const s = must(await r.snapshots.get(actor, id), "Schema snapshot");
  if (s.projectId !== projectId) throw must(null, "Schema snapshot");
  return summarise(s);
}
