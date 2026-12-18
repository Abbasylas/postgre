import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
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
/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits) from an otpauth:// URI, so the test acts like a real authenticator app. */
function totp(uri: string, atMs = Date.now()): string {
  const secret = new URL(uri).searchParams.get("secret") as string;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.toUpperCase().replace(/=+$/, "")) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(atMs / 1000 / 30)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = (h[h.length - 1] as number) & 0xf;
  const n = (((h[o] as number) & 0x7f) << 24) | (((h[o + 1] as number) & 0xff) << 16) | (((h[o + 2] as number) & 0xff) << 8) | ((h[o + 3] as number) & 0xff);
  return String(n % 1_000_000).padStart(6, "0");
}
/** A tiny cookie jar: later Set-Cookie wins, expired or emptied cookies are dropped, like a browser. */
class Jar {
  private cookies = new Map<string, string>();
  take(r: Reply): Reply {
    for (const raw of ((r.headers["set-cookie"] as unknown as string[] | undefined) ?? [])) {
      const [pair = "", ...attrs] = raw.split(";").map((x) => x.trim());
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      const gone = value === "" || attrs.some((a) => /^max-age=0$/i.test(a));
      if (gone) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return r;
  }
  get header(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}
const del = (cookie: string, body: unknown) => app.call("DELETE", "/me", { body, headers: { origin: ORIGIN, host: new URL(ORIGIN).host, cookie } });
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

describe("account deletion on PostgreSQL", () => {
  it("deletes the account, sessions and every project the user owns, and nobody else's data", async () => {
    const up = await post("/auth/sign-up/email", { name: "Cy", email: "cy@example.test", password: "cy has a long passphrase" });
    const cy = cookieOf(up);
    const pid = (await app.call("POST", "/projects", { body: { name: "Cy DB", pgVersion: 16, environment: "staging" }, headers: { cookie: cy } })).json.data.id as string;
    await app.call("POST", `/projects/${pid}/schemas`, { body: { source: "paste", sql: "CREATE TABLE t (id int PRIMARY KEY);" }, headers: { cookie: cy } });
    await app.call("POST", `/projects/${pid}/migrations`, { body: { name: "m", sql: "ALTER TABLE t ADD COLUMN x int;" }, headers: { cookie: cy } });
    const count = async (sql: string, p: unknown[] = []) => Number((await pool.query(sql, p)).rows[0].n);
    const cyId = (await pool.query(`select id from "user" where email='cy@example.test'`)).rows[0].id as string;
    const othersProjects = await count("select count(*) n from projects where owner_id <> $1", [cyId]);
    expect(await count("select count(*) n from migrations m join projects p on p.id=m.project_id where p.owner_id=$1", [cyId])).toBe(1);

    // wrong password, missing phrase: nothing is deleted and the session still works
    expect((await del(cy, { password: "not my password", confirm: "delete my account" })).status).toBe(422);
    expect((await del(cy, { password: "cy has a long passphrase", confirm: "nope" })).status).toBe(422);
    expect(await count(`select count(*) n from "user" where id=$1`, [cyId])).toBe(1);
    expect((await app.call("GET", "/projects", { headers: { cookie: cy } })).status).toBe(200);
    // Better Auth's own password-less route is not exposed
    expect((await post("/auth/delete-user", {}, cy)).status).toBe(404);
    expect(await count(`select count(*) n from "user" where id=$1`, [cyId])).toBe(1);

    const ok = await del(cy, { password: "cy has a long passphrase", confirm: "delete my account" });
    expect(ok.status).toBe(200);
    expect(await count(`select count(*) n from "user" where id=$1`, [cyId])).toBe(0);
    expect(await count(`select count(*) n from "session" where "userId"=$1`, [cyId])).toBe(0);
    expect(await count(`select count(*) n from "account" where "userId"=$1`, [cyId])).toBe(0);
    expect(await count("select count(*) n from projects where owner_id=$1", [cyId])).toBe(0);
    expect(await count("select count(*) n from schema_snapshots s where not exists (select 1 from projects p where p.id=s.project_id)")).toBe(0);
    expect(await count("select count(*) n from migrations m where not exists (select 1 from projects p where p.id=m.project_id)")).toBe(0);
    expect(await count("select count(*) n from projects where owner_id <> $1", [cyId])).toBe(othersProjects);
    // the old cookie no longer works, and the address can be registered again
    expect((await app.call("GET", "/projects", { headers: { cookie: cy } })).status).toBe(401);
    expect((await post("/auth/sign-up/email", { name: "Cy again", email: "cy@example.test", password: "cy has a long passphrase" })).status).toBe(200);
  });
});

describe("two-factor authentication (TOTP) on PostgreSQL", () => {
  const PW = "dee has a long passphrase";
  const signIn = async (jar: Jar) => jar.take(await post("/auth/sign-in/email", { email: "dee@example.test", password: PW }));
  const call = async (jar: Jar, path: string, body: unknown) => jar.take(await post(path, body, jar.header));
  const me = async (jar: Jar) => (await app.call("GET", "/me", { headers: { cookie: jar.header } })).json.data.user;
  const projects = async (jar: Jar) => (await app.call("GET", "/projects", { headers: { cookie: jar.header } })).status;
  let uri = "";
  let backup: string[] = [];

  it("enrolls only after a valid code proves the authenticator works", async () => {
    const jar = new Jar();
    jar.take(await post("/auth/sign-up/email", { name: "Dee", email: "dee@example.test", password: PW }));
    expect((await call(jar, "/auth/two-factor/enable", { password: "wrong password!!" })).status).toBeGreaterThanOrEqual(400);
    const en = await call(jar, "/auth/two-factor/enable", { password: PW });
    expect(en.status).toBe(200);
    uri = en.json.totpURI as string;
    backup = en.json.backupCodes as string[];
    expect(uri).toMatch(/^otpauth:\/\/totp\//);
    expect(backup.length).toBeGreaterThanOrEqual(5);
    // not enabled yet: it only turns on once the first code is verified
    expect((await me(jar)).twoFactorEnabled).toBe(false);
    expect((await call(jar, "/auth/two-factor/verify-totp", { code: "000000" })).status).toBeGreaterThanOrEqual(400);
    expect((await call(jar, "/auth/two-factor/verify-totp", { code: totp(uri) })).status).toBe(200);
    expect((await me(jar)).twoFactorEnabled).toBe(true);
    // secrets are stored encrypted, not as the base32 secret shown in the URI
    const row = (await pool.query(`select secret, "backupCodes" from "twoFactor"`)).rows[0];
    expect(row.secret).not.toContain(new URL(uri).searchParams.get("secret"));
    expect(row.backupCodes).not.toContain(backup[0]);
  });

  it("does not create a session at sign-in until the second factor passes", async () => {
    const jar = new Jar();
    const r = await signIn(jar);
    expect(r.status).toBe(200);
    expect(r.json.twoFactorRedirect).toBe(true);
    // whatever the password step set, it is not a usable session
    expect(await projects(jar)).toBe(401);
    expect((await call(jar, "/auth/two-factor/verify-totp", { code: "123456" })).status).toBeGreaterThanOrEqual(400);
    expect(await projects(jar)).toBe(401);
    expect((await call(jar, "/auth/two-factor/verify-totp", { code: totp(uri) })).status).toBe(200);
    expect(await projects(jar)).toBe(200);
    expect((await me(jar)).twoFactorEnabled).toBe(true);
  });

  it("accepts each backup code exactly once", async () => {
    const code = backup[0] as string;
    const first = new Jar();
    await signIn(first);
    expect((await call(first, "/auth/two-factor/verify-backup-code", { code })).status).toBe(200);
    expect(await projects(first)).toBe(200);
    const second = new Jar();
    await signIn(second);
    expect((await call(second, "/auth/two-factor/verify-backup-code", { code })).status).toBeGreaterThanOrEqual(400);
    expect(await projects(second)).toBe(401);
  });

  it("turns 2FA off with the password, after which sign-in is a plain session again", async () => {
    const jar = new Jar();
    await signIn(jar);
    await call(jar, "/auth/two-factor/verify-totp", { code: totp(uri) });
    expect((await call(jar, "/auth/two-factor/disable", { password: "wrong password!!" })).status).toBeGreaterThanOrEqual(400);
    expect((await me(jar)).twoFactorEnabled).toBe(true);
    expect((await call(jar, "/auth/two-factor/disable", { password: PW })).status).toBe(200);
    const plain = new Jar();
    const r = await signIn(plain);
    expect(r.json.twoFactorRedirect).toBeUndefined();
    expect(await projects(plain)).toBe(200);
  });
});
