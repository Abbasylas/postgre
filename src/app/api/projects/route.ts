import { getActor } from "@/server/actor";
import { parseBody, parseQuery } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { createProject, listProjects } from "@/server/services/projects";
import { listQuery, projectCreate } from "@/server/validators";
import type { Environment } from "@/features/projects/types";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const q = parseQuery(req, listQuery);
  const { items, ...meta } = await listProjects(await getActor(), { page: q.page, pageSize: q.pageSize, q: q.q, environment: q.environment as Environment | undefined, archived: q.archived });
  return ok(items, meta);
});

export const POST = route(async (req) => {
  const b = await parseBody(req, projectCreate);
  return ok(await createProject(await getActor(), { ...b, environment: b.environment as Environment }), undefined, 201);
});
