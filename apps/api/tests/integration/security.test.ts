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
