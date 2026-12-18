import { Controller, Get, Inject, Req } from "@nestjs/common";
import type { Request } from "express";
import { flags } from "../config";
import { Public } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { AuthService } from "./auth.service";

@Controller("me")
export class MeController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  /** Who am I? Public so the sign-in page can ask. Returns no secrets; `user` is null when signed out. */
  @Public()
  @Get()
  async me(@Req() req: Request) {
    const f = flags();
    if (!f.authEnabled) return ok({ authEnabled: false, signupEnabled: false, user: { name: "Demo user", email: null, demo: true } });
    const u = await this.auth.sessionUser(req.headers);
    return ok({ authEnabled: true, signupEnabled: f.signupEnabled, user: u ? { name: u.name, email: u.email, demo: false } : null });
  }
}
