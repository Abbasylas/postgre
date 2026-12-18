import { getActor } from "@/server/actor";
import { uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { cancelRehearsal } from "@/server/services/rehearsal";

export const dynamic = "force-dynamic";
export const POST = route<{ id: string }>(async (_req, { id }) => ok(await cancelRehearsal(await getActor(), uuid(id))));
