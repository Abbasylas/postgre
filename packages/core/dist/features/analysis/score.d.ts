import type { Finding, Severity } from "./rules/types";
export declare const RULESET_VERSION = "2026.12.1";
export declare const WEIGHTS: Record<Severity, number>;
export declare const CONDITIONAL_FACTOR = 0.6;
export declare const FLOORS: {
    severity: Severity;
    floor: number;
}[];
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
export declare const bandOf: (score: number) => RiskBand;
/**
 * Heuristic 0–100 score:
 *   points(finding) = weight[severity] × (conditional ? 0.6 : 1)
 *   score = min(100, round(Σ points)), raised to the floor of the worst severity present
 * Unsupported or opaque statements are findings (medium) and therefore add points: unknown is not safe.
 * It ranks migrations for attention. It is not a prediction and not a guarantee of safety.
 */
export declare function scoreFindings(findings: Finding[]): RiskScore;
