import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ApiError } from "./api";

/** Base URL of the NestJS API. Server-only and never exposed to the browser. */
const base = (): string => process.env.API_URL ?? "http://127.0.0.1:4000";

export type Loaded<T> = { ok: true; data: T; meta?: Record<string, unknown> } | { ok: false; code: string; message: string };

/**
 * Server Components read through the same HTTP API the browser uses (one code path, one set of tests).
 * 404 / malformed id → notFound(). Any other failure becomes a displayable error, never a stack trace.
 */
export async function loadApi<T>(path: string, opts: { soft?: boolean } = {}): Promise<Loaded<T>> {
  let res: Response;
  try {
    // Forward the visitor's session cookie (so the API sees who is asking) and their address chain (so the API's rate
    // limiter sees the visitor, not this server). Both are read from the incoming request and go nowhere else.
    const h = await headers();
    const fwd: Record<string, string> = {};
    const cookie = h.get("cookie");
    const xff = h.get("x-forwarded-for");
    if (cookie) fwd.cookie = cookie;
    if (xff) fwd["x-forwarded-for"] = xff;
    res = await fetch(`${base()}/api${path}`, { cache: "no-store", headers: fwd });
  } catch {
    return { ok: false, code: "API_UNREACHABLE", message: "The API server could not be reached. Is the NestJS service running?" };
  }
  let json: { data?: T; meta?: Record<string, unknown>; error?: { code: string; message: string } } | undefined;
  try {
    json = await res.json();
  } catch {
    /* not JSON */
  }
  if (res.ok && json && "data" in json) return { ok: true, data: json.data as T, meta: json.meta };
  const code = json?.error?.code ?? "HTTP_ERROR";
  // A session that expired or was never created: send the visitor to sign in rather than showing an error.
  if (code === "UNAUTHENTICATED" && !opts.soft) redirect("/login");
  if (!opts.soft && (code === "NOT_FOUND" || code === "VALIDATION_FAILED")) notFound();
  return { ok: false, code, message: json?.error?.message ?? `The API responded with ${res.status}.` };
}

export { ApiError };
