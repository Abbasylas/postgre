import { getActor } from "@/server/actor";
import { ok, route } from "@/server/http/route";
import { getDashboard } from "@/server/services/dashboard";

export const dynamic = "force-dynamic";
export const GET = route(async () => ok(await getDashboard(await getActor())));
