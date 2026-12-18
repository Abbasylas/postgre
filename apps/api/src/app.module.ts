import { Global, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { AllExceptionsFilter } from "./http/all-exceptions.filter";
import { ActorGuard } from "./http/actor.guard";
import { AuthModule } from "./auth/auth.module";
import { RateLimitGuard, UserRateLimitGuard } from "./rate-limit/rate-limit.guard";
import { SameOriginGuard } from "./http/same-origin.guard";
import { RepositoryProvider } from "./repositories/repository.provider";
import { AnalysisModule } from "./analysis/analysis.module";
import { AppVersionsModule } from "./app-versions/app-versions.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { HealthModule } from "./health/health.module";
import { MigrationsModule } from "./migrations/migrations.module";
import { ProjectsModule } from "./projects/projects.module";
import { RehearsalsModule } from "./rehearsals/rehearsals.module";
import { ReportsModule } from "./reports/reports.module";
import { SchemasModule } from "./schemas/schemas.module";
import { SqlModule } from "./sql/sql.module";

/** One RepositoryProvider per application instance, shared by every feature module. */
@Global()
@Module({ providers: [RepositoryProvider], exports: [RepositoryProvider] })
class PersistenceModule {}

@Module({
  imports: [PersistenceModule, AuthModule, HealthModule, DashboardModule, ProjectsModule, SchemasModule, AppVersionsModule, MigrationsModule, AnalysisModule, ReportsModule, RehearsalsModule, SqlModule],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: SameOriginGuard },
    { provide: APP_GUARD, useClass: ActorGuard },
    { provide: APP_GUARD, useClass: UserRateLimitGuard },
  ],
})
export class AppModule {}
