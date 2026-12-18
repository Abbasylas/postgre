import type { Actor } from "../actor";
import { flags, getConfig } from "../config";
import { AppError } from "../http/errors";
import { Inject, Injectable } from "@nestjs/common";
import { RepositoryProvider } from "../repositories/repository.provider";
import { must } from "../common/utils";
import { parseSql } from "@mrs/core/lib/sql/parse";
import { checkRehearsalPolicy } from "@mrs/core/features/rehearsal/sql-policy";
import { limits } from "../common/utils";

@Injectable()
export class RehearsalsService {
  constructor(@Inject(RepositoryProvider) private readonly repositories: RepositoryProvider) {}

  /**
   * Queues a rehearsal. This process NEVER executes the SQL: it only parses it, applies the static policy so a refused
   * script fails fast with the reasons, and enqueues a job for the separate rehearsal worker.
   */
  async requestRehearsal(actor: Actor, migrationId: string) {
    const r = await this.repositories.get();
    const m = must(await r.migrations.get(actor, migrationId), "Migration");
    const f = flags();
    if (!f.rehearsalsEnabled) {
      throw new AppError(
        "REHEARSAL_UNAVAILABLE",
        f.mode === "demo"
          ? "Database rehearsals are not available in demo mode. Only static analysis and static simulation are shown; no SQL is ever executed here."
          : "Database rehearsals are disabled. They need ENABLE_DATABASE_REHEARSALS=true and a separate sandbox cluster (REHEARSAL_DATABASE_URL).",
        { mode: f.mode, enabled: false },
      );
    }
    const version = must(await r.migrations.getVersion(actor, m.currentVersionId), "Migration version");
    const parsed = await parseSql(version.sql, limits());
    if (!parsed.ok) throw new AppError("BAD_REQUEST", `The migration cannot be rehearsed because it does not parse: ${parsed.error.message}`);
    const policy = checkRehearsalPolicy(parsed.statements);
    if (!policy.allowed) throw new AppError("REHEARSAL_REFUSED", "This migration contains statements that are not permitted in a rehearsal.", { violations: policy.violations });
    const cap = getConfig().REHEARSAL_MAX_ACTIVE_PER_USER;
    if ((await r.rehearsals.countActive(actor)) >= cap) {
      throw new AppError("QUOTA_EXCEEDED", `You already have ${cap} rehearsal${cap === 1 ? "" : "s"} queued or running. Wait for one to finish or cancel it.`, { limit: cap });
    }
    const run = must(await r.rehearsals.enqueue(actor, version.id), "Migration version");
    await r.migrations.setStatus(actor, migrationId, "awaiting_rehearsal");
    await r.activity.record(actor, m.projectId, { type: "rehearsal.requested", subjectType: "rehearsal", subjectId: run.id, message: `Requested a database rehearsal of “${m.name}”` });
    return run;
  }

  async listRehearsals(actor: Actor, migrationId: string) {
    const r = await this.repositories.get();
    return must(await r.rehearsals.listForMigration(actor, migrationId), "Migration");
  }

  async getRehearsal(actor: Actor, id: string) {
    const r = await this.repositories.get();
    return must(await r.rehearsals.get(actor, id), "Rehearsal");
  }

  async cancelRehearsal(actor: Actor, id: string) {
    const r = await this.repositories.get();
    return must(await r.rehearsals.requestCancel(actor, id), "Rehearsal");
  }
}
