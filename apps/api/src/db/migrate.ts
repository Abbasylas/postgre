/**
 * Minimal migration runner: applies database/migrations/*.sql in filename order, each file in its own
 * transaction, recording applied names in schema_migrations. Run explicitly:
 *   DATABASE_URL=... pnpm --filter @mrs/api db:migrate
 * Never invoked by the app, by tests or by `build`.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import { getConfig } from "../config";

async function main(): Promise<void> {
  const url = getConfig().DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  const dir = process.env.MIGRATIONS_DIR ?? join(__dirname, "../../../../database/migrations");
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await pool.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    const done = new Set((await pool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
    const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
    for (const f of files) {
      const name = f.replace(/\.sql$/, "");
      if (done.has(name)) continue;
      const sqlText = await readFile(join(dir, f), "utf8");
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(sqlText);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
        process.stdout.write(`applied ${name}\n`);
      } catch (e) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw e;
      } finally {
        client.release();
      }
    }
    process.stdout.write("migrations up to date\n");
  } finally {
    await pool.end();
  }
}

main().catch((e: unknown) => {
  process.stderr.write(`migration failed: ${e instanceof Error ? e.message : "unknown error"}\n`);
  process.exit(1);
});
