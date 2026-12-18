import { getActor } from "@/server/actor";
import { parseBody, uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { analyzeMigrationVersion } from "@/server/services/analysis";
import { analyzeBody } from "@/server/validators";

export const dynamic = "force-dynamic";

/** Synchronous: the analysis is pure CPU and bounded by the SQL size limits. The SQL is parsed, never executed. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const hasBody = Number(req.headers.get("content-length") ?? "0") > 0;
  const b = hasBody ? await parseBody(req, analyzeBody) : {};
  return ok(await analyzeMigrationVersion(await getActor(), uuid(id), (b as { versionId?: string }).versionId));
});
