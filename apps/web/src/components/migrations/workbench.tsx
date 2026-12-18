"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { BandPill, ErrorNotice } from "@/components/shared/ui";
import { useAction } from "@/components/shared/use-action";
import { DepsTab } from "./deps-tab";
import { DiffTab } from "./diff-tab";
import { FindingsTab } from "./findings-tab";
import { MapTab } from "./map-tab";
import { RehearsalTab } from "./rehearsal-tab";
import { ReportTab } from "./report-tab";
import { RollbackTab } from "./rollback-tab";
import { RolloutTab } from "./rollout-tab";
import type { TabId, WorkbenchData } from "./types";

const SqlEditor = dynamic(() => import("./sql-editor"), { ssr: false, loading: () => <div className="skeleton" style={{ height: 420 }} /> });

const TABS: { id: TabId; label: string }[] = [
  { id: "sql", label: "SQL" }, { id: "findings", label: "Findings" }, { id: "diff", label: "Diff" }, { id: "map", label: "Schema map" },
  { id: "deps", label: "Dependencies" }, { id: "rollout", label: "Rollout" }, { id: "rollback", label: "Rollback" }, { id: "rehearsal", label: "Rehearsal" }, { id: "report", label: "Report" },
];

export function Workbench({ data }: { data: WorkbenchData }) {
  const m = data.migration;
  const saved = m.currentVersion?.sql ?? "";
  const [tab, setTab] = useState<TabId>("sql");
  const [sql, setSql] = useState(saved);
  const [name, setName] = useState(m.name);
  const { run, pending, error, router } = useAction();
  const dirty = sql !== saved || name !== m.name;
  const result = data.run?.result ?? null;
  const needsResult = (node: React.ReactNode) => (result ? node : <div className="card-flat"><p><strong>No analysis for this version yet.</strong> Use “Analyse” — the SQL is parsed and simulated, never executed.</p></div>);

  async function analyse() {
    await run(async () => {
      if (dirty) await api(`/api/migrations/${m.id}`, { method: "PATCH", body: { name, sql } });
      await api(`/api/migrations/${m.id}/analyze`, { method: "POST", body: {} });
    });
  }
  async function save() {
    await run(() => api(`/api/migrations/${m.id}`, { method: "PATCH", body: { name, sql } }));
  }
  const steps: { label: string; state: "done" | "todo" | "na" }[] = [
    { label: "SQL saved", state: dirty ? "todo" : "done" },
    { label: "Static analysis", state: data.run?.status === "succeeded" && !data.stale && !dirty ? "done" : "todo" },
    { label: "Rollout simulation", state: data.run?.compat ? "done" : "todo" },
    { label: "Database rehearsal", state: "na" },
  ];

  return (
    <div className="wb">
      <style>{`
        .wb{display:grid;grid-template-columns:220px 1fr;gap:0;min-height:100vh}
        .wb-rail{border-right:1px solid var(--line);padding:16px;background:var(--surface);position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:16px}
        .wb-main{padding:0 clamp(12px,2vw,28px) 48px;min-width:0}
        .wb-head{position:sticky;top:0;z-index:5;background:var(--bg);padding:14px 0;border-bottom:1px solid var(--line);display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
        .wb-tabs{display:flex;gap:6px;overflow-x:auto;padding:12px 0}
        @media (max-width:900px){.wb{grid-template-columns:1fr}.wb-rail{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line)}}
      `}</style>
      <aside className="wb-rail" aria-label="Status">
        <Link href={`/projects/${m.projectId}`} className="faint" style={{ fontSize: 13 }}>← {data.projectName}</Link>
        <ol style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
          {steps.map((s) => (
            <li key={s.label} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: s.state === "na" ? "var(--ink3)" : undefined }}>
              <span className="mono" aria-hidden>{s.state === "done" ? "✓" : s.state === "na" ? "⊘" : "○"}</span>
              <span>{s.label}<span className="sr-only"> — {s.state === "done" ? "complete" : s.state === "na" ? "unavailable" : "not done"}</span></span>
            </li>
          ))}
        </ol>
        <p className="faint" style={{ fontSize: 12, marginTop: "auto" }}>{data.mode === "demo" ? "Demo mode: nothing is executed." : "PostgreSQL mode."} PostgreSQL {data.pgVersion} · {data.environment}</p>
      </aside>
      <div className="wb-main">
        <header className="wb-head">
          <div style={{ minWidth: 0 }}>
            <label className="sr-only" htmlFor="mig-name">Migration name</label>
            <input id="mig-name" className="input" value={name} onChange={(e) => setName(e.target.value)} style={{ fontWeight: 600, fontSize: 16, minWidth: 220 }} maxLength={120} />
            <p className="faint" style={{ fontSize: 12, marginTop: 4 }}>v{m.currentVersion?.version ?? 1} · {m.status}{data.stale ? " · analysis is out of date" : ""}</p>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            {result && <BandPill band={result.score.band} score={result.score.score} />}
            <button type="button" className="sbtn" disabled={pending || !dirty} onClick={save}>Save{dirty ? " *" : ""}</button>
            <button type="button" className="pbtn noarrow" disabled={pending} onClick={analyse}>{pending ? "Working…" : "Analyse"}</button>
          </div>
        </header>
        {error && <div style={{ marginTop: 12 }}><ErrorNotice title="That did not work" message={error.message} code={error.code} /></div>}
        {data.stale && !dirty && <p className="hint" role="status" style={{ marginTop: 10 }}>The analysis shown is for an earlier version or baseline. Re-run it to refresh.</p>}
        <div className="wb-tabs" role="tablist" aria-label="Workbench">
          {TABS.map((t) => <button key={t.id} id={`tab-${t.id}`} role="tab" aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} className="tab" onClick={() => setTab(t.id)}>{t.label}</button>)}
        </div>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === "sql" && (
            <div style={{ display: "grid", gap: 12 }}>
              <SqlEditor value={sql} onChange={setSql} />
              <p className="faint" style={{ fontSize: 13 }}>Parsed only. Statements the engine cannot model are flagged <em>indeterminate</em> — never assumed safe.{data.run?.status === "failed" && data.run.error ? <> Last analysis failed: <span className="err">{data.run.error.message}{data.run.error.line ? ` (line ${data.run.error.line})` : ""}</span></> : null}</p>
            </div>
          )}
          {tab === "findings" && needsResult(result && <FindingsTab result={result} />)}
          {tab === "diff" && needsResult(result && <DiffTab result={result} baseline={data.baseline?.model ?? null} />)}
          {tab === "map" && needsResult(result && <MapTab result={result} baseline={data.baseline?.model ?? null} />)}
          {tab === "deps" && needsResult(result && <DepsTab result={result} />)}
          {tab === "rollout" && <RolloutTab migrationId={m.id} compat={data.run?.compat ?? null} rollout={data.rollout} appVersions={data.appVersions} statementCount={result?.statements.length ?? 0} onSaved={async () => router.refresh()} />}
          {tab === "rollback" && needsResult(result && <RollbackTab result={result} />)}
          {tab === "rehearsal" && <RehearsalTab migrationId={m.id} result={result} mode={data.mode} rehearsalsEnabled={data.rehearsalsEnabled} />}
          {tab === "report" && <ReportTab migrationId={m.id} result={result} versions={data.versions} currentVersionId={m.currentVersionId} />}
        </div>
      </div>
    </div>
  );
}
