"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Background, Controls, ReactFlow, useEdgesState, useNodesState, type Connection, type Edge, type Node } from "@xyflow/react";
import InfraIcon from "@/components/InfraIcon";
import { impactOf } from "@/lib/graph";
import { CONNECTION_TYPES, CRIT, STATUS, TYPES, type TopologyConnection } from "@/lib/types";
import { addDependency, removeDependency, removeTopologyConnection, updatePosition } from "../actions";

type C = { id: string; name: string; type: string; criticality: string; status: string; ip_address: string | null; location: string | null; x: number; y: number };
type D = { id: string; component_id: string; depends_on_id: string };
type StoredEdgeData = { relation: "dependency" | "physical" | "logical"; persistedId: string };
const color = { dependency: "var(--mu)", physical: "var(--ac)", logical: "var(--wa)" };

export default function Topology({ components, deps, connections, editable }: { components: C[]; deps: D[]; connections: TopologyConnection[]; editable: boolean }) {
  const router = useRouter();
  const [sel, setSel] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [notice, setNotice] = useState("");
  const base = useMemo<Node[]>(() => components.map((component) => ({
    id: component.id, position: { x: component.x, y: component.y }, data: { label: <div className="topology-node"><div className="topology-node-icon"><InfraIcon type={component.type} /></div><div><b>{component.name}</b><span>{TYPES[component.type] ?? component.type}{component.ip_address ? ` · ${component.ip_address}` : ""}</span></div><i className={`node-status ${component.status}`} title={STATUS[component.status] ?? component.status} /></div> },
    sourcePosition: "right" as never, targetPosition: "left" as never, className: `nx status-${component.status}`,
  })), [components]);
  const edgesBase = useMemo<Edge[]>(() => [
    ...deps.map((dep) => ({ id: `dependency:${dep.id}`, source: dep.component_id, target: dep.depends_on_id, label: "afhankelijk", data: { relation: "dependency", persistedId: dep.id } satisfies StoredEdgeData, style: { stroke: color.dependency, strokeWidth: 1.5 }, labelStyle: { fill: color.dependency, fontSize: 10 } })),
    ...connections.map((connection) => ({ id: `${connection.kind}:${connection.id}`, source: connection.source_component_id, target: connection.target_component_id, label: connection.label || CONNECTION_TYPES[connection.connection_type] || connection.connection_type, data: { relation: connection.kind, persistedId: connection.id } satisfies StoredEdgeData, style: { stroke: color[connection.kind], strokeWidth: connection.kind === "physical" ? 2.5 : 1.5, strokeDasharray: connection.kind === "logical" ? "5 4" : undefined }, labelStyle: { fill: color[connection.kind], fontSize: 10 } })),
  ], [connections, deps]);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(base);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(edgesBase);
  useEffect(() => setNodes(base), [base, setNodes]);
  useEffect(() => setEdges(edgesBase), [edgesBase, setEdges]);

  const hit = useMemo(() => new Set(sel ? impactOf(deps, sel) : []), [deps, sel]);
  const filteredIds = new Set(components.filter((component) => {
    const text = `${component.name} ${component.ip_address ?? ""} ${component.location ?? ""} ${component.type}`.toLowerCase();
    return (!query || text.includes(query.toLowerCase())) && (typeFilter === "all" || component.type === typeFilter) && (statusFilter === "all" || component.status === statusFilter);
  }).map((component) => component.id));
  const shown = nodes.filter((node) => filteredIds.has(node.id)).map((node) => ({ ...node, className: `${node.className ?? ""} ${node.id === sel ? "src" : hit.has(node.id) ? "hit" : sel ? "dim" : ""}` }));
  const shownEdges = edges.filter((edge) => filteredIds.has(edge.source) && filteredIds.has(edge.target)).map((edge) => {
    const on = !!sel && (hit.has(edge.source) || edge.source === sel) && (hit.has(edge.target) || edge.target === sel);
    return { ...edge, animated: on, style: on ? { ...edge.style, stroke: "var(--wa)", strokeWidth: 3 } : edge.style };
  });
  const selected = components.find((component) => component.id === sel);
  const name = (id: string) => components.find((component) => component.id === id)?.name ?? "?";
  const selectedConnections = sel ? connections.filter((connection) => connection.source_component_id === sel || connection.target_component_id === sel) : [];

  async function onConnect(connection: Connection) {
    if (!editable || !connection.source || !connection.target || connection.source === connection.target) return;
    if (deps.some((item) => item.component_id === connection.source && item.depends_on_id === connection.target)) return;
    const result = await addDependency(connection.source, connection.target);
    if (!result.ok) setNotice(result.error ?? "Verbinding kon niet worden toegevoegd.");
    router.refresh();
  }
  async function onAutoLayout() {
    const groups = new Map<string, number>();
    const order = ["router", "firewall", "switch", "access_point", "server", "storage", "database", "virtual_machine", "container", "application", "workstation", "cloud_service", "other"];
    const position = new Map(components.slice().sort((a, b) => a.name.localeCompare(b.name)).map((component) => {
      const column = Math.max(0, order.indexOf(component.type));
      const row = groups.get(component.type) ?? 0;
      groups.set(component.type, row + 1);
      return [component.id, { x: column * 230, y: row * 115 }] as const;
    }));
    setNodes((current) => current.map((node) => ({ ...node, position: position.get(node.id) ?? node.position })));
    const results = await Promise.all([...position].map(([id, point]) => updatePosition(id, point.x, point.y)));
    const failed = results.find((result) => !result.ok); if (failed) setNotice(failed.error ?? "De layout kon niet worden opgeslagen.");
  }
  return <>
    {notice && <p role="alert" className="flash">{notice}</p>}
    <div className="topology-toolbar">
      <input value={query} onChange={(event) => setQuery(event.target.value)} className="input h-9 min-w-48 py-1 text-sm" placeholder="Zoek naam, IP, locatie…" aria-label="Zoek topologie" />
      <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className="input h-9 w-auto py-1 text-sm" aria-label="Filter type"><option value="all">Alle typen</option>{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="input h-9 w-auto py-1 text-sm" aria-label="Filter status"><option value="all">Alle statussen</option>{Object.entries(STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      {editable && <button type="button" onClick={onAutoLayout} className="btn">Automatische layout</button>}
      <div className="topology-legend"><span><i className="legend-line physical" />Fysiek</span><span><i className="legend-line logical" />Logisch</span><span><i className="legend-line dependency" />Afhankelijk</span></div>
    </div>
    <div className="topology-canvas card p-0" role="application" aria-label="Interactieve topologiekaart">
      <ReactFlow nodes={shown} edges={shownEdges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
        nodesDraggable={editable} nodesConnectable={editable} elementsSelectable fitView minZoom={0.25}
        onNodeClick={(_, node) => setSel(node.id)} onPaneClick={() => setSel(null)}
        onNodeDragStop={async (_, node) => { if (!editable) return; const result = await updatePosition(node.id, node.position.x, node.position.y); if (!result.ok) setNotice(result.error ?? "De positie kon niet worden opgeslagen."); }}
        onConnect={onConnect}
        onBeforeDelete={async ({ edges }) => ({ nodes: [], edges })}
        onEdgesDelete={async (list) => { if (!editable) return; for (const edge of list) { const data = edge.data as StoredEdgeData | undefined; const result = data?.relation === "dependency" ? await removeDependency(data.persistedId) : data ? await removeTopologyConnection(data.persistedId) : { ok: true }; if (!result.ok) setNotice(result.error ?? "Verwijderen is niet gelukt."); } router.refresh(); }}>
        <Background gap={18} size={1} /><Controls showInteractive={false} />
      </ReactFlow>
    </div>
    <section className="topology-inspector card mt-3" aria-live="polite">
      {selected ? <div className="grid gap-3 md:grid-cols-[1fr_auto]"><div><p className="section-kicker">Geselecteerd apparaat</p><h2>{selected.name}</h2><p className="text-sm text-mu">{TYPES[selected.type] ?? selected.type} · {STATUS[selected.status] ?? selected.status}{selected.location ? ` · ${selected.location}` : ""}</p>
        <p className="mt-2 text-sm">{hit.size ? `Impact bij uitval: ${hit.size} component(en): ${[...hit].map(name).join(", ")}.` : "Geen geregistreerde software-afhankelijkheden naar andere componenten."}</p>
        {selectedConnections.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{selectedConnections.map((connection) => <span key={connection.id} className="tag">{connection.kind === "physical" ? "Fysiek" : "Logisch"}: {name(connection.source_component_id === sel ? connection.target_component_id : connection.source_component_id)}{connection.vlan ? ` · VLAN ${connection.vlan}` : ""}</span>)}</div>}</div>
        <div className="flex items-start gap-2"><span className={`tag ${selected.criticality === "critical" ? "tag-da" : selected.criticality === "high" ? "tag-wa" : ""}`}>{CRIT[selected.criticality] ?? selected.criticality}</span><Link className="btn" href={`/infrastructure/environment/${selected.id}`}>Details</Link></div></div> : <p className="text-sm text-mu">Klik op een apparaat om status, verbindingen en impact te zien. {editable && "Sleep om te verplaatsen, trek een lijn om een software-afhankelijkheid te leggen en selecteer een verbinding gevolgd door Delete om die te verwijderen."}</p>}
    </section>
  </>;
}
