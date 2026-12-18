import "server-only";
import { createHash } from "node:crypto";
import { getConfig } from "../config";
import { AppError, notFound } from "../http/errors";
import { DEFAULT_LIMITS, type ParseLimits } from "@/lib/sql/parse";

export const limits = (): ParseLimits => ({ ...DEFAULT_LIMITS, maxBytes: getConfig().MAX_SQL_BYTES, maxStatements: getConfig().MAX_STATEMENTS });

export const checksum = (sql: string): string => createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");

export function must<T>(v: T | null | undefined, what: string): T {
  if (v === null || v === undefined) throw notFound(what);
  return v;
}

export function assertSqlSize(sql: string): void {
  const max = getConfig().MAX_SQL_BYTES;
  if (Buffer.byteLength(sql, "utf8") > max) throw new AppError("PAYLOAD_TOO_LARGE", `SQL is larger than ${max} bytes.`);
}
