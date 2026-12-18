import { type ParseLimits } from "../../lib/sql/parse";
import { type SchemaModel } from "./model";
export interface ImportWarning {
    statement: number;
    line: number;
    kind: string;
    message: string;
    /** `unsupported` features are skipped but reported; `error` statements would be rejected by PostgreSQL. */
    severity: "unsupported" | "error";
}
export type ImportOutcome = {
    ok: true;
    model: SchemaModel;
    warnings: ImportWarning[];
    statementCount: number;
} | {
    ok: false;
    error: {
        code: string;
        message: string;
        line?: number;
        column?: number;
    };
};
/**
 * Builds a schema model from DDL by applying it to an empty model with the same engine used for
 * migrations (one interpreter for import and analysis). Nothing is executed.
 * Data statements and session settings in dumps are ignored without a warning; everything else the
 * engine cannot model is reported rather than skipped silently.
 */
export declare function importSchema(sql: string, pgVersion: number, limits?: ParseLimits): Promise<ImportOutcome>;
