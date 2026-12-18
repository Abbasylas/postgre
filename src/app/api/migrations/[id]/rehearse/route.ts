import { getActor } from "@/server/actor";
import { uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { requestRehearsal } from "@/server/services/rehearsal";

export const dynamic = "force-dynamic";
/** 503 REHEARSAL_UNAVAILABLE unless rehearsals are enabled. In demo mode no SQL is ever executed. */
export const POST = route<{ id: string }>(async (_req, { id }) => ok(await requestRehearsal(await getActor(), uuid(id))));
