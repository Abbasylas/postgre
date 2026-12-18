"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/shared/icons";
import { Modal } from "@/components/shared/modal";
import { useAction } from "@/components/shared/use-action";

export function NewProjectButton() {
  const [open, setOpen] = useState(false);
  const { run, pending, error, router } = useAction();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const res = await run(() => api<{ id: string }>("/api/projects", { method: "POST", body: { name: f.get("name"), description: f.get("description") ?? "", pgVersion: Number(f.get("pgVersion")), environment: f.get("environment") } }), { refresh: false });
    if (res) { setOpen(false); router.push(`/projects/${res.data.id}`); }
  }
  return (
    <>
      <button type="button" className="pbtn" onClick={() => setOpen(true)}>New project <span className="arr"><Icon.Plus /></span></button>
      <Modal open={open} onOpenChange={setOpen} title="New project" description="A project holds a baseline schema, application versions and migrations.">
        <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
          <div className="field"><label htmlFor="np-name">Name</label><input id="np-name" name="name" className="input" required maxLength={120} autoFocus /></div>
          <div className="field"><label htmlFor="np-desc">Description <span className="faint">(optional)</span></label><input id="np-desc" name="description" className="input" maxLength={1000} /></div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div className="field"><label htmlFor="np-pg">PostgreSQL version</label><select id="np-pg" name="pgVersion" className="select" defaultValue="16">{[18, 17, 16, 15, 14, 13, 12].map((v) => <option key={v}>{v}</option>)}</select></div>
            <div className="field"><label htmlFor="np-env">Environment</label><select id="np-env" name="environment" className="select" defaultValue="development">{["development", "staging", "production", "other"].map((v) => <option key={v}>{v}</option>)}</select></div>
          </div>
          {error && <p className="err" role="alert">{error.message}</p>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <button type="button" className="sbtn" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="pbtn noarrow" disabled={pending}>{pending ? "Creating…" : "Create project"}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
