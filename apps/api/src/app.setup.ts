import type { INestApplication } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { json, type Request, type Response } from "express";
import { AuthService } from "./auth/auth.service";
import { getConfig } from "./config";
import { clientKey } from "./rate-limit/rate-limit.guard";
import { RateLimiter } from "./rate-limit/rate-limiter";

/** Shared by main.ts and the integration tests so both run the identical pipeline. */
export function configureApp(app: INestApplication): void {
  const express = app as NestExpressApplication;
  const cfg = getConfig();
  express.setGlobalPrefix("api");
  express.disable("x-powered-by");
  // Hops of reverse proxy in front of this process (Next.js counts as one). 0 ignores X-Forwarded-For entirely,
  // so a client cannot pick its own rate-limit bucket by sending the header.
  express.set("trust proxy", cfg.TRUST_PROXY_HOPS);

  // Defence-in-depth headers on every API response. (The web app sets its own CSP; API replies are data, not pages.)
  express.use((_req: Request, res: Response, next: () => void) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });

  // Better Auth owns /api/auth/*. It must be mounted BEFORE the JSON body parser (it reads the raw stream) and
  // gets its own per-client limit here, in addition to its internal per-path rules.
  if (cfg.AUTH_ENABLED) {
    const auth = app.get(AuthService);
    const limiter = app.get(RateLimiter);
    const publicOrigin = new URL(cfg.PUBLIC_URL as string).origin;
    express.getHttpAdapter().getInstance().all("/api/auth/*splat", async (req: Request, res: Response) => {
      // Better Auth only checks Origin when a cookie is present, which leaves "login CSRF" (signing a victim in to an
      // attacker's account) open. Browsers always send Origin on cross-site POSTs, so require it to be this site.
      const origin = req.headers["origin"];
      if (req.method !== "GET" && req.method !== "HEAD" && origin && origin !== publicOrigin) {
        res.status(403).set("Cache-Control", "no-store").json({ error: { code: "FORBIDDEN_ORIGIN", message: "Cross-origin requests are not allowed." } });
        return;
      }
      // Account deletion goes through DELETE /api/me, which always demands the password. Better Auth's own route would
      // accept a fresh session alone, so it is not reachable from outside.
      if (/^\/api\/auth\/delete-user(\/|$|\?)/.test(req.originalUrl)) {
        res.status(404).set("Cache-Control", "no-store").json({ error: { code: "NOT_FOUND", message: "Unknown resource." } });
        return;
      }
      const r = limiter.hit(clientKey(req), "auth");
      if (!r.allowed) {
        res.status(429).set({ "Retry-After": String(r.retryAfterSec), "Cache-Control": "no-store" }).json({ error: { code: "RATE_LIMITED", message: `Too many requests. Try again in ${r.retryAfterSec} seconds.` } });
        return;
      }
      await auth.handle(req, res);
    });
  }

  // Hard body cap (a SQL field plus JSON overhead). Larger bodies are rejected with 413 before parsing.
  express.use(json({ limit: cfg.MAX_SQL_BYTES * 2 }));
}
