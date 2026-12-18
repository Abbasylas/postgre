import Link from "next/link";
import type { Metadata } from "next";
import { EmptyState, ErrorNotice } from "@/components/shared/ui";
import type { ProjectDetail, SnapshotRow } from "@/lib/dto";
import { loadApi } from "@/lib/server-api";
import type { SchemaModel } from "@mrs/core/features/schema/model";
import { SchemaMapClient } from "@/components/schema/schema-map-client";

export const metadata: Metadata = { title: "Schema map" };
export const dynamic = "force-dynamic";

export default async function SchemaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await loadApi<ProjectDetail>(`/projects/${id}`);
  if (!p.ok) return <ErrorNotice message={p.message} code={p.code} />;
  const snaps = await loadApi<SnapshotRow[]>(`/projects/${id}/schemas`);
  const latest = snaps.ok ? snaps.data[0] : undefined;
  if (!latest) return <EmptyState title="No schema imported">Import a baseline schema on the project page to see its map.</EmptyState>;
  const snap = await loadApi<{ model: SchemaModel }>(`/projects/${id}/schemas/${latest.id}`);
  if (!snap.ok) return <ErrorNotice message={snap.message} code={snap.code} />;
  const model = snap.data.model;
  return (
    <div style={{ display: "grid", gap: 24 }}>
      <header>
        <p className="eyebrow"><Link href={`/projects/${id}`}>{p.data.name}</Link> / Schema</p>
        <h1 className="h2">Schema map <span className="faint mono" style={{ fontSize: 16 }}>v{latest.version}</span></h1>
        <p className="muted">{latest.stats.tables} tables · {latest.stats.columns} columns · {latest.stats.views} views. Drawn from the imported DDL, not from a live database.</p>
      </header>
      <SchemaMapClient model={model} />
      <section className="card" aria-labelledby="tl"><h2 id="tl" className="h3" style={{ fontSize: 17 }}>Tables</h2>
        <div className="scroll-x" style={{ marginTop: 8 }}><table className="t"><thead><tr><th>Table</th><th>Columns</th><th>Foreign keys</th></tr></thead><tbody>
          {Object.entries(model.tables).map(([k, t]) => <tr key={k}><td className="mono">{k}</td><td>{t.columns.length}</td><td>{t.constraints.filter((c) => c.kind === "f").length}</td></tr>)}
        </tbody></table></div></section>
    </div>
  );
}
