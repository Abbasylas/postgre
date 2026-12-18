import { getActor } from "@/server/actor";
import { uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { getSnapshot } from "@/server/services/schemas";

export const dynamic = "force-dynamic";
export const GET = route<{ id: string; snapshotId: string }>(async (_req, { id, snapshotId }) => ok(await getSnapshot(await getActor(), uuid(id), uuid(snapshotId))));
