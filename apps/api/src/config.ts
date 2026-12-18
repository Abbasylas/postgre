import { z } from "zod";

/**
 * The ONLY module that reads process.env. Validation is lazy (first call), so importing this file
 * never throws and `next build` needs no environment. Secrets never leave this module: callers get
 * booleans (`flags()`) or the validated object on the server only.
 */
const bool = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((v) => v === "true" || v === "1");

const schema = z.object({
  APP_MODE: z.enum(["demo", "postgres"]).default("demo"),
  DATABASE_URL: z.string().optional(),
  REHEARSAL_DATABASE_URL: z.string().optional(),
  ENABLE_DATABASE_REHEARSALS: bool,
  ENABLE_SCHEMA_INTROSPECTION: bool,
  AUTH_ENABLED: bool,
  BETTER_AUTH_SECRET: z.string().optional(),
  /** Public origin of the site (e.g. https://studio.example.com). Required with AUTH_ENABLED: Better Auth checks Origin against it. */
  PUBLIC_URL: z.string().url().optional(),
  /** Google OAuth client (Google Cloud Console → Credentials → OAuth client ID, type "Web application"). Both or neither. */
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  AUTH_ALLOW_SIGNUP: z
    .enum(["true", "false", "1", "0", ""])
    .optional()
    .transform((v) => v === undefined || v === "" || v === "true" || v === "1"),
  /** Number of reverse proxies in front of the API (Next.js counts as one). 0 = trust no X-Forwarded-For. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  RATE_LIMIT_ENABLED: z
    .enum(["true", "false", "1", "0", ""])
    .optional()
    .transform((v) => v === undefined || v === "" || v === "true" || v === "1"),
  /** Requests per minute per client. */
  RATE_LIMIT_READ_PER_MIN: z.coerce.number().int().min(1).default(300),
  RATE_LIMIT_WRITE_PER_MIN: z.coerce.number().int().min(1).default(60),
  RATE_LIMIT_HEAVY_PER_MIN: z.coerce.number().int().min(1).default(12),
  /**
   * With accounts on, the per-address ceiling is this many times the per-user budget, so several users behind one NAT
   * are not throttled together; each user is limited on their own (by id) and anonymous/public routes stay at 1x.
   */
  RATE_LIMIT_IP_FACTOR: z.coerce.number().int().min(1).max(100).default(5),
  RATE_LIMIT_AUTH_PER_MIN: z.coerce.number().int().min(1).default(10),
  /** Queued + running rehearsals one user may have at once. */
  REHEARSAL_MAX_ACTIVE_PER_USER: z.coerce.number().int().min(1).max(50).default(2),
  /** Projects one user may own (0 = unlimited). */
  MAX_PROJECTS_PER_USER: z.coerce.number().int().min(0).default(50),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.string().default("127.0.0.1"),
  MAX_SQL_BYTES: z.coerce.number().int().min(1024).max(8_388_608).default(524_288),
  MAX_STATEMENTS: z.coerce.number().int().min(1).max(20_000).default(2000),
  REHEARSAL_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).default(30_000),
  REHEARSAL_LOCK_TIMEOUT_MS: z.coerce.number().int().min(100).default(5_000),
  REHEARSAL_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(1),
});

export type Config = z.infer<typeof schema>;

/** Cross-field rules. Messages name variables, never values. */
function crossCheck(c: Config): string[] {
  const bad: string[] = [];
  if (c.AUTH_ENABLED) {
    if (c.APP_MODE !== "postgres") bad.push("AUTH_ENABLED (requires APP_MODE=postgres)");
    if (!c.BETTER_AUTH_SECRET || c.BETTER_AUTH_SECRET.length < 32) bad.push("BETTER_AUTH_SECRET (at least 32 characters)");
    if (!c.PUBLIC_URL) bad.push("PUBLIC_URL (required with AUTH_ENABLED)");
  }
  if (Boolean(c.GOOGLE_CLIENT_ID) !== Boolean(c.GOOGLE_CLIENT_SECRET)) bad.push("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (set both or neither)");
  if (c.GOOGLE_CLIENT_ID && !c.AUTH_ENABLED) bad.push("GOOGLE_CLIENT_ID (Google sign-in needs AUTH_ENABLED=true)");
  return bad;
}

let cached: Config | undefined;

export function getConfig(): Config {
  if (!cached) {
    const raw = Object.fromEntries(Object.keys(schema.shape).map((k) => [k, emptyToUndefined(process.env[k])]));
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      // Name the offending variables only. Never echo values (they may be secrets).
      const names = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))].join(", ");
      throw new Error(`Invalid configuration: ${names}`);
    }
    const bad = crossCheck(parsed.data);
    if (bad.length) throw new Error(`Invalid configuration: ${bad.join(", ")}`);
    cached = parsed.data;
  }
  return cached;
}

/** Test helper. */
export function resetConfigForTests(): void {
  cached = undefined;
}

function emptyToUndefined(v: string | undefined): string | undefined {
  return v === undefined || v === "" ? undefined : v;
}

export interface PublicFlags {
  mode: "demo" | "postgres";
  /** Rehearsals need postgres mode, the flag and a sandbox URL. Never true in demo mode. */
  rehearsalsEnabled: boolean;
  introspectionEnabled: boolean;
  authEnabled: boolean;
  limits: { maxSqlBytes: number; maxStatements: number };
  /** Whether visitors can create accounts (only meaningful with authEnabled). */
  signupEnabled: boolean;
  /** Google sign-in is configured (the button is shown). Never exposes the client id or secret. */
  googleEnabled: boolean;
}

export function flags(): PublicFlags {
  const c = getConfig();
  return {
    mode: c.APP_MODE,
    rehearsalsEnabled: c.APP_MODE === "postgres" && c.ENABLE_DATABASE_REHEARSALS && Boolean(c.REHEARSAL_DATABASE_URL),
    introspectionEnabled: c.APP_MODE === "postgres" && c.ENABLE_SCHEMA_INTROSPECTION,
    authEnabled: c.AUTH_ENABLED,
    limits: { maxSqlBytes: c.MAX_SQL_BYTES, maxStatements: c.MAX_STATEMENTS },
    signupEnabled: c.AUTH_ENABLED && c.AUTH_ALLOW_SIGNUP,
    googleEnabled: c.AUTH_ENABLED && Boolean(c.GOOGLE_CLIENT_ID && c.GOOGLE_CLIENT_SECRET),
  };
}
