import type { ParsedStatement } from "../../lib/sql/parse";
import type { SchemaModel } from "../schema/model";
import type { StatementResult } from "./effects";
import type { ScriptState } from "./handlers/context";
/**
 * Applies parsed statements to a copy of `base`, one at a time. A statement that PostgreSQL would
 * reject, or that this engine does not model, leaves the schema unchanged and is reported, so later
 * statements are still analysed against the last known-good state.
 */
export declare function applyStatements(base: SchemaModel, statements: ParsedStatement[], pgVersion: number, state?: ScriptState): {
    model: SchemaModel;
    results: StatementResult[];
};
