import type { ParsedStatement } from "@/lib/sql/parse";
import type { SchemaModel } from "@/features/schema/model";
import { allIds } from "@/features/schema/model";
import { planRollback, type RollbackPlan } from "@/features/rollback/planner";
import { applyStatements } from "./apply";
import { analyzeDependencies, buildGraph, type DependencyAnalysis } from "./dependencies";
import { diffModels, type DiffResult } from "./diff";
import type { Effect, StatementResult } from "./effects";
import { lockFor, type LockInfo } from "./lock";
import { runRules, scriptTracker } from "./rules/engine";
import type { Finding, RuleConfig } from "./rules/types";
import { RULESET_VERSION, scoreFindings, type RiskScore } from "./score";
import { validateStatic, type ValidationResult } from "./validate-static";

export const ENGINE_VERSION = "1.0.0";

export interface StatementAnalysis extends StatementResult {
  /** Documented lock mode of the strongest effect (a rule of PostgreSQL, not a measurement). */
  lock?: LockInfo;
}

export interface AnalysisResult {
  engineVersion: string;
  rulesetVersion: string;
  evidence: "static_analysis";
  pgVersion: number;
  statements: StatementAnalysis[];
  proposedSchema: SchemaModel;
  diff: DiffResult;
  dependencies: DependencyAnalysis;
  findings: Finding[];
  score: RiskScore;
  rollback: RollbackPlan;
  validations: ValidationResult[];
  /** What this analysis cannot tell you. Always shown with the result and in exports. */
  limitations: string[];
}

export interface AnalyzeInput {
  baseline: SchemaModel;
  statements: ParsedStatement[];
  pgVersion: number;
  ruleConfig?: RuleConfig;
}

export function analyzeMigration({ baseline, statements, pgVersion, ruleConfig = {} }: AnalyzeInput): AnalysisResult {
  const { model: proposed, results } = applyStatements(baseline, statements, pgVersion);
  const effects: Effect[] = results.flatMap((r) => r.effects);
  const diff = diffModels(baseline, proposed);
  const dependencies = analyzeDependencies(baseline, results);
  const tracker = scriptTracker(results);
  const findings = runRules({ baseline, proposed, statements: results, effects, graph: buildGraph(baseline), pgVersion, baselineIds: allIds(baseline), ...tracker }, ruleConfig);
  const score = scoreFindings(findings);
  const rollback = planRollback(effects);
  const validations = validateStatic(baseline, proposed, results, diff);
  const analyzed: StatementAnalysis[] = results.map((r) => {
    const locks = r.effects.map(lockFor).filter((l) => l.mode !== "NONE");
    const top = locks.sort((a, b) => ["NONE", "ROW EXCLUSIVE", "SHARE UPDATE EXCLUSIVE", "SHARE", "SHARE ROW EXCLUSIVE", "EXCLUSIVE", "ACCESS EXCLUSIVE"].indexOf(b.mode) - ["NONE", "ROW EXCLUSIVE", "SHARE UPDATE EXCLUSIVE", "SHARE", "SHARE ROW EXCLUSIVE", "EXCLUSIVE", "ACCESS EXCLUSIVE"].indexOf(a.mode))[0];
    return { ...r, lock: top };
  });
  return { engineVersion: ENGINE_VERSION, rulesetVersion: RULESET_VERSION, evidence: "static_analysis", pgVersion, statements: analyzed, proposedSchema: proposed, diff, dependencies, findings, score, rollback, validations, limitations: buildLimitations(results) };
}

function buildLimitations(results: StatementResult[]): string[] {
  const out = [
    "Static analysis only: no SQL was executed and no PostgreSQL server was contacted.",
    "The proposed schema is a simulation computed by this tool's schema model, not the result of running the migration.",
    "Row counts, table sizes, data contents, lock durations and query performance are unknown; findings that depend on them are marked conditional.",
    "The risk score is a heuristic ranking, not a guarantee that a migration is safe or unsafe.",
    "Ownership, privileges, extensions, triggers, functions, partitioning and inheritance are not modelled.",
  ];
  const unsupported = results.filter((r) => r.status === "unsupported");
  if (unsupported.length) out.push(`${unsupported.length} statement(s) are not modelled and their effects are unknown: ${unsupported.map((r) => `#${r.index + 1} ${r.kind}`).join(", ")}.`);
  const errors = results.filter((r) => r.status === "error");
  if (errors.length) out.push(`${errors.length} statement(s) would be rejected by PostgreSQL; the proposed schema was computed without them.`);
  return out;
}
