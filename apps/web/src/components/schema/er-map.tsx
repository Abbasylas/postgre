"use client";
import "@xyflow/react/dist/style.css";
import { useEffect, useMemo, useState } from "react";
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import ELK from "elkjs/lib/elk.bundled.js";
import type { SchemaModel, Table } from "@mrs/core/features/schema/model";
import type { ChangeStatus } from "@mrs/core/features/analysis/diff";

interface TableNodeData extends Record<string, unknown> { table: Table; status: ChangeStatus; ghost: boolean; changedCols: Set<string> }
const GLYPH: Record<ChangeStatus, string> = { added: "+", removed: "−", modified: "~", renamed: "→", unchanged: "" };
const ROW_H = 22;
const HEAD_H = 34;
const WIDTH = 230;

function TableNode({ data }: NodeProps<Node<TableNodeData>>) {
  const { table, status, ghost, changedCols } = data;
  const border = status === "removed" ? "1.5px dashed var(--fail)" : status === "added" ? "2px solid var(--ctl)" : status === "modified" || status === "renamed" ? "2px solid var(--fail)" : "1px solid var(--line2)";
  return (
    <div role="group" aria-label={`Table ${table.name}${status !== "unchanged" ? `, ${status}` : ""}`} style={{ width: WIDTH, background: "var(--card)", border, borderRadius: 14, overflow: "hidden", opacity: ghost ? 0.7 : 1, fontSize: 12 }}>
      <Handle type="target" position={Position.Left} style={{ opacity: 0 }} />
      <div style={{ height: HEAD_H, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 12px", background: "var(--sunken)", fontWeight: 600 }}>
        <span className="mono" style={{ textDecoration: ghost ? "line-through" : undefined }}>{table.schema === "public" ? table.name : `${table.schema}.${table.name}`}</span>
        {status !== "unchanged" && <span className="mono" aria-hidden style={{ color: status === "added" ? "var(--ctl)" : "var(--fail)" }}>{GLYPH[status]}</span>}
      </div>
      {table.columns.map((c) => {
        const pk = table.constraints.some((k) => k.kind === "p" && k.columns.includes(c.name));
        const fk = table.constraints.some((k) => k.kind === "f" && k.columns.includes(c.name));
        const changed = changedCols.has(c.name);
        return (
          <div key={c.id} style={{ height: ROW_H, display: "flex", justifyContent: "space-between", gap: 8, padding: "0 12px", alignItems: "center", color: changed ? "var(--fail)" : undefined, fontWeight: changed ? 600 : 400 }}>
            <span className="mono">{pk ? "◆ " : fk ? "→ " : ""}{c.name}</span>
            <span className="mono faint">{c.type}{c.nullable ? "" : " !"}</span>
          </div>
        );
      })}
      <Handle type="source" position={Position.Right} style={{ opacity: 0 }} />
    </div>
  );
}
const nodeTypes = { table: TableNode };

export interface ErMapProps {
  model: SchemaModel;
  /** Baseline model, to draw removed tables as ghosts. */
  baseline?: SchemaModel;
  tableStatus?: Record<string, ChangeStatus>;
  fkStatus?: Record<string, ChangeStatus>;
  changedColumns?: Record<string, string[]>;
  height?: number;
}

export default function ErMap({ model, baseline, tableStatus = {}, fkStatus = {}, changedColumns = {}, height = 560 }: ErMapProps) {
  const [layout, setLayout] = useState<{ nodes: Node<TableNodeData>[]; edges: Edge[] } | null>(null);
  const [failed, setFailed] = useState(false);

  const tables = useMemo(() => {
    const list: { key: string; table: Table; ghost: boolean }[] = Object.entries(model.tables).map(([key, table]) => ({ key, table, ghost: false }));
    if (baseline) for (const [key, table] of Object.entries(baseline.tables)) if (tableStatus[key] === "removed") list.push({ key, table, ghost: true });
    return list;
  }, [model, baseline, tableStatus]);

  useEffect(() => {
    let live = true;
    const ids = new Set(tables.map((t) => t.key));
    const edgesRaw: { id: string; source: string; target: string; status: ChangeStatus; label: string }[] = [];
    for (const { key, table } of tables) for (const c of table.constraints) if (c.kind === "f" && c.refTable && ids.has(c.refTable)) edgesRaw.push({ id: c.id, source: key, target: c.refTable, status: fkStatus[c.id] ?? "unchanged", label: c.columns.join(", ") });
    const elk = new ELK();
    elk.layout({
      id: "root",
      layoutOptions: { "elk.algorithm": "layered", "elk.direction": "RIGHT", "elk.spacing.nodeNode": "40", "elk.layered.spacing.nodeNodeBetweenLayers": "90" },
      children: tables.map((t) => ({ id: t.key, width: WIDTH, height: HEAD_H + t.table.columns.length * ROW_H })),
      edges: edgesRaw.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
    }).then((out) => {
      if (!live) return;
      const nodes: Node<TableNodeData>[] = tables.map((t) => {
        const pos = out.children?.find((c) => c.id === t.key);
        return { id: t.key, type: "table", position: { x: pos?.x ?? 0, y: pos?.y ?? 0 }, draggable: true, data: { table: t.table, ghost: t.ghost, status: tableStatus[t.key] ?? "unchanged", changedCols: new Set(changedColumns[t.key] ?? []) } };
      });
      const edges: Edge[] = edgesRaw.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.status === "unchanged" ? undefined : GLYPH[e.status], markerEnd: { type: MarkerType.ArrowClosed }, style: { stroke: e.status === "unchanged" ? "var(--ink3)" : "var(--fail)", strokeDasharray: e.status === "removed" ? "6 4" : undefined, strokeWidth: e.status === "unchanged" ? 1 : 2 }, ariaLabel: `${e.source} references ${e.target}${e.status !== "unchanged" ? `, ${e.status}` : ""}` }));
      setLayout({ nodes, edges });
    }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [tables, fkStatus, tableStatus, changedColumns]);

  if (failed) return <p className="err" role="alert">The map could not be laid out. The Diff tab lists the same changes as text.</p>;
  if (tables.length === 0) return <p className="muted">No tables to draw.</p>;
  return (
    <div style={{ height, border: "1px solid var(--line2)", borderRadius: 24, overflow: "hidden", background: "var(--bg)" }} aria-label="Schema map. The Diff tab has the same information as text." role="region">
      {layout ? (
        <ReactFlow nodes={layout.nodes} edges={layout.edges} nodeTypes={nodeTypes} fitView minZoom={0.2} nodesConnectable={false} proOptions={{ hideAttribution: true }}>
          <Background gap={24} color="var(--line)" />
          <Controls showInteractive={false} />
        </ReactFlow>
      ) : <div className="skeleton" style={{ height: "100%" }} />}
    </div>
  );
}
