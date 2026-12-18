export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHENTICATED"
  | "FORBIDDEN_ORIGIN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "REAUTH_REQUIRED"
  | "RATE_LIMITED"
  | "QUOTA_EXCEEDED"
  | "VALIDATION_FAILED"
  | "PARSE_ERROR"
  | "REHEARSAL_REFUSED"
  | "REHEARSAL_UNAVAILABLE"
  | "DATABASE_UNAVAILABLE"
  | "INTERNAL";

export const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN_ORIGIN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  REAUTH_REQUIRED: 403,
  RATE_LIMITED: 429,
  QUOTA_EXCEEDED: 429,
  VALIDATION_FAILED: 422,
  PARSE_ERROR: 422,
  REHEARSAL_REFUSED: 422,
  REHEARSAL_UNAVAILABLE: 503,
  DATABASE_UNAVAILABLE: 503,
  INTERNAL: 500,
};

/** An error whose message is safe to show to the client. Anything else becomes INTERNAL. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
  get status(): number {
    return STATUS[this.code];
  }
}

export const notFound = (what: string): AppError => new AppError("NOT_FOUND", `${what} not found.`);
