import { getActor } from "@/server/actor";
import { parseBody, uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { importSnapshot, listSnapshots } from "@/server/services/schemas";
import { snapshotCreate } from "@/server/validators";

export const dynamic = "force-dynamic";
type P = { id: string };

export const GET = route<P>(async (_req, { id }) => ok(await listSnapshots(await getActor(), uuid(id))));

export const POST = route<P>(async (req, { id }) => {
  const b = await parseBody(req, snapshotCreate);
  const body = b.source === "example" ? b : { source: b.source, sql: b.sql };
  return ok(await importSnapshot(await getActor(), uuid(id), body), undefined, 201);
});
