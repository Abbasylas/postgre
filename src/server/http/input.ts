import "server-only";
import type { z } from "zod";
import { idParam } from "../validators";
import { readJson } from "./route";
import { queryObject } from "./pagination";

export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  return schema.parse(await readJson(req));
}
export function parseQuery<S extends z.ZodType>(req: Request, schema: S): z.output<S> {
  return schema.parse(queryObject(req));
}
export const uuid = (v: string): string => idParam.parse(v);
