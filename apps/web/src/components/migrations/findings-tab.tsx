"use client";
import { useMemo, useState } from "react";
import type { Finding, Severity } from "@mrs/core/features/analysis/rules/types";
import type { AnalysisResult } from "@mrs/core/features/analysis/pipeline";
import { Conditional, SeverityBadge, Unknown, accentFor, Evidence } from "@/components/shared/ui";

const ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];

export function FindingsTab({ result }: { result: AnalysisResult }) {
  const [filter, setFilter] = useState<Severity | "all">("all");
  const [open, setOpen] = useState<string | null>(null);
  const s = result.score;
  const counts = useMemo(() => Object.fromEntries(ORDER.map((k) => [k, result.findings.filter((f) => f.severity === k).length])) as Record<Severity, number>, [result.findings]);
  const list = useMemo(() => [...result.findings].filter((f) => filter === "all" || f.severity === filter).sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || (a.statementIndex ?? 0) - (b.statementIndex ?? 0)), [result.findings, filter]);
  const total = s.contributions.reduce((n, c) => n + c.points, 0) || 1;
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="dk" aria-labelledby="risk-h">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}><p className="eyebrow" id="risk-h">Risk score</p><Evidence kind="heuristic" /></div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 16, marginTop: 6 }}>
          <span className="mono" data-testid="risk-score" style={{ fontSize: 84, fontWeight: 600, letterSpacing: "-0.05em", lineHeight: 1 }}>{s.score}</span>
          <span style={{ fontSize: 24, fontWeight: 700, textTransform: "capitalize" }}>{s.band}</span>
        </div>
        <div role="img" aria-label="Contribution of each finding to the score" style={{ display: "flex", height: 10, borderRadius: 999, overflow: "hidden", background: "var(--dk-line)", marginTop: 16 }}>
          {s.contributions.filter((c) => c.points > 0).map((c) => <div key={c.findingId} title={`${c.ruleId} (${c.severity}) +${c.points}`} style={{ flex: c.points / total, background: c.severity === "low" || c.severity === "info" ? "#6b6b74" : "var(--fail)", borderRight: "1px solid var(--dk)" }} />)}
        </div>
        <p className="faint" style={{ marginTop: 12, fontSize: 13 }}>Heuristic — not a guarantee of safety. {s.floorApplied ? `Floor applied for ${s.floorApplied} findings. ` : ""}{s.capped ? "Capped at 100. " : ""}Formula {s.formulaVersion}.</p>
      </section>

      <div role="group" aria-label="Filter by severity" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="tab" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All <span className="mono">{result.findings.length}</span></button>
        {ORDER.filter((k) => counts[k] > 0).map((k) => <button key={k} type="button" className="tab" aria-pressed={filter === k} onClick={() => setFilter(k)} style={{ textTransform: "capitalize" }}>{k} <span className="mono">{counts[k]}</span></button>)}
      </div>

      {list.length === 0 ? <div className="card-flat"><p><strong>No findings.</strong> That is not a guarantee of safety: see the limitations in the Report tab.</p></div> : (
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
          {list.map((f) => <FindingRow key={f.id} f={f} open={open === f.id} toggle={() => setOpen(open === f.id ? null : f.id)} />)}
        </ul>
      )}
    </div>
  );
}

function FindingRow({ f, open, toggle }: { f: Finding; open: boolean; toggle: () => void }) {
  return (
    <li className={`card-flat ${accentFor(f.severity)}`} style={{ padding: 14 }}>
      <button type="button" onClick={toggle} aria-expanded={open} style={{ all: "unset", cursor: "pointer", display: "grid", gap: 6, width: "100%" }}>
        <span style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <SeverityBadge severity={f.severity} />
          <strong>{f.title}</strong>
          {f.conditional && <Conditional />}
          {f.indeterminate && <Unknown />}
          <code className="faint" style={{ fontSize: 12 }}>{f.ruleId}</code>
          {f.statementIndex !== null && <span className="pill">stmt #{f.statementIndex + 1}</span>}
        </span>
        <span className="muted" style={{ fontSize: 14 }}>{f.explanation}</span>
      </button>
      {open && (
        <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
          {f.conditionText && <p className="hint"><b>Depends on:</b> {f.conditionText}</p>}
          <p><b>Consequences.</b> {f.consequences}</p>
          <p><b>Recommendation.</b> {f.recommendation}</p>
          {f.requiresDatabaseInfo && <p className="hint">Judging the real impact needs facts this tool does not have (row counts, data, table size). Requires a PostgreSQL rehearsal.</p>}
          {f.sqlExcerpt && <pre className="code" aria-label="Offending statement">{f.sqlExcerpt}</pre>}
          {f.saferSql && <div><p className="eyebrow" style={{ marginBottom: 6 }}>Safer alternative</p><pre className="code">{f.saferSql}</pre></div>}
        </div>
      )}
    </li>
  );
}
