"use client";
import { useMemo, useState } from "react";
import type { CompatResult, RolloutStage } from "@mrs/core/features/compat/simulate";
import { api } from "@/lib/api";
import type { AppVersionRow } from "@/lib/dto";
import { Evidence } from "@/components/shared/ui";
import { useAction } from "@/components/shared/use-action";

interface Props {
  migrationId: string;
  compat: CompatResult | null;
  rollout: RolloutStage[];
  appVersions: AppVersionRow[];
  statementCount: number;
  onSaved: () => Promise<void>;
}

export function RolloutTab({ migrationId, compat, rollout, appVersions, statementCount, onSaved }: Props) {
  const name = (id: string) => appVersions.find((v) => v.id === id)?.name ?? id;
  const [sel, setSel] = useState<{ stage: number; version: string } | null>(null);
  const failing = compat?.firstFailingStage ?? null;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {compat ? (
        <>
          <section className="card" aria-labelledby="ro-h">
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <h2 id="ro-h" className="h3" style={{ fontSize: 17 }}>Application versions × rollout stages</h2><Evidence kind="static_simulation" />
            </div>
            <p className="muted" style={{ marginTop: 6 }}>
              {compat.failed === 0 ? "Every query is expected to work at every stage." : <><strong>{compat.failed}</strong> of {compat.total} checks are expected to fail{failing !== null ? <>, first at stage {failing + 1} “{compat.stages[failing]?.label}”</> : null}.</>} Expected behaviour derived from the schema model — no SQL was executed.
            </p>
            <div className="scroll-x" style={{ marginTop: 14 }}>
              <table className="t" aria-label="Rollout matrix">
                <thead><tr><th>Version</th>{compat.stages.map((s) => <th key={s.index} style={{ minWidth: 120 }}>{s.index + 1}. {s.label}</th>)}</tr></thead>
                <tbody>
                  {appVersions.filter((v) => compat.stages.some((s) => s.active.includes(v.id))).map((v) => (
                    <tr key={v.id}>
                      <td><strong>{v.name}</strong></td>
                      {compat.stages.map((s) => {
                        const active = s.active.includes(v.id);
                        const checks = s.checks.filter((c) => c.versionId === v.id);
                        const fails = checks.filter((c) => c.status === "fail");
                        const selected = sel?.stage === s.index && sel.version === v.id;
                        if (!active) return <td key={s.index}><div className="sunken" style={{ border: "1px dotted var(--line2)", minHeight: 46, display: "grid", placeItems: "center", color: "var(--ink3)", fontSize: 12 }}>not running</div></td>;
                        return (
                          <td key={s.index}>
                            <button type="button" onClick={() => setSel({ stage: s.index, version: v.id })} aria-pressed={selected} aria-label={`${v.name} at stage ${s.index + 1}: ${fails.length ? "Fail" : "Pass"}`} className={`${fails.length ? "cell-fail" : "cell-pass"} ${selected ? "cell-sel" : ""}`} style={{ width: "100%", border: fails.length ? 0 : undefined }}>
                              {fails.length ? <span>Fail<br /><span className="mono" style={{ fontSize: 12 }}>{fails[0]?.sqlstate}</span></span> : "Pass"}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  <tr><td className="faint" style={{ fontSize: 12 }}>Documented lock</td>{compat.stages.map((s) => <td key={s.index}>{s.lock ? <span className={`pill ${s.lock.mode === "ACCESS EXCLUSIVE" ? "unknown" : ""}`} title={s.lock.note}>{s.lock.mode}</span> : <span className="faint">—</span>}</td>)}</tr>
                </tbody>
              </table>
            </div>
          </section>

          {sel && <Detail compat={compat} sel={sel} name={name} />}

          {compat.trackedColumns.length > 0 && (
            <section className="card" aria-labelledby="tc">
              <h2 id="tc" className="h3" style={{ fontSize: 17 }}>Column lifecycle</h2>
              <div className="scroll-x" style={{ marginTop: 10 }}><table className="t"><thead><tr><th>Column</th>{compat.stages.map((s) => <th key={s.index}>{s.index + 1}</th>)}</tr></thead><tbody>
                {compat.trackedColumns.map((c) => <tr key={c.key}><td className="mono">{c.key}</td>{c.stages.map((st, i) => <td key={i}><span className="mono" style={{ display: "block", padding: "6px 8px", borderRadius: 10, fontSize: 11, textAlign: "center", border: st.present ? (st.nullable ? "1.5px dashed var(--ctl)" : "1.5px solid var(--ctl)") : "1.5px dotted var(--line2)", color: st.present ? "var(--ink)" : "var(--ink3)" }}>{st.present ? (st.nullable ? "nullable" : "present") : "absent"}</span></td>)}</tr>)}
              </tbody></table></div>
            </section>
          )}
          {compat.unparsedQueries.length > 0 && <section className="card-flat"><strong>Queries that could not be parsed</strong><ul>{compat.unparsedQueries.map((u, i) => <li key={i} className="mono" style={{ fontSize: 12 }}>{name(u.versionId)} · {u.query}: {u.message}</li>)}</ul></section>}
        </>
      ) : (
        <section className="card-flat">
          <h2 className="h3" style={{ fontSize: 17 }}>No rollout simulation yet</h2>
          <p className="muted" style={{ marginTop: 6 }}>Add application versions to the project (the queries each release runs), define the rollout stages below, then re-run the analysis. Everything is static: nothing is executed.</p>
        </section>
      )}
      <StageEditor migrationId={migrationId} rollout={rollout} appVersions={appVersions} statementCount={statementCount} onSaved={onSaved} />
    </div>
  );
}

function Detail({ compat, sel, name }: { compat: CompatResult; sel: { stage: number; version: string }; name: (id: string) => string }) {
  const stage = compat.stages[sel.stage];
  const checks = stage?.checks.filter((c) => c.versionId === sel.version) ?? [];
  const cross = stage?.cross.filter((c) => c.writer === sel.version || c.reader === sel.version) ?? [];
  const failed = checks.some((c) => c.status === "fail");
  return (
    <section className="card" style={failed ? { boxShadow: "0 0 0 2px var(--fail)" } : undefined} aria-labelledby="det" aria-live="polite">
      <h2 id="det" className="h3" style={{ fontSize: 17 }}>{name(sel.version)} at stage {sel.stage + 1}: {stage?.label}</h2>
      <p className="faint" style={{ fontSize: 13 }}>Expected, from the schema model. Not observed on a database.</p>
      <ul style={{ listStyle: "none", padding: 0, marginTop: 10, display: "grid", gap: 10 }}>
        {checks.map((c, i) => (
          <li key={i} className="sunken" style={{ padding: 12 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><strong>{c.query}</strong><span className={`pill ${c.status === "fail" ? "fail" : ""}`}>{c.status === "fail" ? "Fail" : c.status === "pass" ? "Pass" : "Unknown"}</span>{c.sqlstate && <span className="mono pill">SQLSTATE {c.sqlstate}</span>}{c.condition && <span className="faint">{c.condition}</span>}</div>
            {c.message && <p style={{ marginTop: 6 }}>{c.message}</p>}
            <pre className="code" style={{ marginTop: 8 }}>{highlight(c.sql, c.identifier)}</pre>
          </li>
        ))}
        {cross.map((c, i) => (
          <li key={`x${i}`} className="sunken" style={{ padding: 12 }}>
            <strong>{name(c.writer)} writes → {name(c.reader)} reads</strong> <span className={`pill ${c.status === "fail" ? "fail" : ""}`}>{c.status === "fail" ? "Fail" : c.status === "pass" ? "Pass" : "Unknown"}</span>{c.heuristic && <span className="pill dashed" style={{ marginLeft: 6 }}>heuristic</span>}
            {c.message && <p style={{ marginTop: 6 }}>{c.message}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function highlight(sql: string, ident?: string) {
  if (!ident) return sql;
  const parts = sql.split(new RegExp(`(\\b${ident.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b)`, "g"));
  return parts.map((p, i) => (p === ident ? <span key={i} className="bad">{p}</span> : p));
}

function StageEditor({ migrationId, rollout, appVersions, statementCount, onSaved }: Pick<Props, "migrationId" | "rollout" | "appVersions" | "statementCount" | "onSaved">) {
  const [stages, setStages] = useState<RolloutStage[]>(rollout);
  const { run, pending, error } = useAction();
  const dirty = useMemo(() => JSON.stringify(stages) !== JSON.stringify(rollout), [stages, rollout]);
  const set = (i: number, patch: Partial<RolloutStage>) => setStages(stages.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  async function save() {
    const ok = await run(async () => {
      await api(`/api/migrations/${migrationId}/rollout`, { method: "PUT", body: { stages } });
      await api(`/api/migrations/${migrationId}/analyze`, { method: "POST" });
    }, { refresh: false });
    if (ok !== undefined || !error) await onSaved();
  }
  return (
    <section className="card" aria-labelledby="se">
      <h2 id="se" className="h3" style={{ fontSize: 17 }}>Rollout plan</h2>
      <p className="muted" style={{ marginTop: 4 }}>Each stage runs a range of migration statements (1–{statementCount}) or none (deploy only), while the chosen application versions serve traffic.</p>
      {appVersions.length === 0 && <p className="hint" style={{ marginTop: 8 }}>This project has no application versions yet. Add them on the project page.</p>}
      <ol style={{ listStyle: "none", padding: 0, marginTop: 12, display: "grid", gap: 10 }}>
        {stages.map((s, i) => (
          <li key={i} className="sunken" style={{ padding: 12, display: "grid", gap: 10 }}>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(min(140px,100%),1fr) 90px 90px auto", gap: 8, alignItems: "end" }}>
              <div className="field"><label htmlFor={`sl-${i}`}>Stage {i + 1} label</label><input id={`sl-${i}`} className="input" value={s.label} onChange={(e) => set(i, { label: e.target.value })} /></div>
              <div className="field"><label htmlFor={`sf-${i}`}>From stmt</label><input id={`sf-${i}`} className="input mono" inputMode="numeric" value={s.statements ? s.statements[0] + 1 : ""} onChange={(e) => { const n = Number(e.target.value); set(i, { statements: e.target.value === "" ? null : [Math.max(0, n - 1), Math.max(0, (s.statements?.[1] ?? n - 1))] }); }} /></div>
              <div className="field"><label htmlFor={`st-${i}`}>To stmt</label><input id={`st-${i}`} className="input mono" inputMode="numeric" value={s.statements ? s.statements[1] + 1 : ""} onChange={(e) => { const n = Number(e.target.value); set(i, { statements: e.target.value === "" ? null : [Math.max(0, (s.statements?.[0] ?? n - 1)), Math.max(0, n - 1)] }); }} /></div>
              <button type="button" className="sbtn danger" onClick={() => setStages(stages.filter((_, k) => k !== i))}>Remove</button>
            </div>
            <fieldset style={{ border: 0, padding: 0, display: "flex", gap: 14, flexWrap: "wrap" }}><legend className="hint" style={{ marginBottom: 4 }}>Serving traffic</legend>
              {appVersions.map((v) => <label key={v.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}><input type="checkbox" checked={s.active.includes(v.id)} onChange={(e) => set(i, { active: e.target.checked ? [...s.active, v.id] : s.active.filter((x) => x !== v.id) })} />{v.name}</label>)}
            </fieldset>
          </li>
        ))}
      </ol>
      {error && <p className="err" role="alert" style={{ marginTop: 8 }}>{error.message}</p>}
      <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
        <button type="button" className="sbtn" onClick={() => setStages([...stages, { label: `Stage ${stages.length + 1}`, statements: null, active: appVersions[0] ? [appVersions[0].id] : [] }])}>Add stage</button>
        <button type="button" className="pbtn noarrow" disabled={pending || !dirty} onClick={save}>{pending ? "Saving…" : "Save and re-analyse"}</button>
      </div>
    </section>
  );
}
