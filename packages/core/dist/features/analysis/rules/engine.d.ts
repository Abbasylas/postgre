import type { StatementResult } from "../effects";
import type { Finding, RuleConfig, RuleContext, Severity } from "./types";
export interface RuleInfo {
    id: string;
    category: string;
    title: string;
    description: string;
    defaultSeverity: Severity;
}
export declare const RULE_CATALOG: RuleInfo[];
/** Runs every enabled rule. Config can disable a rule or override its severity; findings are sorted worst first. */
export declare function runRules(ctx: RuleContext, config?: RuleConfig): Finding[];
/** Tracks explicit transactions and lock_timeout settings across the script. */
export declare function scriptTracker(statements: StatementResult[]): Pick<RuleContext, "inTransaction" | "lockTimeoutSetBefore">;
