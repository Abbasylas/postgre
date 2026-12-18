import { RateLimit } from "../rate-limit/rate-limit.guard";
import { Controller, Get, HttpCode, Inject, Param, Post } from "@nestjs/common";
import type { Actor } from "../actor";
import { CurrentActor } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { uuidPipe } from "../http/zod.pipe";
import { RehearsalsService } from "./rehearsals.service";

@Controller()
export class RehearsalsController {
  constructor(@Inject(RehearsalsService) private readonly svc: RehearsalsService) {}

  /** 503 REHEARSAL_UNAVAILABLE unless rehearsals are enabled. In demo mode no SQL is ever executed. */
  @RateLimit("heavy")
  @Post("migrations/:id/rehearse")
  @HttpCode(202)
  async rehearse(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    return ok(await this.svc.requestRehearsal(actor, id));
  }
  @Get("migrations/:id/rehearsals")
  async list(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    return ok(await this.svc.listRehearsals(actor, id));
  }
  @Get("rehearsals/:id")
  async get(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    return ok(await this.svc.getRehearsal(actor, id));
  }
  @Post("rehearsals/:id/cancel")
  @HttpCode(200)
  async cancel(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    return ok(await this.svc.cancelRehearsal(actor, id));
  }
}
