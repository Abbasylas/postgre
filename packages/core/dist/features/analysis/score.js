"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bandOf = exports.FLOORS = exports.CONDITIONAL_FACTOR = exports.WEIGHTS = exports.RULESET_VERSION = void 0;
exports.scoreFindings = scoreFindings;
exports.RULESET_VERSION = "2026.12.1";
exports.WEIGHTS = { critical: 40, high: 20, medium: 8, low: 2, info: 0 };
exports.CONDITIONAL_FACTOR = 0.6;
exports.FLOORS = [
    { severity: "critical", floor: 80 },
    { severity: "high", floor: 50 },
];
const bandOf = (score) => (score >= 80 ? "critical" : score >= 50 ? "high" : score >= 20 ? "moderate" : "low");
exports.bandOf = bandOf;
/**
 * Heuristic 0–100 score:
 *   points(finding) = weight[severity] × (conditional ? 0.6 : 1)
 *   score = min(100, round(Σ points)), raised to the floor of the worst severity present
 * Unsupported or opaque statements are findings (medium) and therefore add points: unknown is not safe.
 * It ranks migrations for attention. It is not a prediction and not a guarantee of safety.
 */
function scoreFindings(findings) {
    const contributions = findings
        .map((f) => ({ findingId: f.id, ruleId: f.ruleId, severity: f.severity, points: exports.WEIGHTS[f.severity] * (f.conditional ? exports.CONDITIONAL_FACTOR : 1) }))
        .filter((c) => c.points > 0);
    const rawPoints = contributions.reduce((n, c) => n + c.points, 0);
    let score = Math.min(100, Math.round(rawPoints));
    let floorApplied;
    for (const { severity, floor } of exports.FLOORS) {
        if (findings.some((f) => f.severity === severity) && score < floor) {
            score = floor;
            floorApplied = severity;
            break;
        }
        if (findings.some((f) => f.severity === severity))
            break;
    }
    return {
        score,
        band: (0, exports.bandOf)(score),
        rawPoints: Math.round(rawPoints * 10) / 10,
        contributions,
        floorApplied,
        capped: rawPoints > 100,
        formulaVersion: exports.RULESET_VERSION,
        disclaimer: "Heuristic, not a guarantee of safety. The score ranks migrations by what static analysis found; it is not based on table sizes, row counts or measured lock times.",
    };
}
