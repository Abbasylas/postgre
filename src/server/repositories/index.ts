import "server-only";
import { getConfig } from "../config";
import { AppError } from "../http/errors";
import { createMemoryRepositories } from "./memory";
import type { Repositories } from "./types";

/**
 * Chosen once per process from APP_MODE.
 *  - demo:     in-memory repositories, seeded from the fixtures through the real engine.
 *  - postgres: a real database is REQUIRED. If it is not configured or unreachable this throws
 *              DATABASE_UNAVAILABLE. There is deliberately no fallback to demo data.
 * Nothing here connects to a database at import time or during `next build`.
 */
const g = globalThis as unknown as { __mrsRepos?: Promise<Repositories> };

export function getRepositories(): Promise<Repositories> {
  if (!g.__mrsRepos) {
    g.__mrsRepos = build().catch((e) => {
      delete g.__mrsRepos; // do not cache a failure: the next request retries
      throw e;
    });
  }
  return g.__mrsRepos;
}

async function build(): Promise<Repositories> {
  const cfg = getConfig();
  if (cfg.APP_MODE === "postgres") {
    if (!cfg.DATABASE_URL) throw new AppError("DATABASE_UNAVAILABLE", "APP_MODE=postgres requires DATABASE_URL. The app does not fall back to demo data.");
    // The PostgreSQL repositories are prepared but not enabled until database work is authorized.
    throw new AppError("DATABASE_UNAVAILABLE", "The PostgreSQL repositories are not enabled in this build. The app does not fall back to demo data.");
  }
  const repos = createMemoryRepositories();
  const { seedDemoData } = await import("../services/demo-seed");
  await seedDemoData(repos);
  return repos;
}

/** Test hook: replace the process-wide repositories. */
export function setRepositoriesForTests(r: Repositories | undefined): void {
  if (r) g.__mrsRepos = Promise.resolve(r);
  else delete g.__mrsRepos;
}
