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
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.string().default("127.0.0.1"),
  MAX_SQL_BYTES: z.coerce.number().int().min(1024).max(8_388_608).default(524_288),
  MAX_STATEMENTS: z.coerce.number().int().min(1).max(20_000).default(2000),
  REHEARSAL_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).default(30_000),
  REHEARSAL_LOCK_TIMEOUT_MS: z.coerce.number().int().min(100).default(5_000),
  REHEARSAL_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(1),
});

export type Config = z.infer<typeof schema>;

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
}

export function flags(): PublicFlags {
  const c = getConfig();
  return {
    mode: c.APP_MODE,
    rehearsalsEnabled: c.APP_MODE === "postgres" && c.ENABLE_DATABASE_REHEARSALS && Boolean(c.REHEARSAL_DATABASE_URL),
    introspectionEnabled: c.APP_MODE === "postgres" && c.ENABLE_SCHEMA_INTROSPECTION,
    authEnabled: c.AUTH_ENABLED,
    limits: { maxSqlBytes: c.MAX_SQL_BYTES, maxStatements: c.MAX_STATEMENTS },
  };
}
