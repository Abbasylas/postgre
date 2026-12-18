import { CanActivate, ExecutionContext, Inject, Injectable, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import type { Actor } from "../actor";
import { getConfig } from "../config";
import { PUBLIC } from "../http/actor.guard";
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

function classify(reflector: Reflector, ctx: ExecutionContext, method: string): LimitClass {
  const explicit = reflector.getAllAndOverride<LimitClass | undefined>(CLASS_KEY, [ctx.getHandler(), ctx.getClass()]);
  return explicit ?? (method === "GET" || method === "HEAD" ? "read" : "write");
}

function enforce(ctx: ExecutionContext, r: ReturnType<RateLimiter["hit"]>): true {
  const res = ctx.switchToHttp().getResponse<Response>();
  res.setHeader("RateLimit-Limit", String(r.limit));
  res.setHeader("RateLimit-Remaining", String(r.remaining));
  if (!r.allowed) {
    res.setHeader("Retry-After", String(r.retryAfterSec));
    throw new AppError("RATE_LIMITED", `Too many requests. Try again in ${r.retryAfterSec} seconds.`, { retryAfterSec: r.retryAfterSec });
  }
  return true;
}

/**
 * First line of defence, per client address. It runs before authentication so a flood of anonymous requests is cut off without
 * touching the database. With accounts on, routes that need a session get a higher ceiling (RATE_LIMIT_IP_FACTOR x) because many
 * signed-in users can share one address; the fair per-user limit is applied by UserRateLimitGuard once the session is known.
 * Public routes (no session) always get the base budget.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(SKIP_KEY, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const cfg = getConfig();
    const factor = cfg.AUTH_ENABLED && !isPublic ? cfg.RATE_LIMIT_IP_FACTOR : 1;
    return enforce(ctx, this.limiter.hit(clientKey(req), classify(this.reflector, ctx, req.method), { factor }));
  }
}

/** Second line, after ActorGuard: each signed-in user gets the base budget of their own, whatever address they share. */
@Injectable()
export class UserRateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(SKIP_KEY, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<Request & { actor?: Actor }>();
    if (req.actor?.kind !== "user") return true; // public routes and demo mode: the address bucket is the only one
    return enforce(ctx, this.limiter.hit(`u:${req.actor.id}`, classify(this.reflector, ctx, req.method)));
  }
}
