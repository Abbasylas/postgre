"use client";
import type { AnalysisResult } from "@mrs/core/features/analysis/pipeline";
import type { MigrationVersion } from "@mrs/core/features/projects/types";

export function ReportTab({ migrationId, result, versions, currentVersionId }: { migrationId: string; result: AnalysisResult | null; versions: MigrationVersion[]; currentVersionId: string }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="card" aria-labelledby="exp">
        <h2 id="exp" className="h3" style={{ fontSize: 17 }}>Export</h2>
        <p className="muted" style={{ marginTop: 4 }}>Reports state that they come from static analysis. The HTML report is print-styled: open it and use the browser’s Print → Save as PDF.</p>
        <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
          {(["html", "sql", "json"] as const).map((f) => <a key={f} className="sbtn" href={`/api/migrations/${migrationId}/report?format=${f}`} target={f === "html" ? "_blank" : undefined} rel="noreferrer" aria-disabled={!result}>{f === "html" ? "Open printable HTML" : `Download .${f}`}</a>)}
        </div>
        {!result && <p className="hint" style={{ marginTop: 8 }}>Analyse the migration first.</p>}
      </section>
      {result && (
        <>
          <section className="card" aria-labelledby="val"><h2 id="val" className="h3" style={{ fontSize: 17 }}>Validation</h2>
            <div className="scroll-x" style={{ marginTop: 8 }}><table className="t"><thead><tr><th>Kind</th><th>Check</th><th>Status</th></tr></thead><tbody>
              {result.validations.map((v) => <tr key={v.id}><td>{v.kind}</td><td>{v.title}{v.details && <div className="faint" style={{ fontSize: 12 }}>{v.details}</div>}</td><td><span className={`pill ${v.status === "failed" ? "fail" : v.status === "skipped" ? "unknown" : ""}`}>{v.status}</span></td></tr>)}
            </tbody></table></div></section>
          <section className="card" aria-labelledby="lim"><h2 id="lim" className="h3" style={{ fontSize: 17 }}>Limitations</h2><ul style={{ paddingLeft: 18, marginTop: 8 }}>{result.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul>
            <p className="hint" style={{ marginTop: 8 }}>Engine {result.engineVersion} · ruleset {result.rulesetVersion} · PostgreSQL {result.pgVersion}</p></section>
        </>
      )}
      <section className="card" aria-labelledby="ver"><h2 id="ver" className="h3" style={{ fontSize: 17 }}>Versions</h2>
        <p className="muted" style={{ marginTop: 4 }}>Versions are immutable. Editing the SQL appends a new one.</p>
        <div className="scroll-x" style={{ marginTop: 8 }}><table className="t"><thead><tr><th>Version</th><th>Saved</th><th>SQL size</th></tr></thead><tbody>
          {versions.map((v) => <tr key={v.id}><td className="mono">v{v.version}{v.id === currentVersionId && <span className="pill" style={{ marginLeft: 8 }}>current</span>}</td><td className="faint mono" style={{ fontSize: 12 }}>{v.createdAt.slice(0, 16).replace("T", " ")} UTC</td><td className="mono">{v.sql.length.toLocaleString()} chars</td></tr>)}
        </tbody></table></div></section>
    </div>
  );
}
