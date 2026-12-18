import Link from "next/link";
import type { Metadata } from "next";
import { BandPill, ErrorNotice, EmptyState, Evidence } from "@/components/shared/ui";
import { loadApi } from "@/lib/server-api";
import type { DashboardDto } from "@/lib/dto";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

const BANDS = [
  { key: "low", label: "Low", fill: "#c4c4ca" },
  { key: "moderate", label: "Moderate", fill: "#8a8a92" },
  { key: "high", label: "High", fill: "var(--fail-bd)" },
  { key: "critical", label: "Critical", fill: "var(--fail)" },
] as const;

export default async function DashboardPage() {
  const r = await loadApi<DashboardDto>("/dashboard");
  if (!r.ok) return <ErrorNotice title="The dashboard could not be loaded" message={r.message} code={r.code} />;
  const d = r.data;
  const analysed = BANDS.reduce((n, b) => n + d.riskDistribution[b.key], 0);
  return (
    <div style={{ display: "grid", gap: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 16, flexWrap: "wrap" }}>
        <div><p className="eyebrow">Overview</p><h1 className="h2">Dashboard</h1></div>
        <Evidence kind="static_analysis" />
      </header>

      <section aria-label="Totals" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(200px,100%),1fr))", gap: 16 }}>
        {[
          ["Projects", d.totals.projects],
          ["Migrations", d.totals.migrations],
          ["Analyses run", d.totals.analyses],
          ["Need attention", d.needsAttention.length],
        ].map(([label, n]) => (
          <div key={String(label)} className="card"><p className="eyebrow">{label}</p><p className="mono" style={{ fontSize: 44, fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1.1, marginTop: 8 }}>{n}</p></div>
        ))}
      </section>

      <section className="dk" aria-labelledby="dist">
        <p className="eyebrow">Heuristic risk bands</p>
        <h2 id="dist" className="h3" style={{ marginTop: 6 }}>Risk distribution across {analysed} analysed migration{analysed === 1 ? "" : "s"}</h2>
        <div role="img" aria-label={BANDS.map((b) => `${b.label}: ${d.riskDistribution[b.key]}`).join(", ")} style={{ display: "flex", height: 28, borderRadius: 999, overflow: "hidden", marginTop: 20, background: "var(--dk-line)" }}>
          {BANDS.map((b) => d.riskDistribution[b.key] > 0 && <div key={b.key} style={{ flex: d.riskDistribution[b.key], background: b.fill }} />)}
        </div>
        <ul style={{ display: "flex", gap: 24, flexWrap: "wrap", marginTop: 16, listStyle: "none", padding: 0 }}>
          {BANDS.map((b) => <li key={b.key} style={{ display: "flex", gap: 8, alignItems: "center" }}><span style={{ width: 12, height: 12, borderRadius: 4, background: b.fill, display: "inline-block" }} /><span>{b.label}</span><span className="mono">{d.riskDistribution[b.key]}</span></li>)}
        </ul>
        <p className="faint" style={{ marginTop: 14, fontSize: 13 }}>Heuristic — not a guarantee of safety. Scores summarise static findings; they are not predictions.</p>
      </section>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(340px,100%),1fr))", gap: 24 }}>
        <section className="card" aria-labelledby="att">
          <h2 id="att" className="h3">Needs attention</h2>
          {d.needsAttention.length === 0 ? <p className="muted" style={{ marginTop: 12 }}>No analysed migration is in the high or critical band.</p> : (
            <div className="scroll-x" style={{ marginTop: 12 }}><table className="t"><thead><tr><th>Migration</th><th>Project</th><th>Risk</th></tr></thead><tbody>
              {d.needsAttention.map((m) => <tr key={m.id}><td><Link href={`/migrations/${m.id}`}><strong>{m.name}</strong></Link></td><td className="muted">{m.projectName}</td><td><BandPill band={m.band} score={m.score} /></td></tr>)}
            </tbody></table></div>
          )}
        </section>
        <section className="card" aria-labelledby="act">
          <h2 id="act" className="h3">Recent activity</h2>
          {d.recentActivity.length === 0 ? <p className="muted" style={{ marginTop: 12 }}>Nothing yet.</p> : (
            <ul style={{ listStyle: "none", padding: 0, marginTop: 12, display: "grid", gap: 10 }}>
              {d.recentActivity.map((e) => <li key={e.id} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span>{e.message}</span><time className="faint mono" style={{ fontSize: 12, whiteSpace: "nowrap" }} dateTime={e.createdAt}>{new Date(e.createdAt).toISOString().slice(11, 16)} UTC</time></li>)}
            </ul>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="recent">
        <h2 id="recent" className="h3">Recent migrations</h2>
        {d.recentMigrations.length === 0 ? <div style={{ marginTop: 12 }}><EmptyState title="No migrations yet">Create a project, import its schema, then add a migration to analyse.</EmptyState></div> : (
          <div className="scroll-x"><div className="scroll-x" style={{ marginTop: 12 }}><table className="t"><thead><tr><th>Migration</th><th>Project</th><th>Status</th><th>Findings</th><th>Rollback</th><th>Risk</th></tr></thead><tbody>
            {d.recentMigrations.map((m) => (
              <tr key={m.id}><td><Link href={`/migrations/${m.id}`}><strong>{m.name}</strong></Link></td><td className="muted">{m.projectName}</td><td><span className="pill">{m.status.replace("_", " ")}</span></td><td className="mono">{m.findings}</td><td className="muted">{m.rollback ?? "—"}</td><td><BandPill band={m.band} score={m.score} /></td></tr>
            ))}
          </tbody></table></div></div>
        )}
      </section>

      {d.history.length > 1 && (
        <section className="card" aria-labelledby="hist">
          <h2 id="hist" className="h3">Analysis history</h2>
          <p className="muted">Risk score of each recent analysis, oldest to newest.</p>
          <div role="img" aria-label="Bar chart of recent risk scores" style={{ display: "flex", alignItems: "end", gap: 6, height: 96, marginTop: 16 }}>
            {d.history.map((h, i) => <div key={i} title={`${h.score ?? "failed"} at ${h.at}`} style={{ flex: 1, height: `${Math.max(4, h.score ?? 4)}%`, background: (h.score ?? 0) >= 50 ? "var(--fail)" : "var(--bar)", borderRadius: 4 }} />)}
          </div>
        </section>
      )}
    </div>
  );
}
