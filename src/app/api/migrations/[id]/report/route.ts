import { NextResponse } from "next/server";
import { getActor } from "@/server/actor";
import { parseQuery, uuid } from "@/server/http/input";
import { route } from "@/server/http/route";
import { buildReport } from "@/server/services/reports";
import { reportQuery } from "@/server/validators";

export const dynamic = "force-dynamic";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const q = parseQuery(req, reportQuery);
  const r = await buildReport(await getActor(), uuid(id), q.format, q.runId);
  const headers: Record<string, string> = { "Content-Type": r.contentType, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (q.format !== "html") headers["Content-Disposition"] = `attachment; filename="${r.filename}"`;
  // The HTML report carries its own strict CSP; this header also blocks scripts if the file is served inline.
  if (q.format === "html") headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'";
  return new NextResponse(r.body, { status: 200, headers });
});
