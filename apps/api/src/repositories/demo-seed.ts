import { DEMO_USER_ID, type Actor } from "../actor";
import type { Repositories } from "../repositories/types";
import { EXAMPLE_MIGRATIONS } from "@mrs/core/features/fixtures/migrations";
import { getExampleSchema } from "@mrs/core/features/fixtures/schemas";
import { BLOG_APP_VERSIONS } from "@mrs/core/features/fixtures/app-versions";
import { importSchema } from "@mrs/core/features/schema/import";
import { checksum, limits } from "../common/utils";
import { runAnalysis } from "../analysis/run-analysis";

const demo: Actor = { id: DEMO_USER_ID, kind: "demo", name: "Demo user" };

/**
 * Seeds the in-memory store. Nothing is precomputed: every example schema is imported, and every
 * example migration is analysed, by the same engine a user's own SQL goes through.
 */
export async function seedDemoData(r: Repositories): Promise<void> {
  const projects: { name: string; description: string; schemaId: string; env: "production" | "staging" }[] = [
    { name: "Storefront", description: "Example e-commerce schema (users, orders, payments) with a mix of safe and risky migrations.", schemaId: "ecommerce", env: "production" },
    { name: "Blog", description: "Example blog schema with application versions and a rename rolled out in stages.", schemaId: "blog", env: "staging" },
  ];
  for (const def of projects) {
    const ex = getExampleSchema(def.schemaId);
    if (!ex) continue;
    const project = await r.projects.create(demo, { name: def.name, description: def.description, pgVersion: ex.pgVersion, environment: def.env, ruleConfig: {} });
    const imported = await importSchema(ex.sql, ex.pgVersion, limits());
    if (!imported.ok) throw new Error(`Demo schema "${def.schemaId}" failed to import: ${imported.error.message}`);
    const snap = await r.snapshots.create(demo, project.id, { source: "example", rawSql: ex.sql, model: imported.model, checksum: checksum(ex.sql), warnings: imported.warnings });
    if (!snap) continue;
    await r.activity.record(demo, project.id, { type: "schema.imported", subjectType: "schema", subjectId: snap.id, message: `Imported example schema “${ex.name}”` });

    // App versions (blog only) → map the fixture ids to the generated ids used by rollout stages.
    const idMap = new Map<string, string>();
    if (def.schemaId === "blog") {
      for (const v of BLOG_APP_VERSIONS) {
        const created = await r.appVersions.create(demo, project.id, { name: v.name, note: v.note, queries: v.queries });
        if (created) idMap.set(v.id, created.id);
      }
    }

    for (const m of EXAMPLE_MIGRATIONS.filter((x) => x.schemaId === def.schemaId)) {
      const created = await r.migrations.create(demo, project.id, { name: m.name, sql: m.sql, baseSnapshotId: snap.id });
      if (!created) continue;
      if (m.rollout) await r.migrations.setRollout(demo, created.version.id, m.rollout.map((s) => ({ ...s, active: s.active.map((id) => idMap.get(id) ?? id) })));
      await r.activity.record(demo, project.id, { type: "migration.created", subjectType: "migration", subjectId: created.migration.id, message: `Created migration “${m.name}”` });
      await runAnalysis(r, demo, created.migration.id);
    }
  }
}
