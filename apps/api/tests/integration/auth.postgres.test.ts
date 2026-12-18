import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { startApp, type TestApp, type Reply } from "../support/http";

/**
 * Real Better Auth against a REAL PostgreSQL database (migrated with database/migrations). Only via
 * `pnpm test:postgres`. Needs TEST_DATABASE_URL (name must end in `_test`).
 */
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("TEST_DATABASE_URL is not set (see docs/DATABASE.md).");
if (!/_test$/.test(new URL(url).pathname.slice(1))) throw new Error("Refusing to run: the database name must end in _test.");

const ORIGIN = "https://studio.example.test";
const SECRET = "test-secret-".padEnd(40, "x");
let app: TestApp;
let pool: Pool;

const cookieOf = (r: Reply): string => {
  const raw = r.headers["set-cookie"] as unknown as string[] | undefined;
  return (raw ?? []).map((c) => c.split(";")[0]).join("; ");
};
const post = (path: string, body: unknown, cookie?: string) => app.call("POST", path, { body, headers: { origin: ORIGIN, host: new URL(ORIGIN).host, ...(cookie ? { cookie } : {}) } });

beforeAll(async () => {
  pool = new Pool({ connectionString: url, max: 1 });
  await pool.query(`TRUNCATE "session", "account", "verification", "user", projects, schema_snapshots, migrations, migration_versions, app_versions, analysis_runs, rehearsal_runs, activity_events RESTART IDENTITY CASCADE`);
  app = await startApp({ APP_MODE: "postgres", DATABASE_URL: url, AUTH_ENABLED: "true", BETTER_AUTH_SECRET: SECRET, PUBLIC_URL: ORIGIN });
});
afterAll(async () => {
  await app?.close();
  await pool?.end();
});

describe("Better Auth on PostgreSQL", () => {
  let alice = "";
  let bob = "";

  it("rejects an anonymous request", async () => {
    expect((await app.call("GET", "/projects")).status).toBe(401);
  });

  it("signs a user up with a uuid id, sets an HttpOnly session cookie and stores only a password hash", async () => {
    const r = await post("/auth/sign-up/email", { name: "Alice", email: "Alice@Example.test", password: "correct horse battery" });
    expect(r.status).toBe(200);
    const raw = (r.headers["set-cookie"] as unknown as string[]).join("\n");
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Lax/i);
    expect(raw).toMatch(/Secure/i); // PUBLIC_URL is https
    alice = cookieOf(r);
    const u = (await pool.query(`select id, email from "user"`)).rows[0];
    expect(u.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(u.email).toBe("alice@example.test");
    const acct = (await pool.query(`select password from "account"`)).rows[0];
    expect(acct.password).not.toContain("correct horse");
    expect(acct.password.length).toBeGreaterThan(40);
  });

  it("lets a signed-in user work and keeps each user's projects private", async () => {
    const c = (await app.call("POST", "/projects", { body: { name: "Alice DB", pgVersion: 16, environment: "staging" }, headers: { cookie: alice } }));
    expect(c.status).toBe(201);
    const owner = (await pool.query(`select owner_id from projects`)).rows[0].owner_id;
    expect(owner).toBe((await pool.query(`select id from "user"`)).rows[0].id);
    const bobUp = await post("/auth/sign-up/email", { name: "Bob", email: "bob@example.test", password: "another long passphrase" });
    expect(bobUp.status).toBe(200);
    bob = cookieOf(bobUp);
    expect((await app.call("GET", "/projects", { headers: { cookie: bob } })).json.data).toHaveLength(0);
    expect((await app.call("GET", `/projects/${c.json.data.id}`, { headers: { cookie: bob } })).status).toBe(404);
    expect((await app.call("GET", "/projects", { headers: { cookie: alice } })).json.data).toHaveLength(1);
    expect((await app.call("GET", "/me", { headers: { cookie: alice } })).json.data.user).toMatchObject({ name: "Alice", email: "alice@example.test", demo: false });
  });

  it("rejects short passwords, duplicate emails and wrong passwords", async () => {
    expect((await post("/auth/sign-up/email", { name: "X", email: "x@example.test", password: "short" })).status).toBe(400);
    expect((await post("/auth/sign-up/email", { name: "Alice2", email: "alice@example.test", password: "correct horse battery" })).status).toBeGreaterThanOrEqual(400);
    const bad = await post("/auth/sign-in/email", { email: "alice@example.test", password: "wrong password here" });
    expect(bad.status).toBe(401);
    expect(cookieOf(bad)).toBe("");
    expect((await post("/auth/sign-in/email", { email: "ALICE@example.test", password: "correct horse battery" })).status).toBe(200);
  });

  it("refuses a sign-in POST from a foreign origin", async () => {
    const r = await app.call("POST", "/auth/sign-in/email", { body: { email: "alice@example.test", password: "correct horse battery" }, headers: { origin: "https://evil.example", host: new URL(ORIGIN).host } });
    expect(r.status).toBe(403);
  });

  it("ends the session on sign-out", async () => {
    const r = await post("/auth/sign-out", {}, alice);
    expect(r.status).toBe(200);
    expect((await app.call("GET", "/projects", { headers: { cookie: alice } })).status).toBe(401);
  });

  it("ignores a forged or garbage session cookie", async () => {
    expect((await app.call("GET", "/projects", { headers: { cookie: "better-auth.session_token=not-a-real-token.deadbeef" } })).status).toBe(401);
  });
});
