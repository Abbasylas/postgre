import { RateLimit } from "../rate-limit/rate-limit.guard";
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from "@nestjs/common";
import { z } from "zod";
import type { Actor } from "../actor";
import { CurrentActor } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { ZodPipe, uuidPipe } from "../http/zod.pipe";
import { analyzeBody } from "../validators";
import { AnalysisService, type AnalysisPart } from "./analysis.service";

const runQuery = new ZodPipe(z.object({ runId: z.string().uuid().optional() }));

@Controller("migrations/:id")
export class AnalysisController {
  constructor(@Inject(AnalysisService) private readonly svc: AnalysisService) {}

  /** Synchronous: the analysis is pure CPU and bounded by the SQL size limits. The SQL is parsed, never executed. */
  @RateLimit("heavy")
  @Post("analyze")
  @HttpCode(200)
  async analyze(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Body(new ZodPipe(analyzeBody)) b: z.output<typeof analyzeBody>) {
    return ok(await this.svc.analyzeMigrationVersion(actor, id, b.versionId));
  }

  @Get("analysis")
  async latest(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Query(runQuery) q: { runId?: string }) {
    const { run, stale } = await this.svc.getAnalysis(actor, id, q.runId);
    return ok(run, { stale });
  }

  private async part(actor: Actor, id: string, part: AnalysisPart, runId?: string) {
    const { data, meta } = await this.svc.getAnalysisPart(actor, id, part, runId);
    return ok(data, meta);
  }
  @Get("diff") diff(@CurrentActor() a: Actor, @Param("id", uuidPipe) id: string, @Query(runQuery) q: { runId?: string }) { return this.part(a, id, "diff", q.runId); }
  @Get("risks") risks(@CurrentActor() a: Actor, @Param("id", uuidPipe) id: string, @Query(runQuery) q: { runId?: string }) { return this.part(a, id, "risks", q.runId); }
  @Get("dependencies") dependencies(@CurrentActor() a: Actor, @Param("id", uuidPipe) id: string, @Query(runQuery) q: { runId?: string }) { return this.part(a, id, "dependencies", q.runId); }
  @Get("rollback") rollback(@CurrentActor() a: Actor, @Param("id", uuidPipe) id: string, @Query(runQuery) q: { runId?: string }) { return this.part(a, id, "rollback", q.runId); }
  @Get("compat") compat(@CurrentActor() a: Actor, @Param("id", uuidPipe) id: string, @Query(runQuery) q: { runId?: string }) { return this.part(a, id, "compat", q.runId); }
}
