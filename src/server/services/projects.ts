import "server-only";
import type { Actor } from "../actor";
import { AppError } from "../http/errors";
import { getRepositories } from "../repositories";
import type { Environment } from "@/features/projects/types";
import type { ProjectInput } from "../repositories/types";
import { must } from "./common";

export async function listProjects(actor: Actor, p: { page: number; pageSize: number; q?: string; environment?: Environment; archived?: boolean }) {
  const r = await getRepositories();
  const page = await r.projects.list(actor, p);
  const migrations = await r.migrations.listAll(actor);
  return { ...page, items: page.items.map((x) => ({ ...x, migrationCount: migrations.filter((m) => m.projectId === x.id).length })) };
}

export async function getProject(actor: Actor, id: string) {
  const r = await getRepositories();
  const p = must(await r.projects.get(actor, id), "Project");
  const [snapshots, appVersions, migrations] = await Promise.all([r.snapshots.list(actor, id), r.appVersions.list(actor, id), r.migrations.list(actor, id, { page: 1, pageSize: 1 })]);
  return { ...p, snapshotCount: snapshots?.length ?? 0, appVersionCount: appVersions?.length ?? 0, migrationCount: migrations?.total ?? 0 };
}

export async function createProject(actor: Actor, input: ProjectInput) {
  const r = await getRepositories();
  const p = await r.projects.create(actor, input);
  await r.activity.record(actor, p.id, { type: "project.created", subjectType: "project", subjectId: p.id, message: `Created project “${p.name}”` });
  return p;
}

export async function updateProject(actor: Actor, id: string, patch: Partial<ProjectInput> & { archived?: boolean }) {
  const r = await getRepositories();
  const p = must(await r.projects.update(actor, id, patch), "Project");
  const what = patch.archived === true ? "Archived" : patch.archived === false ? "Restored" : "Updated";
  await r.activity.record(actor, id, { type: "project.updated", subjectType: "project", subjectId: id, message: `${what} project “${p.name}”` });
  return p;
}

/** Deleting is destructive: the caller must repeat the project's exact name. */
export async function deleteProject(actor: Actor, id: string, confirm: string | null) {
  const r = await getRepositories();
  const p = must(await r.projects.get(actor, id), "Project");
  if (confirm !== p.name) throw new AppError("BAD_REQUEST", "To delete a project, pass ?confirm=<exact project name>.");
  await r.projects.delete(actor, id);
}
