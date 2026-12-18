import type { AnalysisResult } from "@/features/analysis/pipeline";
import type { CompatResult } from "@/features/compat/simulate";

/** Everything a report needs. Pure data in, string out: no I/O, so it is trivially testable. */
export interface ReportInput {
  projectName: string;
  migrationName: string;
  environment: string;
  pgVersion: number;
  versionNumber: number;
  sql: string;
  result: AnalysisResult;
  compat: CompatResult | null;
  generatedAt: string;
  mode: "demo" | "postgres";
}

export const REPORT_EVIDENCE = "Static analysis only. No SQL was executed against any database.";

export function esc(s: unknown): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Makes arbitrary text safe inside a `-- ` SQL comment (no newline can end the comment early). */
const sqlComment = (s: string): string => s.replace(/\r?\n|\r/g, " ").replace(/\*\//g, "* /");

export function renderReportSql(i: ReportInput): string {
  const r = i.result;
  const head = [
    `-- Migration Rehearsal Studio — ${sqlComment(i.migrationName)} (v${i.versionNumber})`,
    `-- Project: ${sqlComment(i.projectName)} · PostgreSQL ${i.pgVersion} · ${sqlComment(i.environment)}`,
    `-- ${REPORT_EVIDENCE}`,
    `-- Risk score ${r.score.score}/100 (${r.score.band}) — a heuristic, not a guarantee.`,
    `-- Findings: ${r.findings.length}. Rollback feasibility: ${r.rollback.feasibility}.`,
    "",
    "-- ==== MIGRATION ====",
    i.sql.trimEnd(),
    "",
    "-- ==== SUGGESTED ROLLBACK (review before use; data is not restored by structure-only steps) ====",
    r.rollback.sql.trimEnd() || "-- (no rollback steps)",
    "",
  ];
  return head.join("\n");
}

const badge = (sev: string) => `<span class="sev sev-${esc(sev)}">${esc(sev)}</span>`;

export function renderReportHtml(i: ReportInput): string {
  const r = i.result;
  const findings = r.findings.length
    ? r.findings
        .map(
          (f) => `<tr><td>${badge(f.severity)}</td><td><strong>${esc(f.title)}</strong> <code>${esc(f.ruleId)}</code>${f.conditional ? " <em>(conditional)</em>" : ""}${f.indeterminate ? " <em>(indeterminate)</em>" : ""}<p>${esc(f.explanation)}</p><p><b>Consequences:</b> ${esc(f.consequences)}</p><p><b>Recommendation:</b> ${esc(f.recommendation)}</p>${f.saferSql ? `<pre>${esc(f.saferSql)}</pre>` : ""}</td><td>${f.statementIndex === null ? "—" : `#${f.statementIndex + 1}`}</td></tr>`,
        )
        .join("")
    : `<tr><td colspan="3">No findings. This is not a guarantee of safety: see limitations.</td></tr>`;
  const stmts = r.statements
    .map((s) => `<tr><td>#${s.index + 1}</td><td><code>${esc(s.kind)}</code></td><td>${esc(s.status)}${s.message ? `<br><small>${esc(s.message)}</small>` : ""}</td><td>${s.lock ? esc(s.lock.mode) : "—"}</td></tr>`)
    .join("");
  const validations = r.validations.map((v) => `<tr><td>${esc(v.kind)}</td><td>${esc(v.title)}</td><td>${esc(v.status)}${v.details ? `<br><small>${esc(v.details)}</small>` : ""}</td></tr>`).join("");
  const rollback = r.rollback.steps.length ? `<pre>${esc(r.rollback.sql)}</pre>` : "<p>No rollback steps.</p>";
  const compat = i.compat
    ? `<h2>Rollout simulation <small>(${esc(i.compat.evidence.replace("_", " "))})</small></h2><table><thead><tr><th>Stage</th><th>Checks</th><th>Failed</th></tr></thead><tbody>${i.compat.stages
        .map((s) => `<tr><td>${esc(s.label)}</td><td>${s.checks.length}</td><td>${s.failed}</td></tr>`)
        .join("")}</tbody></table>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${esc(i.migrationName)} — migration report</title><style>
body{font:14px/1.5 system-ui,sans-serif;color:#111;max-width:860px;margin:2rem auto;padding:0 1rem}h1{font-size:1.6rem}h2{margin-top:2rem;border-bottom:1px solid #ccc;padding-bottom:.25rem}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:.4rem;text-align:left;vertical-align:top}pre{background:#f4f4f4;padding:.75rem;overflow:auto;white-space:pre-wrap}
.sev{display:inline-block;padding:0 .5rem;border:1px solid #111;border-radius:999px;font-size:.75rem;text-transform:uppercase}.sev-critical,.sev-high{background:#B92700;color:#fff;border-color:#B92700}
.note{border:1px solid #111;padding:.75rem;border-radius:8px}@media print{body{margin:0}h2{break-after:avoid}tr{break-inside:avoid}}</style></head><body>
<h1>${esc(i.migrationName)} <small>v${i.versionNumber}</small></h1>
<p>${esc(i.projectName)} · PostgreSQL ${i.pgVersion} · ${esc(i.environment)} · generated ${esc(i.generatedAt)}${i.mode === "demo" ? " · demo data" : ""}</p>
<p class="note"><b>${esc(REPORT_EVIDENCE)}</b> The risk score is a heuristic summary of findings (formula ${esc(r.score.formulaVersion)}), not a prediction or guarantee.</p>
<h2>Risk: ${r.score.score}/100 — ${esc(r.score.band)}</h2><p>${esc(r.score.disclaimer)}</p>
<p>Rollback feasibility: <b>${esc(r.rollback.feasibility)}</b>${r.rollback.requiresBackup ? " — a backup is required to restore data." : ""}</p>
<h2>Findings (${r.findings.length})</h2><table><thead><tr><th>Severity</th><th>Finding</th><th>Statement</th></tr></thead><tbody>${findings}</tbody></table>
<h2>Statements</h2><table><thead><tr><th>#</th><th>Kind</th><th>Status</th><th>Documented lock</th></tr></thead><tbody>${stmts}</tbody></table>
<h2>Validation</h2><table><thead><tr><th>Kind</th><th>Check</th><th>Status</th></tr></thead><tbody>${validations}</tbody></table>
<h2>Suggested rollback</h2>${rollback}${r.rollback.warnings.map((w) => `<p>⚠ ${esc(w)}</p>`).join("")}
${compat}
<h2>Limitations</h2><ul>${r.limitations.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
<h2>Migration SQL</h2><pre>${esc(i.sql)}</pre>
</body></html>`;
}
