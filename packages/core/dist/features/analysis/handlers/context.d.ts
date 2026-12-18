import type { Ast } from "../../../lib/sql/ast";
import type { Constraint, Index, SchemaModel, Table } from "../../schema/model";
import type { Effect } from "../effects";
/** Mutable state that persists across the statements of one script. */
export interface ScriptState {
    searchPath: string[];
    pgVersion: number;
}
export interface HandlerCtx {
    /** Working copy of the schema. Handlers mutate it; the runner discards it if the handler throws. */
    model: SchemaModel;
    state: ScriptState;
    /** Index of the current statement. */
    stmt: number;
    /** Source text of the current statement. */
    text: string;
}
/** The statement is valid SQL, but this engine does not model it. Reported as indeterminate, never as safe. */
export declare class UnsupportedError extends Error {
}
/** PostgreSQL would reject this statement given the current schema state. */
export declare class StatementError extends Error {
    /** Tables a rejected DROP TABLE tried to remove (used for ordering hints). */
    attemptedDrops?: string[];
}
export type Handler = (node: Ast, ctx: HandlerCtx) => Effect[];
export declare function fail(message: string): never;
export declare function unsupported(message: string): never;
/** Target schema for CREATE: the explicit schema, else the first search_path entry. */
export declare function creationSchema(ctx: HandlerCtx, explicit?: string): string;
/** Resolves a (possibly unqualified) table name to its key, or undefined if it does not exist. */
export declare function lookupTable(ctx: HandlerCtx, ref: {
    schema?: string;
    name: string;
}): string | undefined;
export declare function requireTable(ctx: HandlerCtx, rv: Ast): Table;
export declare function tableKey(t: Table): string;
export declare function lookupIndex(ctx: HandlerCtx, ref: {
    schema?: string;
    name: string;
}): Index | undefined;
export declare function qualifiedFromList(list: Ast): {
    schema?: string;
    name: string;
};
/** Resolves an enum type name (as written) to its key. */
export declare function lookupEnum(ctx: HandlerCtx, ref: {
    schema?: string;
    name: string;
}): string | undefined;
/** Applies search_path resolution to a rendered type base so enum columns carry the qualified name. */
export declare function qualifyUserType(ctx: HandlerCtx, base: string): string;
/** True if the column set is covered by a PRIMARY KEY, UNIQUE constraint or non-partial unique index. */
export declare function hasUniqueFor(model: SchemaModel, table: Table, cols: string[]): boolean;
/** PostgreSQL's default constraint names, made unique within the table. */
export declare function defaultConstraintName(t: Table, kind: Constraint["kind"], cols: string[], used: Set<string>): string;
/** Throws if a column does not exist on the table. */
export declare function assertColumns(t: Table, cols: string[]): void;
export declare function schemaOfTableKey(key: string): string;
