import Link from "next/link";
import type { Metadata } from "next";
import { AppVersionsPanel } from "@/components/projects/app-versions-panel";
import { ImportSchema } from "@/components/projects/import-schema";
import { NewMigration } from "@/components/projects/new-migration";
import { ProjectActions } from "@/components/projects/project-actions";
import { BandPill, EmptyState, ErrorNotice } from "@/components/shared/ui";
import type { AppVersionRow, ExampleMigration, ExampleSchema, MigrationListRow, ProjectDetail, SnapshotRow } from "@/lib/dto";
import { loadApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Project" };
export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await loadApi<ProjectDetail>(`/projects/${id}`);
  if (!p.ok) return <ErrorNotice title="The project could not be loaded" message={p.message} code={p.code} />;
  const [snaps, migs, avs, exSchemas, exMigs] = await Promise.all([
    loadApi<SnapshotRow[]>(`/projects/${id}/schemas`),
    loadApi<MigrationListRow[]>(`/projects/${id}/migrations?pageSize=100`),
    loadApi<AppVersionRow[]>(`/projects/${id}/app-versions`),
    loadApi<ExampleSchema[]>(`/schemas/examples`),
    loadApi<ExampleMigration[]>(`/examples/migrations`),
  ]);
  const project = p.data;
  const snapshots = snaps.ok ? snaps.data : [];
  const latest = snapshots[0];
  return (
    <div style={{ display: "grid", gap: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 16, flexWrap: "wrap" }}>
        <div>
          <p className="eyebrow"><Link href="/projects">Projects</Link> / {project.environment} · PostgreSQL {project.pgVersion}{project.archivedAt ? " · archived" : ""}</p>
          <h1 className="h2">{project.name}</h1>
          {project.description && <p className="muted" style={{ marginTop: 4 }}>{project.description}</p>}
        </div>
        <ProjectActions id={project.id} name={project.name} archived={Boolean(project.archivedAt)} />
      </header>

      <section className="card" aria-labelledby="mig">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}><h2 id="mig" className="h3">Migrations</h2>{latest && <Link className="sbtn" href={`/projects/${id}/schema`}>Schema map</Link>}</div>
        {!migs.ok ? <ErrorNotice message={migs.message} code={migs.code} /> : migs.data.length === 0 ? (
          <div style={{ marginTop: 12 }}><EmptyState title="No migrations yet">{latest ? "Create one below, or start from an example." : "Import a baseline schema first, then create a migration."}</EmptyState></div>
        ) : (
          <div className="scroll-x"><table className="t" style={{ marginTop: 12 }}><thead><tr><th>Migration</th><th>Version</th><th>Status</th><th>Findings</th><th>Risk</th></tr></thead><tbody>
            {migs.data.map((m) => (
              <tr key={m.id}><td><Link href={`/migrations/${m.id}`}><strong>{m.name}</strong></Link></td><td className="mono">v{m.currentVersion?.version ?? 1}</td><td><span className="pill">{m.status.replace("_", " ")}</span></td><td className="mono">{m.latestRun?.findings ?? "—"}</td><td><BandPill band={m.latestRun?.band ?? null} score={m.latestRun?.score} /></td></tr>
            ))}
          </tbody></table></div>
        )}
        <h3 className="h3" style={{ marginTop: 28, fontSize: 17 }}>New migration</h3>
        <div style={{ marginTop: 12 }}><NewMigration projectId={id} examples={exMigs.ok ? exMigs.data : []} disabledReason={latest ? undefined : "Import a baseline schema before creating a migration."} /></div>
      </section>

      <section className="card" aria-labelledby="schema">
        <h2 id="schema" className="h3">Baseline schema</h2>
        {snapshots.length === 0 ? <p className="muted" style={{ marginTop: 8 }}>No schema imported yet. Paste or upload DDL (a <code>pg_dump --schema-only</code> works), or start from an example.</p> : (
          <div className="scroll-x"><table className="t" style={{ marginTop: 12 }}><thead><tr><th>Version</th><th>Source</th><th>Tables</th><th>Columns</th><th>Not modelled</th><th>Imported</th></tr></thead><tbody>
            {snapshots.map((s) => <tr key={s.id}><td className="mono">v{s.version}</td><td>{s.source}</td><td className="mono">{s.stats.tables}</td><td className="mono">{s.stats.columns}</td><td>{s.warnings.length ? <span className="pill unknown" title={s.warnings.map((w) => `line ${w.line}: ${w.message}`).join("\n")}>{s.warnings.length} statement(s)</span> : <span className="faint">none</span>}</td><td className="faint mono" style={{ fontSize: 12 }}>{s.createdAt.slice(0, 16).replace("T", " ")} UTC</td></tr>)}
          </tbody></table></div>
        )}
        <h3 className="h3" style={{ marginTop: 28, fontSize: 17 }}>Import a schema</h3>
        <div style={{ marginTop: 12 }}><ImportSchema projectId={id} examples={exSchemas.ok ? exSchemas.data : []} /></div>
      </section>

      <section className="card" aria-labelledby="apps">
        <h2 id="apps" className="h3">Application versions</h2>
        <p className="muted" style={{ marginTop: 4 }}>Queries each release runs. Used for the static rollout simulation. They are parsed, never executed.</p>
        <div style={{ marginTop: 14 }}><AppVersionsPanel projectId={id} versions={avs.ok ? avs.data : []} /></div>
      </section>
    </div>
  );
}
