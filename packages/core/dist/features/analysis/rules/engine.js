"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RULE_CATALOG = void 0;
exports.runRules = runRules;
exports.scriptTracker = scriptTracker;
const catalog_1 = require("./catalog");
const types_1 = require("./types");
exports.RULE_CATALOG = catalog_1.RULES.map((r) => ({ id: r.id, category: r.category, title: r.title, description: r.description, defaultSeverity: r.defaultSeverity }));
/** Runs every enabled rule. Config can disable a rule or override its severity; findings are sorted worst first. */
function runRules(ctx, config = {}) {
    const findings = [];
    for (const rule of catalog_1.RULES) {
        const cfg = config[rule.id];
        if (cfg?.enabled === false)
            continue;
        const drafts = rule.evaluate(ctx);
        drafts.forEach((d, n) => {
            const stmt = d.stmt === null ? undefined : ctx.statements[d.stmt];
            findings.push({
                id: `${rule.id}:${d.stmt ?? "-"}:${n}`,
                ruleId: rule.id,
                category: rule.category,
                severity: cfg?.severity ?? d.severity ?? rule.defaultSeverity,
                object: d.object,
                statementIndex: d.stmt,
                sqlExcerpt: stmt ? (stmt.text.length > 400 ? `${stmt.text.slice(0, 400)}…` : stmt.text) : "",
                title: d.title,
                explanation: d.explanation,
                consequences: d.consequences,
                recommendation: d.recommendation,
                saferSql: d.saferSql,
                requiresDatabaseInfo: d.requiresDatabaseInfo ?? false,
                conditional: d.conditional ?? false,
                conditionText: d.conditionText,
                indeterminate: d.indeterminate,
            });
        });
    }
    return findings.sort((a, b) => (0, types_1.severityRank)(b.severity) - (0, types_1.severityRank)(a.severity) || (a.statementIndex ?? 0) - (b.statementIndex ?? 0));
}
/** Tracks explicit transactions and lock_timeout settings across the script. */
function scriptTracker(statements) {
    const inTxn = [];
    const lockTimeout = [];
    let txn = false;
    let timeout = false;
    for (const s of statements) {
        for (const e of s.effects) {
            if (e.kind === "transaction")
                txn = e.action === "begin" ? true : e.action === "commit" || e.action === "rollback" ? false : txn;
            if (e.kind === "session" && e.name === "lock_timeout")
                timeout = Boolean(e.value) && !/^0(ms|s)?$/.test(e.value ?? "");
        }
        inTxn[s.index] = txn;
        lockTimeout[s.index] = timeout;
    }
    return { inTransaction: (i) => inTxn[i] ?? false, lockTimeoutSetBefore: (i) => lockTimeout[i] ?? false };
}
