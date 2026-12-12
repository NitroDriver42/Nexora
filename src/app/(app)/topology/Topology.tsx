"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Background, Controls, MiniMap, ReactFlow, useEdgesState, useNodesState, type Connection, type Edge, type Node, type NodeChange, type ReactFlowInstance } from "@xyflow/react";
import InfraIcon from "@/components/InfraIcon";
import { ConnectionStatus, HealthStatus } from "@/components/Status";
import { useHydrated } from "@/components/useHydrated";
import { impactOf } from "@/lib/graph";
import { HEALTH, type Health } from "@/lib/health";
import { deviceHref } from "@/lib/routes";
import { GROUP_MODES, dependencyOverview, groupedLayout, vlansByDevice, type GroupMode } from "@/lib/topology";
import { CONNECTION_STATUS, CONNECTION_TYPES, CRIT, TYPES, type TopologyConnection } from "@/lib/types";
import { addDependency, removeDependency, removeTopologyConnection, updatePosition } from "../actions";
import { useT } from "@/components/I18nProvider";

type C = { id: string; name: string; type: string; criticality: string; health: Health; ip_address: string | null; location: string | null; x: number; y: number };
type D = { id: string; component_id: string; depends_on_id: string };
type Relation = "dependency" | "physical" | "logical";
export type TopologyView = { q: string; type: string; status: string; group: GroupMode; focus: string | null };

const STROKE: Record<Relation, string> = { dependency: "var(--mu)", physical: "var(--ac)", logical: "var(--wa)" };
// Een verstoorde of verbroken verbinding krijgt een eigen kleur én een woord bij de lijn.
const BROKEN: Record<string, string> = { degraded: "var(--wa)", offline: "var(--da)" };
const isGroupNode = (id: string) => id.startsWith("groep:");

function nodeLabel(c: C, typeLabel: (type: string) => string) {
  return <div className="topology-node">
    <div className="topology-node-icon"><InfraIcon type={c.type} /></div>
    <div className="min-w-0"><b>{c.name}</b><span className="topology-node-meta">{typeLabel(c.type)}{c.ip_address ? ` · ${c.ip_address}` : ""}</span><HealthStatus health={c.health} /></div>
  </div>;
}

export default function Topology({ components, deps, connections, editable, initial }: { components: C[]; deps: D[]; connections: TopologyConnection[]; editable: boolean; initial: TopologyView }) {
  const t = useT();
  const typeLabel = useCallback((type: string) => TYPES[type] ? t(TYPES[type]) : type, [t]);
  const router = useRouter();
  const [sel, setSel] = useState<string | null>(initial.focus && components.some((c) => c.id === initial.focus) ? initial.focus : null);
  const [query, setQuery] = useState(initial.q);
  const [typeFilter, setTypeFilter] = useState(initial.type);
  const [statusFilter, setStatusFilter] = useState(initial.status);
  const [group, setGroup] = useState<GroupMode>(initial.group);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // Filters en kaart werken pas in de browser; een eerdere keuze zou verloren gaan.
  const ready = useHydrated();
  const [flow, setFlow] = useState<ReactFlowInstance | null>(null);
  const saveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  // Weergavekeuzes in de URL, zodat een gedeelde link dezelfde kaart toont.
  useEffect(() => {
    const url = new URL(window.location.href);
    const set = (key: string, value: string, empty: string) => value && value !== empty ? url.searchParams.set(key, value) : url.searchParams.delete(key);
    set("q", query.trim(), ""); set("type", typeFilter, "all"); set("status", statusFilter, "all"); set("groep", group, "none"); set("focus", sel ?? "", "");
    window.history.replaceState(null, "", url);
  }, [query, typeFilter, statusFilter, group, sel]);

  const visible = useMemo(() => components.filter((c) => {
    const text = `${c.name} ${c.ip_address ?? ""} ${c.location ?? ""} ${typeLabel(c.type)}`.toLowerCase();
    return (!query || text.includes(query.toLowerCase())) && (typeFilter === "all" || c.type === typeFilter) && (statusFilter === "all" || c.health === statusFilter);
  }), [components, query, typeFilter, statusFilter, typeLabel]);
  const visibleIds = useMemo(() => new Set(visible.map((c) => c.id)), [visible]);
  const vlans = useMemo(() => vlansByDevice(connections), [connections]);
  const layout = useMemo(() => group === "none" ? null : groupedLayout(visible, group, vlans, typeLabel, t), [group, visible, vlans, typeLabel, t]);

  const base = useMemo<Node[]>(() => components.map((c) => ({
    id: c.id, position: { x: c.x, y: c.y }, data: { label: nodeLabel(c, typeLabel) },
    sourcePosition: "right" as never, targetPosition: "left" as never, className: "nx", ariaLabel: `${c.name}, ${typeLabel(c.type)}, ${t(HEALTH[c.health].label)}`,
  })), [components, typeLabel, t]);
  const edgesBase = useMemo<Edge[]>(() => [
    ...deps.map((dep) => ({ id: `dependency:${dep.id}`, source: dep.component_id, target: dep.depends_on_id, label: t("afhankelijk"), data: { relation: "dependency" as Relation }, style: { stroke: STROKE.dependency, strokeWidth: 1.5 }, labelStyle: { fill: STROKE.dependency, fontSize: 10 } })),
    ...connections.map((c) => {
      const stroke = BROKEN[c.status] ?? STROKE[c.kind];
      const label = [c.label || (CONNECTION_TYPES[c.connection_type] ? t(CONNECTION_TYPES[c.connection_type]) : c.connection_type), c.vlan ? t("VLAN {vlan}", { vlan: c.vlan }) : "", BROKEN[c.status] ? t(CONNECTION_STATUS[c.status]).toLowerCase() : ""].filter(Boolean).join(" · ");
      return {
        id: `${c.kind}:${c.id}`, source: c.source_component_id, target: c.target_component_id, label, data: { relation: c.kind as Relation },
        style: { stroke, strokeWidth: c.kind === "physical" ? 2.5 : 1.5, strokeDasharray: c.kind === "logical" ? "5 4" : undefined }, labelStyle: { fill: stroke, fontSize: 10 },
      };
    }),
  ], [connections, deps, t]);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(base);
  const [edges, setEdges] = useEdgesState<Edge>(edgesBase);
  // Gemeten afmetingen meenemen: zonder afmetingen vergeet React Flow de aansluitpunten en tekent het geen lijnen.
  useEffect(() => setNodes((current) => {
    const known = new Map(current.map((n) => [n.id, n]));
    return base.map((n) => {
      const old = known.get(n.id);
      return old?.measured ? { ...n, measured: old.measured, position: saveTimers.current.has(n.id) ? old.position : n.position } : n;
    });
  }), [base, setNodes]);
  useEffect(() => setEdges(edgesBase), [edgesBase, setEdges]);
  useEffect(() => () => { for (const timer of saveTimers.current.values()) clearTimeout(timer); }, []);

  // Na groeperen of filteren de kaart opnieuw inpassen; de eerste keer doet fitView dat zelf.
  const firstFit = useRef(true);
  useEffect(() => {
    if (!flow) return;
    if (firstFit.current) { firstFit.current = false; return; }
    const timer = setTimeout(() => flow.fitView({ padding: 0.15, duration: 200 }), 50);
    return () => clearTimeout(timer);
  }, [flow, group, typeFilter, statusFilter, visible.length]);

  const hit = useMemo(() => new Set(sel ? impactOf(deps, sel) : []), [deps, sel]);
  // Beide lijsten moeten tussen twee renders dezelfde objecten houden. Nieuwe knooppunten die nog geen
  // afmetingen hebben, wissen de net gemeten aansluitpunten; de kaart bleef dan soms zonder lijnen.
  const shown = useMemo<Node[]>(() => [
    ...(layout?.headers ?? []).map((h) => ({ id: `groep:${h.key}`, position: { x: h.x, y: h.y }, data: { label: `${h.key} (${h.count})` }, className: "nx-group", width: h.width, height: 28, draggable: false, selectable: false, connectable: false, focusable: false })),
    ...nodes.filter((n) => visibleIds.has(n.id)).map((n) => ({
      ...n,
      position: layout?.positions.get(n.id) ?? n.position,
      draggable: editable && !layout,
      className: `nx ${n.id === sel ? "src" : hit.has(n.id) ? "hit" : sel ? "dim" : ""}`,
    })),
  ], [layout, nodes, visibleIds, editable, sel, hit]);
  const shownEdges = useMemo(() => edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target)).map((e) => {
    const on = !!sel && (hit.has(e.source) || e.source === sel) && (hit.has(e.target) || e.target === sel);
    return { ...e, animated: on, style: on ? { ...e.style, stroke: "var(--wa)", strokeWidth: 3 } : e.style };
  }), [edges, visibleIds, sel, hit]);

  const byId = useMemo(() => new Map(components.map((c) => [c.id, c])), [components]);
  const name = (id: string) => byId.get(id)?.name ?? t("Onbekend apparaat");
  const selected = sel ? byId.get(sel) : undefined;
  const selectedDeps = sel ? deps.filter((d) => d.component_id === sel || d.depends_on_id === sel) : [];
  const selectedConnections = sel ? connections.filter((c) => c.source_component_id === sel || c.target_component_id === sel) : [];
  const overview = useMemo(() => dependencyOverview(visible, deps), [visible, deps]);

  // Slepen én verplaatsen met pijltjestoetsen eindigen in een positiewijziging met dragging=false.
  function handleNodesChange(changes: NodeChange<Node>[]) {
    onNodesChange(changes.filter((change) => change.type !== "remove"));
    if (!editable || layout) return;
    for (const change of changes) {
      if (change.type !== "position" || change.dragging !== false || !change.position || isGroupNode(change.id)) continue;
      const { id, position } = change;
      clearTimeout(saveTimers.current.get(id));
      // Pas na het opslaan vergeten: zolang de plek onderweg is, mag live bijwerken het apparaat niet terugzetten.
      const timer = setTimeout(async () => {
        const result = await updatePosition(id, position.x, position.y);
        if (saveTimers.current.get(id) === timer) saveTimers.current.delete(id);
        if (!result.ok) setNotice(t.loose(result.error ?? "De positie kon niet worden opgeslagen."));
      }, 400);
      saveTimers.current.set(id, timer);
    }
  }

  async function onConnect(connection: Connection) {
    if (!editable || !connection.source || !connection.target || connection.source === connection.target) return;
    if (isGroupNode(connection.source) || isGroupNode(connection.target)) return;
    if (deps.some((d) => d.component_id === connection.source && d.depends_on_id === connection.target)) { setNotice(t("Deze afhankelijkheid bestaat al.")); return; }
    const result = await addDependency(connection.source, connection.target);
    setNotice(result.ok ? t("{source} hangt nu af van {target}.", { source: name(connection.source), target: name(connection.target) }) : t.loose(result.error ?? "De afhankelijkheid kon niet worden toegevoegd."));
    router.refresh();
  }

  async function remove(kind: "dependency" | "connection", id: string, description: string) {
    if (!window.confirm(t("Weet je zeker dat je {description} wilt verwijderen? Het apparaat zelf blijft bestaan.", { description }))) return;
    setBusy(true);
    const result = kind === "dependency" ? await removeDependency(id) : await removeTopologyConnection(id);
    setBusy(false);
    setNotice(result.ok ? t("Verwijderd.") : t.loose(result.error ?? "Verwijderen is niet gelukt."));
    router.refresh();
  }

  async function saveGroupedLayout() {
    if (!layout || !window.confirm(t("De huidige indeling op {mode} wordt de vaste plek van {n} apparaten. Doorgaan?", { mode: t(GROUP_MODES[group]).toLowerCase(), n: layout.positions.size }))) return;
    setBusy(true);
    const entries = [...layout.positions];
    const results = await Promise.all(entries.map(([id, p]) => updatePosition(id, p.x, p.y)));
    setBusy(false);
    const failed = results.filter((r) => !r.ok).length;
    if (failed) { setNotice(t("{failed} van {total} posities konden niet worden opgeslagen.", { failed, total: entries.length })); return; }
    const saved = new Map(entries);
    setNodes((current) => current.map((n) => ({ ...n, position: saved.get(n.id) ?? n.position })));
    setGroup("none");
    setNotice(t("Indeling opgeslagen."));
  }

  return <>
    {notice && <p role="status" className="flash">{notice} <button type="button" className="ml-2 text-xs underline" onClick={() => setNotice("")}>{t("Sluiten")}</button></p>}
    <div className="topology-toolbar" role="search" aria-label={t("Topologie filteren")}>
      <input value={query} disabled={!ready} onChange={(e) => setQuery(e.target.value)} className="input h-9 min-w-48 py-1 text-sm" placeholder={t("Zoek naam, IP, locatie")} aria-label={t("Zoek in topologie")} maxLength={100} />
      <select value={typeFilter} disabled={!ready} onChange={(e) => setTypeFilter(e.target.value)} className="input h-9 w-auto py-1 text-sm" aria-label={t("Filter op type")}><option value="all">{t("Alle typen")}</option>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>
      <select value={statusFilter} disabled={!ready} onChange={(e) => setStatusFilter(e.target.value)} className="input h-9 w-auto py-1 text-sm" aria-label={t("Filter op status")}><option value="all">{t("Alle statussen")}</option>{Object.entries(HEALTH).map(([k, { label: l }]) => <option key={k} value={k}>{t(l)}</option>)}</select>
      <label className="flex items-center gap-1.5 text-sm text-mu">{t("Groeperen")}
        <select value={group} disabled={!ready} onChange={(e) => setGroup(e.target.value as GroupMode)} className="input h-9 w-auto py-1 text-sm text-ink">{Object.entries(GROUP_MODES).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>
      </label>
      {editable && layout && <button type="button" onClick={saveGroupedLayout} disabled={busy} className="btn">{t("Indeling bewaren")}</button>}
      <span className="text-xs text-mu" aria-live="polite">{visible.length === components.length ? t("{n} apparaten", { n: components.length }) : t("{shown} van {total} apparaten", { shown: visible.length, total: components.length })}</span>
      <div className="topology-legend" aria-label={t("Legenda")}><span><i className="legend-line physical" />{t("Fysiek")}</span><span><i className="legend-line logical" />{t("Logisch")}</span><span><i className="legend-line dependency" />{t("Afhankelijk")}</span></div>
    </div>
    <div className="topology-canvas card p-0" role="group" aria-label={t("Topologiekaart. Tab naar een apparaat en druk Enter om het te selecteren.")}>
      <ReactFlow nodes={shown} edges={shownEdges} onNodesChange={handleNodesChange}
        nodesConnectable={editable && !layout} elementsSelectable edgesFocusable={false} deleteKeyCode={null}
        fitView fitViewOptions={initial.focus ? { nodes: [{ id: initial.focus }], maxZoom: 1.1 } : { padding: 0.15 }} minZoom={0.2}
        onSelectionChange={({ nodes: picked }) => { const id = picked.find((n) => !isGroupNode(n.id))?.id; if (id) setSel(id); }}
        onPaneClick={() => setSel(null)} onConnect={onConnect} onInit={setFlow}>
        <Background gap={18} size={1} />
        <Controls showInteractive={false} />
        {/* MiniMap kiest zijn weergave met window.chrome; alleen in de browser renderen voorkomt een verschil met de server-HTML. */}
        {ready && <MiniMap pannable zoomable ariaLabel={t("Overzichtskaart")} nodeColor={(n) => isGroupNode(n.id) ? "transparent" : n.id === sel ? "var(--da)" : "var(--ln2)"} maskColor="color-mix(in srgb, var(--bg) 70%, transparent)" />}
      </ReactFlow>
    </div>
    {group !== "none" && <p className="mt-1 text-xs text-mu">{group === "vlan" ? t("VLAN's zijn afgeleid uit geregistreerde verbindingen; een apparaat met meerdere VLAN's staat bij het eerste. ") : ""}{t("In een groepering kun je niet slepen of verbinden. Kies Eigen indeling om dat weer te doen.")}</p>}

    <section className="topology-inspector card mt-3" aria-live="polite" aria-label={t("Geselecteerd apparaat")}>
      {selected ? <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <div>
          <p className="section-kicker">{t("Geselecteerd apparaat")}</p>
          <h2>{selected.name}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-mu"><HealthStatus health={selected.health} /><span>{typeLabel(selected.type)}{selected.location ? ` · ${selected.location}` : ""}</span></p>
          <p className="mt-2 text-sm">{hit.size ? t.plural(hit.size, "Bij uitval geraakt: {n} apparaat ({names}).", "Bij uitval geraakt: {n} apparaten ({names}).", { names: [...hit].map(name).join(", ") }) : t("Geen andere apparaten hangen hiervan af.")}</p>
          {(selectedDeps.length > 0 || selectedConnections.length > 0) && <ul className="mt-3 divide-y divide-ln border-y border-ln text-sm">
            {selectedDeps.map((d) => { const text = d.component_id === sel ? t("Hangt af van {name}", { name: name(d.depends_on_id) }) : t("Gebruikt door {name}", { name: name(d.component_id) });
              return <li key={d.id} className="flex items-center justify-between gap-3 py-1.5"><span>{text}</span>{editable && <button type="button" disabled={busy} className="text-xs text-da hover:underline" onClick={() => remove("dependency", d.id, t("de afhankelijkheid \"{text}\"", { text }))}>{t("Verwijderen")}</button>}</li>; })}
            {selectedConnections.map((c) => { const other = name(c.source_component_id === sel ? c.target_component_id : c.source_component_id); const here = c.source_component_id === sel ? c.source_interface : c.target_interface; const text = `${c.kind === "physical" ? t("Fysiek verbonden met {other}", { other }) : t("Logisch verbonden met {other}", { other })}${here ? t(" via {port}", { port: here }) : ""}${c.vlan ? ` (${t("VLAN {vlan}", { vlan: c.vlan })})` : ""}`;
              return <li key={c.id} className="flex items-center justify-between gap-3 py-1.5"><span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span>{text}</span><ConnectionStatus status={c.status} /></span>{editable && <button type="button" disabled={busy} className="text-xs text-da hover:underline" onClick={() => remove("connection", c.id, t("de verbinding met {other}", { other }))}>{t("Verwijderen")}</button>}</li>; })}
          </ul>}
        </div>
        <div className="flex items-start gap-2"><span className="tag">{t("Belang: {value}", { value: CRIT[selected.criticality] ? t(CRIT[selected.criticality]) : selected.criticality })}</span><Link className="btn" href={deviceHref(selected.id)}>{t("Details")}</Link></div>
      </div> : <p className="text-sm text-mu">{t("Selecteer een apparaat met de muis of met Tab en Enter om status, verbindingen en impact te zien.")}{editable && t(" Sleep of gebruik de pijltjestoetsen om te verplaatsen; trek een lijn tussen twee apparaten om een afhankelijkheid vast te leggen. Verwijderen kan alleen hier, met bevestiging.")}</p>}
    </section>

    <details className="panel mt-3">
      <summary className="panel-head cursor-pointer text-sm font-semibold">{t.plural(visible.length, "Afhankelijkheden als tekst (1 apparaat)", "Afhankelijkheden als tekst ({n} apparaten)")}</summary>
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Hangt af van")}</th><th scope="col">{t("Gebruikt door")}</th><th scope="col"><span className="sr-only">{t("Actie")}</span></th></tr></thead>
          <tbody>
            {visible.map((c) => <tr key={c.id}>
              <th scope="row" className="font-medium"><Link className="hover:underline" href={deviceHref(c.id)}>{c.name}</Link><div className="sub">{typeLabel(c.type)}</div></th>
              <td><HealthStatus health={c.health} /></td>
              <td>{overview.dependsOn.get(c.id)?.map(name).join(", ") || <span className="text-mu">{t("Niets")}</span>}</td>
              <td>{overview.usedBy.get(c.id)?.map(name).join(", ") || <span className="text-mu">{t("Niemand")}</span>}</td>
              <td><button type="button" className="text-xs text-ac hover:underline" onClick={() => setSel(c.id)}>{t("Selecteer")}</button></td>
            </tr>)}
            {!visible.length && <tr><td colSpan={5} className="text-mu">{t("Geen apparaten binnen deze filters.")}</td></tr>}
          </tbody>
        </table>
      </div>
    </details>
  </>;
}
