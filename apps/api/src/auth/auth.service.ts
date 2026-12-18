import { Inject, Injectable } from "@nestjs/common";
import type { IncomingHttpHeaders } from "node:http";
import type { Request, Response } from "express";
import { DEMO_USER_ID, type Actor } from "../actor";
import { getConfig } from "../config";
import { AppError } from "../http/errors";
import { RepositoryProvider } from "../repositories/repository.provider";

/**
 * Better Auth is ESM-only and this API is CommonJS, so it is loaded with dynamic import() (never at import
 * time). Only the two members used here are typed: Better Auth's own generic types are not needed outside it.
 */
interface AuthInstance {
  handler(req: Request | globalThis.Request): Promise<globalThis.Response>;
  api: {
    getSession(o: { headers: Headers }): Promise<{ user: { id: string; name: string; email: string; twoFactorEnabled?: boolean | null } } | null>;
    deleteUser(o: { headers: Headers; body: { password: string }; asResponse: true }): Promise<globalThis.Response>;
  };
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  twoFactorEnabled: boolean;
}

export const DEMO_ACTOR: Actor = { id: DEMO_USER_ID, kind: "demo", name: "Demo user" };

export function toHeaders(h: IncomingHttpHeaders): Headers {
  const out = new Headers();
  for (const [k, v] of Object.entries(h)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) for (const x of v) out.append(k, x);
    else out.set(k, v);
  }
  return out;
}

@Injectable()
export class AuthService {
  private pending?: Promise<{ auth: AuthInstance; node: (req: Request, res: Response) => Promise<void> }>;

  constructor(@Inject(RepositoryProvider) private readonly repositories: RepositoryProvider) {}

  get enabled(): boolean {
    return getConfig().AUTH_ENABLED;
  }

  /** Test hook: supply a fake provider instead of Better Auth. */
  useForTests(auth: Pick<AuthInstance, "api">, node: (req: Request, res: Response) => Promise<void> = async (_req, res) => void res.json({ ok: true })): void {
    this.pending = Promise.resolve({ auth: auth as AuthInstance, node });
  }

  private ready() {
    if (!this.pending) {
      this.pending = this.build().catch((e) => {
        this.pending = undefined; // retry on the next request; never cache a failure
        throw e;
      });
    }
    return this.pending;
  }

  private async build() {
    const cfg = getConfig();
    // AUTH_ENABLED implies APP_MODE=postgres (enforced in config), so a pool always exists here.
    const pool = await this.repositories.pool();
    const [{ betterAuth }, { toNodeHandler }, { twoFactor }] = await Promise.all([import("better-auth"), import("better-auth/node"), import("better-auth/plugins")]);
    const origin = new URL(cfg.PUBLIC_URL as string).origin;
    const auth = betterAuth({
      appName: "Migration Rehearsal Studio",
      database: pool,
      secret: cfg.BETTER_AUTH_SECRET as string,
      baseURL: origin,
      basePath: "/api/auth",
      trustedOrigins: [origin],
      emailAndPassword: {
        enabled: true,
        disableSignUp: !cfg.AUTH_ALLOW_SIGNUP,
        minPasswordLength: 10,
        maxPasswordLength: 128,
        // No mail server is configured, so addresses are not verified. See docs/SECURITY.md.
        requireEmailVerification: false,
        autoSignIn: true,
      },
      user: {
        // Enabled so DELETE /api/me can use Better Auth's own password check and cleanup. The raw /api/auth/delete-user route
        // is not exposed (it would accept a fresh session without the password): see app.setup.ts.
        deleteUser: {
          enabled: true,
          // The password is verified before this runs. Everything the user owns hangs off projects (ON DELETE CASCADE).
          beforeDelete: async (user: { id: string }) => {
            await pool.query("DELETE FROM projects WHERE owner_id = $1", [user.id]);
          },
        },
      },
      plugins: [twoFactor({ issuer: "Migration Rehearsal Studio" })],
      session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
      rateLimit: {
        enabled: cfg.RATE_LIMIT_ENABLED,
        window: 60,
        max: cfg.RATE_LIMIT_AUTH_PER_MIN * 3,
        customRules: { "/sign-in/email": { window: 60, max: cfg.RATE_LIMIT_AUTH_PER_MIN }, "/sign-up/email": { window: 60, max: Math.max(3, Math.floor(cfg.RATE_LIMIT_AUTH_PER_MIN / 2)) },
          "/two-factor/verify-totp": { window: 60, max: 5 },
          "/two-factor/verify-backup-code": { window: 60, max: 5 },
          "/two-factor/enable": { window: 60, max: 5 },
          "/two-factor/disable": { window: 60, max: 5 },
        },
      },
      advanced: {
        // Ids are uuid so user.id can be stored directly in projects.owner_id (uuid).
        database: { generateId: "uuid" },
        useSecureCookies: origin.startsWith("https://"),
        defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
        ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
      },
    }) as unknown as AuthInstance;
    return { auth, node: toNodeHandler(auth as never) as unknown as (req: Request, res: Response) => Promise<void> };
  }

  /** Express handler for /api/auth/*. Failures become the standard envelope; no driver text is leaked. */
  async handle(req: Request, res: Response): Promise<void> {
    let node;
    try {
      node = (await this.ready()).node;
    } catch (e) {
      const err = e instanceof AppError ? e : new AppError("DATABASE_UNAVAILABLE", "Sign-in is temporarily unavailable.");
      res.status(err.status).set("Cache-Control", "no-store").json({ error: { code: err.code, message: err.message } });
      return;
    }
    await node(req, res);
  }

  /** The signed-in user for these request headers, or null. Never throws on a bad or missing cookie. */
  async sessionUser(headers: IncomingHttpHeaders): Promise<SessionUser | null> {
    if (!headers["cookie"]) return null;
    const { auth } = await this.ready();
    const s = await auth.api.getSession({ headers: toHeaders(headers) }).catch(() => null);
    return s ? { id: s.user.id, name: s.user.name, email: s.user.email, twoFactorEnabled: s.user.twoFactorEnabled === true } : null;
  }

  /**
   * Permanently deletes the signed-in user's account and everything they own. The password is always required (even for a fresh
   * session). Returns the Set-Cookie headers that sign the browser out.
   */
  async deleteAccount(headers: IncomingHttpHeaders, password: string): Promise<string[]> {
    const { auth } = await this.ready();
    const res = await auth.api.deleteUser({ headers: toHeaders(headers), body: { password }, asResponse: true });
    if (!res.ok) {
      // Better Auth says INVALID_PASSWORD (400) for a wrong password; anything else is unexpected. Never echo its text.
      throw new AppError(res.status === 400 ? "VALIDATION_FAILED" : "INTERNAL", res.status === 400 ? "The password is incorrect." : "The account could not be deleted.");
    }
    return res.headers.getSetCookie();
  }

  /** Resolves the Actor for a request. With auth off it is the demo actor; with auth on a session is required. */
  async actorFor(headers: IncomingHttpHeaders): Promise<Actor> {
    if (!this.enabled) return DEMO_ACTOR;
    const u = await this.sessionUser(headers);
    if (!u) throw new AppError("UNAUTHENTICATED", "Sign in to continue.");
    return { id: u.id, kind: "user", name: u.name };
  }
}
