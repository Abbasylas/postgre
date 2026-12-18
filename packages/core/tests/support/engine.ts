import { analyzeMigration, type AnalysisResult } from "../../src/features/analysis/pipeline";
import { getExampleMigration } from "../../src/features/fixtures/migrations";
import { getExampleSchema } from "../../src/features/fixtures/schemas";
import { importSchema } from "../../src/features/schema/import";
import { parseSql } from "../../src/lib/sql/parse";
import type { SchemaModel } from "../../src/features/schema/model";

export async function baselineOf(schemaId: string): Promise<SchemaModel> {
  const s = getExampleSchema(schemaId);
  if (!s) throw new Error(`unknown schema ${schemaId}`);
  const r = await importSchema(s.sql, s.pgVersion);
  if (!r.ok) throw new Error(r.error.message);
  if (r.warnings.length) throw new Error(`fixture schema has warnings: ${JSON.stringify(r.warnings)}`);
  return r.model;
}

export async function analyzeSql(baseline: SchemaModel, sql: string, pgVersion = 16): Promise<AnalysisResult> {
  const p = await parseSql(sql);
  if (!p.ok) throw new Error(p.error.message);
  return analyzeMigration({ baseline, statements: p.statements, pgVersion });
}

export async function analyzeExample(id: string): Promise<AnalysisResult> {
  const m = getExampleMigration(id);
  if (!m) throw new Error(`unknown example ${id}`);
  return analyzeSql(await baselineOf(m.schemaId), m.sql);
}

export const ruleIds = (r: AnalysisResult): string[] => [...new Set(r.findings.map((f) => f.ruleId))].sort();
