import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query } from "@nestjs/common";
import type { Actor } from "../actor";
import { CurrentActor } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { ZodPipe, uuidPipe } from "../http/zod.pipe";
import { listQuery, projectCreate, projectPatch } from "../validators";
import type { z } from "zod";
import type { Environment } from "@mrs/core/features/projects/types";
import { ProjectsService } from "./projects.service";

@Controller("projects")
export class ProjectsController {
  constructor(@Inject(ProjectsService) private readonly svc: ProjectsService) {}

  @Get()
  async list(@CurrentActor() actor: Actor, @Query(new ZodPipe(listQuery)) q: z.output<typeof listQuery>) {
    const { items, ...meta } = await this.svc.listProjects(actor, { page: q.page, pageSize: q.pageSize, q: q.q, environment: q.environment as Environment | undefined, archived: q.archived });
    return ok(items, meta);
  }

  @Post()
  async create(@CurrentActor() actor: Actor, @Body(new ZodPipe(projectCreate)) b: z.output<typeof projectCreate>) {
    return ok(await this.svc.createProject(actor, { ...b, environment: b.environment as Environment }));
  }

  @Get(":id")
  async get(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string) {
    return ok(await this.svc.getProject(actor, id));
  }

  @Patch(":id")
  async patch(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Body(new ZodPipe(projectPatch)) b: z.output<typeof projectPatch>) {
    return ok(await this.svc.updateProject(actor, id, { ...b, environment: b.environment as Environment | undefined }));
  }

  /** Destructive: requires ?confirm=<exact project name>. */
  @Delete(":id")
  @HttpCode(200)
  async remove(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Query("confirm") confirm?: string) {
    await this.svc.deleteProject(actor, id, confirm ?? null);
    return ok({ deleted: true });
  }
}
