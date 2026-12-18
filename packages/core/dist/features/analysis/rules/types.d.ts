import type { SchemaModel } from "../../schema/model";
import type { DepGraph } from "../dependencies";
import type { Effect, StatementResult } from "../effects";
export type Severity = "info" | "low" | "medium" | "high" | "critical";
export type Category = "data_loss" | "data_integrity" | "performance" | "dependencies" | "general";
export interface Finding {
    id: string;
    ruleId: string;
    severity: Severity;
    category: Category;
    object: {
        kind: string;
        name: string;
    };
    statementIndex: number | null;
    sqlExcerpt: string;
    title: string;
    explanation: string;
    consequences: string;
    recommendation: string;
    /** Concrete safer SQL when one can be generated. */
    saferSql?: string;
    /** True when judging the impact needs facts the tool does not have (row counts, data contents, table size). */
    requiresDatabaseInfo: boolean;
    /** True when the finding only materialises under some data conditions. */
    conditional: boolean;
    conditionText?: string;
    /** True when the engine could not determine the effect (unsupported/opaque statement). */
    indeterminate?: boolean;
}
export interface RuleConfigEntry {
    enabled?: boolean;
    severity?: Severity;
}
export type RuleConfig = Record<string, RuleConfigEntry>;
export interface RuleContext {
    baseline: SchemaModel;
    proposed: SchemaModel;
    statements: StatementResult[];
    effects: Effect[];
    graph: DepGraph;
    pgVersion: number;
    /** Ids of every object present in the baseline: distinguishes existing objects from ones the script creates. */
    baselineIds: Set<string>;
    /** True while the statement runs inside an explicit BEGIN … COMMIT block. */
    inTransaction: (stmt: number) => boolean;
    /** True if `SET lock_timeout` (non-zero) ran before the statement. */
    lockTimeoutSetBefore: (stmt: number) => boolean;
}
export interface Rule {
    id: string;
    category: Category;
    title: string;
    defaultSeverity: Severity;
    /** One-line description for the rule catalogue / settings screen. */
    description: string;
    evaluate(ctx: RuleContext): Draft[];
}
/** What a rule returns; the engine fills in ids, rule metadata, excerpt and applies configuration. */
export interface Draft {
    stmt: number | null;
    severity?: Severity;
    object: {
        kind: string;
        name: string;
    };
    title: string;
    explanation: string;
    consequences: string;
    recommendation: string;
    saferSql?: string;
    requiresDatabaseInfo?: boolean;
    conditional?: boolean;
    conditionText?: string;
    indeterminate?: boolean;
}
export declare const SEVERITY_ORDER: Severity[];
export declare const severityRank: (s: Severity) => number;
