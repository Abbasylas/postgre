import { describe, expect, it } from "vitest";
import { EXAMPLE_SCHEMAS } from "../../src/features/fixtures/schemas";
import { analyzeExample, analyzeSql, baselineOf, ruleIds } from "../support/engine";

describe("example schemas import cleanly", () => {
  for (const s of EXAMPLE_SCHEMAS) {
    it(s.id, async () => {
      const m = await baselineOf(s.id);
      expect(Object.keys(m.tables).length).toBeGreaterThan(1);
    });
  }
});

describe("example migrations through the real engine", () => {
  it("add nullable column is low risk; rolling back drops only newly written data", async () => {
    const r = await analyzeExample("add-nullable-column");
    expect(r.score.band).toBe("low");
    expect(r.findings.every((f) => f.severity === "info" || f.severity === "low")).toBe(true);
    expect(r.rollback.feasibility).toBe("partial");
    expect(r.rollback.requiresBackup).toBe(false);
    expect(r.rollback.steps[0]?.sql).toContain("DROP COLUMN");
    expect(r.diff.counts["column.added"]).toBe(1);
  });

  it("rename column is detected as a rename (not drop+add) and flagged", async () => {
    const r = await analyzeExample("rename-column");
    expect(r.diff.counts["column.renamed"]).toBe(1);
    expect(r.diff.counts["column.removed"]).toBeUndefined();
    expect(r.diff.counts["column.added"]).toBeUndefined();
    expect(ruleIds(r)).toContain("DI009");
    expect(r.rollback.steps[0]?.sql).toContain("RENAME COLUMN summary TO title");
    expect(r.rollback.feasibility).toBe("full");
  });

  it("dropping a referenced table: RESTRICT fails, and data loss is flagged", async () => {
    const r = await analyzeExample("drop-referenced-table");
    expect(ruleIds(r)).toContain("DP006");
    expect(r.statements[0]?.status).toBe("error");
    expect(r.score.band).toBe("critical");
    const withCascade = await analyzeSql(await baselineOf("ecommerce"), "DROP TABLE users CASCADE;");
    expect(ruleIds(withCascade)).toEqual(expect.arrayContaining(["DL001", "DL007", "DP001"]));
    expect(withCascade.rollback.feasibility).toBe("none");
    expect(withCascade.rollback.requiresBackup).toBe(true);
    expect(withCascade.rollback.steps[0]?.sql).toContain("rows are NOT restored");
  });

  it("SET NOT NULL is conditional and suggests the NOT VALID pattern on PG 16", async () => {
    const r = await analyzeExample("add-not-null");
    const f = r.findings.find((x) => x.ruleId === "DI001");
    expect(f?.conditional).toBe(true);
    expect(f?.requiresDatabaseInfo).toBe(true);
    expect(f?.saferSql).toContain("NOT VALID");
  });

  it("type changes: widening rewrites, narrowing risks data loss", async () => {
    const r = await analyzeExample("change-column-type");
    const byStmt = (i: number) => r.findings.filter((f) => f.statementIndex === i).map((f) => f.ruleId);
    expect(byStmt(0)).toContain("PL002");
    expect(byStmt(1)).toEqual(expect.arrayContaining(["DL004", "PL002"]));
    expect(r.findings.find((f) => f.ruleId === "DL004")?.severity).toBe("high");
  });

  it("unique constraint over existing data is conditional", async () => {
    const r = await analyzeExample("add-unique");
    expect(r.findings.find((f) => f.ruleId === "DI004")?.conditional).toBe(true);
    expect(r.rollback.steps[0]?.sql).toContain("DROP CONSTRAINT users_username_key");
  });

  it("index: blocking build and CONCURRENTLY in a transaction are different findings", async () => {
    const r = await analyzeExample("add-index");
    expect(r.findings.find((f) => f.ruleId === "PL001")?.statementIndex).toBe(0);
    expect(r.findings.find((f) => f.ruleId === "PL005")?.severity).toBe("high");
  });

  it("dropping a foreign key is reported and reversible with NOT VALID re-add", async () => {
    const r = await analyzeExample("drop-foreign-key");
    expect(ruleIds(r)).toContain("DI005");
    expect(r.diff.counts["fk.removed"]).toBe(1);
    expect(Object.values(r.diff.fkStatus)).toContain("removed");
    expect(r.rollback.steps[0]?.sql).toContain("NOT VALID");
  });

  it("table split: backfill then drops → partial rollback", async () => {
    const r = await analyzeExample("split-table");
    expect(r.statements.every((s) => s.status === "applied")).toBe(true);
    expect(ruleIds(r)).toContain("DL002");
    expect(r.rollback.feasibility).toBe("partial");
    expect(r.rollback.requiresBackup).toBe(true);
    expect(r.diff.counts["table.added"]).toBe(1);
  });

  it("mixed script: unsupported statements are explicit and counted, not ignored", async () => {
    const r = await analyzeExample("mixed");
    expect(ruleIds(r)).toEqual(expect.arrayContaining(["GEN002", "DL001", "DL002", "DL006", "DL007"]));
    expect(r.statements.filter((s) => s.status === "unsupported").map((s) => s.kind).sort()).toEqual(["CreateFunctionStmt", "DoStmt"]);
    expect(r.findings.filter((f) => f.indeterminate).length).toBe(2);
    expect(r.limitations.join(" ")).toContain("not modelled");
    expect(r.score.band).toBe("critical");
  });
});

describe("risk score", () => {
  it("is deterministic and documents its contributions", async () => {
    const a = await analyzeExample("mixed");
    const b = await analyzeExample("mixed");
    expect(a.score).toEqual(b.score);
    expect(a.score.contributions.reduce((n, c) => n + c.points, 0)).toBeCloseTo(a.score.rawPoints, 0);
    expect(a.score.disclaimer).toMatch(/not a guarantee/i);
  });

  it("applies floors: one high finding is never below 50, critical never below 80", async () => {
    const m = await baselineOf("ecommerce");
    const high = await analyzeSql(m, "ALTER TABLE users DROP COLUMN phone;");
    expect(high.score.score).toBeGreaterThanOrEqual(50);
    const crit = await analyzeSql(m, "TRUNCATE products;");
    expect(crit.score.score).toBeGreaterThanOrEqual(80);
  });

  it("a trivially safe migration stays in the low band", async () => {
    const m = await baselineOf("ecommerce");
    const r = await analyzeSql(m, "ALTER TABLE users ADD COLUMN nickname text;");
    expect(r.score.score).toBeLessThanOrEqual(2);
    expect(r.score.band).toBe("low");
  });
});

describe("diff", () => {
  it("treats DROP + CREATE of the same name as remove + add, not a rename", async () => {
    const m = await baselineOf("blog");
    const r = await analyzeSql(m, "DROP TABLE comments; CREATE TABLE comments (id serial PRIMARY KEY, body text);");
    expect(r.diff.counts["table.removed"]).toBe(1);
    expect(r.diff.counts["table.added"]).toBe(1);
    expect(r.diff.counts["table.renamed"]).toBeUndefined();
  });

  it("detects type, default and nullability changes on the same column", async () => {
    const m = await baselineOf("ecommerce");
    const r = await analyzeSql(m, "ALTER TABLE products ALTER COLUMN price_cents TYPE bigint, ALTER COLUMN price_cents DROP NOT NULL, ALTER COLUMN price_cents SET DEFAULT 5;");
    expect(Object.keys(r.diff.counts).sort()).toEqual(["column.default_changed", "column.nullability_changed", "column.type_changed"]);
  });
});

describe("dependencies", () => {
  it("reports direct and indirect impact and invalidated relationships", async () => {
    const m = await baselineOf("ecommerce");
    const r = await analyzeSql(m, "DROP TABLE orders CASCADE;");
    const impact = r.dependencies.impacts[0]!;
    expect(impact.direct.map((d) => d.label)).toEqual(expect.arrayContaining(["public.order_items.order_items_order_id_fkey", "public.payments.payments_order_id_fkey"]));
    expect(r.dependencies.invalidated.length).toBeGreaterThan(0);
  });

  it("suggests dropping the foreign key before the table it points at", async () => {
    const m = await baselineOf("ecommerce");
    const r = await analyzeSql(m, "DROP TABLE orders; ALTER TABLE order_items DROP CONSTRAINT order_items_order_id_fkey; ALTER TABLE payments DROP CONSTRAINT payments_order_id_fkey; DROP VIEW order_totals;");
    expect(r.statements[0]?.status).toBe("error");
    expect(r.dependencies.ordering.changed).toBe(true);
    expect(r.dependencies.ordering.suggestedOrder.indexOf(0)).toBeGreaterThan(r.dependencies.ordering.suggestedOrder.indexOf(1));
    expect(r.dependencies.ordering.issues.length).toBeGreaterThan(0);
  });
});

describe("static validation", () => {
  it("separates static checks from database checks, which are skipped", async () => {
    const r = await analyzeExample("add-nullable-column");
    expect(r.validations.filter((v) => v.kind === "database").every((v) => v.status === "skipped")).toBe(true);
    expect(r.validations.filter((v) => v.kind === "static").every((v) => v.status === "passed")).toBe(true);
  });
});
