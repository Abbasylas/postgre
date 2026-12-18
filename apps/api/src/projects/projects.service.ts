import type { Actor } from "../actor";
import { getConfig } from "../config";
import { AppError } from "../http/errors";
import { Inject, Injectable } from "@nestjs/common";
import { RepositoryProvider } from "../repositories/repository.provider";
import type { Environment } from "@mrs/core/features/projects/types";
import type { ProjectInput } from "../repositories/types";
import { must } from "../common/utils";

@Injectable()
export class ProjectsService {
  constructor(@Inject(RepositoryProvider) private readonly repositories: RepositoryProvider) {}

  async listProjects(actor: Actor, p: { page: number; pageSize: number; q?: string; environment?: Environment; archived?: boolean }) {
    const r = await this.repositories.get();
    const page = await r.projects.list(actor, p);
    const migrations = await r.migrations.listAll(actor);
    return { ...page, items: page.items.map((x) => ({ ...x, migrationCount: migrations.filter((m) => m.projectId === x.id).length })) };
  }

  async getProject(actor: Actor, id: string) {
    const r = await this.repositories.get();
    const p = must(await r.projects.get(actor, id), "Project");
    const [snapshots, appVersions, migrations] = await Promise.all([r.snapshots.list(actor, id), r.appVersions.list(actor, id), r.migrations.list(actor, id, { page: 1, pageSize: 1 })]);
    return { ...p, snapshotCount: snapshots?.length ?? 0, appVersionCount: appVersions?.length ?? 0, migrationCount: migrations?.total ?? 0 };
  }

  async createProject(actor: Actor, input: ProjectInput) {
    const r = await this.repositories.get();
    const max = getConfig().MAX_PROJECTS_PER_USER;
    if (max > 0) {
      const owned = await r.projects.list(actor, { page: 1, pageSize: 1 });
      const archived = await r.projects.list(actor, { page: 1, pageSize: 1, archived: true });
      if (owned.total + archived.total >= max) throw new AppError("QUOTA_EXCEEDED", `You can own at most ${max} projects. Delete one to create another.`, { limit: max });
    }
    const p = await r.projects.create(actor, input);
    await r.activity.record(actor, p.id, { type: "project.created", subjectType: "project", subjectId: p.id, message: `Created project “${p.name}”` });
    return p;
  }

  async updateProject(actor: Actor, id: string, patch: Partial<ProjectInput> & { archived?: boolean }) {
    const r = await this.repositories.get();
    const p = must(await r.projects.update(actor, id, patch), "Project");
    const what = patch.archived === true ? "Archived" : patch.archived === false ? "Restored" : "Updated";
    await r.activity.record(actor, id, { type: "project.updated", subjectType: "project", subjectId: id, message: `${what} project “${p.name}”` });
    return p;
  }

  /** Deleting is destructive: the caller must repeat the project's exact name. */
  async deleteProject(actor: Actor, id: string, confirm: string | null) {
    const r = await this.repositories.get();
    const p = must(await r.projects.get(actor, id), "Project");
    if (confirm !== p.name) throw new AppError("BAD_REQUEST", "To delete a project, pass ?confirm=<exact project name>.");
    await r.projects.delete(actor, id);
  }
}
