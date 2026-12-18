import { RateLimit } from "../rate-limit/rate-limit.guard";
import { Controller, Get, Inject, Param, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import type { z } from "zod";
import type { Actor } from "../actor";
import { CurrentActor } from "../http/actor.guard";
import { ZodPipe, uuidPipe } from "../http/zod.pipe";
import { reportQuery } from "../validators";
import { ReportsService } from "./reports.service";

@Controller("migrations/:id/report")
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly svc: ReportsService) {}

  @Get()
  @RateLimit("heavy")
  async get(@CurrentActor() actor: Actor, @Param("id", uuidPipe) id: string, @Query(new ZodPipe(reportQuery)) q: z.output<typeof reportQuery>, @Res({ passthrough: true }) res: Response): Promise<string> {
    const r = await this.svc.buildReport(actor, id, q.format, q.runId);
    res.set({ "Content-Type": r.contentType, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    if (q.format !== "html") res.set("Content-Disposition", `attachment; filename="${r.filename}"`);
    // The HTML report carries its own strict CSP; this header also blocks scripts if the file is served inline.
    else res.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
    return r.body;
  }
}
