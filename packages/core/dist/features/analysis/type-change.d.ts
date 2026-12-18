export type TypeChangeClass = 
/** Binary-compatible: catalog change only (e.g. varchar(10) → varchar(50), varchar → text). */
"metadata_only"
/** Lossless but rewrites the table (e.g. integer → bigint). */
 | "rewrite_widening"
/** Some values may not fit the new type (e.g. bigint → integer, varchar(50) → varchar(10)). */
 | "narrowing"
/** No implicit/assignment cast exists: PostgreSQL rejects the change without a USING clause. */
 | "needs_using"
/** Rewrites and the conversion may be lossy or reject values (text → integer with USING, timestamp ↔ timestamptz). */
 | "lossy_conversion" | "same" | "unknown";
/**
 * Classifies a column type change using documented PostgreSQL behaviour. Anything not covered is
 * `unknown` and is treated as a rewrite risk rather than assumed safe.
 */
export declare function classifyTypeChange(from: string, to: string, hasUsing: boolean): TypeChangeClass;
