import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query } from "@nestjs/common";
import type { z } from "zod";
import type { Actor } from "../actor";
import { AnalysisService } from "../analysis/analysis.service";
import { CurrentActor } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { ZodPipe, uuidPipe } from "../http/zod.pipe";
import { listQuery, migrationCreate, migrationPatch, rolloutBody } from "../validators";
import { MigrationsService } from "./migrations.service";

@Controller()
export class MigrationsController {
  constructor(
    @Inject(MigrationsService) private readonly svc: MigrationsService,
    @Inject(AnalysisService) private readonly analysis: AnalysisService,
  ) {}

  @Get("projects/:id/migrations")
  async list(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Query(new ZodPipe(listQuery)) q: z.output<typeof listQuery>) {
    const { items, ...meta } = await this.svc.listMigrations(actor, id, { page: q.page, pageSize: q.pageSize, q: q.q, status: q.status });
    return ok(items, meta);
  }

  @Post("projects/:id/migrations")
  async create(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Body(new ZodPipe(migrationCreate)) b: z.output<typeof migrationCreate>) {
    return ok(await this.svc.createMigration(actor, id, b));
  }

  @Get("migrations/:id")
  async get(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    return ok(await this.svc.getMigration(actor, id));
  }

  /** A new `sql` never edits history: it appends an immutable version. */
  @Patch("migrations/:id")
  async patch(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Body(new ZodPipe(migrationPatch)) b: z.output<typeof migrationPatch>) {
    return ok(await this.svc.updateMigration(actor, id, b));
  }

  @Delete("migrations/:id")
  @HttpCode(200)
  async remove(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    await this.svc.deleteMigration(actor, id);
    return ok({ deleted: true });
  }

  @Get("migrations/:id/versions")
  async versions(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    return ok(await this.svc.listVersions(actor, id));
  }

  @Get("migrations/:id/rollout")
  async rollout(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    return ok(await this.analysis.getRolloutPlan(actor, id));
  }

  @Put("migrations/:id/rollout")
  async setRollout(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Body(new ZodPipe(rolloutBody)) b: z.output<typeof rolloutBody>) {
    return ok(await this.analysis.setRollout(actor, id, b.stages));
  }
}
