import "server-only";
import type { Actor } from "../actor";
import { getRepositories } from "../repositories";
import type { AppVersion } from "@/features/compat/simulate";
import { must } from "./common";

type Input = Omit<AppVersion, "id">;

export async function listAppVersions(actor: Actor, projectId: string) {
  return must(await (await getRepositories()).appVersions.list(actor, projectId), "Project");
}
export async function createAppVersion(actor: Actor, projectId: string, input: Input) {
  return must(await (await getRepositories()).appVersions.create(actor, projectId, input), "Project");
}
export async function updateAppVersion(actor: Actor, id: string, patch: Partial<Input>) {
  return must(await (await getRepositories()).appVersions.update(actor, id, patch), "App version");
}
export async function deleteAppVersion(actor: Actor, id: string) {
  must((await (await getRepositories()).appVersions.delete(actor, id)) || null, "App version");
}
