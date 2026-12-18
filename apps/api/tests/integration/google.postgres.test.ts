import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { startApp, type TestApp, type Reply } from "../support/http";

/**
 * Google sign-in with the REAL Better Auth + a REAL PostgreSQL database, but a MOCKED Google: `fetch` is stubbed for
 * Google's token endpoint, and the id_token is an unsigned JWT. This proves our linking policy and config; it does NOT
 * prove the round trip with real Google (the sandbox cannot reach it). Only via `pnpm test:postgres`.
 */
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("TEST_DATABASE_URL is not set (see docs/DATABASE.md).");
if (!/_test$/.test(new URL(url).pathname.slice(1))) throw new Error("Refusing to run: the database name must end in _test.");

const ORIGIN = "https://studio.example.test";
const HOST = new URL(ORIGIN).host;
const CLIENT_ID = "test-client.apps.googleusercontent.com";
const CLIENT_SECRET = "test-google-secret";
let app: TestApp;
let pool: Pool;

/** What the mocked Google says about "the person who just consented". */
let google = { sub: "g-1", email: "gina@example.test", email_verified: true, name: "Gina G" };
const jwt = (claims: object) => {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b({ alg: "none", typ: "JWT" })}.${b(claims)}.`;
};
const realFetch = globalThis.fetch;

class Jar {
  private c = new Map<string, string>();
  take(r: Reply): Reply {
    for (const raw of ((r.headers["set-cookie"] as unknown as string[] | undefined) ?? [])) {
      const [pair = "", ...attrs] = raw.split(";").map((x) => x.trim());
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      if (value === "" || attrs.some((a) => /^max-age=0$/i.test(a))) this.c.delete(name);
      else this.c.set(name, value);
    }
    return r;
  }
  get header() {
    return [...this.c].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}
const headers = (cookie = "") => ({ origin: ORIGIN, host: HOST, ...(cookie ? { cookie } : {}) });
const post = (path: string, body: unknown, jar?: Jar) => app.call("POST", path, { body, headers: headers(jar?.header) });

/** Starts the flow and returns Google's authorize URL (parsed) while the jar keeps the state cookie. */
async function begin(jar: Jar, path = "/auth/sign-in/social") {
  const link = path.includes("link");
  const r = jar.take(await post(path, { provider: "google", callbackURL: link ? "/settings" : "/dashboard", errorCallbackURL: link ? "/settings" : "/login" }, jar));
  expect(r.status, r.text).toBe(200);
  return new URL(r.json.url as string);
}
/** Plays the browser coming back from Google with a code. */
async function finish(jar: Jar, authorize: URL, overrides: { state?: string; code?: string } = {}) {
  const q = new URLSearchParams({ code: overrides.code ?? "good-code", state: overrides.state ?? (authorize.searchParams.get("state") as string) });
  return jar.take(await app.call("GET", `/auth/callback/google?${q}`, { headers: headers(jar.header) }));
}
async function signInWithGoogle(jar = new Jar()) {
  const a = await begin(jar);
  return { jar, res: await finish(jar, a), authorize: a };
}

beforeAll(async () => {
  pool = new Pool({ connectionString: url, max: 1 });
  app = await startApp({ APP_MODE: "postgres", DATABASE_URL: url, AUTH_ENABLED: "true", BETTER_AUTH_SECRET: "test-secret-".padEnd(40, "x"), PUBLIC_URL: ORIGIN, GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET });
});
afterAll(async () => {
  await app?.close();
  await pool?.end();
});
beforeEach(async () => {
  await pool.query(`TRUNCATE "session", "account", "verification", "user", projects, schema_snapshots, migrations, migration_versions, app_versions, analysis_runs, rehearsal_runs, activity_events RESTART IDENTITY CASCADE`);
  google = { sub: "g-1", email: "gina@example.test", email_verified: true, name: "Gina G" };
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const u = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    if (u.startsWith("https://oauth2.googleapis.com/token")) {
      const body = String(init?.body ?? "");
      if (!body.includes("code=good-code")) return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400, headers: { "content-type": "application/json" } });
      return new Response(JSON.stringify({ access_token: "ya29.mock-access", refresh_token: "1//mock-refresh", expires_in: 3600, token_type: "Bearer", scope: "openid email profile", id_token: jwt({ iss: "https://accounts.google.com", aud: CLIENT_ID, ...google, picture: "https://example.test/p.png" }) }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (u.includes("googleapis.com") || u.includes("google.com")) throw new Error(`unexpected call to Google: ${u}`);
    return realFetch(input as string, init);
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("Google sign-in (mocked Google, real Better Auth + PostgreSQL)", () => {
  it("sends the browser to Google with our client id, the exact redirect URI, openid/email/profile, PKCE and a state", async () => {
    const a = await begin(new Jar());
    expect(a.origin + a.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(a.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(a.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/callback/google`);
    expect(a.searchParams.get("response_type")).toBe("code");
    expect(a.searchParams.get("scope")).toMatch(/openid/);
    expect(a.searchParams.get("scope")).toMatch(/email/);
    expect(a.searchParams.get("code_challenge_method")).toBe("S256");
    expect(a.searchParams.get("code_challenge")).toBeTruthy();
    expect(a.searchParams.get("state")).toBeTruthy();
    expect(a.search).not.toContain(CLIENT_SECRET);
  });

  it("creates a verified user and a session for a new Google identity, who then works like any user", async () => {
    const { jar, res } = await signInWithGoogle();
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/\/dashboard$/);
    const u = (await pool.query(`select id, email, "emailVerified" as v from "user"`)).rows;
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ email: "gina@example.test", v: true });
    const me = (await app.call("GET", "/me", { headers: headers(jar.header) })).json.data;
    expect(me.user).toMatchObject({ email: "gina@example.test", hasPassword: false, providers: ["google"] });
    expect((await app.call("POST", "/projects", { body: { name: "G DB", pgVersion: 16, environment: "staging" }, headers: headers(jar.header) })).status).toBe(201);
  });

  it("stores the OAuth tokens encrypted, never in clear", async () => {
    await signInWithGoogle();
    const row = (await pool.query(`select "accessToken", "refreshToken", "idToken" from "account" where "providerId"='google'`)).rows[0];
    for (const v of [row.accessToken, row.refreshToken, row.idToken]) if (v) expect(v).not.toMatch(/mock-access|mock-refresh|accounts\.google\.com/);
  });

  it("signs the same Google user in again without creating a second user", async () => {
    await signInWithGoogle();
    await signInWithGoogle();
    expect((await pool.query(`select count(*)::int n from "user"`)).rows[0].n).toBe(1);
    expect((await pool.query(`select count(*)::int n from "account"`)).rows[0].n).toBe(1);
  });

  it("does NOT attach Google to an existing, unverified email+password account (pre-registration takeover)", async () => {
    // An attacker registers the victim's address first, with a password the attacker knows.
    const pre = await post("/auth/sign-up/email", { name: "Attacker", email: "gina@example.test", password: "attacker chosen password" });
    expect(pre.status).toBe(200);
    // The real owner of that address signs in with Google.
    const { res, jar } = await signInWithGoogle();
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/error=/i);
    expect(res.headers.location).toMatch(/\/login/);
    expect((await app.call("GET", "/me", { headers: headers(jar.header) })).json.data.user).toBeNull(); // no session was created
    expect((await pool.query(`select count(*)::int n from "account" where "providerId"='google'`)).rows[0].n).toBe(0);
  });

  it("lets a signed-in password user connect Google explicitly from Settings, then sign in with either", async () => {
    const jar = new Jar();
    jar.take(await post("/auth/sign-up/email", { name: "Gina", email: "gina@example.test", password: "a perfectly long password" }));
    const a = await begin(jar, "/auth/link-social");
    expect(a.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/callback/google`);
    const back = await finish(jar, a);
    expect(back.status).toBe(302);
    expect(back.headers.location).toMatch(/\/settings/);
    expect((await app.call("GET", "/me", { headers: headers(jar.header) })).json.data.user).toMatchObject({ hasPassword: true, providers: expect.arrayContaining(["google"]) });
    expect((await pool.query(`select count(*)::int n from "user"`)).rows[0].n).toBe(1);
    // Later: a fresh browser signs in with Google and lands on the SAME user (same projects).
    const owner = (await pool.query(`select id from "user"`)).rows[0].id;
    const other = await signInWithGoogle();
    expect(other.res.headers.location).toMatch(/\/dashboard$/);
    const me2 = (await app.call("GET", "/me", { headers: headers(other.jar.header) })).json.data;
    expect(me2.user.email).toBe("gina@example.test");
    expect((await pool.query(`select count(*)::int n from "session" where "userId"=$1`, [owner])).rows[0].n).toBeGreaterThanOrEqual(2);
    // …and the password still works too.
    expect((await post("/auth/sign-in/email", { email: "gina@example.test", password: "a perfectly long password" })).status).toBe(200);
  });

  it("refuses to link a Google account whose email differs from the signed-in account", async () => {
    const jar = new Jar();
    jar.take(await post("/auth/sign-up/email", { name: "Gina", email: "gina@example.test", password: "a perfectly long password" }));
    google = { ...google, email: "someone.else@example.test", sub: "g-2" };
    const a = await begin(jar, "/auth/link-social");
    const back = await finish(jar, a);
    expect(back.headers.location).toMatch(/error=/i);
    expect((await pool.query(`select count(*)::int n from "account" where "providerId"='google'`)).rows[0].n).toBe(0);
  });

  it("refuses a Google identity whose email Google has not verified", async () => {
    google = { ...google, email_verified: false };
    const { res, jar } = await signInWithGoogle();
    expect(res.headers.location ?? "").toMatch(/error=/i);
    expect((await app.call("GET", "/me", { headers: headers(jar.header) })).json.data.user).toBeNull();
    expect((await pool.query(`select count(*)::int n from "user"`)).rows[0].n).toBe(0);
  });

  it("rejects a callback with a tampered state, or with no state cookie from this browser (login CSRF)", async () => {
    const jar = new Jar();
    const a = await begin(jar);
    const forged = await finish(jar, a, { state: "forged-state-value" });
    expect(forged.headers.location ?? "").toMatch(/error=/i);
    const stranger = await finish(new Jar(), a); // a different browser replaying someone's state
    expect(stranger.headers.location ?? "").toMatch(/error=/i);
    expect((await pool.query(`select count(*)::int n from "user"`)).rows[0].n).toBe(0);
  });

  it("fails cleanly when Google rejects the code", async () => {
    const jar = new Jar();
    const a = await begin(jar);
    const r = await finish(jar, a, { code: "bad-code" });
    expect(r.headers.location ?? "").toMatch(/error=/i);
    expect((await pool.query(`select count(*)::int n from "user"`)).rows[0].n).toBe(0);
  });

  it("deletes a Google-only account with a fresh session and no password, removing its data", async () => {
    const { jar } = await signInWithGoogle();
    await app.call("POST", "/projects", { body: { name: "Mine", pgVersion: 16, environment: "staging" }, headers: headers(jar.header) });
    const r = await app.call("DELETE", "/me", { body: { confirm: "delete my account" }, headers: headers(jar.header) });
    expect(r.status, r.text).toBe(200);
    expect((await pool.query(`select count(*)::int n from "user"`)).rows[0].n).toBe(0);
    expect((await pool.query(`select count(*)::int n from projects`)).rows[0].n).toBe(0);
  });

  it("asks a Google-only user with an old session to sign in again before deleting", async () => {
    const { jar } = await signInWithGoogle();
    await pool.query(`update "session" set "createdAt" = now() - interval '1 hour'`);
    const r = await app.call("DELETE", "/me", { body: { confirm: "delete my account" }, headers: headers(jar.header) });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe("REAUTH_REQUIRED");
    expect((await pool.query(`select count(*)::int n from "user"`)).rows[0].n).toBe(1);
  });
});

describe("Google sign-in with registration closed", () => {
  let closed: TestApp;
  beforeAll(async () => {
    await app.close();
    closed = await startApp({ APP_MODE: "postgres", DATABASE_URL: url, AUTH_ENABLED: "true", AUTH_ALLOW_SIGNUP: "false", BETTER_AUTH_SECRET: "test-secret-".padEnd(40, "x"), PUBLIC_URL: ORIGIN, GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET });
    app = closed;
  });
  it("does not create new users from Google", async () => {
    const { res, jar } = await signInWithGoogle();
    expect(res.headers.location ?? "").toMatch(/error=/i);
    expect((await app.call("GET", "/me", { headers: headers(jar.header) })).json.data.user).toBeNull();
    expect((await pool.query(`select count(*)::int n from "user"`)).rows[0].n).toBe(0);
  });
});
