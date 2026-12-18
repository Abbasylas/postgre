import { Global, Module } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { MeController } from "./me.controller";
import { RateLimiter } from "../rate-limit/rate-limiter";

/** Global so the guards and app.setup can reach AuthService and the shared RateLimiter. */
@Global()
@Module({ controllers: [MeController], providers: [AuthService, RateLimiter], exports: [AuthService, RateLimiter] })
export class AuthModule {}
