import { z } from "zod";
import { getActor } from "@/server/actor";
import { AppError } from "@/server/http/errors";
import { parseQuery, uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { getAnalysisPart, type AnalysisPart } from "@/server/services/analysis";

export const dynamic = "force-dynamic";
const PARTS = new Set<AnalysisPart>(["diff", "risks", "dependencies", "rollback", "compat"]);

/** /diff, /risks, /dependencies, /rollback and /compat: slices of the stored analysis run. */
export const GET = route<{ id: string; part: string }>(async (req, { id, part }) => {
  if (!PARTS.has(part as AnalysisPart)) throw new AppError("NOT_FOUND", "Unknown resource.");
  const { runId } = parseQuery(req, z.object({ runId: z.string().uuid().optional() }));
  const { data, meta } = await getAnalysisPart(await getActor(), uuid(id), part as AnalysisPart, runId);
  return ok(data, meta);
});
