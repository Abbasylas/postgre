import Link from "next/link";
import type { Metadata } from "next";
import { NewProjectButton } from "@/components/projects/new-project";
import { EmptyState, ErrorNotice } from "@/components/shared/ui";
import { loadApi } from "@/lib/server-api";
import type { ProjectRow } from "@/lib/dto";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const one = (k: string): string | undefined => (Array.isArray(raw[k]) ? raw[k]?.[0] : (raw[k] as string | undefined)) || undefined;
  const q = { page: Math.max(1, Number(one("page")) || 1), pageSize: 12, q: one("q"), environment: one("environment"), archived: one("archived") === "true" };
  const qs = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize), archived: String(q.archived), ...(q.q ? { q: q.q } : {}), ...(q.environment ? { environment: q.environment } : {}) });
  const r = await loadApi<ProjectRow[]>(`/projects?${qs}`);
  const total = (r.ok ? r.meta : undefined) as { page: number; total: number; pageSize: number };
  const href = (page: number) => `/projects?${new URLSearchParams({ ...(q.q ? { q: q.q } : {}), ...(q.environment ? { environment: q.environment } : {}), ...(q.archived ? { archived: "true" } : {}), page: String(page) })}`;
  return (
    <div style={{ display: "grid", gap: 28 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 16, flexWrap: "wrap" }}>
        <div><p className="eyebrow">Workspace</p><h1 className="h2">Projects</h1></div>
        <NewProjectButton />
      </header>
      <form method="get" role="search" aria-label="Filter projects" className="card-flat" style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
        <div className="field" style={{ flex: "1 1 240px" }}><label htmlFor="q">Search</label><input id="q" name="q" className="input" defaultValue={q.q} placeholder="Name or description" /></div>
        <div className="field"><label htmlFor="env">Environment</label><select id="env" name="environment" className="select" defaultValue={q.environment ?? ""}><option value="">All</option>{["development", "staging", "production", "other"].map((v) => <option key={v}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="arch">Show</label><select id="arch" name="archived" className="select" defaultValue={q.archived ? "true" : "false"}><option value="false">Active</option><option value="true">Archived</option></select></div>
        <button className="sbtn" type="submit">Apply</button>
      </form>
      {!r.ok ? <ErrorNotice title="Projects could not be loaded" message={r.message} code={r.code} /> : r.data.length === 0 ? (
        <EmptyState title={q.q || q.environment || q.archived ? "No matching projects" : "No projects yet"} action={<NewProjectButton />}>Create a project, import its baseline schema, then add a migration to analyse. Nothing is executed against a database.</EmptyState>
      ) : (
        <>
          <ul style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(320px,100%),1fr))", gap: 20, listStyle: "none", padding: 0 }}>
            {r.data.map((p) => (
              <li key={p.id}><Link href={`/projects/${p.id}`} className="card" style={{ display: "block", textDecoration: "none", height: "100%" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><h2 className="h3">{p.name}</h2><span className={`pill ${p.environment === "production" ? "soft" : ""}`}>{p.environment}</span></div>
                <p className="muted" style={{ marginTop: 6, minHeight: 48 }}>{p.description || "No description."}</p>
                <p className="faint mono" style={{ fontSize: 12, marginTop: 14 }}>PostgreSQL {p.pgVersion} · {p.migrationCount} migration{p.migrationCount === 1 ? "" : "s"}{p.archivedAt ? " · archived" : ""}</p>
              </Link></li>
            ))}
          </ul>
          <nav aria-label="Pagination" style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "center" }}>
            {q.page > 1 && <Link className="sbtn" href={href(q.page - 1)}>Previous</Link>}
            <span className="muted">Page {total.page} of {Math.max(1, Math.ceil(total.total / total.pageSize))} · {total.total} total</span>
            {q.page * q.pageSize < total.total && <Link className="sbtn" href={href(q.page + 1)}>Next</Link>}
          </nav>
        </>
      )}
    </div>
  );
}
