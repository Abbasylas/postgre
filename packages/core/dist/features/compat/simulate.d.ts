import { type ParsedStatement } from "../../lib/sql/parse";
import { type LockInfo } from "../analysis/lock";
import type { SchemaModel } from "../schema/model";
export interface AppVersion {
    id: string;
    name: string;
    note?: string;
    /** Named SQL statements the release runs. Parsed, never executed. */
    queries: {
        name: string;
        sql: string;
    }[];
}
export interface RolloutStage {
    label: string;
    /** Inclusive range of migration statement indexes that run in this stage, or null if only the deploy changes. */
    statements: [number, number] | null;
    /** Ids of app versions serving traffic during the stage. */
    active: string[];
}
export type CheckStatus = "pass" | "fail" | "unknown";
/**
 * Result of checking one query against the schema as it would stand at a stage. Everything here is
 * *expected* behaviour derived from the schema model, not an observation from a database.
 */
export interface QueryCheck {
    versionId: string;
    query: string;
    status: CheckStatus;
    /** SQLSTATE PostgreSQL would be expected to raise. */
    sqlstate?: string;
    condition?: string;
    message?: string;
    identifier?: string;
    sql: string;
}
export interface CrossCheck {
    writer: string;
    reader: string;
    status: CheckStatus;
    sqlstate?: string;
    message?: string;
    /** True when the result is a heuristic (a likely NULL read) rather than a certain failure. */
    heuristic?: boolean;
    identifier?: string;
}
export interface StageResult {
    index: number;
    label: string;
    statements: number[];
    active: string[];
    checks: QueryCheck[];
    cross: CrossCheck[];
    lock?: LockInfo & {
        statements: number[];
    };
    failed: number;
    total: number;
}
export interface TrackedColumn {
    key: string;
    /** Per stage: is the column present, and is it nullable. */
    stages: {
        present: boolean;
        nullable: boolean;
    }[];
}
export interface CompatResult {
    evidence: "static_simulation";
    stages: StageResult[];
    trackedColumns: TrackedColumn[];
    failed: number;
    total: number;
    firstFailingStage: number | null;
    /** Number of stages whose statements take an ACCESS EXCLUSIVE lock (a count of documented lock modes, not a duration). */
    exclusiveLockStages: number;
    unparsedQueries: {
        versionId: string;
        query: string;
        message: string;
    }[];
}
export declare function simulateRollout(baseline: SchemaModel, migrationStatements: ParsedStatement[], versions: AppVersion[], stages: RolloutStage[], pgVersion: number): Promise<CompatResult>;
