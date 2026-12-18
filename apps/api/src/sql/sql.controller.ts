import { RateLimit } from "../rate-limit/rate-limit.guard";
import { Body, Controller, HttpCode, Inject, Post } from "@nestjs/common";
import type { z } from "zod";
import { Public } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { ZodPipe } from "../http/zod.pipe";
import { sqlValidateBody } from "../validators";
import { SqlService } from "./sql.service";

@Controller("sql")
export class SqlController {
  constructor(@Inject(SqlService) private readonly svc: SqlService) {}

  /** Parse-only check for editor feedback. Nothing is stored and no SQL is executed. */
  @Public()
  @RateLimit("heavy")
  @Post("validate")
  @HttpCode(200)
  async validate(@Body(new ZodPipe(sqlValidateBody)) b: z.output<typeof sqlValidateBody>) {
    return ok(await this.svc.validateSql(b.sql));
  }
}
