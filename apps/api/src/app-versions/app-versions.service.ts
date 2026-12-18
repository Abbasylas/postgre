import type { Actor } from "../actor";
import { Inject, Injectable } from "@nestjs/common";
import { RepositoryProvider } from "../repositories/repository.provider";
import type { AppVersion } from "@mrs/core/features/compat/simulate";
import { must } from "../common/utils";

type Input = Omit<AppVersion, "id">;

@Injectable()
export class AppVersionsService {
  constructor(@Inject(RepositoryProvider) private readonly repositories: RepositoryProvider) {}

  async listAppVersions(actor: Actor, projectId: string) {
    return must(await (await this.repositories.get()).appVersions.list(actor, projectId), "Project");
  }
  async createAppVersion(actor: Actor, projectId: string, input: Input) {
    return must(await (await this.repositories.get()).appVersions.create(actor, projectId, input), "Project");
  }
  async updateAppVersion(actor: Actor, id: string, patch: Partial<Input>) {
    return must(await (await this.repositories.get()).appVersions.update(actor, id, patch), "App version");
  }
  async deleteAppVersion(actor: Actor, id: string) {
    must((await (await this.repositories.get()).appVersions.delete(actor, id)) || null, "App version");
  }
}
