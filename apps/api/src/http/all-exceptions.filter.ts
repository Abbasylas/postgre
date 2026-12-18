import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import type { Response } from "express";
import { ZodError } from "zod";
import { AppError, type ErrorCode } from "./errors";

const BY_STATUS: Record<number, ErrorCode> = { 400: "BAD_REQUEST", 401: "UNAUTHENTICATED", 403: "FORBIDDEN_ORIGIN", 404: "NOT_FOUND", 409: "CONFLICT", 413: "PAYLOAD_TOO_LARGE", 429: "RATE_LIMITED" };

/** Maps every failure to the documented envelope. Stack traces and internal messages never reach the client. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const err = toAppError(e);
    res.status(err.status).set("Cache-Control", "no-store").json({ error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) } });
  }
}

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (e instanceof ZodError) return new AppError("VALIDATION_FAILED", "The request is not valid.", e.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  // body-parser errors (express): too large / malformed JSON
  const bp = e as { type?: string; status?: number } | null;
  if (bp?.type === "entity.too.large") return new AppError("PAYLOAD_TOO_LARGE", "The request body is too large.");
  if (bp?.type === "entity.parse.failed") return new AppError("BAD_REQUEST", "The request body is not valid JSON.");
  if (e instanceof HttpException) {
    const status = e.getStatus();
    if (status === HttpStatus.NOT_FOUND) return new AppError("NOT_FOUND", "Unknown resource.");
    const code = BY_STATUS[status];
    if (code) return new AppError(code, status === 400 ? "The request is malformed." : "The request was rejected.");
  }
  console.error("[api] unhandled error:", e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 300) : "non-error thrown");
  return new AppError("INTERNAL", "Something went wrong on the server.");
}
