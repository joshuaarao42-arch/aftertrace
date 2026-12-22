"use client";

import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type Node,
  type NodeChangeset,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { fmt } from "@/lib/format";
import { useToast } from "@/lib/hooks";
import type { Issue, RelationshipDef, VariableDef } from "@/lib/types";
import { Badge, Button, ConfirmDialog, cx } from "../ui";
import { RelationshipForm, VariableForm } from "./forms";
import { dependentsOf, issuesFor, newRelationship, newVariable, removeVariable } from "./model";
import type { Editor } from "./useScenarioEditor";

type VarNodeData = { v: VariableDef; errors: number; warnings: number; dim: boolean };
type VarNode = Node<VarNodeData, "variable">;

const VariableNode = memo(function VariableNode({ data, selected }: NodeProps<VarNode>) {
  const { v, errors, warnings, dim } = data;
  return (
    <div className={cx(
      "w-[190px] rounded-[10px] border bg-surface px-3 py-2 text-left transition-opacity",
      selected ? "border-primary ring-1 ring-primary" : errors ? "border-negative" : "border-border",
      dim && "opacity-40",
    )}>
      <Handle type="target" position={Position.Left} aria-label={`Connect into ${v.name}`} />
      <div className="flex items-start justify-between gap-1.5">
        <p className="text-[12.5px] font-semibold leading-tight">{v.name || "Unnamed"}</p>
        {v.is_outcome && <span title="Outcome variable" className="mt-[1px] text-[11px] text-primary">★</span>}
      </div>
      <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-muted">
        <span className="num text-ink">{fmt(v.initial_value, { unit: v.unit })}</span>
        <span>· {v.kind}</span>
      </p>
      {(errors > 0 || warnings > 0 || v.estimate_low !== null) && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {errors > 0 && <Badge tone="critical">{errors} error{errors > 1 ? "s" : ""}</Badge>}
          {warnings > 0 && <Badge tone="warning">{warnings} warning{warnings > 1 ? "s" : ""}</Badge>}
          {v.estimate_low !== null && <Badge tone="warning" title="Starting value is an estimate range">Estimate</Badge>}
        </div>
      )}
      <Handle type="source" position={Position.Right} aria-label={`Connect from ${v.name}`} />
    </div>
  );
});

const nodeTypes = { variable: VariableNode };

function edgeLabel(r: RelationshipDef) {
  const parts = [`${r.polarity === "positive" ? "+" : "−"}${r.strength}`];
  if (r.mode === "change") parts.push("Δ");
  if (r.delay) parts.push(`d${r.delay}`);
  if (r.condition) parts.push("if");
  return parts.join(" · ");
}

type Selection = { type: "node" | "edge"; key: string } | null;

function GraphInner({ editor }: { editor: Editor }) {
  const { draft, update, issues } = editor;
  const def = draft!;
  const toast = useToast();
  const flow = useReactFlow();
  const wrapper = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<Selection>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const connectedTo = useMemo(() => {
    if (sel?.type !== "node") return null;
    const s = new Set([sel.key]);
    def.relationships.forEach((r) => {
      if (r.source === sel.key) s.add(r.target);
      if (r.target === sel.key) s.add(r.source);
    });
    return s;
  }, [sel, def.relationships]);

  const buildNodes = useCallback((): VarNode[] => def.variables.map((v) => {
    const own = issuesFor(issues, v.key);
    return {
      id: v.key,
      type: "variable",
      position: v.position,
      selected: sel?.type === "node" && sel.key === v.key,
      data: { v, errors: own.filter((i) => i.level === "error").length, warnings: own.filter((i) => i.level === "warning").length, dim: !!connectedTo && !connectedTo.has(v.key) },
      ariaLabel: `Variable ${v.name}`,
    };
  }), [def.variables, issues, sel, connectedTo]);

  const cycleKeys = useMemo(() => new Set(issues.filter((i) => i.code === "cycle").flatMap((i) => i.refs)), [issues]);

  const buildEdges = useCallback((): Edge[] => def.relationships.map((r) => {
    const selected = sel?.type === "edge" && sel.key === r.key;
    const related = sel?.type === "node" && (r.source === sel.key || r.target === sel.key);
    const inCycle = r.delay === 0 && cycleKeys.has(r.source) && cycleKeys.has(r.target);
    const color = selected || related ? "#2563EB" : inCycle ? "#DC5252" : "#8AA0B8";
    return {
      id: r.key,
      source: r.source,
      target: r.target,
      selected,
      label: edgeLabel(r),
      labelStyle: { fontFamily: "var(--font-mono)", fontSize: 11, fill: "#172B4D" },
      labelBgPadding: [4, 2] as [number, number],
      labelBgBorderRadius: 4,
      style: { stroke: color, strokeWidth: selected || related ? 2 : 1.4, strokeDasharray: r.condition ? "5 4" : undefined, opacity: sel?.type === "node" && !related ? 0.35 : 1 },
      markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
      ariaLabel: `Relationship from ${r.source} to ${r.target}`,
    };
  }), [def.relationships, sel, cycleKeys]);

  // React Flow keeps transient state (measured sizes, drag positions) on its node
  // objects, so it gets a local copy that is re-derived whenever the draft changes.
  const [nodes, setNodes] = useState<VarNode[]>(buildNodes);
  const [edges, setEdges] = useState<Edge[]>(buildEdges);
  const [builtFrom, setBuiltFrom] = useState({ buildNodes, buildEdges });
  if (builtFrom.buildNodes !== buildNodes || builtFrom.buildEdges !== buildEdges) {
    setBuiltFrom({ buildNodes, buildEdges });
    if (builtFrom.buildNodes !== buildNodes) {
      const prev = new Map(nodes.map((n) => [n.id, n]));
      setNodes(buildNodes().map((n) => {
        const p = prev.get(n.id);
        return p?.measured ? { ...n, measured: p.measured, width: p.width, height: p.height } : n;
      }));
    }
    if (builtFrom.buildEdges !== buildEdges) setEdges(buildEdges());
  }

  const onNodesChange = useCallback((changes: NodeChangeset<VarNode>) => setNodes((ns) => changes.applyTo(ns)), []);
  const onEdgesChange = useCallback((changes: EdgeChangeset<Edge>) => setEdges((es) => changes.applyTo(es)), []);

  const onNodeDragStop = useCallback((_: unknown, node: VarNode, dragged: VarNode[]) => {
    const moved = new Map((dragged.length ? dragged : [node]).map((n) => [n.id, n.position]));
    update((d) => ({ ...d, variables: d.variables.map((v) => (moved.has(v.key) ? { ...v, position: { x: Math.round(moved.get(v.key)!.x), y: Math.round(moved.get(v.key)!.y) } } : v)) }));
  }, [update]);

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target) return;
    if (c.source === c.target) {
      toast("error", "A variable cannot influence itself. Use its per-step change instead.");
      return;
    }
    let created: RelationshipDef | null = null;
    update((d) => {
      created = newRelationship(d, c.source!, c.target!);
      return { ...d, relationships: [...d.relationships, created] };
    });
    setTimeout(() => created && setSel({ type: "edge", key: (created as RelationshipDef).key }), 0);
  }, [update, toast]);

  const addVariable = () => {
    const rect = wrapper.current?.getBoundingClientRect();
    const pos = rect ? flow.screenToFlowPosition({ x: rect.left + rect.width / 2 - 95, y: rect.top + rect.height / 2 - 30 }) : undefined;
    let created: VariableDef | null = null;
    update((d) => {
      created = newVariable(d, "New variable", pos ? { x: Math.round(pos.x), y: Math.round(pos.y) } : undefined);
      return { ...d, variables: [...d.variables, created] };
    });
    setTimeout(() => created && setSel({ type: "node", key: (created as VariableDef).key }), 0);
  };

  const onBeforeDelete = useCallback(async ({ nodes: ns, edges: es }: { nodes: VarNode[]; edges: Edge[] }) => {
    if (ns.length) {
      setPendingDelete(ns[0].id);
    } else if (es.length) {
      const ids = new Set(es.map((e) => e.id));
      update((d) => ({ ...d, relationships: d.relationships.filter((r) => !ids.has(r.key)) }));
      setSel(null);
    }
    return false; // deletions are applied to the scenario draft, not to React Flow's internal state
  }, [update]);

  const selVar = sel?.type === "node" ? def.variables.find((v) => v.key === sel.key) : undefined;
  const selRel = sel?.type === "edge" ? def.relationships.find((r) => r.key === sel.key) : undefined;
  const names = Object.fromEntries(def.variables.map((v) => [v.key, v.name]));
  const deps = pendingDelete ? dependentsOf(def, pendingDelete) : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12.5px] text-muted">Drag from a node&apos;s right handle to another node to connect them. Select a node or arrow to edit it.</p>
          <Button size="sm" variant="primary" onClick={addVariable}>Add variable</Button>
        </div>
        <div ref={wrapper} className="h-[420px] overflow-hidden rounded-[10px] border border-border bg-bg lg:h-[540px]">
          {def.variables.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-[14px] font-semibold">No variables yet</p>
              <p className="max-w-[340px] text-[13px] text-muted">Variables are the quantities in your situation, such as hours of study, savings, or stock on hand.</p>
              <Button variant="primary" onClick={addVariable}>Add your first variable</Button>
            </div>
          ) : (
            <ReactFlow<VarNode, Edge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeDragStop={onNodeDragStop}
              onConnect={onConnect}
              onNodeClick={(_, n) => setSel({ type: "node", key: n.id })}
              onEdgeClick={(_, e) => setSel({ type: "edge", key: e.id })}
              onPaneClick={() => setSel(null)}
              onBeforeDelete={onBeforeDelete}
              isValidConnection={(c) => c.source !== c.target}
              deleteKeyCode={["Delete", "Backspace"]}
              fitView
              fitViewOptions={{ padding: 0.15, maxZoom: 1.1 }}
              minZoom={0.25}
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={18} size={1} />
              <Controls showInteractive={false} position="bottom-right" />
            </ReactFlow>
          )}
        </div>
        <p className="mt-2 text-[12px] text-muted">
          Edge labels: <span className="num">+/−strength</span>, <span className="num">Δ</span> change mode, <span className="num">d1</span> one-step delay, <span className="num">if</span> conditional (dashed). Red arrows form a same-step cycle.
        </p>
      </div>

      <aside aria-label="Inspector" className="rounded-[10px] border border-border bg-surface">
        {!selVar && !selRel && (
          <div className="p-4 text-[13px] text-muted">
            <p className="font-semibold text-ink">Inspector</p>
            <p className="mt-1">Select a variable or a relationship in the graph to edit it and see its connected dependencies.</p>
            <p className="mt-3">{def.variables.length} variables · {def.relationships.length} relationships</p>
          </div>
        )}
        {selVar && (
          <div>
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <p className="text-[13px] font-semibold">Variable</p>
              <Button size="sm" variant="danger" onClick={() => setPendingDelete(selVar.key)}>Delete</Button>
            </div>
            <div className="max-h-[560px] overflow-y-auto p-4">
              <VariableForm v={selVar} stepLabel={def.settings.step_label} issues={issuesFor(issues, selVar.key)}
                onChange={(patch) => update((d) => ({ ...d, variables: d.variables.map((v) => (v.key === selVar.key ? { ...v, ...patch } : v)) }))} />
              <div className="mt-4 border-t border-border pt-3">
                <p className="text-[12.5px] font-medium">Connected dependencies</p>
                <DepList title="Influenced by" items={def.relationships.filter((r) => r.target === selVar.key)} names={names} side="source" onPick={(k) => setSel({ type: "edge", key: k })} />
                <DepList title="Influences" items={def.relationships.filter((r) => r.source === selVar.key)} names={names} side="target" onPick={(k) => setSel({ type: "edge", key: k })} />
                {def.decisions.some((d) => d.effects.some((e) => e.variable === selVar.key)) && (
                  <p className="mt-2 text-[12px] text-muted">Changed by decisions: {def.decisions.filter((d) => d.effects.some((e) => e.variable === selVar.key)).map((d) => d.name).join(", ")}</p>
                )}
              </div>
            </div>
          </div>
        )}
        {selRel && (
          <div>
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <p className="text-[13px] font-semibold">Relationship</p>
              <Button size="sm" variant="danger" onClick={() => { update((d) => ({ ...d, relationships: d.relationships.filter((r) => r.key !== selRel.key) })); setSel(null); }}>Delete</Button>
            </div>
            <div className="max-h-[560px] overflow-y-auto p-4">
              <RelationshipForm r={selRel} def={def} issues={issuesFor(issues, selRel.key)}
                onChange={(patch) => update((d) => ({ ...d, relationships: d.relationships.map((r) => (r.key === selRel.key ? { ...r, ...patch } : r)) }))} />
            </div>
          </div>
        )}
      </aside>

      <ConfirmDialog open={!!pendingDelete} onClose={() => setPendingDelete(null)} danger confirmLabel="Delete variable"
        title={`Delete “${pendingDelete ? names[pendingDelete] : ""}”?`}
        onConfirm={() => { const k = pendingDelete!; update((d) => removeVariable(d, k)); setPendingDelete(null); setSel(null); }}>
        <p>This removes the variable from the draft{deps && (deps.rels.length + deps.effects.length + deps.thresholds.length) > 0 ? ", together with:" : "."}</p>
        {deps && (
          <ul className="mt-2 list-disc pl-5 text-[13px] text-muted">
            {deps.rels.length > 0 && <li>{deps.rels.length} relationship{deps.rels.length > 1 ? "s" : ""}</li>}
            {deps.effects.length > 0 && <li>{deps.effects.length} decision effect{deps.effects.length > 1 ? "s" : ""}</li>}
            {deps.thresholds.length > 0 && <li>{deps.thresholds.length} threshold{deps.thresholds.length > 1 ? "s" : ""}</li>}
          </ul>
        )}
        <p className="mt-2 text-[12.5px] text-muted">Nothing is saved until you select Save. You can discard unsaved changes.</p>
      </ConfirmDialog>
    </div>
  );
}

function DepList({ title, items, names, side, onPick }: { title: string; items: RelationshipDef[]; names: Record<string, string>; side: "source" | "target"; onPick: (k: string) => void }) {
  return (
    <div className="mt-2">
      <p className="text-[12px] text-muted">{title}</p>
      {items.length === 0 ? <p className="text-[12.5px]">—</p> : (
        <ul className="mt-0.5 space-y-0.5">
          {items.map((r) => (
            <li key={r.key}>
              <button type="button" onClick={() => onPick(r.key)} className="text-left text-[12.5px] text-primary hover:underline">
                {names[r[side]]} <span className="num text-muted">({r.polarity === "positive" ? "+" : "−"}{r.strength}{r.delay ? `, d${r.delay}` : ""}{r.condition ? ", if" : ""})</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function GraphEditor({ editor }: { editor: Editor }) {
  return (
    <ReactFlowProvider>
      <GraphInner editor={editor} />
    </ReactFlowProvider>
  );
}

export type { Issue };
