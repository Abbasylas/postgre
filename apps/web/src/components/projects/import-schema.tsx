"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import type { ExampleSchema } from "@/lib/dto";
import { useAction } from "@/components/shared/use-action";

type Mode = "example" | "paste" | "upload";

export function ImportSchema({ projectId, examples }: { projectId: string; examples: ExampleSchema[] }) {
  const [mode, setMode] = useState<Mode>("example");
  const [sql, setSql] = useState("");
  const [exampleId, setExampleId] = useState(examples[0]?.id ?? "");
  const [fileName, setFileName] = useState("");
  const { run, pending, error } = useAction();

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name);
    setSql(await f.text());
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = mode === "example" ? { source: "example", exampleId } : { source: mode, sql, ...(mode === "upload" ? { filename: fileName } : {}) };
    await run(() => api(`/api/projects/${projectId}/schemas`, { method: "POST", body }));
  }
  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 14 }} aria-label="Import a baseline schema">
      <div role="tablist" aria-label="Import source" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {(["example", "paste", "upload"] as Mode[]).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} className="tab" onClick={() => setMode(m)}>{m === "example" ? "Example" : m === "paste" ? "Paste SQL" : "Upload .sql"}</button>)}
      </div>
      {mode === "example" && (
        <div className="field"><label htmlFor="ex">Example schema</label>
          <select id="ex" className="select" value={exampleId} onChange={(e) => setExampleId(e.target.value)}>{examples.map((x) => <option key={x.id} value={x.id}>{x.name} — {x.description}</option>)}</select></div>
      )}
      {mode === "paste" && <div className="field"><label htmlFor="sql">CREATE TABLE … statements</label><textarea id="sql" className="textarea" value={sql} onChange={(e) => setSql(e.target.value)} spellCheck={false} required placeholder="CREATE TABLE users (id bigserial PRIMARY KEY, …);" /></div>}
      {mode === "upload" && <div className="field"><label htmlFor="file">SQL file (.sql, UTF-8)</label><input id="file" className="input" type="file" accept=".sql,text/plain" onChange={onFile} required />{fileName && <span className="hint">{fileName} · {sql.length.toLocaleString()} characters</span>}</div>}
      <p className="hint">The SQL is parsed and modelled. It is never executed.</p>
      {error && <p className="err" role="alert">{error.message}{error.code === "PARSE_ERROR" ? "" : ""}</p>}
      <div><button className="pbtn noarrow" type="submit" disabled={pending || (mode !== "example" && !sql.trim())}>{pending ? "Importing…" : "Import schema"}</button></div>
    </form>
  );
}
