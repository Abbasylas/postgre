"use client";
import type { AnalysisResult } from "@mrs/core/features/analysis/pipeline";

export function RollbackTab({ result }: { result: AnalysisResult }) {
  const r = result.rollback;
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="card">
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <h2 className="h3" style={{ fontSize: 17 }}>Rollback feasibility</h2>
          <span className={`pill ${r.feasibility === "none" ? "fail" : r.feasibility === "partial" ? "soft" : ""}`}>{r.feasibility}</span>
          <span className="pill dashed">Static analysis</span>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>{r.feasibility === "full" ? "Every change can be undone structurally." : r.feasibility === "partial" ? "Some steps lose data or need manual work." : "Nothing can restore the original state without a backup."}</p>
        {r.requiresBackup && <p role="alert" className="card-flat" style={{ marginTop: 12, borderColor: "var(--fail-bd)", background: "var(--fail-soft)", color: "var(--fail-text)" }}><strong>Take a backup first.</strong> Re-creating dropped structures does not restore the data that was in them. Recovery needs a backup, snapshot or <abbr title="Point-in-time recovery: restoring a base backup and replaying WAL up to a chosen moment.">PITR</abbr>.</p>}
        {r.warnings.map((w, i) => <p key={i} className="hint" style={{ marginTop: 8 }}>⚠ {w}</p>)}
      </section>
      {r.steps.length > 0 && (
        <section className="card" aria-labelledby="steps">
          <h2 id="steps" className="h3" style={{ fontSize: 17 }}>Steps, in recommended order</h2>
          <ol style={{ listStyle: "none", padding: 0, marginTop: 10, display: "grid", gap: 10 }}>
            {r.steps.map((s) => (
              <li key={s.order} className={`sunken ${s.kind === "irreversible" ? "accent-high" : ""}`} style={{ padding: 14 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><span className="mono faint">{s.order}.</span><strong>{s.description}</strong><span className={`pill ${s.kind === "irreversible" ? "fail" : s.kind === "reversible" ? "" : "soft"}`}>{s.kind.replace(/_/g, " ")}</span><span className="pill">undoes stmt #{s.forStatement + 1}</span></div>
                {s.warning && <p className="hint" style={{ marginTop: 6 }}>{s.warning}</p>}
                {s.sql && <pre className="code" style={{ marginTop: 8 }}>{s.sql}</pre>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {r.manualSteps.length > 0 && <section className="card"><h2 className="h3" style={{ fontSize: 17 }}>Manual steps</h2><ul style={{ paddingLeft: 18, marginTop: 8 }}>{r.manualSteps.map((m, i) => <li key={i}>{m}</li>)}</ul></section>}
    </div>
  );
}
