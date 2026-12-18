import type { Effect } from "./effects";

export type LockMode = "ACCESS EXCLUSIVE" | "SHARE ROW EXCLUSIVE" | "SHARE" | "SHARE UPDATE EXCLUSIVE" | "EXCLUSIVE" | "ROW EXCLUSIVE" | "NONE";

const RANK: Record<LockMode, number> = { NONE: 0, "ROW EXCLUSIVE": 1, "SHARE UPDATE EXCLUSIVE": 2, SHARE: 3, "SHARE ROW EXCLUSIVE": 4, EXCLUSIVE: 5, "ACCESS EXCLUSIVE": 6 };

export interface LockInfo {
  mode: LockMode;
  /** Lock mode the statement requests on the main table, per the PostgreSQL documentation (not an observation). */
  note: string;
  /** True if the lock blocks concurrent reads (ACCESS EXCLUSIVE only). */
  blocksReads: boolean;
  /** True if the lock blocks concurrent writes (SHARE and stronger). */
  blocksWrites: boolean;
}

const info = (mode: LockMode, note: string): LockInfo => ({ mode, note, blocksReads: mode === "ACCESS EXCLUSIVE", blocksWrites: RANK[mode] >= RANK.SHARE });

/** Documented lock mode for an effect. Durations depend on table size and are never estimated here. */
export function lockFor(e: Effect): LockInfo {
  switch (e.kind) {
    case "table.drop":
    case "table.truncate":
    case "table.rename":
      return info("ACCESS EXCLUSIVE", "Blocks all reads and writes on the table until the transaction ends.");
    case "column.add":
      return info("ACCESS EXCLUSIVE", "Brief on PostgreSQL 11+ for a constant default; a volatile default rewrites the table while holding the lock.");
    case "column.drop":
    case "column.rename":
    case "column.default":
      return info("ACCESS EXCLUSIVE", "Catalog-only change, but it must wait for every running query on the table.");
    case "column.type":
      return info("ACCESS EXCLUSIVE", "May rewrite the table and its indexes while holding the lock.");
    case "column.notnull":
      return e.value && !e.hadValidNotNullCheck ? info("ACCESS EXCLUSIVE", "Scans the whole table to verify no NULLs while holding the lock.") : info("ACCESS EXCLUSIVE", "Brief catalog change.");
    case "constraint.add":
      if (e.constraint.kind === "f") return info("SHARE ROW EXCLUSIVE", e.constraint.notValid ? "Brief on both tables; existing rows are not checked until VALIDATE." : "Scans the table to validate existing rows; also locks the referenced table.");
      return info("ACCESS EXCLUSIVE", e.constraint.kind === "c" && e.constraint.notValid ? "Brief; existing rows are not checked until VALIDATE." : "Scans the table (or builds a unique index) while holding the lock.");
    case "constraint.drop":
    case "constraint.rename":
      return info("ACCESS EXCLUSIVE", "Catalog-only change, but it must wait for every running query on the table.");
    case "constraint.validate":
      return info("SHARE UPDATE EXCLUSIVE", "Scans the table without blocking normal reads and writes.");
    case "index.create":
      return e.concurrently ? info("SHARE UPDATE EXCLUSIVE", "Does not block writes, but takes longer and cannot run in a transaction block.") : info("SHARE", "Blocks writes (not reads) for the duration of the build.");
    case "index.drop":
      return e.concurrently ? info("SHARE UPDATE EXCLUSIVE", "Does not block normal traffic; cannot run in a transaction block.") : info("ACCESS EXCLUSIVE", "Blocks all access to the table briefly.");
    case "index.rename":
      return info("SHARE UPDATE EXCLUSIVE", "Brief catalog change.");
    case "dml":
      return info("ROW EXCLUSIVE", "Normal write lock; large UPDATE/DELETE statements hold row locks until commit.");
    default:
      return info("NONE", "No table lock of note.");
  }
}

export const lockRank = (m: LockMode): number => RANK[m];

export function strongest(locks: LockInfo[]): LockInfo | undefined {
  return locks.reduce<LockInfo | undefined>((a, b) => (!a || RANK[b.mode] > RANK[a.mode] ? b : a), undefined);
}
