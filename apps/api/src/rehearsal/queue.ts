import { sql, type Kysely } from "kysely";
import type { RehearsalResult } from "@mrs/core/features/rehearsal/types";
import type { SchemaModel } from "@mrs/core/features/schema/model";
import type { Database } from "../repositories/postgres/schema";

/** A claimed rehearsal job with everything the worker needs. Worker-only: it is not exposed through the HTTP API. */
export interface RehearsalJob {
  id: string;
  migrationId: string;
  migrationSql: string;
  baselineSql: string;
  predicted: SchemaModel | null;
}

export interface FinishInput {
  status: "passed" | "failed" | "cancelled" | "error";
  durationMs: number | null;
  error: { code: string; message: string } | null;
  result: RehearsalResult | null;
}

export class RehearsalQueue {
  constructor(private readonly db: Kysely<Database>) {}

  /** Runs left `running` by a crashed worker are failed rather than left hanging forever. */
  async recoverStale(olderThanMs: number): Promise<number> {
    const cutoff = new Date(Date.now() - olderThanMs);
    const r = await this.db
      .updateTable("rehearsal_runs")
      .set({ status: "error", finished_at: new Date(), error: JSON.stringify({ code: "WORKER_LOST", message: "The rehearsal worker stopped before this run finished." }) })
      .where("status", "=", "running")
      .where("started_at", "<", cutoff)
      .executeTakeFirst();
    return Number(r.numUpdatedRows);
  }

  /** Atomically claims the oldest queued run (safe with several workers). */
  async claimNext(): Promise<RehearsalJob | null> {
    const claimed = await sql<{ id: string; migration_version_id: string }>`
      UPDATE rehearsal_runs SET status = 'running', started_at = now()
      WHERE id = (SELECT id FROM rehearsal_runs WHERE status = 'queued' ORDER BY created_at, seq FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING id, migration_version_id`.execute(this.db);
    const row = claimed.rows[0];
    if (!row) return null;
    const v = await this.db
      .selectFrom("migration_versions")
      .innerJoin("schema_snapshots", "schema_snapshots.id", "migration_versions.base_snapshot_id")
      .select(["migration_versions.sql as migration_sql", "migration_versions.migration_id", "schema_snapshots.raw_sql as baseline_sql"])
      .where("migration_versions.id", "=", row.migration_version_id)
      .executeTakeFirst();
    if (!v) {
      await this.finish(row.id, { status: "error", durationMs: null, error: { code: "JOB_INCOMPLETE", message: "The migration version or its baseline no longer exists." }, result: null });
      return null;
    }
    const run = await this.db
      .selectFrom("analysis_runs")
      .select("result")
      .where("migration_version_id", "=", row.migration_version_id)
      .where("status", "=", "succeeded")
      .orderBy("started_at", "desc")
      .orderBy("seq", "desc")
      .limit(1)
      .executeTakeFirst();
    const predicted = (run?.result as { proposedSchema?: SchemaModel } | null | undefined)?.proposedSchema ?? null;
    await this.db.updateTable("migrations").set({ status: "rehearsing", updated_at: new Date() }).where("id", "=", v.migration_id).execute();
    return { id: row.id, migrationId: v.migration_id, migrationSql: v.migration_sql, baselineSql: v.baseline_sql, predicted };
  }

  async cancelRequested(id: string): Promise<boolean> {
    const r = await this.db.selectFrom("rehearsal_runs").select("cancel_requested_at").where("id", "=", id).executeTakeFirst();
    return Boolean(r?.cancel_requested_at);
  }

  async finish(id: string, f: FinishInput, migrationId?: string): Promise<void> {
    await this.db
      .updateTable("rehearsal_runs")
      .set({ status: f.status, finished_at: new Date(), duration_ms: f.durationMs, error: f.error ? JSON.stringify(f.error) : null, result: f.result ? JSON.stringify(f.result) : null })
      .where("id", "=", id)
      .execute();
    if (migrationId) {
      const status = f.status === "passed" ? "rehearsal_passed" : f.status === "failed" ? "rehearsal_failed" : f.status === "cancelled" ? "cancelled" : "awaiting_rehearsal";
      await this.db.updateTable("migrations").set({ status, updated_at: new Date() }).where("id", "=", migrationId).execute();
    }
  }
}
