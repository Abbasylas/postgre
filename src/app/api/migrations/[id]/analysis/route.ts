import { getActor } from "@/server/actor";
import { parseQuery, uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { getAnalysis } from "@/server/services/analysis";
import { z } from "zod";

export const dynamic = "force-dynamic";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const { runId } = parseQuery(req, z.object({ runId: z.string().uuid().optional() }));
  const { run, stale } = await getAnalysis(await getActor(), uuid(id), runId);
  return ok(run, { stale });
});
