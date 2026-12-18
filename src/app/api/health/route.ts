import { ok, route } from "@/server/http/route";
import { flags, getConfig } from "@/server/config";

export const dynamic = "force-dynamic";

/** Reports mode and flags only. Never opens a database connection and never returns URLs or secrets. */
export const GET = route(async () => {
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
});
