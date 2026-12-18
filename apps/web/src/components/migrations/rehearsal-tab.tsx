"use client";
import { useCallback, useEffect, useState } from "react";
import type { AnalysisResult } from "@mrs/core/features/analysis/pipeline";
import type { RehearsalRun } from "@mrs/core/features/projects/types";
import { ApiError, api } from "@/lib/api";
import { useAction } from "@/components/shared/use-action";

const ACTIVE = new Set(["queued", "running"]);
const MODE_LABEL: Record<string, string> = { AccessExclusiveLock: "ACCESS EXCLUSIVE", ExclusiveLock: "EXCLUSIVE", ShareRowExclusiveLock: "SHARE ROW EXCLUSIVE", ShareLock: "SHARE", ShareUpdateExclusiveLock: "SHARE UPDATE EXCLUSIVE", RowExclusiveLock: "ROW EXCLUSIVE", RowShareLock: "ROW SHARE", AccessShareLock: "ACCESS SHARE" };

interface Violation { statement: number; line: number; message: string }

export function RehearsalTab({ migrationId, result, mode, rehearsalsEnabled }: { migrationId: string; result: AnalysisResult | null; mode: string; rehearsalsEnabled: boolean }) {
  const { error, setError } = useAction();
  const [runs, setRuns] = useState<RehearsalRun[]>([]);
  const [violations, setViolations] = useState<Violation[]>([]);
  const db = result?.validations.filter((v) => v.kind === "database") ?? [];

  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let live = true;
    api<RehearsalRun[]>(`/api/migrations/${migrationId}/rehearsals`)
      .then((r) => live && setRuns(r.data))
      .catch(() => undefined); // the list is optional: the request button reports its own errors
    return () => {
      live = false;
    };
  }, [migrationId, tick]);

  const polling = runs.some((r) => ACTIVE.has(r.status));
  useEffect(() => {
    if (!polling) return;
    const t = setInterval(reload, 1500);
    return () => clearInterval(t);
  }, [polling, reload]);

  async function request() {
    setViolations([]);
    try {
      await api(`/api/migrations/${migrationId}/rehearse`, { method: "POST" });
      setError(null);
      reload();
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ message: e.message, code: e.code });
        const d = e.details as { violations?: Violation[] } | undefined;
        if (d?.violations) setViolations(d.violations);
      }
    }
  }

  const latest = runs[0];
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="card" aria-labelledby="reh">
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><h2 id="reh" className="h3" style={{ fontSize: 17 }}>Database rehearsal</h2><span className="pill unknown">Requires a PostgreSQL rehearsal</span></div>
        <p className="muted" style={{ marginTop: 8 }}>
          A rehearsal runs this migration inside a transaction on a disposable database on a separate sandbox cluster, records what actually happened (errors, SQLSTATE, locks taken), always rolls back and drops the database. {rehearsalsEnabled ? "Rehearsals are enabled for this deployment." : mode === "demo" ? "Demo mode never executes SQL, so rehearsals are unavailable. The other tabs are static analysis and static simulation." : "Rehearsals are disabled for this deployment (ENABLE_DATABASE_REHEARSALS and a sandbox cluster are required)."}
        </p>
        <p className="hint" style={{ marginTop: 8 }}>Timings come from an empty database: they show that a statement runs, not how long it would take on production data.</p>
        <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="sbtn" disabled={polling} onClick={request}>{polling ? "Rehearsal running…" : "Request rehearsal"}</button>
          {latest && ACTIVE.has(latest.status) && <button type="button" className="sbtn danger" onClick={async () => { await api(`/api/rehearsals/${latest.id}/cancel`, { method: "POST" }); reload(); }}>Cancel</button>}
        </div>
        {error && <p className="err" role="alert" style={{ marginTop: 10 }}><span className="mono">{error.code}</span> — {error.message}</p>}
        {violations.length > 0 && <ul style={{ marginTop: 8, paddingLeft: 18 }}>{violations.map((v, i) => <li key={i}>Statement {v.statement + 1} (line {v.line}): {v.message}</li>)}</ul>}
      </section>

      {runs.map((r, i) => <RunCard key={r.id} r={r} open={i === 0} />)}

      <section className="card" aria-labelledby="dbc">
        <h2 id="dbc" className="h3" style={{ fontSize: 17 }}>Checks that need data</h2>
        <p className="muted" style={{ marginTop: 4 }}>{latest?.status === "passed" || latest?.status === "failed" ? "The rehearsal answers “does it execute”. These checks need representative rows, which a rehearsal on an empty schema does not have." : "These need a PostgreSQL rehearsal."}</p>
        <div className="scroll-x" style={{ marginTop: 8 }}><table className="t"><thead><tr><th>Check</th><th>Status</th></tr></thead><tbody>
          {db.map((v) => {
            const executes = v.id.includes("execut") && (latest?.status === "passed" || latest?.status === "failed");
            return <tr key={v.id}><td>{v.title}</td><td>{executes ? <span className={`pill ${latest!.status === "failed" ? "fail" : ""}`}>{latest!.status === "passed" ? "passed (rehearsal)" : "failed (rehearsal)"}</span> : <span className="pill unknown">{v.status}</span>}</td></tr>;
          })}
          {db.length === 0 && <tr><td colSpan={2} className="muted">Analyse the migration to list them.</td></tr>}
        </tbody></table></div>
      </section>
    </div>
  );
}

function RunCard({ r, open }: { r: RehearsalRun; open: boolean }) {
  const res = r.result;
  return (
    <section className="card" aria-label={`Rehearsal ${r.status}`}>
      <details open={open}>
        <summary style={{ cursor: "pointer", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <strong>{new Date(r.createdAt).toISOString().slice(0, 16).replace("T", " ")} UTC</strong>
          <span className={`pill ${r.status === "failed" || r.status === "error" ? "fail" : ""}`}>{r.status}</span>
          {r.durationMs !== null && <span className="faint mono">{r.durationMs} ms total (measured)</span>}
        </summary>
        {r.error && <p className="err" style={{ marginTop: 10 }}><span className="mono">{r.error.code}</span> — {r.error.message}</p>}
        {res && (
          <div style={{ display: "grid", gap: 14, marginTop: 12 }}>
            <p className="faint" style={{ fontSize: 13 }}>PostgreSQL {res.serverVersion}. {res.dataNote} The transaction was rolled back and the database dropped.</p>
            <div className="scroll-x"><table className="t" aria-label="Rehearsal statements"><thead><tr><th>#</th><th>Line</th><th>Result</th><th>Measured</th><th>Locks first taken</th></tr></thead><tbody>
              {res.statements.map((s) => (
                <tr key={s.index}>
                  <td className="mono">{s.index + 1}</td><td className="mono">{s.line}</td>
                  <td>{s.status === "ok" ? <span className="pill">ok</span> : s.status === "skipped" ? <span className="pill unknown">skipped</span> : <><span className="pill fail">error</span> <span className="mono">{s.sqlstate}</span><div className="faint" style={{ fontSize: 12 }}>{s.message}</div></>}</td>
                  <td className="mono">{s.status === "skipped" ? "—" : `${s.durationMs} ms`}</td>
                  <td className="mono" style={{ fontSize: 12 }}>{s.locks.length ? s.locks.map((l, k) => <div key={k}>{MODE_LABEL[l.mode] ?? l.mode} on {l.relation}</div>) : "—"}</td>
                </tr>
              ))}
            </tbody></table></div>
            {res.comparison && (
              <div className="sunken" style={{ padding: 12 }}>
                <strong>Static prediction vs real catalog:</strong> {res.comparison.matches ? "they agree (tables, columns, nullability)." : "they differ."}
                {res.comparison.differences.length > 0 && <ul style={{ paddingLeft: 18, marginTop: 6 }}>{res.comparison.differences.map((d, i) => <li key={i}>{d}</li>)}</ul>}
              </div>
            )}
          </div>
        )}
      </details>
    </section>
  );
}
