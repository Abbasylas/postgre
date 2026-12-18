import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";
import type { Severity } from "@mrs/core/features/analysis/rules/types";
import type { RiskBand } from "@mrs/core/features/analysis/score";

export function PrimaryLink({ href, children, noArrow }: { href: string; children: ReactNode; noArrow?: boolean }) {
  return (
    <Link href={href} className={`pbtn ${noArrow ? "noarrow" : ""}`}>
      {children}
      {!noArrow && <span className="arr"><Icon.Arrow /></span>}
    </Link>
  );
}

const SEV_LABEL: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low", info: "Info" };

/** Never relies on hue alone: the label (and ◆ for critical) carries the meaning. */
export function SeverityBadge({ severity }: { severity: Severity }) {
  return <span className={`sev sev-${severity}`}>{severity === "critical" && <span aria-hidden="true">◆</span>}{SEV_LABEL[severity]}</span>;
}

export const accentFor = (s: Severity): string => (s === "critical" || s === "high" ? "accent-high" : s === "medium" ? "accent-medium" : "");

export function BandPill({ band, score }: { band: RiskBand | null; score?: number | null }) {
  if (!band) return <span className="pill dashed">Not analysed</span>;
  const loud = band === "high" || band === "critical";
  return <span className={`pill ${loud ? "fail" : band === "moderate" ? "soft" : ""}`}>{score != null && <span className="mono">{score}</span>}{band}</span>;
}

export function Conditional() {
  return <span className="pill dashed" title="Depends on data or table size; no database statistics available.">conditional</span>;
}
export function Unknown() {
  return <span className="pill unknown" title="The engine could not determine the effect of this statement. It is never treated as safe.">unknown</span>;
}
export function Evidence({ kind }: { kind: "static_analysis" | "static_simulation" | "heuristic" | "expected" }) {
  const label = { static_analysis: "Static analysis", static_simulation: "Static simulation", heuristic: "Heuristic", expected: "Expected" }[kind];
  return <span className="pill dashed" title="Computed from the SQL text and the schema model. No SQL was executed.">{label}</span>;
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card-flat" style={{ textAlign: "center", padding: "48px 24px" }}>
      <h3 className="h3">{title}</h3>
      {children && <p className="muted" style={{ maxWidth: 520, margin: "8px auto 0" }}>{children}</p>}
      {action && <div style={{ marginTop: 20, display: "flex", justifyContent: "center" }}>{action}</div>}
    </div>
  );
}

export function ErrorNotice({ title = "Something went wrong", message, code }: { title?: string; message: string; code?: string }) {
  return (
    <div role="alert" className="card-flat" style={{ borderColor: "var(--fail-bd)", background: "var(--fail-soft)", color: "var(--fail-text)" }}>
      <strong>{title}</strong>
      <p style={{ marginTop: 4 }}>{message}</p>
      {code && <p className="mono" style={{ fontSize: 12, marginTop: 6 }}>{code}</p>}
    </div>
  );
}

export function Skeleton({ h = 16, w = "100%" }: { h?: number; w?: number | string }) {
  return <div className="skeleton" style={{ height: h, width: w }} aria-hidden="true" />;
}

/** Glossary term with a native tooltip, so the explanation is reachable by keyboard and touch via the abbr title. */
const GLOSSARY: Record<string, string> = {
  "ACCESS EXCLUSIVE": "The strongest table lock: blocks all reads and writes on the table until the statement finishes.",
  "table rewrite": "PostgreSQL copies every row into a new file. Time grows with table size and the table is locked meanwhile.",
  "NOT VALID": "Adds a constraint without checking existing rows, so it takes only a brief lock. VALIDATE CONSTRAINT checks them later with a weaker lock.",
  CONCURRENTLY: "Builds an index without blocking writes. Cannot run inside a transaction block and can leave an INVALID index if it fails.",
  SQLSTATE: "The five-character error code PostgreSQL returns, e.g. 42703 = undefined_column.",
  CASCADE: "Also drops every object that depends on the target.",
  search_path: "The ordered list of schemas used to resolve unqualified names.",
  PITR: "Point-in-time recovery: restoring a base backup and replaying WAL up to a chosen moment.",
};
export function Term({ children }: { children: string }) {
  const def = GLOSSARY[children];
  return def ? <abbr title={def} style={{ textDecorationStyle: "dotted", textUnderlineOffset: 3 }}>{children}</abbr> : <>{children}</>;
}

export function DiffGlyph({ kind }: { kind: "added" | "removed" | "modified" | "renamed" | "unchanged" }) {
  const g = { added: "+", removed: "−", modified: "~", renamed: "→", unchanged: "" }[kind];
  const label = { added: "Added", removed: "Removed", modified: "Modified", renamed: "Renamed", unchanged: "Unchanged" }[kind];
  return kind === "unchanged" ? null : <span className="glyph" role="img" aria-label={label} title={label}>{g}</span>;
}
