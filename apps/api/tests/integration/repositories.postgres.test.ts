import { afterAll } from "vitest";
import { sql } from "kysely";
import { connectPostgres, type PostgresHandle } from "../../src/repositories/postgres";
import { repositoryContract } from "./repositories.contract";

/**
 * Runs the shared repository contract against a REAL PostgreSQL database. Only via `pnpm test:postgres`;
 * the default `pnpm test` never touches a database. The suite TRUNCATES every table before each test, so it
 * refuses to run unless the database name ends in `_test`.
 */
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("TEST_DATABASE_URL is required for test:postgres (a migrated database whose name ends in _test).");
const dbName = new URL(url).pathname.replace(/^\//, "");
if (!dbName.endsWith("_test")) throw new Error(`Refusing to run: database "${dbName}" does not end in _test (this suite truncates all tables).`);

let handle: PostgresHandle | undefined;
const open = async () => (handle ??= await connectPostgres(url));

repositoryContract("postgres", async () => {
  const h = await open();
  await sql`TRUNCATE projects, schema_snapshots, migrations, migration_versions, app_versions, analysis_runs, rehearsal_runs, activity_events RESTART IDENTITY CASCADE`.execute(h.db);
  return h.repos;
});

afterAll(async () => {
  await handle?.close();
});
