import { getActor } from "@/server/actor";
import { uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { listRehearsals } from "@/server/services/rehearsal";

export const dynamic = "force-dynamic";
export const GET = route<{ id: string }>(async (_req, { id }) => ok(await listRehearsals(await getActor(), uuid(id))));
