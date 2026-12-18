import { getActor } from "@/server/actor";
import { parseBody, parseQuery, uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { createMigration, listMigrations } from "@/server/services/migrations";
import { listQuery, migrationCreate } from "@/server/validators";

export const dynamic = "force-dynamic";
type P = { id: string };

export const GET = route<P>(async (req, { id }) => {
  const q = parseQuery(req, listQuery);
  const { items, ...meta } = await listMigrations(await getActor(), uuid(id), { page: q.page, pageSize: q.pageSize, q: q.q, status: q.status });
  return ok(items, meta);
});

export const POST = route<P>(async (req, { id }) => ok(await createMigration(await getActor(), uuid(id), await parseBody(req, migrationCreate)), undefined, 201));
