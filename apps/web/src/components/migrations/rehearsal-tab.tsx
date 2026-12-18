"use client";
import { useState } from "react";
import type { AnalysisResult } from "@mrs/core/features/analysis/pipeline";
import { api } from "@/lib/api";
import { useAction } from "@/components/shared/use-action";

export function RehearsalTab({ migrationId, result, mode, rehearsalsEnabled }: { migrationId: string; result: AnalysisResult | null; mode: string; rehearsalsEnabled: boolean }) {
  const { run, pending, error } = useAction();
  const [note, setNote] = useState<string | null>(null);
  const db = result?.validations.filter((v) => v.kind === "database") ?? [];
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="card" aria-labelledby="reh">
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><h2 id="reh" className="h3" style={{ fontSize: 17 }}>Database rehearsal</h2><span className="pill unknown">Requires a PostgreSQL rehearsal</span></div>
        <p className="muted" style={{ marginTop: 8 }}>
          A rehearsal would run this migration against a disposable database on a separate sandbox cluster and record what actually happened: real durations, real lock waits, real errors. {rehearsalsEnabled ? "Rehearsals are enabled for this deployment." : mode === "demo" ? "Demo mode never executes SQL, so rehearsals are unavailable. The tabs you see are static analysis and static simulation." : "Rehearsals are disabled for this deployment (ENABLE_DATABASE_REHEARSALS and a sandbox cluster are required)."}
        </p>
        <p className="hint" style={{ marginTop: 8 }}>No timings, row counts or lock durations are shown anywhere in this tool unless a rehearsal measured them.</p>
        <div style={{ marginTop: 14 }}><button type="button" className="sbtn" disabled={pending} onClick={async () => { setNote(null); const r = await run(() => api(`/api/migrations/${migrationId}/rehearse`, { method: "POST" }), { refresh: false }); if (r) setNote("Rehearsal requested."); }}>{pending ? "Requesting…" : "Request rehearsal"}</button></div>
        {error && <p className="err" role="alert" style={{ marginTop: 10 }}><span className="mono">{error.code}</span> — {error.message}</p>}
        {note && <p role="status" style={{ marginTop: 10 }}>{note}</p>}
      </section>
      <section className="card" aria-labelledby="dbc">
        <h2 id="dbc" className="h3" style={{ fontSize: 17 }}>Checks that need a database</h2>
        <div className="scroll-x" style={{ marginTop: 8 }}><table className="t"><thead><tr><th>Check</th><th>Status</th><th>Why</th></tr></thead><tbody>
          {db.map((v) => <tr key={v.id}><td>{v.title}</td><td><span className="pill unknown">{v.status}</span></td><td className="muted">{v.details ?? "Requires a PostgreSQL rehearsal."}</td></tr>)}
          {db.length === 0 && <tr><td colSpan={3} className="muted">Analyse the migration to list them.</td></tr>}
        </tbody></table></div>
      </section>
    </div>
  );
}
