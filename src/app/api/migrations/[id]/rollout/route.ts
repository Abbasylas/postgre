import { getActor } from "@/server/actor";
import { parseBody, uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { getRolloutPlan, setRollout } from "@/server/services/analysis";
import { rolloutBody } from "@/server/validators";

export const dynamic = "force-dynamic";
type P = { id: string };

export const GET = route<P>(async (_req, { id }) => ok(await getRolloutPlan(await getActor(), uuid(id))));
export const PUT = route<P>(async (req, { id }) => ok(await setRollout(await getActor(), uuid(id), (await parseBody(req, rolloutBody)).stages)));
