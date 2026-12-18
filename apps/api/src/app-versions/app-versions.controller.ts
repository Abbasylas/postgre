import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post } from "@nestjs/common";
import type { z } from "zod";
import type { Actor } from "../actor";
import { CurrentActor } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { ZodPipe, uuidPipe } from "../http/zod.pipe";
import { appVersionCreate, appVersionPatch } from "../validators";
import { AppVersionsService } from "./app-versions.service";

@Controller()
export class AppVersionsController {
  constructor(@Inject(AppVersionsService) private readonly svc: AppVersionsService) {}

  @Get("projects/:id/app-versions")
  async list(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    return ok(await this.svc.listAppVersions(actor, id));
  }
  @Post("projects/:id/app-versions")
  async create(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Body(new ZodPipe(appVersionCreate)) b: z.output<typeof appVersionCreate>) {
    return ok(await this.svc.createAppVersion(actor, id, b));
  }
  @Patch("app-versions/:id")
  async patch(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Body(new ZodPipe(appVersionPatch)) b: z.output<typeof appVersionPatch>) {
    return ok(await this.svc.updateAppVersion(actor, id, b));
  }
  @Delete("app-versions/:id")
  @HttpCode(200)
  async remove(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    await this.svc.deleteAppVersion(actor, id);
    return ok({ deleted: true });
  }
}
