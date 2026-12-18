import { parseSql, type ParseLimits, DEFAULT_LIMITS } from "@/lib/sql/parse";
import { applyStatements } from "@/features/analysis/apply";
import { emptyModel, type SchemaModel } from "./model";

export interface ImportWarning {
  statement: number;
  line: number;
  kind: string;
  message: string;
  /** `unsupported` features are skipped but reported; `error` statements would be rejected by PostgreSQL. */
  severity: "unsupported" | "error";
}

export type ImportOutcome =
  | { ok: true; model: SchemaModel; warnings: ImportWarning[]; statementCount: number }
  | { ok: false; error: { code: string; message: string; line?: number; column?: number } };

/**
 * Builds a schema model from DDL by applying it to an empty model with the same engine used for
 * migrations (one interpreter for import and analysis). Nothing is executed.
 * Data statements and session settings in dumps are ignored without a warning; everything else the
 * engine cannot model is reported rather than skipped silently.
 */
export async function importSchema(sql: string, pgVersion: number, limits: ParseLimits = DEFAULT_LIMITS): Promise<ImportOutcome> {
  const parsed = await parseSql(sql, limits);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const { model, results } = applyStatements(emptyModel(), parsed.statements, pgVersion);
  const warnings: ImportWarning[] = results
    .filter((r) => r.status !== "applied")
    .map((r) => ({ statement: r.index, line: r.startLine, kind: r.kind, message: r.message ?? "", severity: r.status === "error" ? ("error" as const) : ("unsupported" as const) }));
  return { ok: true, model, warnings, statementCount: results.length };
}
