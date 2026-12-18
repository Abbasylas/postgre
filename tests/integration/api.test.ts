import { beforeEach, describe, expect, it } from "vitest";
import * as health from "@/app/api/health/route";
import * as dashboard from "@/app/api/dashboard/route";
import * as projects from "@/app/api/projects/route";
import * as project from "@/app/api/projects/[id]/route";
import * as schemas from "@/app/api/projects/[id]/schemas/route";
import * as migrations from "@/app/api/projects/[id]/migrations/route";
import * as migration from "@/app/api/migrations/[id]/route";
import * as versions from "@/app/api/migrations/[id]/versions/route";
import * as analyze from "@/app/api/migrations/[id]/analyze/route";
import * as analysis from "@/app/api/migrations/[id]/analysis/route";
import * as part from "@/app/api/migrations/[id]/[part]/route";
import * as report from "@/app/api/migrations/[id]/report/route";
import * as rehearse from "@/app/api/migrations/[id]/rehearse/route";
import * as validate from "@/app/api/sql/validate/route";
import * as examples from "@/app/api/schemas/examples/route";
import { call, freshApp } from "../support/http";

const SCHEMA = "CREATE TABLE accounts (id bigserial PRIMARY KEY, email text NOT NULL UNIQUE, nickname text);\nCREATE TABLE posts (id bigserial PRIMARY KEY, account_id bigint NOT NULL REFERENCES accounts (id), body text);";

async function newProject(name = "Test project") {
  const r = await call(projects.POST, "POST", "/api/projects", { body: { name, pgVersion: 16, environment: "staging" } });
  expect(r.status).toBe(201);
  return r.json.data.id as string;
}
async function withSchema(pid: string) {
  const r = await call(schemas.POST, "POST", `/api/projects/${pid}/schemas`, { params: { id: pid }, body: { source: "paste", sql: SCHEMA } });
  expect(r.status).toBe(201);
  return r.json.data;
}
async function newMigration(pid: string, name: string, sql: string) {
  const r = await call(migrations.POST, "POST", `/api/projects/${pid}/migrations`, { params: { id: pid }, body: { name, sql } });
  expect(r.status).toBe(201);
  return r.json.data.id as string;
}

beforeEach(() => freshApp());

describe("health and demo mode", () => {
  it("reports demo mode, no database, and never leaks configuration", async () => {
    const r = await call(health.GET, "GET", "/api/health");
    expect(r.status).toBe(200);
    expect(r.json.data.mode).toBe("demo");
    expect(r.json.data.database).toMatch(/not configured/);
    expect(r.json.data.flags.rehearsalsEnabled).toBe(false);
    expect(r.json.data.demoNotice).toMatch(/resets/);
    expect(r.text).not.toMatch(/postgres(ql)?:\/\//);
  });

  it("seeds demo data by running the real engine (nothing precomputed)", async () => {
    const d = (await call(dashboard.GET, "GET", "/api/dashboard")).json.data;
    expect(d.totals.projects).toBe(2);
    expect(d.totals.migrations).toBe(11);
    expect(d.riskDistribution.unanalysed).toBe(0);
    expect(d.riskDistribution.critical).toBeGreaterThan(0);
    expect(d.riskDistribution.low).toBeGreaterThan(0);
    expect(d.evidence).toBe("static_analysis");
    expect(d.recentActivity.length).toBeGreaterThan(0);
  });

  it("lists example schemas", async () => {
    const r = await call(examples.GET, "GET", "/api/schemas/examples");
    expect(r.json.data.map((s: { id: string }) => s.id).sort()).toEqual(["blog", "ecommerce"]);
  });
});

describe("projects", () => {
  it("paginates and searches with an envelope and meta", async () => {
    const r = await call(projects.GET, "GET", "/api/projects?pageSize=1&page=2");
    expect(r.json.data).toHaveLength(1);
    expect(r.json.meta).toMatchObject({ total: 2, page: 2, pageSize: 1 });
    const s = await call(projects.GET, "GET", "/api/projects?q=blog");
    expect(s.json.data.map((p: { name: string }) => p.name)).toEqual(["Blog"]);
  });

  it("validates input (422), malformed JSON (400), duplicates (409) and oversize bodies (413)", async () => {
    expect((await call(projects.POST, "POST", "/api/projects", { body: { name: "" } })).status).toBe(422);
    expect((await call(projects.POST, "POST", "/api/projects", { body: { name: "x", pgVersion: 9 } })).status).toBe(422);
    const bad = await call(projects.POST, "POST", "/api/projects", { raw: "{not json" });
    expect(bad.status).toBe(400);
    expect(bad.json.error.code).toBe("BAD_REQUEST");
    await newProject("Dup");
    expect((await call(projects.POST, "POST", "/api/projects", { body: { name: "dup" } })).status).toBe(409);
    const big = await call(projects.POST, "POST", "/api/projects", { raw: JSON.stringify({ name: "x", description: "y".repeat(1_200_000) }) });
    expect(big.status).toBe(413);
  });

  it("returns 404 for unknown ids and 422 for malformed ids, with no stack traces", async () => {
    const missing = await call(project.GET, "GET", "/api/projects/x", { params: { id: "11111111-1111-4111-8111-111111111111" } });
    expect(missing.status).toBe(404);
    expect(missing.json.error.code).toBe("NOT_FOUND");
    expect((await call(project.GET, "GET", "/api/projects/nope", { params: { id: "nope" } })).status).toBe(422);
    expect(missing.text).not.toMatch(/at .*\.ts/);
  });

  it("requires the exact project name to delete", async () => {
    const id = await newProject("Disposable");
    expect((await call(project.DELETE, "DELETE", `/api/projects/${id}`, { params: { id } })).status).toBe(400);
    expect((await call(project.DELETE, "DELETE", `/api/projects/${id}?confirm=wrong`, { params: { id } })).status).toBe(400);
    expect((await call(project.DELETE, "DELETE", `/api/projects/${id}?confirm=Disposable`, { params: { id } })).status).toBe(200);
    expect((await call(project.GET, "GET", `/api/projects/${id}`, { params: { id } })).status).toBe(404);
  });

  it("rejects cross-origin mutations", async () => {
    const r = await call(projects.POST, "POST", "/api/projects", { body: { name: "Evil" }, headers: { origin: "http://evil.example", host: "localhost:3000" } });
    expect(r.status).toBe(403);
    const same = await call(projects.POST, "POST", "/api/projects", { body: { name: "Fine" }, headers: { origin: "http://localhost:3000", host: "localhost:3000" } });
    expect(same.status).toBe(201);
  });
});

describe("migration lifecycle", () => {
  it("import schema → create migration → analyze → read results → edit creates a version", async () => {
    const pid = await newProject();
    const snap = await withSchema(pid);
    expect(snap.stats.tables).toBe(2);

    const mid = await newMigration(pid, "drop nickname", "ALTER TABLE accounts DROP COLUMN nickname;");
    const run = await call(analyze.POST, "POST", `/api/migrations/${mid}/analyze`, { params: { id: mid } });
    expect(run.status).toBe(200);
    expect(run.json.data.status).toBe("succeeded");
    expect(run.json.data.result.evidence).toBe("static_analysis");
    expect(run.json.data.result.findings.map((f: { ruleId: string }) => f.ruleId)).toContain("DL002");

    const diff = await call(part.GET, "GET", `/api/migrations/${mid}/diff`, { params: { id: mid, part: "diff" } });
    expect(diff.json.data.counts["column.removed"]).toBe(1);
    expect(diff.json.meta.stale).toBe(false);
    const rollback = await call(part.GET, "GET", `/api/migrations/${mid}/rollback`, { params: { id: mid, part: "rollback" } });
    expect(rollback.json.data.requiresBackup).toBe(true);
    expect((await call(part.GET, "GET", `/api/migrations/${mid}/bogus`, { params: { id: mid, part: "bogus" } })).status).toBe(404);

    const edited = await call(migration.PATCH, "PATCH", `/api/migrations/${mid}`, { params: { id: mid }, body: { sql: "ALTER TABLE accounts ADD COLUMN bio text;" } });
    expect(edited.status).toBe(200);
    expect(edited.json.data.currentVersion.version).toBe(2);
    expect(edited.json.data.status).toBe("draft");
    const vs = await call(versions.GET, "GET", `/api/migrations/${mid}/versions`, { params: { id: mid } });
    expect(vs.json.data.map((v: { version: number }) => v.version)).toEqual([2, 1]);

    // The new version has not been analysed; the old run is still reachable by id and is not mistaken for current.
    expect((await call(analysis.GET, "GET", `/api/migrations/${mid}/analysis`, { params: { id: mid } })).status).toBe(404);
    const old = await call(analysis.GET, "GET", `/api/migrations/${mid}/analysis?runId=${run.json.data.id}`, { params: { id: mid } });
    expect(old.status).toBe(200);
    expect(old.json.meta.stale).toBe(true);
  });

  it("stores a syntax error as a failed analysis (not a 500) and refuses derived views", async () => {
    const pid = await newProject();
    await withSchema(pid);
    const mid = await newMigration(pid, "broken", "ALTER TABLE accounts ADD COLUMN;\n");
    const run = await call(analyze.POST, "POST", `/api/migrations/${mid}/analyze`, { params: { id: mid } });
    expect(run.status).toBe(200);
    expect(run.json.data.status).toBe("failed");
    expect(run.json.data.error.line).toBe(1);
    expect((await call(part.GET, "GET", `/api/migrations/${mid}/risks`, { params: { id: mid, part: "risks" } })).status).toBe(422);
    expect((await call(migration.GET, "GET", `/api/migrations/${mid}`, { params: { id: mid } })).json.data.status).toBe("analysis_failed");
  });

  it("flags unsupported statements as indeterminate instead of treating them as safe", async () => {
    const pid = await newProject();
    await withSchema(pid);
    const mid = await newMigration(pid, "with function", "CREATE FUNCTION f() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;\nALTER TABLE accounts ADD COLUMN bio text;");
    const run = (await call(analyze.POST, "POST", `/api/migrations/${mid}/analyze`, { params: { id: mid } })).json.data;
    expect(run.result.statements[0].status).toBe("unsupported");
    expect(run.result.findings.some((f: { indeterminate?: boolean }) => f.indeterminate)).toBe(true);
    expect(run.result.validations.find((v: { id: string }) => v.id === "stmt.modelled").status).toBe("failed");
  });

  it("requires a baseline schema before creating a migration", async () => {
    const pid = await newProject();
    const r = await call(migrations.POST, "POST", `/api/projects/${pid}/migrations`, { params: { id: pid }, body: { name: "m", sql: "SELECT 1;" } });
    expect(r.status).toBe(400);
  });

  it("exports JSON, SQL and HTML reports; HTML escapes everything and is labelled static", async () => {
    const pid = await newProject();
    await withSchema(pid);
    const mid = await newMigration(pid, "<script>alert(1)</script>", "ALTER TABLE accounts DROP COLUMN nickname; -- <img src=x onerror=alert(1)>");
    await call(analyze.POST, "POST", `/api/migrations/${mid}/analyze`, { params: { id: mid } });
    const html = await call(report.GET, "GET", `/api/migrations/${mid}/report?format=html`, { params: { id: mid } });
    expect(html.status).toBe(200);
    expect(html.headers.get("content-type")).toMatch(/text\/html/);
    expect(html.text).not.toContain("<script>alert(1)</script>");
    expect(html.text).not.toContain("<img src=x");
    expect(html.text).toContain("&lt;script&gt;");
    expect(html.text).toMatch(/Static analysis only/);
    const sql = await call(report.GET, "GET", `/api/migrations/${mid}/report?format=sql`, { params: { id: mid } });
    expect(sql.text).toMatch(/SUGGESTED ROLLBACK/);
    expect(sql.headers.get("content-disposition")).toMatch(/attachment/);
    const json = await call(report.GET, "GET", `/api/migrations/${mid}/report?format=json`, { params: { id: mid } });
    expect(json.json.evidence).toBe("static_analysis");
    expect(json.json.result.limitations.length).toBeGreaterThan(0);
  });

  it("the seeded rename scenarios show the cross-version failure only for the direct rename", async () => {
    const list = (await call(projects.GET, "GET", "/api/projects")).json.data as { id: string; name: string }[];
    const blog = list.find((p) => p.name === "Blog")!;
    const ms = (await call(migrations.GET, "GET", `/api/projects/${blog.id}/migrations`, { params: { id: blog.id } })).json.data as { id: string; name: string }[];
    const direct = ms.find((m) => /direct/.test(m.name))!;
    const staged = ms.find((m) => /staged/.test(m.name))!;
    const d = await call(part.GET, "GET", "", { params: { id: direct.id, part: "compat" } });
    const s = await call(part.GET, "GET", "", { params: { id: staged.id, part: "compat" } });
    expect(d.json.data.failed).toBeGreaterThan(0);
    expect(d.json.meta.evidence).toBe("static_simulation");
    expect(s.json.data.failed).toBe(0);
  });
});

describe("sql validate", () => {
  it("parses without executing and classifies statements", async () => {
    const ok = await call(validate.POST, "POST", "/api/sql/validate", { body: { sql: "ALTER TABLE a ADD COLUMN b int;\nDO $$ BEGIN END $$;" } });
    expect(ok.json.data.valid).toBe(true);
    expect(ok.json.data.statements.map((s: { modelled: boolean }) => s.modelled)).toEqual([true, false]);
    const bad = await call(validate.POST, "POST", "/api/sql/validate", { body: { sql: "SELEC 1" } });
    expect(bad.json.data.valid).toBe(false);
    expect(bad.json.data.error.line).toBe(1);
    expect(bad.json.data.error.column).toBe(1);
    const multi = await call(validate.POST, "POST", "/api/sql/validate", { body: { sql: "SELECT 1;\nSELECT FROM WHERE x" } });
    expect(multi.json.data.error).toMatchObject({ line: 2, column: 13 });
  });
});

describe("disabled database features", () => {
  it("rehearsals return 503 REHEARSAL_UNAVAILABLE in demo mode and say nothing was executed", async () => {
    const list = (await call(projects.GET, "GET", "/api/projects")).json.data as { id: string }[];
    const ms = (await call(migrations.GET, "GET", "", { params: { id: list[0]!.id } })).json.data as { id: string }[];
    const r = await call(rehearse.POST, "POST", "", { params: { id: ms[0]!.id } });
    expect(r.status).toBe(503);
    expect(r.json.error.code).toBe("REHEARSAL_UNAVAILABLE");
    expect(r.json.error.message).toMatch(/no SQL is ever executed/);
  });

  it("rehearsals stay unavailable even if the flag is set, while the app is in demo mode", async () => {
    freshApp({ ENABLE_DATABASE_REHEARSALS: "true", REHEARSAL_DATABASE_URL: "placeholder-not-a-real-url" });
    expect((await call(health.GET, "GET", "/api/health")).json.data.flags.rehearsalsEnabled).toBe(false);
  });

  it("APP_MODE=postgres without a database reports DATABASE_UNAVAILABLE and never falls back to demo data", async () => {
    freshApp({ APP_MODE: "postgres" });
    for (const [h, p] of [[projects.GET, "/api/projects"], [dashboard.GET, "/api/dashboard"]] as const) {
      const r = await call(h, "GET", p);
      expect(r.status).toBe(503);
      expect(r.json.error.code).toBe("DATABASE_UNAVAILABLE");
      expect(r.json.data).toBeUndefined();
    }
    // health still answers and says the database is missing rather than pretending
    expect((await call(health.GET, "GET", "/api/health")).json.data.database).toMatch(/missing DATABASE_URL/);
  });
});
