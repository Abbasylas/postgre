import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { AppError } from "./errors";

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Same-origin check for mutations (CSRF defence once cookie sessions exist). The web app proxies /api/*
 * through Next.js, which forwards the public host in X-Forwarded-Host. Requests without an Origin header
 * (curl, server-to-server) pass: browsers always send Origin on cross-site mutations.
 */
@Injectable()
export class SameOriginGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<{ method: string; headers: Record<string, string | undefined> }>();
    if (!MUTATING.has(req.method)) return true;
    const origin = req.headers["origin"];
    if (!origin) return true;
    const host = req.headers["x-forwarded-host"] ?? req.headers["host"];
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      throw new AppError("FORBIDDEN_ORIGIN", "Cross-origin requests are not allowed.");
    }
    if (host && originHost !== host) throw new AppError("FORBIDDEN_ORIGIN", "Cross-origin requests are not allowed.");
    return true;
  }
}
