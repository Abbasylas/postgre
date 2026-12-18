"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import type { AppVersionRow } from "@/lib/dto";
import { useAction } from "@/components/shared/use-action";

/** One query per line as `name | SQL`. Queries are parsed for compatibility checks and never executed. */
function parseQueries(text: string): { name: string; sql: string }[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => {
    const bar = l.indexOf("|");
    return bar > 0 ? { name: l.slice(0, bar).trim(), sql: l.slice(bar + 1).trim() } : { name: `query ${i + 1}`, sql: l };
  });
}

export function AppVersionsPanel({ projectId, versions }: { projectId: string; versions: AppVersionRow[] }) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const { run, pending, error } = useAction();
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run(() => api(`/api/projects/${projectId}/app-versions`, { method: "POST", body: { name, queries: parseQueries(text) } }));
    if (ok) { setName(""); setText(""); }
  }
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {versions.length === 0 ? <p className="muted">No application versions yet. Add the queries each release runs to simulate how it behaves during a staged rollout.</p> : (
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
          {versions.map((v) => (
            <li key={v.id} className="sunken" style={{ padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><strong>{v.name}</strong><button className="sbtn danger" type="button" onClick={() => run(() => api(`/api/app-versions/${v.id}`, { method: "DELETE" }))} aria-label={`Delete ${v.name}`}>Delete</button></div>
              <ul className="mono" style={{ fontSize: 12, marginTop: 8, display: "grid", gap: 4, listStyle: "none", padding: 0 }}>{v.queries.map((q) => <li key={q.name}><span className="faint">{q.name}:</span> {q.sql}</li>)}</ul>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} style={{ display: "grid", gap: 10 }} aria-label="Add an application version">
        <div className="field"><label htmlFor="av-name">Version name</label><input id="av-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder="v2 (current release)" /></div>
        <div className="field"><label htmlFor="av-q">Queries <span className="faint">(one per line: name | SQL)</span></label><textarea id="av-q" className="textarea" style={{ minHeight: 96 }} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder={"list articles | SELECT id, title FROM articles"} /></div>
        {error && <p className="err" role="alert">{error.message}</p>}
        <div><button className="sbtn" type="submit" disabled={pending || !name.trim()}>{pending ? "Adding…" : "Add version"}</button></div>
      </form>
    </div>
  );
}
