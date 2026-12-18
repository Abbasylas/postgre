import type { AnalysisResult } from "../analysis/pipeline";
import type { CompatResult } from "../compat/simulate";
/** Everything a report needs. Pure data in, string out: no I/O, so it is trivially testable. */
export interface ReportInput {
    projectName: string;
    migrationName: string;
    environment: string;
    pgVersion: number;
    versionNumber: number;
    sql: string;
    result: AnalysisResult;
    compat: CompatResult | null;
    generatedAt: string;
    mode: "demo" | "postgres";
}
export declare const REPORT_EVIDENCE = "Static analysis only. No SQL was executed against any database.";
export declare function esc(s: unknown): string;
export declare function renderReportSql(i: ReportInput): string;
export declare function renderReportHtml(i: ReportInput): string;
