import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getConfig } from "../config";
import { AppError } from "./errors";

export interface Meta {
  [k: string]: unknown;
}

export function ok<T>(data: T, meta?: Meta, status = 200): NextResponse {
  return NextResponse.json(meta ? { data, meta } : { data }, { status, headers: { "Cache-Control": "no-store" } });
}

export function errorResponse(e: unknown): NextResponse {
  let err: AppError;
  if (e instanceof AppError) err = e;
  else if (e instanceof ZodError) {
    err = new AppError("VALIDATION_FAILED", "The request is not valid.", e.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  } else {
    // Log the class and message server-side only. Never the stack, never user SQL.
    console.error("[api] unhandled error:", e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 300) : "non-error thrown");
    err = new AppError("INTERNAL", "Something went wrong on the server.");
  }
  const body = { error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) } };
  return NextResponse.json(body, { status: err.status, headers: { "Cache-Control": "no-store" } });
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Same-origin check for mutations (CSRF defence once cookie sessions exist). Requests without Origin (curl, tests) pass. */
export function assertSameOrigin(req: Request): void {
  if (!MUTATING.has(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new AppError("FORBIDDEN_ORIGIN", "Cross-origin requests are not allowed.");
  }
  if (host && originHost !== host) throw new AppError("FORBIDDEN_ORIGIN", "Cross-origin requests are not allowed.");
}

/** Reads a JSON body with a hard byte cap (content-length pre-check plus a streaming cap). */
export async function readJson(req: Request, maxBytes = getConfig().MAX_SQL_BYTES * 2): Promise<unknown> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new AppError("PAYLOAD_TOO_LARGE", `The request body is larger than ${maxBytes} bytes.`);
  if (!req.body) throw new AppError("BAD_REQUEST", "A JSON body is required.");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new AppError("PAYLOAD_TOO_LARGE", `The request body is larger than ${maxBytes} bytes.`);
    }
    chunks.push(value);
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  if (!text.trim()) throw new AppError("BAD_REQUEST", "A JSON body is required.");
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("BAD_REQUEST", "The request body is not valid JSON.");
  }
}

type Ctx<P> = { params: Promise<P> };

/**
 * Wraps a route handler: same-origin check, error mapping, envelope. Handlers stay thin:
 * validate (zod) → getActor() → service → ok(...).
 */
export function route<P = Record<string, never>>(fn: (req: Request, params: P) => Promise<NextResponse>) {
  return async (req: Request, ctx: Ctx<P>): Promise<NextResponse> => {
    try {
      assertSameOrigin(req);
      return await fn(req, await ctx.params);
    } catch (e) {
      return errorResponse(e);
    }
  };
}
