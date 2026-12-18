import { renderColumn } from "../../schema/render-ddl";
import type { Rule } from "./types";
declare const DB_INFO = "Impact depends on the data in the table (row count, NULLs, duplicates). No database statistics are available to this analysis.";
export declare const RULES: Rule[];
export { renderColumn, DB_INFO };
