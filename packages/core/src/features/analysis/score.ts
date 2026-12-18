import type { Finding, Severity } from "./rules/types";

export const RULESET_VERSION = "2026.12.1";

export const WEIGHTS: Record<Severity, number> = { critical: 40, high: 20, medium: 8, low: 2, info: 0 };
export const CONDITIONAL_FACTOR = 0.6;
export const FLOORS: { severity: Severity; floor: number }[] = [
  { severity: "critical", floor: 80 },
  { severity: "high", floor: 50 },
];

export type RiskBand = "low" | "moderate" | "high" | "critical";

export interface ScoreContribution {
  findingId: string;
  ruleId: string;
  severity: Severity;
  points: number;
}

export interface RiskScore {
  score: number;
  band: RiskBand;
  /** Sum before the cap and floors are applied. */
  rawPoints: number;
  contributions: ScoreContribution[];
  floorApplied?: Severity;
  capped: boolean;
  formulaVersion: string;
  disclaimer: string;
}

export const bandOf = (score: number): RiskBand => (score >= 80 ? "critical" : score >= 50 ? "high" : score >= 20 ? "moderate" : "low");

/**
 * Heuristic 0–100 score:
 *   points(finding) = weight[severity] × (conditional ? 0.6 : 1)
 *   score = min(100, round(Σ points)), raised to the floor of the worst severity present
 * Unsupported or opaque statements are findings (medium) and therefore add points: unknown is not safe.
 * It ranks migrations for attention. It is not a prediction and not a guarantee of safety.
 */
export function scoreFindings(findings: Finding[]): RiskScore {
  const contributions = findings
    .map((f) => ({ findingId: f.id, ruleId: f.ruleId, severity: f.severity, points: WEIGHTS[f.severity] * (f.conditional ? CONDITIONAL_FACTOR : 1) }))
    .filter((c) => c.points > 0);
  const rawPoints = contributions.reduce((n, c) => n + c.points, 0);
  let score = Math.min(100, Math.round(rawPoints));
  let floorApplied: Severity | undefined;
  for (const { severity, floor } of FLOORS) {
    if (findings.some((f) => f.severity === severity) && score < floor) {
      score = floor;
      floorApplied = severity;
      break;
    }
    if (findings.some((f) => f.severity === severity)) break;
  }
  return {
    score,
    band: bandOf(score),
    rawPoints: Math.round(rawPoints * 10) / 10,
    contributions,
    floorApplied,
    capped: rawPoints > 100,
    formulaVersion: RULESET_VERSION,
    disclaimer: "Heuristic, not a guarantee of safety. The score ranks migrations by what static analysis found; it is not based on table sizes, row counts or measured lock times.",
  };
}
