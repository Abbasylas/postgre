import { Body, Controller, Delete, Get, HttpCode, Inject, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { flags } from "../config";
import { Public } from "../http/actor.guard";
import { ok } from "../http/envelope";
import { AppError } from "../http/errors";
import { ZodPipe } from "../http/zod.pipe";
import { RateLimit } from "../rate-limit/rate-limit.guard";
import { AuthService } from "./auth.service";

const deleteBody = z.object({ password: z.string().min(1).max(128), confirm: z.literal("delete my account") });

@Controller("me")
export class MeController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  /** Who am I? Public so the sign-in page can ask. Returns no secrets; `user` is null when signed out. */
  @Public()
  @Get()
  async me(@Req() req: Request) {
    const f = flags();
    if (!f.authEnabled) return ok({ authEnabled: false, signupEnabled: false, user: { name: "Demo user", email: null, demo: true, twoFactorEnabled: false } });
    const u = await this.auth.sessionUser(req.headers);
    return ok({ authEnabled: true, signupEnabled: f.signupEnabled, user: u ? { name: u.name, email: u.email, demo: false, twoFactorEnabled: u.twoFactorEnabled } : null });
  }

  /**
   * Deletes the signed-in account and all of its projects, schemas, migrations and rehearsal results. Needs the password and the
   * typed phrase. Not available in demo mode (there is no account).
   */
  @Public() // resolves the session itself so a demo-mode call gets a clear message instead of operating on the shared demo actor
  @Delete()
  @HttpCode(200)
  @RateLimit("auth")
  async remove(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body(new ZodPipe(deleteBody)) b: z.output<typeof deleteBody>) {
    if (!flags().authEnabled) throw new AppError("BAD_REQUEST", "Accounts are not enabled on this server.");
    if (!(await this.auth.sessionUser(req.headers))) throw new AppError("UNAUTHENTICATED", "Sign in to continue.");
    const cookies = await this.auth.deleteAccount(req.headers, b.password);
    for (const c of cookies) res.append("Set-Cookie", c);
    return ok({ deleted: true });
  }
}
