import { describe, expect, it } from "vitest";
import { simulateRollout } from "../../src/features/compat/simulate";
import { getExampleMigration } from "../../src/features/fixtures/migrations";
import { parseSql } from "../../src/lib/sql/parse";
import { baselineOf } from "../support/engine";

async function run(id: string) {
  const ex = getExampleMigration(id)!;
  const p = await parseSql(ex.sql);
  if (!p.ok) throw new Error(p.error.message);
  return simulateRollout(await baselineOf(ex.schemaId), p.statements, ex.appVersions!, ex.rollout!, 16);
}

describe("static rollout simulation", () => {
  it("direct rename: v1 fails at the rename stage with expected 42703, v3 does not", async () => {
    const r = await run("rename-column");
    expect(r.evidence).toBe("static_simulation");
    expect(r.firstFailingStage).toBe(1);
    const stage = r.stages[1]!;
    const v1 = stage.checks.filter((c) => c.versionId === "v1");
    expect(v1.every((c) => c.status === "fail" && c.sqlstate === "42703" && c.identifier === "title")).toBe(true);
    expect(stage.checks.filter((c) => c.versionId === "v3" && c.status === "fail").length).toBe(0);
    expect(r.stages[0]!.failed).toBe(0);
    expect(r.stages[2]!.failed).toBe(0);
  });

  it("direct rename: v3 insert fails on the old schema stage ordering is respected", async () => {
    const r = await run("rename-column");
    // At the rename stage v3 can read summary, but a row written by v1 cannot be written (v1 insert fails).
    expect(r.stages[1]!.cross.some((c) => c.writer === "v1" && c.status === "fail")).toBe(true);
  });

  it("staged rollout: no stage fails", async () => {
    const r = await run("rename-staged");
    expect(r.stages.map((s) => s.failed)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(r.failed).toBe(0);
    expect(r.stages[1]!.lock?.mode).toBe("ACCESS EXCLUSIVE");
  });

  it("tracks column presence per stage from the real model", async () => {
    const r = await run("rename-staged");
    const title = r.trackedColumns.find((c) => c.key === "public.articles.title")!;
    expect(title.stages.map((s) => s.present)).toEqual([true, true, true, true, true, true, false]);
    expect(title.stages[1]!.nullable).toBe(true);
    const summary = r.trackedColumns.find((c) => c.key === "public.articles.summary")!;
    expect(summary.stages.map((s) => s.present)).toEqual([false, true, true, true, true, true, true]);
  });
});
