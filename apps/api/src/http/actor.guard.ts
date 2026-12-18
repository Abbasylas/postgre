import { CanActivate, ExecutionContext, Inject, Injectable, SetMetadata, createParamDecorator } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { resolveActor, type Actor } from "../actor";

const PUBLIC = "mrs:public";
/** Marks a route that needs no actor (health, static examples, stateless validation). */
export const Public = () => SetMetadata(PUBLIC, true);

/**
 * The single seam for identity: resolves the Actor once per request. Every service takes it and every
 * repository scopes by actor.id, so enabling Better Auth later changes `resolveActor` only.
 */
@Injectable()
export class ActorGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<{ actor?: Actor }>();
    req.actor = await resolveActor();
    return true;
  }
}

export const CurrentActor = createParamDecorator((_data: unknown, ctx: ExecutionContext): Actor => ctx.switchToHttp().getRequest<{ actor: Actor }>().actor);
