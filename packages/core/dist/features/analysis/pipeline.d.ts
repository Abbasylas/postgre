import type { ParsedStatement } from "../../lib/sql/parse";
import type { SchemaModel } from "../schema/model";
import { type RollbackPlan } from "../rollback/planner";
import { type DependencyAnalysis } from "./dependencies";
import { type DiffResult } from "./diff";
import type { StatementResult } from "./effects";
import { type LockInfo } from "./lock";
import type { Finding, RuleConfig } from "./rules/types";
import { type RiskScore } from "./score";
import { type ValidationResult } from "./validate-static";
export declare const ENGINE_VERSION = "1.0.0";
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
export declare function analyzeMigration({ baseline, statements, pgVersion, ruleConfig }: AnalyzeInput): AnalysisResult;
