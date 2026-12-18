/**
 * What a database rehearsal records. Everything here is OBSERVED by the rehearsal worker on a sandbox
 * PostgreSQL server; nothing is estimated. Durations are measured on an empty schema (the rehearsal has
 * no production data), so they say "this statement runs", not "this is how long it takes in production".
 */
export interface ObservedLock {
  relation: string | null;
  mode: string;
  granted: boolean;
}

export interface RehearsalStatementResult {
  index: number;
  line: number;
  status: "ok" | "error" | "skipped";
  /** Wall-clock time of the statement on the sandbox, measured. */
  durationMs: number;
  sqlstate?: string;
  message?: string;
  /** Relation locks FIRST taken by this statement (new relation+mode pairs in pg_locks for the rehearsal session), observed. */
  locks: ObservedLock[];
}

export interface ObservedSchema {
  tables: Record<string, { columns: { name: string; type: string; nullable: boolean }[] }>;
}

export interface SchemaComparison {
  matches: boolean;
  differences: string[];
}

export interface RehearsalResult {
  evidence: "database_rehearsal";
  serverVersion: string;
  /** Always present: why timings and sizes must not be extrapolated. */
  dataNote: string;
  baselineApplied: boolean;
  statements: RehearsalStatementResult[];
  /** The real catalog after the migration, compared with the static simulation's prediction. */
  observedSchema: ObservedSchema | null;
  comparison: SchemaComparison | null;
  /** The migration ran inside a transaction that was always rolled back, in a database that was dropped afterwards. */
  rolledBack: true;
}

export const REHEARSAL_DATA_NOTE =
  "Measured on an empty, disposable database built from the baseline DDL. It shows whether each statement runs and which locks it takes, not how long it would take on production data.";
