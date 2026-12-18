"use client";
import type { AnalysisResult } from "@mrs/core/features/analysis/pipeline";

export function DepsTab({ result }: { result: AnalysisResult }) {
  const d = result.dependencies;
  const impacts = d.impacts.filter((i) => i.direct.length || i.indirect.length);
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="card" aria-labelledby="ord">
        <h2 id="ord" className="h3" style={{ fontSize: 17 }}>Statement order</h2>
        {d.ordering.issues.length === 0 ? <p className="muted" style={{ marginTop: 8 }}>No ordering problems found between statements.</p> : (
          <>
            <ul style={{ marginTop: 8, paddingLeft: 18 }}>{d.ordering.issues.map((o, i) => <li key={i}>{o.message}</li>)}</ul>
            <p className="mono" style={{ marginTop: 10 }}>Script: {d.ordering.scriptOrder.map((n) => n + 1).join(" → ")} <br />Suggested: {d.ordering.suggestedOrder.map((n) => n + 1).join(" → ")}</p>
          </>
        )}
      </section>
      <section className="card" aria-labelledby="imp">
        <h2 id="imp" className="h3" style={{ fontSize: 17 }}>Objects affected by each statement <span className="faint mono">graph: {d.graph.nodes} nodes · {d.graph.edges} edges</span></h2>
        {impacts.length === 0 ? <p className="muted" style={{ marginTop: 8 }}>No dependent objects are affected.</p> : (
          <ul style={{ listStyle: "none", padding: 0, marginTop: 10, display: "grid", gap: 12 }}>
            {impacts.map((i) => (
              <li key={i.stmt} className="sunken" style={{ padding: 14 }}>
                <strong>Statement #{i.stmt + 1}</strong> <span className="faint">changes {i.targets.map((t) => t.label).join(", ")}</span>
                {i.direct.length > 0 && <><p className="eyebrow" style={{ marginTop: 10 }}>Directly affected</p><ul className="mono" style={{ fontSize: 13, paddingLeft: 18 }}>{i.direct.map((o) => <li key={o.id}>{o.label} <span className="faint">({o.kind}, via {o.via})</span></li>)}</ul></>}
                {i.indirect.length > 0 && <><p className="eyebrow" style={{ marginTop: 10 }}>Indirectly affected</p><ul className="mono" style={{ fontSize: 13, paddingLeft: 18 }}>{i.chains.map((c, k) => <li key={k}>{c.join(" → ")}</li>)}</ul></>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {d.invalidated.length > 0 && (
        <section className="card" aria-labelledby="inv">
          <h2 id="inv" className="h3" style={{ fontSize: 17 }}>Relationships this migration invalidates</h2>
          <div className="scroll-x" style={{ marginTop: 8 }}><table className="t"><thead><tr><th>Stmt</th><th>From</th><th>To</th><th>Why</th></tr></thead><tbody>
            {d.invalidated.map((v, i) => <tr key={i}><td className="mono">#{v.stmt + 1}</td><td className="mono">{v.from}</td><td className="mono">{v.to}</td><td>{v.reason}</td></tr>)}
          </tbody></table></div>
        </section>
      )}
    </div>
  );
}
