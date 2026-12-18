import { afterEach, describe, expect, it } from "vitest";
import { startApp, type TestApp } from "../support/http";

let app: TestApp | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

const AUTH_ENV = { APP_MODE: "postgres", DATABASE_URL: "postgres://unused/none", AUTH_ENABLED: "true", BETTER_AUTH_SECRET: "s".repeat(40), PUBLIC_URL: "https://studio.example.test" };
const as = (name: string) => ({ headers: { cookie: `sid=${name}` } });
const project = (name: string) => ({ name, pgVersion: 16, environment: "staging" });

describe("authentication", () => {
  it("rejects data requests without a session but keeps health and /me public", async () => {
    app = await startApp(AUTH_ENV, { fakeAuth: true });
    const r = await app.call("GET", "/projects");
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe("UNAUTHENTICATED");
    expect((await app.call("GET", "/health")).status).toBe(200);
    const me = (await app.call("GET", "/me")).json.data;
    expect(me).toMatchObject({ authEnabled: true, user: null });
  });

  it("scopes data to the signed-in user: another user cannot see, read or delete it", async () => {
    app = await startApp(AUTH_ENV, { fakeAuth: true });
    const made = await app.call("POST", "/projects", { ...as("alice"), body: project("Alice only") });
    expect(made.status).toBe(201);
    const id = made.json.data.id as string;
    expect((await app.call("GET", `/projects/${id}`, as("alice"))).status).toBe(200);
    expect((await app.call("GET", `/projects/${id}`, as("bob"))).status).toBe(404);
    expect((await app.call("DELETE", `/projects/${id}`, as("bob"))).status).toBe(404);
    expect((await app.call("GET", "/projects", as("bob"))).json.data).toHaveLength(0);
    expect((await app.call("GET", "/projects", as("alice"))).json.data.map((p: { name: string }) => p.name)).toContain("Alice only");
    expect((await app.call("GET", "/me", as("alice"))).json.data.user).toMatchObject({ name: "alice", demo: false });
  });

  it("does not leak the demo project to signed-in users", async () => {
    app = await startApp(AUTH_ENV, { fakeAuth: true });
    expect((await app.call("GET", "/projects", as("carol"))).json.data).toHaveLength(0);
    expect((await app.call("GET", "/dashboard", as("carol"))).json.data.totals.projects).toBe(0);
  });

  it("refuses to start with auth enabled but no usable secret, naming the variable and never its value", async () => {
    await expect(startApp({ ...AUTH_ENV, BETTER_AUTH_SECRET: "short" }, { fakeAuth: true })).rejects.toThrow(/BETTER_AUTH_SECRET/);
    await expect(startApp({ ...AUTH_ENV, PUBLIC_URL: "" }, { fakeAuth: true })).rejects.toThrow(/PUBLIC_URL/);
    await expect(startApp({ AUTH_ENABLED: "true", BETTER_AUTH_SECRET: "s".repeat(40), PUBLIC_URL: AUTH_ENV.PUBLIC_URL })).rejects.toThrow(/APP_MODE=postgres/);
    await startApp({ ...AUTH_ENV, BETTER_AUTH_SECRET: "short" }).catch((e: Error) => expect(e.message).not.toContain("short"));
  });

  it("demo mode (auth off) still works without cookies and reports the demo user", async () => {
    app = await startApp();
    expect((await app.call("GET", "/projects")).status).toBe(200);
    expect((await app.call("GET", "/me")).json.data).toMatchObject({ authEnabled: false, user: { demo: true } });
  });
});

describe("rate limiting", () => {
  it("limits writes per client with a 429 envelope and Retry-After, and leaves health alone", async () => {
    app = await startApp({ RATE_LIMIT_ENABLED: "true", RATE_LIMIT_WRITE_PER_MIN: "3" });
    for (let i = 0; i < 3; i++) expect((await app.call("POST", "/projects", { body: project(`p${i}`) })).status).toBe(201);
    const blocked = await app.call("POST", "/projects", { body: project("p3") });
    expect(blocked.status).toBe(429);
    expect(blocked.json.error.code).toBe("RATE_LIMITED");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    expect(blocked.headers["ratelimit-remaining"]).toBe("0");
    // reads have their own budget; health is never limited
    expect((await app.call("GET", "/projects")).status).toBe(200);
    for (let i = 0; i < 10; i++) expect((await app.call("GET", "/health")).status).toBe(200);
  });

  it("gives expensive endpoints a tighter budget", async () => {
    app = await startApp({ RATE_LIMIT_ENABLED: "true", RATE_LIMIT_HEAVY_PER_MIN: "2" });
    const sql = { sql: "select 1" };
    expect((await app.call("POST", "/sql/validate", { body: sql })).status).toBe(200);
    expect((await app.call("POST", "/sql/validate", { body: sql })).status).toBe(200);
    expect((await app.call("POST", "/sql/validate", { body: sql })).status).toBe(429);
  });

  it("ignores X-Forwarded-For unless proxies are trusted (a client cannot pick its own bucket)", async () => {
    app = await startApp({ RATE_LIMIT_ENABLED: "true", RATE_LIMIT_READ_PER_MIN: "2", TRUST_PROXY_HOPS: "0" });
    const hit = (ip: string) => app!.call("GET", "/projects", { headers: { "x-forwarded-for": ip } });
    expect((await hit("1.1.1.1")).status).toBe(200);
    expect((await hit("2.2.2.2")).status).toBe(200);
    expect((await hit("3.3.3.3")).status).toBe(429);
    await app.close();
    app = await startApp({ RATE_LIMIT_ENABLED: "true", RATE_LIMIT_READ_PER_MIN: "2", TRUST_PROXY_HOPS: "1" });
    expect((await hit("1.1.1.1")).status).toBe(200);
    expect((await hit("1.1.1.1")).status).toBe(200);
    expect((await hit("1.1.1.1")).status).toBe(429);
    expect((await hit("2.2.2.2")).status).toBe(200); // a different client behind the proxy has its own bucket
  });

  it("refuses auth POSTs whose Origin is not the public site (login CSRF), but allows the real origin", async () => {
    app = await startApp(AUTH_ENV, { fakeAuth: true });
    const body = { email: "a@b.c", password: "x" };
    const evil = await app.call("POST", "/auth/sign-in/email", { body, headers: { origin: "https://evil.example" } });
    expect(evil.status).toBe(403);
    expect(evil.json.error.code).toBe("FORBIDDEN_ORIGIN");
    expect((await app.call("POST", "/auth/sign-in/email", { body, headers: { origin: "https://studio.example.test" } })).status).toBe(200);
  });

  it("limits the auth endpoints separately", async () => {
    app = await startApp({ ...AUTH_ENV, RATE_LIMIT_ENABLED: "true", RATE_LIMIT_AUTH_PER_MIN: "2" }, { fakeAuth: true });
    expect((await app.call("POST", "/auth/sign-in/email", { body: { email: "a@b.c", password: "x" } })).status).toBe(200);
    expect((await app.call("POST", "/auth/sign-in/email", { body: { email: "a@b.c", password: "x" } })).status).toBe(200);
    const r = await app.call("POST", "/auth/sign-in/email", { body: { email: "a@b.c", password: "x" } });
    expect(r.status).toBe(429);
    expect(r.json.error.code).toBe("RATE_LIMITED");
  });
});

describe("per-user rate limiting", () => {
  const write = (name: string, i: number) => app!.call("POST", "/projects", { ...as(name), body: project(`${name}${i}`) });

  it("gives each signed-in user their own budget even from one shared address", async () => {
    app = await startApp({ ...AUTH_ENV, RATE_LIMIT_ENABLED: "true", RATE_LIMIT_WRITE_PER_MIN: "2", RATE_LIMIT_IP_FACTOR: "5" }, { fakeAuth: true });
    expect((await write("alice", 0)).status).toBe(201);
    expect((await write("alice", 1)).status).toBe(201);
    const blocked = await write("alice", 2);
    expect(blocked.status).toBe(429);
    expect(blocked.json.error.code).toBe("RATE_LIMITED");
    // Bob shares Alice's address (no proxy header) but is not throttled with her.
    expect((await write("bob", 0)).status).toBe(201);
    expect((await write("bob", 1)).status).toBe(201);
    expect((await write("bob", 2)).status).toBe(429);
  });

  it("still caps the shared address at the ceiling (factor x the per-user budget)", async () => {
    app = await startApp({ ...AUTH_ENV, RATE_LIMIT_ENABLED: "true", RATE_LIMIT_WRITE_PER_MIN: "2", RATE_LIMIT_IP_FACTOR: "2" }, { fakeAuth: true });
    const names = ["u1", "u2", "u3"];
    const results: number[] = [];
    for (const n of names) for (let i = 0; i < 2; i++) results.push((await write(n, i)).status); // 6 writes, 2 each
    expect(results.slice(0, 4)).toEqual([201, 201, 201, 201]); // ceiling is 2 x 2 = 4
    expect(results.slice(4)).toEqual([429, 429]);
  });

  it("keeps public routes at the base budget even when accounts are on", async () => {
    app = await startApp({ ...AUTH_ENV, RATE_LIMIT_ENABLED: "true", RATE_LIMIT_HEAVY_PER_MIN: "2", RATE_LIMIT_IP_FACTOR: "5" }, { fakeAuth: true });
    const codes: number[] = [];
    for (let i = 0; i < 3; i++) codes.push((await app.call("POST", "/sql/validate", { body: { sql: "select 1" } })).status);
    expect(codes).toEqual([200, 200, 429]);
  });

  it("does not apply a per-user bucket in demo mode", async () => {
    app = await startApp({ RATE_LIMIT_ENABLED: "true", RATE_LIMIT_READ_PER_MIN: "3" });
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) codes.push((await app.call("GET", "/projects")).status);
    expect(codes).toEqual([200, 200, 200, 429]); // address bucket at 1x (factor only applies with accounts)
  });
});

describe("account deletion", () => {
  const del = (name: string | null, body: unknown) => app!.call("DELETE", "/me", { ...(name ? as(name) : {}), body });
  const phrase = "delete my account";

  it("needs a session, the password and the typed phrase", async () => {
    app = await startApp(AUTH_ENV, { fakeAuth: true });
    expect((await del(null, { password: "right", confirm: phrase })).status).toBe(401);
    expect((await del("zed", { password: "right" })).status).toBe(422);
    expect((await del("zed", { confirm: phrase })).status).toBe(422);
    expect((await del("zed", { password: "right", confirm: "yes" })).status).toBe(422);
  });

  it("rejects a wrong password without signing the user out, and succeeds with the right one", async () => {
    app = await startApp(AUTH_ENV, { fakeAuth: true });
    const bad = await del("zed", { password: "wrong", confirm: phrase });
    expect(bad.status).toBe(422);
    expect(bad.json.error.message).toMatch(/password is incorrect/i);
    expect((await app.call("GET", "/me", as("zed"))).json.data.user).not.toBeNull();
    const ok = await del("zed", { password: "right", confirm: phrase });
    expect(ok.status).toBe(200);
    expect(ok.json.data).toEqual({ deleted: true });
    expect(String(ok.headers["set-cookie"])).toMatch(/Max-Age=0/);
  });

  it("is refused in demo mode, and Better Auth's password-less route is not reachable", async () => {
    app = await startApp();
    const r = await del(null, { password: "x", confirm: phrase });
    expect(r.status).toBe(400);
    await app.close();
    app = await startApp(AUTH_ENV, { fakeAuth: true });
    const raw = await app.call("POST", "/auth/delete-user", { ...as("zed"), body: {} });
    expect(raw.status).toBe(404);
  });
});

describe("google sign-in configuration", () => {
  const G = { GOOGLE_CLIENT_ID: "id.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "shh-not-a-real-secret" };

  it("reports googleEnabled only when both halves are set, and never exposes them", async () => {
    app = await startApp(AUTH_ENV, { fakeAuth: true });
    expect((await app.call("GET", "/me")).json.data.googleEnabled).toBe(false);
    await app.close();
    app = await startApp({ ...AUTH_ENV, ...G }, { fakeAuth: true });
    const me = await app.call("GET", "/me");
    expect(me.json.data.googleEnabled).toBe(true);
    expect(me.text).not.toContain(G.GOOGLE_CLIENT_SECRET);
    expect(me.text).not.toContain(G.GOOGLE_CLIENT_ID);
    const health = await app.call("GET", "/health");
    expect(health.text).not.toContain(G.GOOGLE_CLIENT_SECRET);
  });

  it("refuses half a Google config, or Google without accounts, naming the variable but never the value", async () => {
    await expect(startApp({ ...AUTH_ENV, GOOGLE_CLIENT_ID: G.GOOGLE_CLIENT_ID }, { fakeAuth: true })).rejects.toThrow(/GOOGLE_CLIENT_SECRET/);
    await expect(startApp({ ...AUTH_ENV, GOOGLE_CLIENT_SECRET: G.GOOGLE_CLIENT_SECRET }, { fakeAuth: true })).rejects.toThrow(/GOOGLE_CLIENT_ID/);
    const err = await startApp({ ...G }).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/AUTH_ENABLED/);
    expect((err as Error).message).not.toContain(G.GOOGLE_CLIENT_SECRET);
  });

  it("reports password and providers on /me so the UI can hide what does not apply", async () => {
    app = await startApp({ ...AUTH_ENV, ...G }, { fakeAuth: true });
    expect((await app.call("GET", "/me", as("alice"))).json.data.user).toMatchObject({ hasPassword: true, providers: [] });
    expect((await app.call("GET", "/me", as("googleuser"))).json.data.user).toMatchObject({ hasPassword: false, providers: ["google"] });
  });

  it("lets a Google-only user delete their account without a password, but only with a fresh session", async () => {
    app = await startApp({ ...AUTH_ENV, ...G }, { fakeAuth: true });
    const phrase = "delete my account";
    const stale = await app.call("DELETE", "/me", { ...as("googleuser"), body: { confirm: phrase } });
    expect(stale.status).toBe(403);
    expect(stale.json.error.code).toBe("REAUTH_REQUIRED");
    const fresh = await app.call("DELETE", "/me", { headers: { cookie: "sid=googleuser; fresh=1" }, body: { confirm: phrase } });
    expect(fresh.status).toBe(200);
    expect(fresh.json.data).toEqual({ deleted: true });
  });

  it("still requires the password for a user who has one", async () => {
    app = await startApp({ ...AUTH_ENV, ...G }, { fakeAuth: true });
    const r = await app.call("DELETE", "/me", { ...as("alice"), body: { confirm: "delete my account" } });
    expect(r.status).toBe(422);
  });
});

describe("quotas", () => {
  it("caps projects per user and frees the slot on delete", async () => {
    app = await startApp({ ...AUTH_ENV, MAX_PROJECTS_PER_USER: "2" }, { fakeAuth: true });
    const a = await app.call("POST", "/projects", { ...as("dana"), body: project("one") });
    expect((await app.call("POST", "/projects", { ...as("dana"), body: project("two") })).status).toBe(201);
    const over = await app.call("POST", "/projects", { ...as("dana"), body: project("three") });
    expect(over.status).toBe(429);
    expect(over.json.error.code).toBe("QUOTA_EXCEEDED");
    // another user is unaffected
    expect((await app.call("POST", "/projects", { ...as("erin"), body: project("one") })).status).toBe(201);
    expect((await app.call("DELETE", `/projects/${a.json.data.id}?confirm=one`, as("dana"))).status).toBe(200);
    expect((await app.call("POST", "/projects", { ...as("dana"), body: project("three") })).status).toBe(201);
  });

  it("caps queued or running rehearsals per user", async () => {
    app = await startApp({ ...AUTH_ENV, ENABLE_DATABASE_REHEARSALS: "true", REHEARSAL_DATABASE_URL: "postgres://unused/sandbox", REHEARSAL_MAX_ACTIVE_PER_USER: "1" }, { fakeAuth: true });
    const c = as("fran");
    const pid = (await app.call("POST", "/projects", { ...c, body: project("rh") })).json.data.id as string;
    await app.call("POST", `/projects/${pid}/schemas`, { ...c, body: { source: "paste", sql: "CREATE TABLE t (id int PRIMARY KEY);" } });
    const mid = (await app.call("POST", `/projects/${pid}/migrations`, { ...c, body: { name: "m", sql: "ALTER TABLE t ADD COLUMN x int;" } })).json.data.id as string;
    const first = await app.call("POST", `/migrations/${mid}/rehearse`, c);
    expect(first.status).toBe(202);
    const second = await app.call("POST", `/migrations/${mid}/rehearse`, c);
    expect(second.status).toBe(429);
    expect(second.json.error.code).toBe("QUOTA_EXCEEDED");
  });
});

describe("response headers", () => {
  it("sets hardening headers on API responses", async () => {
    app = await startApp();
    const r = await app.call("GET", "/health");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["x-frame-options"]).toBe("DENY");
    expect(r.headers["referrer-policy"]).toBe("no-referrer");
    expect(r.headers["x-powered-by"]).toBeUndefined();
  });
});
