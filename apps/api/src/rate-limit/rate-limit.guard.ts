import { CanActivate, ExecutionContext, Inject, Injectable, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import { AppError } from "../http/errors";
import { RateLimiter, type LimitClass } from "./rate-limiter";

const CLASS_KEY = "mrs:rate-class";
const SKIP_KEY = "mrs:rate-skip";

/** Marks expensive endpoints (parsing, analysis, rehearsal) with the tight "heavy" budget. */
export const RateLimit = (cls: LimitClass) => SetMetadata(CLASS_KEY, cls);
/** Health checks and similar are never limited. */
export const SkipRateLimit = () => SetMetadata(SKIP_KEY, true);

/** The client address as Express resolves it (honours TRUST_PROXY_HOPS; never reads X-Forwarded-For itself). */
export const clientKey = (req: Pick<Request, "ip" | "socket">): string => req.ip ?? req.socket.remoteAddress ?? "unknown";

/** Runs before authentication so a flood of anonymous requests is cut off without touching the database. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(SKIP_KEY, targets)) return true;
    const http = ctx.switchToHttp();
    const req = http.getRequest<Request>();
    const explicit = this.reflector.getAllAndOverride<LimitClass | undefined>(CLASS_KEY, targets);
    const cls: LimitClass = explicit ?? (req.method === "GET" || req.method === "HEAD" ? "read" : "write");
    const r = this.limiter.hit(clientKey(req), cls);
    const res = http.getResponse<Response>();
    res.setHeader("RateLimit-Limit", String(r.limit));
    res.setHeader("RateLimit-Remaining", String(r.remaining));
    if (!r.allowed) {
      res.setHeader("Retry-After", String(r.retryAfterSec));
      throw new AppError("RATE_LIMITED", `Too many requests. Try again in ${r.retryAfterSec} seconds.`, { retryAfterSec: r.retryAfterSec });
    }
    return true;
  }
}
