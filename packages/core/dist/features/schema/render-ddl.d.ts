import type { Column, Constraint, Index, SchemaModel, Table } from "./model";
declare function renderColumn(c: Column): string;
export declare function renderConstraint(c: Constraint): string;
export declare function renderTable(t: Table): string;
export declare function renderIndex(i: Index): string;
/**
 * Deterministic DDL rendering of a model (sorted by name). Used for the unified diff and reports.
 * It is a canonical *description* of the model, not necessarily byte-identical to the input SQL.
 */
export declare function renderModelDdl(m: SchemaModel): string;
export { renderColumn };
