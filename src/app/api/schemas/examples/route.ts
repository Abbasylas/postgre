import { ok, route } from "@/server/http/route";
import { listExampleSchemas } from "@/server/services/schemas";

export const GET = route(async () => ok(listExampleSchemas()));
