import { RateLimit } from "../rate-limit/rate-limit.guard";
import { Body, Controller, Get, Inject, Param, Post } from "@nestjs/common";
import type { z } from "zod";
import type { Actor } from "../actor";
import { CurrentActor, Public } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { ZodPipe, uuidPipe } from "../http/zod.pipe";
import { snapshotCreate } from "../validators";
import { EXAMPLE_MIGRATIONS } from "@mrs/core/features/fixtures/migrations";
import { SchemasService, listExampleSchemas } from "./schemas.service";

@Controller()
export class SchemasController {
  constructor(@Inject(SchemasService) private readonly svc: SchemasService) {}

  @Public()
  @Get("schemas/examples")
  examples() {
    return ok(listExampleSchemas());
  }

  /** Example migration scripts (scenario descriptions only; what the engine concludes is computed on analysis). */
  @Public()
  @Get("examples/migrations")
  exampleMigrations() {
    return ok(EXAMPLE_MIGRATIONS.map(({ id, name, summary, schemaId, sql }) => ({ id, name, summary, schemaId, sql })));
  }

  @Get("projects/:id/schemas")
  async list(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    return ok(await this.svc.listSnapshots(actor, id));
  }

  @RateLimit("heavy")
  @Post("projects/:id/schemas")
  async create(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Body(new ZodPipe(snapshotCreate)) b: z.output<typeof snapshotCreate>) {
    const body = b.source === "example" ? b : { source: b.source, sql: b.sql };
    return ok(await this.svc.importSnapshot(actor, id, body));
  }

  @Get("projects/:id/schemas/:snapshotId")
  async get(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Param("snapshotId", uuidPipe) snapshotId: string) {
    return ok(await this.svc.getSnapshot(actor, id, snapshotId));
  }
}
