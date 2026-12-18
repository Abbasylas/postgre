"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import type { ExampleMigration } from "@/lib/dto";
import { useAction } from "@/components/shared/use-action";

export function NewMigration({ projectId, examples, disabledReason }: { projectId: string; examples: ExampleMigration[]; disabledReason?: string }) {
  const [name, setName] = useState("");
  const [sql, setSql] = useState("");
  const { run, pending, error, router } = useAction();
  function pick(id: string) {
    const ex = examples.find((e) => e.id === id);
    if (ex) { setName(ex.name); setSql(ex.sql); }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await run(() => api<{ id: string }>(`/api/projects/${projectId}/migrations`, { method: "POST", body: { name, sql } }), { refresh: false });
    if (res) router.push(`/migrations/${res.data.id}`);
  }
  if (disabledReason) return <p className="muted">{disabledReason}</p>;
  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 14 }} aria-label="Create a migration">
      {examples.length > 0 && <div className="field"><label htmlFor="mex">Start from an example <span className="faint">(optional)</span></label>
        <select id="mex" className="select" defaultValue="" onChange={(e) => pick(e.target.value)}><option value="">Blank</option>{examples.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>}
      <div className="field"><label htmlFor="mn">Name</label><input id="mn" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} /></div>
      <div className="field"><label htmlFor="ms">Migration SQL</label><textarea id="ms" className="textarea" value={sql} onChange={(e) => setSql(e.target.value)} required spellCheck={false} placeholder="ALTER TABLE users ADD COLUMN …;" /></div>
      {error && <p className="err" role="alert">{error.message}</p>}
      <div><button className="pbtn noarrow" type="submit" disabled={pending || !name.trim() || !sql.trim()}>{pending ? "Creating…" : "Create migration"}</button></div>
    </form>
  );
}
