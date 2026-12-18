import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { DEMO_ACTOR } from "../../src/auth/auth.service";
import { connectPostgres, type PostgresHandle } from "../../src/repositories/postgres";

/**
 * Executes the optional seed SQL under database/ against a REAL PostgreSQL database (only via `pnpm test:postgres`).
 * Needs TEST_DATABASE_URL (name must end in `_test`) that has been migrated with `db:migrate`.
 */
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("TEST_DATABASE_URL is not set (see docs/DATABASE.md).");
if (!/_test$/.test(new URL(url).pathname.slice(1))) throw new Error("Refusing to run: the database name must end in _test.");

const dbDir = join(__dirname, "../../../../database");
const statements = (file: string): string[] =>
  readFileSync(join(dbDir, file), "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

let pool: Pool;
let handle: PostgresHandle;
beforeAll(async () => {
  pool = new Pool({ connectionString: url, max: 2 });
  handle = await connectPostgres(url);
  await pool.query("TRUNCATE projects RESTART IDENTITY CASCADE");
});
afterAll(async () => {
  await pool.query("TRUNCATE projects RESTART IDENTITY CASCADE");
  await handle?.close();
  await pool?.end();
});

describe("database/seeds/demo_seed.sql", () => {
  it("runs, is idempotent, and the row is visible to the demo actor through the repositories", async () => {
    for (let i = 0; i < 2; i++) for (const s of statements("seeds/demo_seed.sql")) await pool.query(s);
    expect(Number((await pool.query("select count(*) n from projects")).rows[0].n)).toBe(1);
    const page = await handle.repos.projects.list(DEMO_ACTOR, { page: 1, pageSize: 10 });
    expect(page.items.map((p) => p.name)).toEqual(["Storefront (sample)"]);
    // another user does not see the demo owner's row
    const other = await handle.repos.projects.list({ id: "00000000-0000-4000-8000-0000000000aa", kind: "user", name: "x" }, { page: 1, pageSize: 10 });
    expect(other.items).toHaveLength(0);
  });
});
