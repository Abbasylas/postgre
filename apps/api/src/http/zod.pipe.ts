import { PipeTransform } from "@nestjs/common";
import type { z } from "zod";
import { idParam } from "../validators";

/** Validates and parses with zod. A ZodError is turned into 422 VALIDATION_FAILED by the exception filter. */
export class ZodPipe<S extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: S) {}
  transform(value: unknown): z.output<S> {
    return this.schema.parse(value);
  }
}
export const uuidPipe = new ZodPipe(idParam);
