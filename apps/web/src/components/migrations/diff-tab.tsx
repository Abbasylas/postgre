"use client";
import { useMemo } from "react";
import { diffLines } from "diff";
import type { AnalysisResult } from "@mrs/core/features/analysis/pipeline";
import type { SchemaModel } from "@mrs/core/features/schema/model";
import { renderModelDdl } from "@mrs/core/features/schema/render-ddl";
import { DiffGlyph } from "@/components/shared/ui";

const KIND: Record<string, "added" | "removed" | "modified" | "renamed"> = {};
const kindOf = (k: string): "added" | "removed" | "modified" | "renamed" => (k.endsWith("added") ? "added" : k.endsWith("removed") ? "removed" : k.endsWith("renamed") ? "renamed" : (KIND[k] ?? "modified"));

export function DiffTab({ result, baseline }: { result: AnalysisResult; baseline: SchemaModel | null }) {
  const { changes } = result.diff;
  const lines = useMemo(() => {
    if (!baseline) return null;
    return diffLines(renderModelDdl(baseline), renderModelDdl(result.proposedSchema)).flatMap((p) => p.value.replace(/\n$/, "").split("\n").map((t) => ({ t, k: p.added ? "+" : p.removed ? "−" : " " })));
  }, [baseline, result.proposedSchema]);
  const changed = lines?.filter((l) => l.k !== " ").length ?? 0;
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="card" aria-labelledby="chg">
        <h2 id="chg" className="h3" style={{ fontSize: 17 }}>Schema changes <span className="faint mono">({changes.length})</span></h2>
        {changes.length === 0 ? <p className="muted" style={{ marginTop: 8 }}>This migration does not change the modelled schema.</p> : (
          <ul style={{ listStyle: "none", padding: 0, marginTop: 10, display: "grid", gap: 6 }}>
            {changes.map((c, i) => {
              const k = kindOf(c.kind);
              return (
                <li key={i} className={k === "added" ? "d-add" : k === "removed" ? "d-rem" : k === "renamed" ? "d-ren" : "d-mod"} style={{ padding: "8px 12px", borderRadius: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <DiffGlyph kind={k} />
                  <span className="mono nm" style={{ fontSize: 13 }}>{c.name}</span>
                  <span className="muted" style={{ fontSize: 13 }}>{c.summary}</span>
                  {c.before !== undefined && c.after !== undefined && <span className="mono faint" style={{ fontSize: 12 }}>{c.before} → {c.after}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="card" aria-labelledby="ddl">
        <h2 id="ddl" className="h3" style={{ fontSize: 17 }}>DDL diff <span className="faint">(baseline → proposed, canonical form)</span></h2>
        {!lines ? <p className="muted">The baseline schema is not available.</p> : changed === 0 ? <p className="muted" style={{ marginTop: 8 }}>No difference.</p> : (
          <pre className="code" style={{ marginTop: 10, padding: 0 }} aria-label="Unified DDL diff">
            {lines.map((l, i) => <div key={i} style={{ display: "flex", padding: "0 12px", background: l.k === "+" ? "rgba(255,255,255,.08)" : l.k === "−" ? "repeating-linear-gradient(135deg,rgba(255,255,255,.05) 0 2px,transparent 2px 6px)" : undefined, opacity: l.k === "−" ? 0.7 : 1 }}><span aria-hidden="true" style={{ width: 22, color: l.k === " " ? "#6b6b74" : "#fff", fontWeight: 700 }}>{l.k}</span><span style={{ textDecoration: l.k === "−" ? "line-through" : undefined }}>{l.t || " "}</span></div>)}
          </pre>
        )}
      </section>
    </div>
  );
}
