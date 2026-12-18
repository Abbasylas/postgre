"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedDemoData = seedDemoData;
const actor_1 = require("../actor");
const migrations_1 = require("@mrs/core/features/fixtures/migrations");
const schemas_1 = require("@mrs/core/features/fixtures/schemas");
const app_versions_1 = require("@mrs/core/features/fixtures/app-versions");
const import_1 = require("@mrs/core/features/schema/import");
const utils_1 = require("../common/utils");
const run_analysis_1 = require("../analysis/run-analysis");
const demo = { id: actor_1.DEMO_USER_ID, kind: "demo", name: "Demo user" };
/**
 * Seeds the in-memory store. Nothing is precomputed: every example schema is imported, and every
 * example migration is analysed, by the same engine a user's own SQL goes through.
 */
async function seedDemoData(r) {
    const projects = [
        { name: "Storefront", description: "Example e-commerce schema (users, orders, payments) with a mix of safe and risky migrations.", schemaId: "ecommerce", env: "production" },
        { name: "Blog", description: "Example blog schema with application versions and a rename rolled out in stages.", schemaId: "blog", env: "staging" },
    ];
    for (const def of projects) {
        const ex = (0, schemas_1.getExampleSchema)(def.schemaId);
        if (!ex)
            continue;
        const project = await r.projects.create(demo, { name: def.name, description: def.description, pgVersion: ex.pgVersion, environment: def.env, ruleConfig: {} });
        const imported = await (0, import_1.importSchema)(ex.sql, ex.pgVersion, (0, utils_1.limits)());
        if (!imported.ok)
            throw new Error(`Demo schema "${def.schemaId}" failed to import: ${imported.error.message}`);
        const snap = await r.snapshots.create(demo, project.id, { source: "example", rawSql: ex.sql, model: imported.model, checksum: (0, utils_1.checksum)(ex.sql), warnings: imported.warnings });
        if (!snap)
            continue;
        await r.activity.record(demo, project.id, { type: "schema.imported", subjectType: "schema", subjectId: snap.id, message: `Imported example schema “${ex.name}”` });
        // App versions (blog only) → map the fixture ids to the generated ids used by rollout stages.
        const idMap = new Map();
        if (def.schemaId === "blog") {
            for (const v of app_versions_1.BLOG_APP_VERSIONS) {
                const created = await r.appVersions.create(demo, project.id, { name: v.name, note: v.note, queries: v.queries });
                if (created)
                    idMap.set(v.id, created.id);
            }
        }
        for (const m of migrations_1.EXAMPLE_MIGRATIONS.filter((x) => x.schemaId === def.schemaId)) {
            const created = await r.migrations.create(demo, project.id, { name: m.name, sql: m.sql, baseSnapshotId: snap.id });
            if (!created)
                continue;
            if (m.rollout)
                await r.migrations.setRollout(demo, created.version.id, m.rollout.map((s) => ({ ...s, active: s.active.map((id) => idMap.get(id) ?? id) })));
            await r.activity.record(demo, project.id, { type: "migration.created", subjectType: "migration", subjectId: created.migration.id, message: `Created migration “${m.name}”` });
            await (0, run_analysis_1.runAnalysis)(r, demo, created.migration.id);
        }
    }
}
