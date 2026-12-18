import { getActor } from "@/server/actor";
import { parseBody, uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { deleteAppVersion, updateAppVersion } from "@/server/services/app-versions";
import { appVersionPatch } from "@/server/validators";

export const dynamic = "force-dynamic";
type P = { id: string };

export const PATCH = route<P>(async (req, { id }) => ok(await updateAppVersion(await getActor(), uuid(id), await parseBody(req, appVersionPatch))));
export const DELETE = route<P>(async (_req, { id }) => {
  await deleteAppVersion(await getActor(), uuid(id));
  return ok({ deleted: true });
});
