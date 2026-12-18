import { Module } from "@nestjs/common";
import { AnalysisModule } from "../analysis/analysis.module";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";

@Module({ imports: [AnalysisModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
