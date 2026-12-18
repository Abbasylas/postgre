import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../../src/actor";
import type { Repositories } from "../../src/repositories/types";
import { emptyModel } from "@mrs/core/features/schema/model";

export const alice: Actor = { id: "00000000-0000-4000-8000-0000000000a1", kind: "user", name: "Alice" };
export const bob: Actor = { id: "00000000-0000-4000-8000-0000000000b2", kind: "user", name: "Bob" };

const projectInput = (name = "Shop") => ({ name, description: "", pgVersion: 16, environment: "staging" as const, ruleConfig: {} });
const snapInput = { source: "paste" as const, rawSql: "CREATE TABLE t (id int);", model: emptyModel(), checksum: "abc", warnings: [] };
const run = (migrationVersionId: string) => ({
  migrationVersionId,
  status: "succeeded" as const,
  engineVersion: "1.0.0",
  rulesetVersion: "x",
  ruleConfig: {},
  result: null,
  compat: null,
  error: null,
  startedAt: new Date().toISOString(),
  finishedAt: new Date().toISOString(),
});

/**
 * Behaviour every repository implementation must satisfy. The memory implementation runs it now;
 * the Postgres implementation runs the same suite once the user authorizes database work.
 */
export function repositoryContract(name: string, make: () => Promise<Repositories> | Repositories): void {
  describe(`repository contract: ${name}`, () => {
    let r: Repositories;
    beforeEach(async () => {
      r = await make();
    });

    async function setup() {
      const p = await r.projects.create(alice, projectInput());
      const s = (await r.snapshots.create(alice, p.id, snapInput))!;
      const m = (await r.migrations.create(alice, p.id, { name: "m1", sql: "SELECT 1;", baseSnapshotId: s.id }))!;
      return { p, s, m };
    }

    it("project names are unique per owner, case-insensitively, but not across owners", async () => {
      await r.projects.create(alice, projectInput("Shop"));
      await expect(r.projects.create(alice, projectInput("shop"))).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(r.projects.create(bob, projectInput("Shop"))).resolves.toBeTruthy();
    });

    it("hides other owners' resources as if they did not exist", async () => {
      const { p, s, m } = await setup();
      expect(await r.projects.get(bob, p.id)).toBeNull();
      expect(await r.projects.update(bob, p.id, { name: "x" })).toBeNull();
      expect(await r.projects.delete(bob, p.id)).toBe(false);
      expect(await r.snapshots.get(bob, s.id)).toBeNull();
      expect(await r.snapshots.create(bob, p.id, snapInput)).toBeNull();
      expect(await r.migrations.get(bob, m.migration.id)).toBeNull();
      expect(await r.migrations.versions(bob, m.migration.id)).toBeNull();
      expect(await r.migrations.getVersion(bob, m.version.id)).toBeNull();
      expect(await r.analyses.create(bob, run(m.version.id))).toBeNull();
      expect((await r.projects.list(bob, { page: 1, pageSize: 20 })).total).toBe(0);
      expect(await r.projects.get(alice, p.id)).not.toBeNull();
    });

    it("lists with search, environment filter, archive filter and pagination", async () => {
      for (const n of ["Alpha", "Beta", "Gamma"]) await r.projects.create(alice, projectInput(n));
      const p = (await r.projects.list(alice, { page: 1, pageSize: 20, q: "bet" })).items;
      expect(p.map((x) => x.name)).toEqual(["Beta"]);
      await r.projects.update(alice, p[0]!.id, { archived: true });
      expect((await r.projects.list(alice, { page: 1, pageSize: 20 })).total).toBe(2);
      expect((await r.projects.list(alice, { page: 1, pageSize: 20, archived: true })).total).toBe(1);
      const first = await r.projects.list(alice, { page: 1, pageSize: 1 });
      expect(first.items).toHaveLength(1);
      expect(first.total).toBe(2);
      expect((await r.projects.list(alice, { page: 1, pageSize: 20, environment: "production" })).total).toBe(0);
    });

    it("numbers snapshots per project and returns the latest", async () => {
      const p = await r.projects.create(alice, projectInput());
      const a = (await r.snapshots.create(alice, p.id, snapInput))!;
      const b = (await r.snapshots.create(alice, p.id, { ...snapInput, checksum: "def" }))!;
      expect([a.version, b.version]).toEqual([1, 2]);
      expect((await r.snapshots.latest(alice, p.id))?.id).toBe(b.id);
    });

    it("migration versions are append-only and the newest becomes current", async () => {
      const { s, m } = await setup();
      const v2 = (await r.migrations.addVersion(alice, m.migration.id, { sql: "SELECT 2;", baseSnapshotId: s.id }))!;
      expect(v2.version.version).toBe(2);
      expect(v2.migration.currentVersionId).toBe(v2.version.id);
      const all = (await r.migrations.versions(alice, m.migration.id))!;
      expect(all.map((v) => v.sql)).toEqual(["SELECT 2;", "SELECT 1;"]);
      expect((await r.migrations.getVersion(alice, m.version.id))?.sql).toBe("SELECT 1;");
    });

    it("rejects a duplicate migration name in a project and a foreign base snapshot", async () => {
      const { p, s } = await setup();
      await expect(r.migrations.create(alice, p.id, { name: "M1", sql: "x", baseSnapshotId: s.id })).rejects.toMatchObject({ code: "CONFLICT" });
      const other = await r.projects.create(alice, projectInput("Other"));
      const foreign = (await r.snapshots.create(alice, other.id, snapInput))!;
      await expect(r.migrations.create(alice, p.id, { name: "m2", sql: "x", baseSnapshotId: foreign.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("returns copies: mutating a result never changes stored state", async () => {
      const p = await r.projects.create(alice, projectInput());
      p.name = "mutated";
      expect((await r.projects.get(alice, p.id))?.name).toBe("Shop");
    });

    it("stores analysis runs immutably and returns the newest first", async () => {
      const { m } = await setup();
      const a = (await r.analyses.create(alice, { ...run(m.version.id), startedAt: "2026-01-01T00:00:00.000Z" }))!;
      const b = (await r.analyses.create(alice, { ...run(m.version.id), startedAt: "2026-01-02T00:00:00.000Z" }))!;
      expect((await r.analyses.latestForVersion(alice, m.version.id))?.id).toBe(b.id);
      expect((await r.analyses.listForVersion(alice, m.version.id)).map((x) => x.id)).toEqual([b.id, a.id]);
      expect((await r.analyses.get(alice, a.id))?.startedAt).toBe("2026-01-01T00:00:00.000Z");
    });

    it("stores a rollout plan per migration version", async () => {
      const { m } = await setup();
      expect(await r.migrations.getRollout(alice, m.version.id)).toEqual([]);
      const stages = [{ label: "deploy", statements: null, active: ["v1"] }];
      expect(await r.migrations.setRollout(alice, m.version.id, stages)).toBe(true);
      expect(await r.migrations.getRollout(alice, m.version.id)).toEqual(stages);
      expect(await r.migrations.setRollout(bob, m.version.id, stages)).toBe(false);
    });

    it("app versions: unique names per project, ordered by position", async () => {
      const p = await r.projects.create(alice, projectInput());
      await r.appVersions.create(alice, p.id, { name: "v1", queries: [] });
      await r.appVersions.create(alice, p.id, { name: "v2", queries: [{ name: "q", sql: "SELECT 1" }] });
      await expect(r.appVersions.create(alice, p.id, { name: "V1", queries: [] })).rejects.toMatchObject({ code: "CONFLICT" });
      expect((await r.appVersions.list(alice, p.id))!.map((v) => v.name)).toEqual(["v1", "v2"]);
      expect(await r.appVersions.list(bob, p.id)).toBeNull();
    });

    it("deleting a project cascades to everything under it", async () => {
      const { p, s, m } = await setup();
      await r.analyses.create(alice, run(m.version.id));
      await r.activity.record(alice, p.id, { type: "x", subjectType: "project", subjectId: p.id, message: "hello" });
      expect(await r.projects.delete(alice, p.id)).toBe(true);
      expect(await r.snapshots.get(alice, s.id)).toBeNull();
      expect(await r.migrations.get(alice, m.migration.id)).toBeNull();
      expect(await r.migrations.getVersion(alice, m.version.id)).toBeNull();
      expect(await r.analyses.recent(alice, 10)).toEqual([]);
      expect(await r.activity.recent(alice, 10)).toEqual([]);
    });

    it("activity is scoped to the owner and newest first", async () => {
      const p = await r.projects.create(alice, projectInput());
      await r.activity.record(alice, p.id, { type: "a", subjectType: "project", subjectId: p.id, message: "first" });
      await r.activity.record(alice, p.id, { type: "b", subjectType: "project", subjectId: p.id, message: "second" });
      await r.activity.record(bob, p.id, { type: "c", subjectType: "project", subjectId: p.id, message: "intruder" });
      expect((await r.activity.recent(alice, 10)).map((e) => e.message)).toEqual(["second", "first"]);
      expect(await r.activity.recent(bob, 10)).toEqual([]);
    });

    it("queues rehearsals, lists them newest first and records a cancel request only while queued or running", async () => {
      const { m } = await setup();
      const first = (await r.rehearsals.enqueue(alice, m.version.id))!;
      const second = (await r.rehearsals.enqueue(alice, m.version.id))!;
      expect(first).toMatchObject({ status: "queued", requestedBy: alice.id, cancelRequestedAt: null, result: null, durationMs: null });
      expect((await r.rehearsals.listForMigration(alice, m.migration.id))!.map((x) => x.id)).toEqual([second.id, first.id]);
      const cancelled = (await r.rehearsals.requestCancel(alice, first.id))!;
      expect(cancelled.cancelRequestedAt).not.toBeNull();
      expect(await r.rehearsals.enqueue(bob, m.version.id)).toBeNull();
      expect(await r.rehearsals.get(bob, first.id)).toBeNull();
      expect(await r.rehearsals.requestCancel(bob, first.id)).toBeNull();
    });

    it("rehearsals of an unowned migration are not visible", async () => {
      const { m } = await setup();
      expect(await r.rehearsals.listForMigration(alice, m.migration.id)).toEqual([]);
      expect(await r.rehearsals.listForMigration(bob, m.migration.id)).toBeNull();
    });
  });
}
