import type { SchemaModel } from "../schema/model";
import type { DiffResult } from "./diff";
import type { StatementResult } from "./effects";
export interface ValidationResult {
    id: string;
    /** `static` checks run on the parsed models; `database` checks need a live PostgreSQL rehearsal. */
    kind: "static" | "database";
    title: string;
    status: "passed" | "failed" | "skipped";
    details?: string;
}
/** Checks that need no database. They prove consistency of the *model*, not behaviour of a real server. */
export declare function validateStatic(baseline: SchemaModel, proposed: SchemaModel, results: StatementResult[], diff: DiffResult): ValidationResult[];
