import { getActor } from "@/server/actor";
import { parseBody, uuid } from "@/server/http/input";
import { ok, route } from "@/server/http/route";
import { deleteMigration, getMigration, updateMigration } from "@/server/services/migrations";
import { migrationPatch } from "@/server/validators";

export const dynamic = "force-dynamic";
type P = { id: string };

export const GET = route<P>(async (_req, { id }) => ok(await getMigration(await getActor(), uuid(id))));
/** A new `sql` never edits history: it appends an immutable version. */
export const PATCH = route<P>(async (req, { id }) => ok(await updateMigration(await getActor(), uuid(id), await parseBody(req, migrationPatch))));
export const DELETE = route<P>(async (_req, { id }) => {
  await deleteMigration(await getActor(), uuid(id));
  return ok({ deleted: true });
});
