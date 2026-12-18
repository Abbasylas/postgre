"use client";
import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { AnalysisResult } from "@mrs/core/features/analysis/pipeline";
import type { SchemaModel } from "@mrs/core/features/schema/model";

const ErMap = dynamic(() => import("@/components/schema/er-map"), { ssr: false, loading: () => <div className="skeleton" style={{ height: 560 }} /> });

export function MapTab({ result, baseline }: { result: AnalysisResult; baseline: SchemaModel | null }) {
  const changedColumns = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const c of result.diff.changes) if (c.objectKind === "column" && c.table) (out[c.table] ??= []).push(c.name.split(".").pop() ?? c.name);
    return out;
  }, [result.diff.changes]);
  return (
    <section className="card" aria-labelledby="mp">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 id="mp" className="h3" style={{ fontSize: 17 }}>Proposed schema</h2>
        <p className="faint" style={{ fontSize: 13 }}><span className="mono">+</span> added · <span className="mono">~</span> modified · <span className="mono">→</span> renamed · <span className="mono">−</span> removed (dashed ghost)</p>
      </div>
      <div style={{ marginTop: 12 }}>
        <ErMap model={result.proposedSchema} baseline={baseline ?? undefined} tableStatus={result.diff.tableStatus} fkStatus={result.diff.fkStatus} changedColumns={changedColumns} />
      </div>
    </section>
  );
}
