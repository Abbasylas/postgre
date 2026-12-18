import { getActor } from "@/server/actor";
import { parseBody, uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { deleteProject, getProject, updateProject } from "@/server/services/projects";
import { projectPatch } from "@/server/validators";
import type { Environment } from "@/features/projects/types";

export const dynamic = "force-dynamic";
type P = { id: string };

export const GET = route<P>(async (_req, { id }) => ok(await getProject(await getActor(), uuid(id))));

export const PATCH = route<P>(async (req, { id }) => {
  const b = await parseBody(req, projectPatch);
  return ok(await updateProject(await getActor(), uuid(id), { ...b, environment: b.environment as Environment | undefined }));
});

export const DELETE = route<P>(async (req, { id }) => {
  await deleteProject(await getActor(), uuid(id), new URL(req.url).searchParams.get("confirm"));
  return ok({ deleted: true });
});
