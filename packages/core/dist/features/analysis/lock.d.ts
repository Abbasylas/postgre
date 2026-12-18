import type { Effect } from "./effects";
export type LockMode = "ACCESS EXCLUSIVE" | "SHARE ROW EXCLUSIVE" | "SHARE" | "SHARE UPDATE EXCLUSIVE" | "EXCLUSIVE" | "ROW EXCLUSIVE" | "NONE";
export interface LockInfo {
    mode: LockMode;
    /** Lock mode the statement requests on the main table, per the PostgreSQL documentation (not an observation). */
    note: string;
    /** True if the lock blocks concurrent reads (ACCESS EXCLUSIVE only). */
    blocksReads: boolean;
    /** True if the lock blocks concurrent writes (SHARE and stronger). */
    blocksWrites: boolean;
}
/** Documented lock mode for an effect. Durations depend on table size and are never estimated here. */
export declare function lockFor(e: Effect): LockInfo;
export declare const lockRank: (m: LockMode) => number;
export declare function strongest(locks: LockInfo[]): LockInfo | undefined;
