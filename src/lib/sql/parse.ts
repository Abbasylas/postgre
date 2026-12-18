import "server-only";
import { loadModule, parse } from "libpg-query";
import type { Ast } from "./ast";
import { nodeKind } from "./ast";

export interface ParseLimits {
  maxBytes: number;
  maxStatements: number;
}

export const DEFAULT_LIMITS: ParseLimits = { maxBytes: 512 * 1024, maxStatements: 2000 };

export interface ParsedStatement {
  index: number;
  /** AST wrapper node, e.g. `{ AlterTableStmt: {...} }`. */
  node: Ast;
  /** Node kind such as `AlterTableStmt`. */
  kind: string;
  /** Trimmed source text of this statement (without the terminating semicolon). */
  text: string;
  startLine: number;
  endLine: number;
}

export interface ParseError {
  code: "EMPTY" | "TOO_LARGE" | "TOO_MANY_STATEMENTS" | "INVALID_CONTENT" | "SYNTAX";
  message: string;
  line?: number;
  column?: number;
}

export type ParseOutcome = { ok: true; statements: ParsedStatement[] } | { ok: false; error: ParseError };

let ready: Promise<void> | undefined;
function ensureLoaded(): Promise<void> {
  ready ??= loadModule();
  return ready;
}

/** Converts a 0-based UTF-8 byte offset (what libpg-query reports for statement locations) into a line/column in the text. */
function positionFromByteOffset(bytes: Buffer, byteOffset: number): { line: number; column: number } {
  const prefix = bytes.subarray(0, Math.max(0, Math.min(byteOffset, bytes.length))).toString("utf8");
  const lines = prefix.split("\n");
  return { line: lines.length, column: (lines[lines.length - 1]?.length ?? 0) + 1 };
}

/** Converts a 0-based character (code point) index into a 1-based line/column. libpg-query reports error cursors in characters, but statement locations in bytes. */
function positionFromCharOffset(text: string, charOffset: number): { line: number; column: number } {
  const prefix = Array.from(text).slice(0, Math.max(0, charOffset)).join("");
  const lines = prefix.split("\n");
  return { line: lines.length, column: Array.from(lines[lines.length - 1] ?? "").length + 1 };
}

/**
 * Parses SQL text with the real PostgreSQL grammar. The text is only parsed, never executed.
 * Limits are checked before the parser sees the input.
 */
export async function parseSql(text: string, limits: ParseLimits = DEFAULT_LIMITS): Promise<ParseOutcome> {
  const bytes = Buffer.from(text, "utf8");
  if (bytes.length > limits.maxBytes) {
    return { ok: false, error: { code: "TOO_LARGE", message: `SQL is ${bytes.length} bytes; the limit is ${limits.maxBytes}.` } };
  }
  if (text.includes("\u0000")) {
    return { ok: false, error: { code: "INVALID_CONTENT", message: "SQL contains NUL bytes, which PostgreSQL does not accept." } };
  }
  if (text.trim() === "") {
    return { ok: false, error: { code: "EMPTY", message: "SQL is empty." } };
  }
  await ensureLoaded();
  try {
    const result = await parse(text);
    const stmts = result.stmts ?? [];
    if (stmts.length === 0) {
      return { ok: false, error: { code: "EMPTY", message: "SQL contains only comments or whitespace." } };
    }
    if (stmts.length > limits.maxStatements) {
      return { ok: false, error: { code: "TOO_MANY_STATEMENTS", message: `SQL has ${stmts.length} statements; the limit is ${limits.maxStatements}.` } };
    }
    const statements = stmts.map((s, index): ParsedStatement => {
      const start = s.stmt_location ?? 0;
      const len = s.stmt_len ?? 0;
      const slice = bytes.subarray(start, len > 0 ? start + len : bytes.length).toString("utf8");
      const leading = slice.length - slice.trimStart().length;
      const startByte = start + Buffer.byteLength(slice.slice(0, leading));
      const trimmed = slice.trim().replace(/;+\s*$/, "");
      const startPos = positionFromByteOffset(bytes, startByte);
      return { index, node: s.stmt, kind: nodeKind(s.stmt), text: trimmed, startLine: startPos.line, endLine: startPos.line + trimmed.split("\n").length - 1 };
    });
    return { ok: true, statements };
  } catch (e) {
    const details = (e as { sqlDetails?: { message?: string; cursorPosition?: number } }).sqlDetails;
    const message = details?.message ?? (e instanceof Error ? e.message : "Syntax error");
    const pos = typeof details?.cursorPosition === "number" ? positionFromCharOffset(text, details.cursorPosition) : undefined;
    return { ok: false, error: { code: "SYNTAX", message, line: pos?.line, column: pos?.column } };
  }
}
