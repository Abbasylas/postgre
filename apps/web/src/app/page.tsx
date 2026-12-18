import Link from "next/link";
import { Logo } from "@/components/shared/icons";
import { PrimaryLink } from "@/components/shared/ui";
import type { DashboardDto, MeDto } from "@/lib/dto";
import { loadApi } from "@/lib/server-api";

export const dynamic = "force-dynamic";

const TILES: { t: string; d: string; db?: boolean }[] = [
  { t: "Static analysis", d: "Every statement is parsed with the PostgreSQL grammar and modelled — never executed." },
  { t: "Lock and rewrite rules", d: "Documented lock modes and table rewrites, with conditional findings marked as such." },
  { t: "Schema diff and map", d: "Stable object ids tell a rename from a drop and add. Changes drawn on the schema map." },
  { t: "Rollout simulation", d: "Which application versions break at which stage — expected behaviour from the model." },
  { t: "Rollback plan", d: "What can be reversed by SQL, what needs a backup, and what cannot be reversed." },
  { t: "Database rehearsal", d: "Real durations and lock waits from a sandbox cluster.", db: true },
];

export default async function Home() {
  const me = await loadApi<MeDto>("/me", { soft: true });
  const signedOut = me.ok && me.data.authEnabled && !me.data.user;
  const dash = signedOut ? null : await loadApi<DashboardDto>("/dashboard", { soft: true });
  return (
    <div data-density="studio">
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "20px clamp(16px,4vw,48px)" }}>
        <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", fontWeight: 700 }}><Logo /> Rehearsal Studio</Link>
        <nav aria-label="Main" style={{ display: "flex", gap: 12 }}>{signedOut ? <Link className="pbtn noarrow" href="/login">Sign in</Link> : <><Link className="sbtn" href="/projects">Projects</Link><Link className="pbtn noarrow" href="/dashboard">Open studio</Link></>}</nav>
      </header>
      <main id="main" style={{ maxWidth: 1120, margin: "0 auto", padding: "40px clamp(16px,4vw,48px) 80px", display: "grid", gap: 56 }}>
        <section style={{ display: "grid", gap: 20, maxWidth: 760 }}>
          <p className="eyebrow">PostgreSQL migrations</p>
          <h1 className="h1">Rehearse the migration before production does.</h1>
          <p className="muted" style={{ fontSize: 18 }}>Paste a migration and a baseline schema. See the locks it would take, what it would break, which release of your app fails at which rollout stage, and how to back out.</p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>{signedOut ? <PrimaryLink href="/login">Sign in to start</PrimaryLink> : <><PrimaryLink href="/projects">{me.ok && me.data.authEnabled ? "Open your projects" : "Start with the demo project"}</PrimaryLink><Link className="sbtn" href="/dashboard">Dashboard</Link></>}</div>
          {dash?.ok && <p className="faint" style={{ fontSize: 14 }}>Right now: {dash.data.totals.projects} projects · {dash.data.totals.migrations} migrations analysed by the real engine.</p>}
        </section>
        <section aria-labelledby="how"><h2 id="how" className="h2">How it works</h2>
          <ol style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(220px,100%),1fr))", gap: 16, listStyle: "none", padding: 0, marginTop: 16 }}>
            {["Import the baseline schema", "Write or paste the migration", "Analyse, diff, simulate the rollout", "Export the report"].map((s, i) => <li key={s} className="card"><span className="mono faint">0{i + 1}</span><p style={{ fontWeight: 600, marginTop: 6 }}>{s}</p></li>)}
          </ol></section>
        <section className="dk" aria-labelledby="cap">
          <h2 id="cap" className="h2">What you get</h2>
          <ul style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(260px,100%),1fr))", gap: 16, listStyle: "none", padding: 0, marginTop: 20 }}>
            {TILES.map((x) => <li key={x.t} style={{ border: "1px solid var(--dk-line)", borderRadius: 20, padding: 20 }}><strong>{x.t}</strong>{x.db && <span className="pill unknown" style={{ marginLeft: 8 }}>requires PostgreSQL</span>}<p className="faint" style={{ marginTop: 6 }}>{x.d}</p></li>)}
          </ul>
        </section>
      </main>
      <footer style={{ borderTop: "1px solid var(--line)", padding: "20px clamp(16px,4vw,48px)" }}><p className="faint" style={{ fontSize: 13 }}>Demo mode: static analysis and schema simulation. No SQL is executed.</p></footer>
    </div>
  );
}
