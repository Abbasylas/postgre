import { getConfig } from "../config";
import { connectPostgres } from "../repositories/postgres";
import { RehearsalRefused, runRehearsal } from "./executor";
import { RehearsalQueue } from "./queue";

/**
 * Rehearsal worker process: `pnpm --filter @mrs/api worker`. It is the only process that executes user SQL, and it
 * refuses to start unless every safety condition holds. It is never started by the API, by tests or by `build`.
 */
function hostPort(url: string): string {
  const u = new URL(url);
  return `${u.hostname}:${u.port || "5432"}`;
}

export function assertWorkerAllowed(): { databaseUrl: string; sandboxUrl: string } {
  const c = getConfig();
  if (c.APP_MODE !== "postgres") throw new Error("The rehearsal worker requires APP_MODE=postgres.");
  if (!c.ENABLE_DATABASE_REHEARSALS) throw new Error("The rehearsal worker requires ENABLE_DATABASE_REHEARSALS=true.");
  if (!c.DATABASE_URL) throw new Error("The rehearsal worker requires DATABASE_URL (the application database, for the queue).");
  if (!c.REHEARSAL_DATABASE_URL) throw new Error("The rehearsal worker requires REHEARSAL_DATABASE_URL (a separate sandbox cluster).");
  if (hostPort(c.DATABASE_URL) === hostPort(c.REHEARSAL_DATABASE_URL)) {
    throw new Error("REHEARSAL_DATABASE_URL points at the same server as DATABASE_URL. User SQL must run on a separate sandbox cluster.");
  }
  return { databaseUrl: c.DATABASE_URL, sandboxUrl: c.REHEARSAL_DATABASE_URL };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runWorker(opts: { pollMs?: number; once?: boolean; signal?: { stopped: boolean } } = {}): Promise<number> {
  const { databaseUrl, sandboxUrl } = assertWorkerAllowed();
  const c = getConfig();
  const handle = await connectPostgres(databaseUrl);
  const queue = new RehearsalQueue(handle.db);
  let processed = 0;
  try {
    await queue.recoverStale(15 * 60_000);
    while (!opts.signal?.stopped) {
      const job = await queue.claimNext();
      if (!job) {
        if (opts.once) break;
        await sleep(opts.pollMs ?? 1000);
        continue;
      }
      processed++;
      try {
        const out = await runRehearsal({
          sandboxUrl,
          baselineSql: job.baselineSql,
          migrationSql: job.migrationSql,
          predicted: job.predicted,
          limits: { statementTimeoutMs: c.REHEARSAL_STATEMENT_TIMEOUT_MS, lockTimeoutMs: c.REHEARSAL_LOCK_TIMEOUT_MS, maxBytes: c.MAX_SQL_BYTES, maxStatements: c.MAX_STATEMENTS },
          shouldCancel: () => queue.cancelRequested(job.id),
        });
        await queue.finish(job.id, { status: out.status, durationMs: out.durationMs, error: null, result: out.result }, job.migrationId);
      } catch (e) {
        if (e instanceof RehearsalRefused) {
          await queue.finish(job.id, { status: "failed", durationMs: null, error: { code: e.code, message: e.violations.length ? `${e.message} ${e.violations.map((v) => `Statement ${v.statement + 1} (line ${v.line}): ${v.message}`).join(" ")}` : e.message }, result: null }, job.migrationId);
        } else {
          // Infrastructure failure: never include driver text, which can carry hostnames or credentials.
          await queue.finish(job.id, { status: "error", durationMs: null, error: { code: "REHEARSAL_INFRA", message: "The sandbox cluster could not be used for this rehearsal." }, result: null }, job.migrationId);
        }
      }
      if (opts.once) break;
    }
  } finally {
    await handle.close();
  }
  return processed;
}
