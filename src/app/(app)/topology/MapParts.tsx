"use client";

import { memo } from "react";
import { BaseEdge, Handle, Position, useInternalNode, useStore, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from "@xyflow/react";
import KindIcon from "@/components/KindIcon";
import { HealthStatus } from "@/components/Status";
import { useT } from "@/components/I18nProvider";
import { HEALTH } from "@/lib/health";
import { RELATIONS, type EdgeStatus, type Origin, type Relation, type TopoNode } from "@/lib/topology-model";

export type NodeData = {
  node: TopoNode; typeLabel: string; meta: string; metric: string | null; connectable: boolean;
  /** Afgeleide knooppunten (locatie, workload) hebben geen gemeten status. */
  statusless: boolean; lifecycle: string | null;
};
export type EdgeData = { relation: Relation; status: EdgeStatus; origin: Origin; width: number; labelText: string | null; offset: number; highlight: boolean };
export type FlowNode = Node<NodeData, "topo">;
export type FlowEdge = Edge<EdgeData, "topo">;

/** Onder dit zoomniveau toont een knooppunt alleen icoon en naam: rustig bij een grote kaart. */
const compactSelector = (s: { transform: [number, number, number] }) => s.transform[2] < 0.55;

export const TopoNodeView = memo(function TopoNodeView({ data }: NodeProps<FlowNode>) {
  const t = useT();
  const compact = useStore(compactSelector);
  const n = data.node;
  const severity = data.statusless ? "none" : HEALTH[n.health].severity;
  return <div className={`topo-node sev-${severity}${compact ? " is-compact" : ""}`}>
    <Handle type="target" position={Position.Left} className="topo-handle" isConnectable={data.connectable} />
    <span className="topo-node-icon"><KindIcon kind={n.kind} /></span>
    <span className="topo-node-text">
      <b title={n.name}>{n.name}</b>
      {!compact && <>
        <span className="topo-node-meta">{data.meta}</span>
        <span className="topo-node-foot">
          {data.statusless ? (data.lifecycle && <span className="topo-node-life">{data.lifecycle}</span>) : <HealthStatus health={n.health} />}
          {n.alerts.open > 0 && <span className={`topo-badge ${n.alerts.critical ? "is-critical" : "is-warning"}`}>{t.plural(n.alerts.open, "{n} alert", "{n} alerts")}</span>}
          {data.metric && <span className="topo-node-metric">{data.metric}</span>}
        </span>
      </>}
    </span>
    <Handle type="source" position={Position.Right} className="topo-handle" isConnectable={data.connectable} />
  </div>;
});

/** Punt op de rand van een knooppunt in de richting van (tx, ty): lijnen beginnen en eindigen op de rand, niet in het midden. */
function border(node: InternalNode, tx: number, ty: number, gap: number): [number, number] {
  const w = node.measured.width ?? 200, h = node.measured.height ?? 60;
  const cx = node.internals.positionAbsolute.x + w / 2, cy = node.internals.positionAbsolute.y + h / 2;
  const dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return [cx, cy];
  const scale = Math.min((w / 2 + gap) / Math.abs(dx || 1e-9), (h / 2 + gap) / Math.abs(dy || 1e-9));
  return [cx + dx * scale, cy + dy * scale];
}
const center = (node: InternalNode): [number, number] => [node.internals.positionAbsolute.x + (node.measured.width ?? 200) / 2, node.internals.positionAbsolute.y + (node.measured.height ?? 60) / 2];

const TONE: Record<EdgeStatus, string> = { active: "mu", none: "mu", degraded: "wa", offline: "da" };

/**
 * Een rechte lijn tussen de randen van twee knooppunten, ongeacht de indeling. Streepjespatroon = soort relatie,
 * kleur = status, dikte = gemeten verkeer, pijl = richting, stip aan het begin = waargenomen door een collector.
 * Evenwijdige lijnen tussen hetzelfde paar schuiven iets op (`offset`).
 */
export function TopoEdgeView({ id, source, target, data, selected }: EdgeProps<FlowEdge>) {
  const a = useInternalNode(source), b = useInternalNode(target);
  if (!a || !b || !data) return null;
  const [acx, acy] = center(a), [bcx, bcy] = center(b);
  const length = Math.hypot(bcx - acx, bcy - acy) || 1;
  const ox = (-(bcy - acy) / length) * data.offset * 9, oy = ((bcx - acx) / length) * data.offset * 9;
  const [sx, sy] = border(a, bcx + ox, bcy + oy, 2), [tx, ty] = border(b, acx + ox, acy + oy, 5);
  const path = `M${(sx + ox).toFixed(1)},${(sy + oy).toFixed(1)} L${(tx + ox).toFixed(1)},${(ty + oy).toFixed(1)}`;
  const tone = data.highlight || selected ? "ac" : TONE[data.status];
  const directed = RELATIONS[data.relation].directed;
  return <BaseEdge id={id} path={path} interactionWidth={14}
    className={`topo-edge rel-${data.relation} tone-${tone} origin-${data.origin}${selected ? " is-selected" : ""}`}
    style={{ strokeWidth: data.highlight || selected ? data.width + 1 : data.width }}
    markerEnd={directed ? `url(#nx-arrow-${tone})` : undefined} markerStart={data.origin === "observed" ? `url(#nx-dot-${tone})` : undefined}
    label={data.labelText ?? undefined} labelX={(sx + tx) / 2 + ox} labelY={(sy + ty) / 2 + oy}
    labelShowBg labelBgPadding={[4, 2]} labelBgBorderRadius={2} labelStyle={{ fontSize: 10 }} labelBgStyle={{ fill: "var(--sf)" }} />;
}

/** Pijlen en stippen per kleur; één keer per pagina. De kleur komt uit CSS (`.nx-marker-*`), dus per thema. */
export function MarkerDefs() {
  return <svg className="nx-marker-defs" aria-hidden="true" width="0" height="0" focusable="false">
    <defs>
      {["mu", "wa", "da", "ac"].map((tone) => <g key={tone}>
        <marker id={`nx-arrow-${tone}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M0,1 L9,5 L0,9 z" className={`nx-marker nx-marker-${tone}`} />
        </marker>
        <marker id={`nx-dot-${tone}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse">
          <circle cx="5" cy="5" r="4" className={`nx-marker nx-marker-${tone}`} />
        </marker>
      </g>)}
    </defs>
  </svg>;
}

/** Een lijnvoorbeeld voor de legenda, met dezelfde klassen als op de kaart. */
export function LineSample({ relation, tone = "mu", observed = false }: { relation: Relation; tone?: string; observed?: boolean }) {
  return <svg aria-hidden="true" width="34" height="10" viewBox="0 0 34 10" className="topo-line-sample">
    <path d="M3,5 L28,5" className={`topo-edge rel-${relation} tone-${tone}`} style={{ strokeWidth: 2 }}
      markerEnd={RELATIONS[relation].directed ? `url(#nx-arrow-${tone})` : undefined} markerStart={observed ? `url(#nx-dot-${tone})` : undefined} />
  </svg>;
}
