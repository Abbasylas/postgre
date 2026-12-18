import { ok, route } from "@/server/http/route";
import { parseBody } from "@/server/http/input";
import { validateSql } from "@/server/services/sql-validate";
import { sqlValidateBody } from "@/server/validators";

export const dynamic = "force-dynamic";
/** Parse-only check for editor feedback. Nothing is stored and no SQL is executed. */
export const POST = route(async (req) => ok(await validateSql((await parseBody(req, sqlValidateBody)).sql)));
