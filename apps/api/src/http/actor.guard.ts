import { CanActivate, ExecutionContext, Inject, Injectable, SetMetadata, createParamDecorator } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { IncomingHttpHeaders } from "node:http";
import type { Actor } from "../actor";
import { AuthService } from "../auth/auth.service";

export const PUBLIC = "mrs:public";
/** Marks a route that needs no actor (health, static examples, stateless validation). */
export const Public = () => SetMetadata(PUBLIC, true);

/**
 * The single seam for identity: resolves the Actor once per request. Every service takes it and every
 * repository scopes by actor.id.
 */
@Injectable()
export class ActorGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<{ actor?: Actor; headers: IncomingHttpHeaders }>();
    req.actor = await this.auth.actorFor(req.headers);
    return true;
  }
}

export const CurrentActor = createParamDecorator((_data: unknown, ctx: ExecutionContext): Actor => ctx.switchToHttp().getRequest<{ actor: Actor }>().actor);
