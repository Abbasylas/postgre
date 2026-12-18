import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/app.setup";
import { resetConfigForTests } from "../../src/config";
import { AuthService } from "../../src/auth/auth.service";
import { RepositoryProvider } from "../../src/repositories/repository.provider";
import { createMemoryRepositories } from "../../src/repositories/memory";
import { seedDemoData } from "../../src/repositories/demo-seed";

export interface Reply {
  status: number;
  json: any; // eslint-disable-line @typescript-eslint/no-explicit-any -- test helper: each test asserts the shape it needs
  text: string;
  headers: Record<string, string>;
}
type Opts = { body?: unknown; raw?: string; headers?: Record<string, string> };

export interface TestApp {
  call(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, opts?: Opts): Promise<Reply>;
  close(): Promise<void>;
}

const ENV_KEYS = [
  "APP_MODE", "DATABASE_URL", "ENABLE_DATABASE_REHEARSALS", "REHEARSAL_DATABASE_URL", "AUTH_ENABLED", "BETTER_AUTH_SECRET", "PUBLIC_URL", "AUTH_ALLOW_SIGNUP",
  "TRUST_PROXY_HOPS", "RATE_LIMIT_ENABLED", "RATE_LIMIT_READ_PER_MIN", "RATE_LIMIT_WRITE_PER_MIN", "RATE_LIMIT_HEAVY_PER_MIN", "RATE_LIMIT_AUTH_PER_MIN", "RATE_LIMIT_IP_FACTOR", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET",
  "REHEARSAL_MAX_ACTIVE_PER_USER", "MAX_PROJECTS_PER_USER",
];

/** A stand-in session provider: the cookie `sid=<name>` signs in as that user. Better Auth itself is exercised against a real database elsewhere. */
export const fakeAuth = {
  api: {
    async getSession({ headers }: { headers: Headers }) {
      const m = /(?:^|;\s*)sid=([a-z0-9]+)/.exec(headers.get("cookie") ?? "");
      if (!m) return null;
      const name = m[1] as string;
      // Stable uuid per name so ownership checks behave like real ids.
      const hex = Buffer.from(name).toString("hex").padEnd(12, "0").slice(0, 12);
      return { user: { id: `00000000-0000-4000-8000-${hex}`, name, email: `${name}@example.test`, twoFactorEnabled: false } };
    },
    /** Stand-in for Better Auth's deleteUser: password "right" succeeds, anything else is a 400, like INVALID_PASSWORD. */
    async deleteUser({ headers, body }: { headers: Headers; body: { password?: string } }) {
      const gone = new Response("{}", { status: 200, headers: { "set-cookie": "sid=; Max-Age=0; Path=/" } });
      // With a password: it must be right. Without one (Google-only account): the session must be "fresh" (cookie fresh=1).
      if (body.password !== undefined) return body.password === "right" ? gone : new Response("{}", { status: 400 });
      return /(?:^|;\s*)fresh=1/.test(headers.get("cookie") ?? "") ? gone : new Response("{}", { status: 400 });
    },
  },
};

/** Boots a fresh Nest application (fresh in-memory store, seeded from the fixtures) with the given environment. */
export async function startApp(env: Record<string, string> = {}, opts: { fakeAuth?: boolean } = {}): Promise<TestApp> {
  for (const k of ENV_KEYS) delete process.env[k];
  // Rate limiting is off unless a test asks for it, so tests that make many calls are not throttled.
  Object.assign(process.env, { RATE_LIMIT_ENABLED: "false" }, env);
  resetConfigForTests();
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  if (opts.fakeAuth) {
    // Postgres-mode config (auth requires it) but memory repositories: no database is touched.
    const repos = createMemoryRepositories();
    await seedDemoData(repos);
    mod.get(RepositoryProvider).use(repos);
    // Users whose name starts with "goog" behave like Google-only accounts (no password); everyone else has one.
    mod.get(AuthService).useForTests(fakeAuth, undefined, (id) => (Buffer.from(id.slice(-12), "hex").toString().startsWith("goog") ? { hasPassword: false, providers: ["google"] } : { hasPassword: true, providers: [] }));
  }
  const app = mod.createNestApplication<NestExpressApplication>({ bodyParser: false, logger: false });
  configureApp(app);
  await app.init();
  const server = app.getHttpServer();
  return {
    async call(method, path, opts = {}) {
      let r = request(server)[method.toLowerCase() as "get"]("/api" + path);
      for (const [k, v] of Object.entries(opts.headers ?? {})) r = r.set(k, v);
      if (opts.raw !== undefined) r = r.set("Content-Type", "application/json").send(opts.raw);
      else if (opts.body !== undefined) r = r.send(opts.body as object);
      const res = await r;
      return { status: res.status, json: res.body && Object.keys(res.body).length ? res.body : undefined, text: res.text ?? "", headers: res.headers as Record<string, string> };
    },
    close: () => app.close(),
  };
}
