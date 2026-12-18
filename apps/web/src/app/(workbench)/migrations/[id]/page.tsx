import type { Metadata } from "next";
import { Workbench } from "@/components/migrations/workbench";
import type { MigrationDetail, WorkbenchData } from "@/components/migrations/types";
import { ErrorNotice } from "@/components/shared/ui";
import type { AppVersionRow, HealthDto, ProjectDetail } from "@/lib/dto";
import { loadApi } from "@/lib/server-api";
import type { AnalysisRun, MigrationVersion, RolloutStage } from "@mrs/core/features/projects/types";
import type { SchemaModel } from "@mrs/core/features/schema/model";

export const metadata: Metadata = { title: "Migration workbench" };
export const dynamic = "force-dynamic";

export default async function MigrationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const mig = await loadApi<MigrationDetail & { baseSnapshotId?: string }>(`/migrations/${id}`);
  if (!mig.ok) return <ErrorNotice title="The migration could not be loaded" message={mig.message} code={mig.code} />;
  const m = mig.data;
  const [project, versions, analysis, rollout, avs, health, baseline] = await Promise.all([
    loadApi<ProjectDetail>(`/projects/${m.projectId}`),
    loadApi<MigrationVersion[]>(`/migrations/${id}/versions`),
    loadApi<AnalysisRun>(`/migrations/${id}/analysis`, { soft: true }),
    loadApi<RolloutStage[]>(`/migrations/${id}/rollout`, { soft: true }),
    loadApi<AppVersionRow[]>(`/projects/${m.projectId}/app-versions`, { soft: true }),
    loadApi<HealthDto>(`/health`, { soft: true }),
    m.baseSnapshotId ? loadApi<{ id: string; version: number; model: SchemaModel }>(`/projects/${m.projectId}/schemas/${m.baseSnapshotId}`, { soft: true }) : Promise.resolve(null),
  ]);
  if (!project.ok) return <ErrorNotice message={project.message} code={project.code} />;
  const data: WorkbenchData = {
    migration: m,
    projectName: project.data.name,
    pgVersion: project.data.pgVersion,
    environment: project.data.environment,
    versions: versions.ok ? versions.data : [],
    run: analysis.ok ? analysis.data : null,
    stale: analysis.ok && analysis.meta?.stale === true,
    rollout: rollout.ok ? rollout.data : [],
    appVersions: avs.ok ? avs.data : [],
    baseline: baseline && baseline.ok ? baseline.data : null,
    mode: health.ok ? health.data.mode : "demo",
    rehearsalsEnabled: health.ok ? health.data.flags.rehearsalsEnabled : false,
  };
  return <Workbench data={data} />;
}
