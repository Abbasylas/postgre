import { ok, route } from "@/server/http/route";
import { EXAMPLE_MIGRATIONS } from "@/features/fixtures/migrations";

/** Example migration scripts (scenario descriptions only; what the engine concludes is computed on analysis). */
export const GET = route(async () => ok(EXAMPLE_MIGRATIONS.map(({ id, name, summary, schemaId, sql }) => ({ id, name, summary, schemaId, sql }))));
