import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/app.setup";
import { resetConfigForTests } from "../../src/config";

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

const ENV_KEYS = ["APP_MODE", "DATABASE_URL", "ENABLE_DATABASE_REHEARSALS", "REHEARSAL_DATABASE_URL", "AUTH_ENABLED"];

/** Boots a fresh Nest application (fresh in-memory store, seeded from the fixtures) with the given environment. */
export async function startApp(env: Record<string, string> = {}): Promise<TestApp> {
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, env);
  resetConfigForTests();
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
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
