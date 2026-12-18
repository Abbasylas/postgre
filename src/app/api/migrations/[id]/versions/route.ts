import { getActor } from "@/server/actor";
import { uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { listVersions } from "@/server/services/migrations";

export const dynamic = "force-dynamic";
export const GET = route<{ id: string }>(async (_req, { id }) => ok(await listVersions(await getActor(), uuid(id))));
