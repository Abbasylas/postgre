import { Controller, Get, Inject } from "@nestjs/common";
import type { Actor } from "../actor";
import { CurrentActor } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { DashboardService } from "./dashboard.service";

@Controller("dashboard")
export class DashboardController {
  constructor(@Inject(DashboardService) private readonly svc: DashboardService) {}
  @Get()
  async get(@CurrentActor() actor: Actor) {
    return ok(await this.svc.getDashboard(actor));
  }
}
