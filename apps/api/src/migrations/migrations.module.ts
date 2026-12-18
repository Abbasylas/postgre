import { Module } from "@nestjs/common";
import { AnalysisModule } from "../analysis/analysis.module";
import { MigrationsController } from "./migrations.controller";
import { MigrationsService } from "./migrations.service";

@Module({ imports: [AnalysisModule], controllers: [MigrationsController], providers: [MigrationsService] })
export class MigrationsModule {}
