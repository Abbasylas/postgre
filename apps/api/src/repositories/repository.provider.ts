import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import type { Pool } from "pg";
import { getConfig } from "../config";
import { AppError } from "../http/errors";
import { createMemoryRepositories } from "./memory";
import { seedDemoData } from "./demo-seed";
import { connectPostgres, type PostgresHandle } from "./postgres";
import type { Repositories } from "./types";

/**
 * Chooses the repositories once per application instance, lazily on first use.
 *  - demo:     in-memory repositories, seeded from the fixtures through the real engine.
 *  - postgres: a real database is REQUIRED. If it is not configured or unreachable this throws
 *              DATABASE_UNAVAILABLE. There is deliberately no fallback to demo data.
 * Nothing here connects to a database at import time, at bootstrap or during `build`: the app (and
 * /api/health) starts even when the database is missing, and data routes then report the failure.
 */
@Injectable()
export class RepositoryProvider implements OnModuleDestroy {
  private pending?: Promise<Repositories>;
  private handle?: PostgresHandle;

  async onModuleDestroy(): Promise<void> {
    await this.handle?.close();
  }

  get(): Promise<Repositories> {
    if (!this.pending) {
      this.pending = this.build().catch((e) => {
        this.pending = undefined; // never cache a failure: the next request retries
        throw e;
      });
    }
    return this.pending;
  }

  /** The shared pg pool (postgres mode only). Used by Better Auth. */
  async pool(): Promise<Pool> {
    await this.get();
    if (!this.handle) throw new AppError("DATABASE_UNAVAILABLE", "No database is configured.");
    return this.handle.pool;
  }

  /** Test hook. */
  use(r: Repositories): void {
    this.pending = Promise.resolve(r);
  }

  private async build(): Promise<Repositories> {
    const cfg = getConfig();
    if (cfg.APP_MODE === "postgres") {
      if (!cfg.DATABASE_URL) throw new AppError("DATABASE_UNAVAILABLE", "APP_MODE=postgres requires DATABASE_URL. The app does not fall back to demo data.");
      this.handle = await connectPostgres(cfg.DATABASE_URL);
      return this.handle.repos;
    }
    const repos = createMemoryRepositories();
    await seedDemoData(repos);
    return repos;
  }
}
