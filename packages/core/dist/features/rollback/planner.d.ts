import type { Effect } from "../analysis/effects";
export type StepKind = "reversible" | "reversible_with_data_loss" | "partial" | "irreversible" | "manual";
export interface RollbackStep {
    /** Position in the recommended rollback order (1 = first). */
    order: number;
    /** Migration statement this step undoes (0-based). */
    forStatement: number;
    kind: StepKind;
    description: string;
    /** SQL to run. For `irreversible` steps this restores structure only, never data. */
    sql?: string;
    warning?: string;
    /** True when the step needs a backup, snapshot or other recovery source outside this tool. */
    requiresBackup?: boolean;
}
export interface RollbackPlan {
    /** full: every change can be undone; partial: some steps are lossy or manual; none: nothing can restore the original state. */
    feasibility: "full" | "partial" | "none";
    steps: RollbackStep[];
    /** Operations that destroyed information; undoing them needs a backup. */
    irreversible: {
        statement: number;
        description: string;
    }[];
    manualSteps: string[];
    warnings: string[];
    requiresBackup: boolean;
    /** Rollback SQL in the recommended order (comments mark manual and irreversible steps). */
    sql: string;
}
/** Builds an ordered rollback plan: effects are undone in reverse order of the migration. */
export declare function planRollback(effects: Effect[], opts?: {
    dependencyOrderNote?: boolean;
}): RollbackPlan;
