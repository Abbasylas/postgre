"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Modal } from "@/components/shared/modal";
import { useAction } from "@/components/shared/use-action";

export function ProjectActions({ id, name, archived }: { id: string; name: string; archived: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { run, pending, error, router } = useAction();
  async function del() {
    const ok = await run(() => api(`/api/projects/${id}?confirm=${encodeURIComponent(name)}`, { method: "DELETE" }), { refresh: false });
    if (ok) router.push("/projects");
  }
  return (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
      <button className="sbtn" type="button" disabled={pending} onClick={() => run(() => api(`/api/projects/${id}`, { method: "PATCH", body: { archived: !archived } }))}>{archived ? "Restore" : "Archive"}</button>
      <button className="sbtn danger" type="button" onClick={() => setOpen(true)}>Delete…</button>
      <Modal open={open} onOpenChange={setOpen} title="Delete project" description="This permanently deletes the project, its schemas, migrations and analyses. It cannot be undone.">
        <div style={{ display: "grid", gap: 12 }}>
          <div className="field"><label htmlFor="del">Type <code>{name}</code> to confirm</label><input id="del" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></div>
          {error && <p className="err" role="alert">{error.message}</p>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}><button className="sbtn" type="button" onClick={() => setOpen(false)}>Cancel</button><button className="sbtn danger" type="button" disabled={typed !== name || pending} onClick={del}>Delete project</button></div>
        </div>
      </Modal>
    </div>
  );
}
