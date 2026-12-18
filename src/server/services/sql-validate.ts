import "server-only";
import { parseSql } from "@/lib/sql/parse";
import { HANDLERS } from "@/features/analysis/handlers/registry";
import { limits } from "./common";

/** Stateless parse + classify for editor feedback. Parses only: it never executes and stores nothing. */
export async function validateSql(sql: string) {
  const out = await parseSql(sql, limits());
  if (!out.ok) return { valid: false as const, error: out.error, statements: [] };
  return {
    valid: true as const,
    error: null,
    statements: out.statements.map((s) => ({ index: s.index, kind: s.kind, startLine: s.startLine, endLine: s.endLine, modelled: s.kind in HANDLERS })),
  };
}
