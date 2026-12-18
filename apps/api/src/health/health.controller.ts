import { Controller, Get } from "@nestjs/common";
import { flags, getConfig } from "../config";
import { Public } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { SkipRateLimit } from "../rate-limit/rate-limit.guard";

@Controller("health")
export class HealthController {
  /** Reports mode and flags only. Never opens a database connection and never returns URLs or secrets. */
  @Public()
  @SkipRateLimit()
  @Get()
  get() {
    const f = flags();
    const cfg = getConfig();
    return ok({
      status: "ok",
      version: "1.0.0",
      mode: f.mode,
      database: f.mode === "demo" ? "not configured (demo mode)" : cfg.DATABASE_URL ? "configured (not checked here)" : "missing DATABASE_URL",
      flags: { rehearsalsEnabled: f.rehearsalsEnabled, introspectionEnabled: f.introspectionEnabled, authEnabled: f.authEnabled },
      limits: f.limits,
      demoNotice: f.mode === "demo" ? "Demo mode: data lives in memory and resets when the server restarts." : null,
    });
  }
}
