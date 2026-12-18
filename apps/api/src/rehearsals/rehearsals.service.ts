import type { Actor } from "../actor";
import { flags } from "../config";
import { AppError } from "../http/errors";
import { Inject, Injectable } from "@nestjs/common";
import { RepositoryProvider } from "../repositories/repository.provider";
import { must } from "../common/utils";

@Injectable()
export class RehearsalsService {
  constructor(@Inject(RepositoryProvider) private readonly repositories: RepositoryProvider) {}

  async requestRehearsal(actor: Actor, migrationId: string): Promise<never> {
    const r = await this.repositories.get();
    must(await r.migrations.get(actor, migrationId), "Migration");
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
    // The queue and worker are prepared but not wired up in this build (see PLAN.md phase 6).
    throw new AppError("REHEARSAL_UNAVAILABLE", "The rehearsal worker is not available in this build.", { mode: f.mode, enabled: true });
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
