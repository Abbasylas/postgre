import { describe, expect, it } from "vitest";
import { parseSql } from "../../src/lib/sql/parse";
import { applyStatements } from "../../src/features/analysis/apply";
import { emptyModel } from "../../src/features/schema/model";

async function run(sql: string, base = emptyModel()) {
  const p = await parseSql(sql);
  if (!p.ok) throw new Error(p.error.message);
  return applyStatements(base, p.statements, 16);
}

describe("statement handlers", () => {
  it("builds a table with serial, defaults, FK and constraints", async () => {
    const { model, results } = await run(`
      CREATE TABLE users (id serial PRIMARY KEY, email varchar(255) NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE orders (id bigserial PRIMARY KEY, user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE, total numeric(12,2) CHECK (total >= 0));
      CREATE INDEX orders_user_idx ON orders (user_id);`);
    expect(results.map((r) => r.status)).toEqual(["applied", "applied", "applied"]);
    const orders = model.tables["public.orders"]!;
    expect(orders.columns.map((c) => `${c.name}:${c.type}`)).toEqual(["id:bigint", "user_id:integer", "total:numeric(12,2)"]);
    expect(orders.constraints.map((c) => c.name).sort()).toEqual(["orders_pkey", "orders_total_check", "orders_user_id_fkey"]);
    expect(model.tables["public.users"]!.columns[0]!.default).toBe("nextval('users_id_seq'::regclass)");
    expect(Object.keys(model.sequences).sort()).toEqual(["public.orders_id_seq", "public.users_id_seq"]);
  });

  it("reports statements PostgreSQL would reject and leaves the schema unchanged", async () => {
    const { model, results } = await run(`CREATE TABLE a (id int PRIMARY KEY); ALTER TABLE a DROP COLUMN nope; CREATE TABLE b (x int REFERENCES missing(id));`);
    expect(results[1]).toMatchObject({ status: "error", message: expect.stringContaining('"nope"') });
    expect(results[2]).toMatchObject({ status: "error" });
    expect(Object.keys(model.tables)).toEqual(["public.a"]);
  });

  it("marks unmodelled statements unsupported instead of ignoring them", async () => {
    const { results } = await run(`CREATE TABLE a (id int); CREATE FUNCTION f() RETURNS int AS 'select 1' LANGUAGE sql; CLUSTER a;`);
    expect(results[1]!.status).toBe("unsupported");
    expect(results[2]!.status).toBe("unsupported");
  });

  it("refuses DROP TABLE RESTRICT when a foreign key depends on it, and cascades with CASCADE", async () => {
    const base = (await run(`CREATE TABLE u (id int PRIMARY KEY); CREATE TABLE o (id int PRIMARY KEY, uid int REFERENCES u(id)); CREATE VIEW v AS SELECT id FROM u;`)).model;
    const restricted = await run(`DROP TABLE u;`, base);
    expect(restricted.results[0]!.status).toBe("error");
    const cascaded = await run(`DROP TABLE u CASCADE;`, base);
    expect(cascaded.results[0]!.status).toBe("applied");
    const eff = cascaded.results[0]!.effects[0]!;
    expect(eff.kind === "table.drop" && eff.cascaded.map((c) => `${c.kind}:${c.name}`).sort()).toEqual(["constraint:o.o_uid_fkey", "view:v"]);
    expect(cascaded.model.tables["public.o"]!.constraints.map((c) => c.kind)).toEqual(["p"]);
  });

  it("keeps ids across renames and propagates column renames", async () => {
    const base = (await run(`CREATE TABLE a (id int PRIMARY KEY, title text NOT NULL); CREATE INDEX a_t ON a (title); CREATE TABLE b (aid int REFERENCES a(id));`)).model;
    const idBefore = base.tables["public.a"]!.id;
    const { model } = await run(`ALTER TABLE a RENAME COLUMN title TO summary; ALTER TABLE a RENAME TO articles;`, base);
    expect(model.tables["public.articles"]!.id).toBe(idBefore);
    expect(model.indexes["public.a_t"]!.columns).toEqual(["summary"]);
    expect(model.tables["public.b"]!.constraints[0]!.refTable).toBe("public.articles");
  });

  it("rejects an FK whose target has no unique constraint", async () => {
    const { results } = await run(`CREATE TABLE a (id int, k int); CREATE TABLE b (x int REFERENCES a(k));`);
    expect(results[1]!.status).toBe("error");
    expect(results[1]!.message).toContain("no unique constraint");
  });

  it("tracks view dependencies and blocks type changes on viewed columns", async () => {
    const base = (await run(`CREATE TABLE t (id int PRIMARY KEY, n int); CREATE VIEW v AS SELECT t.id, n FROM t;`)).model;
    expect(base.views["public.v"]!.deps.filter((d) => d.column).map((d) => d.column).sort()).toEqual(["id", "n"]);
    const r = await run(`ALTER TABLE t ALTER COLUMN n TYPE bigint;`, base);
    expect(r.results[0]!.status).toBe("error");
  });
});
