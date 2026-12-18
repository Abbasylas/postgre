import { parseRenderedType } from "../../../lib/sql/ast";
import type { SchemaModel } from "../../schema/model";
import { columnsOfType } from "../../schema/queries";
import type { Effect } from "../effects";
import type { Handler, HandlerCtx } from "./context";
export declare const createTable: Handler;
export declare function dropTables(keys: string[], cascade: boolean, ifExists: boolean, ctx: HandlerCtx, names: {
    schema?: string;
    name: string;
}[]): Effect[];
export declare const renameStmt: Handler;
export declare const alterTable: Handler;
/** Convenience re-export used by the DROP handler for enum drops. */
export { columnsOfType, parseRenderedType };
export type { SchemaModel };
