"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Background, Controls, MiniMap, Panel, ReactFlow, applyNodeChanges, type Connection, type Node, type NodeChange, type ReactFlowInstance } from "@xyflow/react";
import { useT } from "@/components/I18nProvider";
import { useHydrated } from "@/components/useHydrated";
import { MarkerDefs, TopoEdgeView, TopoNodeView, type FlowEdge } from "./MapParts";

export type MenuItem = { label: string; run: () => void; danger?: boolean };
type Props = {
  nodes: Node[]; edges: FlowEdge[];
  connectable: boolean; focusId: string | null; fitKey: string;
  onSelect: (ids: string[]) => void; onClear: () => void; onEdgeSelect: (id: string | null) => void;
  onMoved: (id: string, position: { x: number; y: number }) => void;
  onConnect: (source: string, target: string) => void;
  onExpand: (id: string) => void;
  menuFor: (id: string) => MenuItem[];
  edgeTip: (id: string) => ReactNode;
  minimapColor: (id: string) => string;
  onReset: () => void; onFullscreen: () => void; fullscreen: boolean;
  ariaLabel: string;
};

const nodeTypes = { topo: TopoNodeView, header: ({ data }: { data: { label: string } }) => <div>{data.label}</div> };
const edgeTypes = { topo: TopoEdgeView };
const isHeader = (id: string) => id.startsWith("kop:");

/**
 * De interactieve kaart. Knooppunten zijn gecontroleerd: bij nieuwe posities of filters blijven de gemeten afmetingen
 * en de selectie behouden, anders vergeet React Flow de aansluitpunten en verdwijnen de lijnen (AI_CONTEXT 10k).
 * Delete en Backspace doen niets (deleteKeyCode null): verwijderen kan alleen in het detailpaneel, met bevestiging.
 */
export default function TopologyMap(props: Props) {
  const t = useT();
  const ready = useHydrated();
  const { nodes: base, edges, onMoved } = props;
  const [nodes, setNodes] = useState<Node[]>(base);
  const [flow, setFlow] = useState<ReactFlowInstance | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Nieuwe basis tijdens het renderen overnemen (geen effect): afmetingen en selectie van bestaande knooppunten blijven.
  const [prevBase, setPrevBase] = useState(base);
  if (base !== prevBase) {
    setPrevBase(base);
    setNodes((current) => {
      const known = new Map(current.map((n) => [n.id, n]));
      return base.map((n) => {
        const old = known.get(n.id);
        return old?.measured ? { ...n, measured: old.measured, selected: old.selected } : n;
      });
    });
  }

  const onNodesChange = useCallback((changes: NodeChange<Node>[]) => {
    setNodes((current) => applyNodeChanges(changes.filter((c) => c.type !== "remove"), current));
    // Slepen én pijltjestoetsen eindigen in een positiewijziging met dragging=false.
    for (const c of changes) if (c.type === "position" && c.dragging === false && c.position && !isHeader(c.id)) onMoved(c.id, c.position);
  }, [onMoved]);

  // Na een andere weergave, indeling of filter de kaart opnieuw inpassen; de eerste keer doet fitView dat zelf.
  const firstFit = useRef(true);
  useEffect(() => {
    if (!flow) return;
    if (firstFit.current) { firstFit.current = false; return; }
    const timer = setTimeout(() => flow.fitView({ padding: 0.15, duration: 200, maxZoom: 1.2 }), 60);
    return () => clearTimeout(timer);
  }, [flow, props.fitKey]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: KeyboardEvent | MouseEvent) => { if (event instanceof MouseEvent || event.key === "Escape") setMenu(null); };
    window.addEventListener("keydown", close); window.addEventListener("click", close);
    return () => { window.removeEventListener("keydown", close); window.removeEventListener("click", close); };
  }, [menu]);

  /** Positie binnen de kaart; `width` is de breedte van wat er komt, zodat het niet buiten de rechterrand valt. */
  const local = (event: { clientX: number; clientY: number }, width: number, offset = 0) => {
    const rect = box.current?.getBoundingClientRect();
    const x = event.clientX - (rect?.left ?? 0) + offset;
    return { x: Math.max(0, Math.min(x, (rect?.width ?? 600) - width)), y: event.clientY - (rect?.top ?? 0) + offset };
  };
  const items = useMemo(() => (menu ? props.menuFor(menu.id) : []), [menu, props]);
  const large = nodes.length > 200;

  return <div ref={box} className="topo-canvas" role="group" aria-label={props.ariaLabel}>
    <MarkerDefs />
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesChange}
      nodesConnectable={props.connectable} elementsSelectable edgesFocusable={false} deleteKeyCode={null}
      onlyRenderVisibleElements={large} minZoom={0.1} maxZoom={2.5}
      fitView fitViewOptions={props.focusId && base.some((n) => n.id === props.focusId) ? { nodes: [{ id: props.focusId }], maxZoom: 1.1 } : { padding: 0.15, maxZoom: 1.2 }}
      onSelectionChange={({ nodes: picked }) => props.onSelect(picked.filter((n) => !isHeader(n.id)).map((n) => n.id))}
      onPaneClick={() => { props.onClear(); setMenu(null); }}
      onEdgeClick={(_, edge) => props.onEdgeSelect(edge.id)}
      onNodeDoubleClick={(_, node) => props.onExpand(node.id)}
      onNodeContextMenu={(event, node) => { if (isHeader(node.id)) return; event.preventDefault(); setMenu({ id: node.id, ...local(event, 220) }); }}
      onEdgeMouseEnter={(event, edge) => setTip({ id: edge.id, ...local(event, 260, 14) })}
      onEdgeMouseMove={(event, edge) => setTip({ id: edge.id, ...local(event, 260, 14) })}
      onEdgeMouseLeave={() => setTip(null)}
      onConnect={(c: Connection) => { if (c.source && c.target && c.source !== c.target) props.onConnect(c.source, c.target); }}
      onInit={setFlow}>
      <Background gap={18} size={1} />
      <Controls showInteractive={false} position="bottom-left" />
      <Panel position="top-right" className="topo-map-tools">
        <button type="button" className="btn" onClick={() => flow?.fitView({ padding: 0.15, duration: 200, maxZoom: 1.2 })}>{t("Passend maken")}</button>
        <button type="button" className="btn" onClick={props.onReset}>{t("Indeling herstellen")}</button>
        <button type="button" className="btn" aria-pressed={props.fullscreen} onClick={props.onFullscreen}>{props.fullscreen ? t("Volledig scherm sluiten") : t("Volledig scherm")}</button>
      </Panel>
      {/* MiniMap kiest zijn weergave met window.chrome; alleen in de browser renderen voorkomt een verschil met de server-HTML. */}
      {ready && <MiniMap pannable zoomable ariaLabel={t("Overzichtskaart")} nodeColor={(n) => isHeader(n.id) ? "transparent" : props.minimapColor(n.id)} maskColor="color-mix(in srgb, var(--bg) 70%, transparent)" />}
    </ReactFlow>
    {tip && <div className="topo-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>{props.edgeTip(tip.id)}</div>}
    {menu && items.length > 0 && <div className="topo-menu" role="menu" aria-label={t("Acties voor knooppunt")} style={{ left: menu.x, top: menu.y }} onClick={(event) => event.stopPropagation()}>
      {items.map((item, i) => <button key={item.label} type="button" role="menuitem" autoFocus={i === 0} className={item.danger ? "is-danger" : undefined} onClick={() => { setMenu(null); item.run(); }}>{item.label}</button>)}
    </div>}
  </div>;
}
