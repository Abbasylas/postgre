import { parseRenderedType } from "../../lib/sql/ast";

export type TypeChangeClass =
  /** Binary-compatible: catalog change only (e.g. varchar(10) → varchar(50), varchar → text). */
  | "metadata_only"
  /** Lossless but rewrites the table (e.g. integer → bigint). */
  | "rewrite_widening"
  /** Some values may not fit the new type (e.g. bigint → integer, varchar(50) → varchar(10)). */
  | "narrowing"
  /** No implicit/assignment cast exists: PostgreSQL rejects the change without a USING clause. */
  | "needs_using"
  /** Rewrites and the conversion may be lossy or reject values (text → integer with USING, timestamp ↔ timestamptz). */
  | "lossy_conversion"
  | "same"
  | "unknown";

const INT_RANK: Record<string, number> = { smallint: 1, integer: 2, bigint: 3 };
const TEXTUAL = new Set(["text", "varchar", "char"]);

/**
 * Classifies a column type change using documented PostgreSQL behaviour. Anything not covered is
 * `unknown` and is treated as a rewrite risk rather than assumed safe.
 */
export function classifyTypeChange(from: string, to: string, hasUsing: boolean): TypeChangeClass {
  if (from === to) return "same";
  const a = parseRenderedType(from);
  const b = parseRenderedType(to);
  if (a.array !== b.array) return hasUsing ? "lossy_conversion" : "needs_using";
  if (a.base === b.base) {
    if (a.base === "varchar" || a.base === "char") {
      const [n] = a.mods;
      const [m] = b.mods;
      if (m === undefined) return a.base === "varchar" ? "metadata_only" : "rewrite_widening";
      if (n === undefined) return "narrowing";
      return m >= n ? (a.base === "varchar" ? "metadata_only" : "rewrite_widening") : "narrowing";
    }
    if (a.base === "numeric") {
      const [p1, s1 = 0] = a.mods;
      const [p2, s2 = 0] = b.mods;
      if (p2 === undefined) return "metadata_only";
      if (p1 === undefined) return "narrowing";
      if (s2 === s1 && p2 >= p1) return "metadata_only";
      if (s2 >= s1 && p2 - s2 >= p1 - s1) return "rewrite_widening";
      return "narrowing";
    }
    if (a.base === "timestamp" || a.base === "timestamptz" || a.base === "time") return (b.mods[0] ?? 6) >= (a.mods[0] ?? 6) ? "rewrite_widening" : "narrowing";
    return "rewrite_widening";
  }
  const ia = INT_RANK[a.base];
  const ib = INT_RANK[b.base];
  if (ia && ib) return ib > ia ? "rewrite_widening" : "narrowing";
  if ((ia || a.base === "numeric") && b.base === "numeric") return b.mods[0] === undefined || (b.mods[0] - (b.mods[1] ?? 0) >= 10 && ia !== undefined) ? "rewrite_widening" : "narrowing";
  if (a.base === "numeric" && ib) return "narrowing";
  if (ia && (b.base === "real" || b.base === "double precision")) return b.base === "double precision" || ia < 2 ? "rewrite_widening" : "narrowing";
  if (a.base === "varchar" && b.base === "text") return "metadata_only";
  if (a.base === "text" && b.base === "varchar") return b.mods.length ? "narrowing" : "metadata_only";
  if (TEXTUAL.has(a.base) && TEXTUAL.has(b.base)) return "rewrite_widening";
  if ((ia || a.base === "numeric" || a.base === "boolean" || a.base === "uuid" || a.base === "date" || a.base.startsWith("timestamp")) && TEXTUAL.has(b.base)) return b.mods.length ? "narrowing" : "rewrite_widening";
  if (TEXTUAL.has(a.base) && !TEXTUAL.has(b.base)) return hasUsing ? "lossy_conversion" : "needs_using";
  if (a.base === "timestamp" && b.base === "timestamptz") return "lossy_conversion";
  if (a.base === "timestamptz" && b.base === "timestamp") return "lossy_conversion";
  if (a.base === "json" && b.base === "jsonb") return "rewrite_widening";
  if (a.base === "date" && b.base.startsWith("timestamp")) return "rewrite_widening";
  return hasUsing ? "unknown" : "needs_using";
}
