import { getActor } from "@/server/actor";
import { parseBody, uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { createAppVersion, listAppVersions } from "@/server/services/app-versions";
import { appVersionCreate } from "@/server/validators";

export const dynamic = "force-dynamic";
type P = { id: string };

export const GET = route<P>(async (_req, { id }) => ok(await listAppVersions(await getActor(), uuid(id))));
export const POST = route<P>(async (req, { id }) => ok(await createAppVersion(await getActor(), uuid(id), await parseBody(req, appVersionCreate)), undefined, 201));
