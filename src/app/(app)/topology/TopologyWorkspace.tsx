"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Node } from "@xyflow/react";
import { useT } from "@/components/I18nProvider";
import { useHydrated } from "@/components/useHydrated";
import { useActivity } from "@/components/useActivity";
import { activity } from "@/lib/activity";
import { defaultPositions } from "@/lib/graph";
import { HEALTH, type Health } from "@/lib/health";
import { deviceHref } from "@/lib/routes";
import { GROUP_MODES, groupKey, type GroupMode } from "@/lib/topology";
import { LAYOUTS, clusteredLayout, computeLayout, type LayoutKey, type XY } from "@/lib/topology-layout";
import {
  CLUSTER_PREFIX, KINDS, VIEWS, applyFilters, buildModel, collapseGroups, dependencyLayers, edgeTraffic, edgeWidth, impactMap, isDependencyEdge, neighbours,
  summarize, viewGraph, type Filters, type LatestMetrics, type NodeKind, type Relation, type TopoEdge, type TopoNode, type TopologyInput, type TopologyModel, type ViewKey,
} from "@/lib/topology-model";
import { apiUrl, resolveRange, type RangeKey } from "@/lib/topology-metrics";
import { workspaceSearch, type WorkspaceState } from "@/lib/topology-url";
import { CONNECTION_STATUS, CONNECTION_TYPES } from "@/lib/types";
import { addDependency, removeDependency, removeTopologyConnection, updatePosition } from "../actions";
import TopologyMap, { type MenuItem } from "./TopologyMap";
import { EdgeFacts, EdgePanel, NodePanel, SelectionPanel, metricText, type Latest } from "./NodePanel";
import { Legend, RangePicker, SummaryStrip, type FigureTarget } from "./WorkspaceParts";
import TrafficView from "./TrafficView";
import MetricsView from "./MetricsView";
import { useTopologyApi } from "./useTopologyApi";
import type { LatestResponse, SummaryResponse } from "./api-types";
import type { FlowEdge, FlowNode } from "./MapParts";

const DEFAULT_LAYOUT: Record<ViewKey, LayoutKey> = {
  overzicht: "eigen", netwerk: "hierarchisch", infrastructuur: "hierarchisch", applicaties: "stroom", afhankelijkheden: "stroom",
  problemen: "stroom", cloud: "hierarchisch", verkeer: "eigen", metingen: "eigen",
};
/** Weergaven waarin een selectie de afhankelijkheidsketen oplicht; in de andere de directe buren. */
const DEPENDENCY_HIGHLIGHT = new Set<ViewKey>(["overzicht", "applicaties", "afhankelijkheden", "problemen"]);
const LARGE = 400;
const AUTO_REFRESH = [0, 30, 60, 300] as const;

type Props = { input: TopologyInput; environment: "production" | "demo"; initial: WorkspaceState; editable: boolean; loadedAt: string; capped?: boolean; locations: { id: string; name: string }[]; networks: { id: string; name: string }[] };

export default function TopologyWorkspace({ input, environment, initial, editable, loadedAt, capped = false, locations, networks }: Props) {
  const t = useT();
  const model = useMemo(() => buildModel(input, environment), [input, environment]);
  const router = useRouter();
  const ready = useHydrated();
  const [refreshing, startRefresh] = useTransition();
  useActivity(refreshing);

  // --- Keuzes (in de URL) -----------------------------------------------------------------------------------------
  const devicesCount = model.nodes.filter((n) => n.device).length;
  const large = devicesCount > LARGE;
  const [view, setView] = useState<ViewKey>(initial.view);
  const [layoutChoice, setLayoutChoice] = useState<LayoutKey | null>(initial.layout ?? (large && initial.group === "none" ? "groepen" : null));
  const [group, setGroup] = useState<GroupMode>(initial.group !== "none" ? initial.group : large && !initial.layout ? "type" : "none");
  const [query, setQuery] = useState(initial.q);
  const [debounced, setDebounced] = useState(initial.q);
  useEffect(() => { const timer = setTimeout(() => setDebounced(query), 200); return () => clearTimeout(timer); }, [query]);
  const [only, setOnly] = useState<NodeKind | "all">(initial.only);
  const [hidden, setHidden] = useState(initial.hidden);
  const [hiddenRelations, setHiddenRelations] = useState(initial.hiddenRelations);
  const [status, setStatus] = useState<Health | "all">(initial.status);
  const [location, setLocation] = useState(initial.location);
  const [network, setNetwork] = useState(initial.network);
  const [alertsOnly, setAlertsOnly] = useState(initial.alertsOnly);
  const [application, setApplication] = useState(initial.application);
  const [minCpu, setMinCpu] = useState(initial.minCpu);
  const [minMemory, setMinMemory] = useState(initial.minMemory);
  const [minLatency, setMinLatency] = useState(initial.minLatency);
  const [rangeKey, setRangeKey] = useState<RangeKey>(initial.range);
  const [custom, setCustom] = useState({ from: initial.from, to: initial.to });
  const [selection, setSelection] = useState<string[]>(initial.focus && model.byId.has(initial.focus) ? [initial.focus] : []);
  const sel = selection.length === 1 ? selection[0] : null;
  const [edgeSel, setEdgeSel] = useState<string | null>(null);
  const [onlyIds, setOnlyIds] = useState<Set<string> | null>(null);
  const [collapse, setCollapse] = useState<{ all: boolean; toggled: Set<string> }>({ all: large, toggled: new Set() });
  const [overrides, setOverrides] = useState(new Map<string, XY>());
  // Net bewaarde posities, tot de pagina opnieuw van de server komt.
  const [savedLocal, setSavedLocal] = useState(new Map<string, XY>());
  const [refreshKey, setRefreshKey] = useState(0);
  const [auto, setAuto] = useState<(typeof AUTO_REFRESH)[number]>(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const saveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const layout: LayoutKey = group !== "none" ? "groepen" : layoutChoice === "groepen" ? "groepen" : layoutChoice ?? DEFAULT_LAYOUT[view];
  const groupMode: GroupMode = layout === "groepen" ? (group === "none" ? "location" : group) : "none";
  // De periode wordt pas in de browser bepaald (nu), zodat server en client niet verschillen.
  const range = useMemo(() => resolveRange(rangeKey, custom.from, custom.to), [rangeKey, custom, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const state: WorkspaceState = { view, layout: layoutChoice, group, q: debounced, only, hidden, hiddenRelations, status, location, network, alertsOnly, application, minCpu, minMemory, minLatency, focus: sel, range: rangeKey, from: custom.from, to: custom.to };
    const search = workspaceSearch(state);
    window.history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}`);
  }, [view, layoutChoice, group, debounced, only, hidden, hiddenRelations, status, location, network, alertsOnly, application, minCpu, minMemory, minLatency, sel, rangeKey, custom]);

  useEffect(() => () => { for (const timer of saveTimers.current.values()) clearTimeout(timer); }, []);
  useEffect(() => {
    const change = () => setFullscreen(document.fullscreenElement === stage.current && !!stage.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  // Automatisch verversen van meetwaarden, alleen in een zichtbaar tabblad. De structuur ververst useLive al (ADR 0017).
  useEffect(() => {
    if (!auto) return;
    const timer = setInterval(() => { if (!document.hidden) setRefreshKey((k) => k + 1); }, auto * 1000);
    return () => clearInterval(timer);
  }, [auto]);

  // --- Gegevens ---------------------------------------------------------------------------------------------------
  const latestApi = useTopologyApi<LatestResponse>(ready ? apiUrl({ soort: "laatste" }) : null, refreshKey);
  const summaryApi = useTopologyApi<SummaryResponse>(ready ? apiUrl({ soort: "samenvatting" }, range) : null, refreshKey);
  const latest: LatestMetrics = useMemo(() => {
    const map: LatestMetrics = new Map();
    for (const row of latestApi.data?.rows ?? []) {
      const record = map.get(row.component_id) ?? {};
      record[row.metric] = { value: Number(row.value), at: row.recorded_at, source: row.source };
      map.set(row.component_id, record);
    }
    return map;
  }, [latestApi.data]);
  const summary = useMemo(() => summarize(model), [model]);
  const typeLabel = useCallback((n: TopoNode) => t(KINDS[n.kind].label), [t]);
  const name = useCallback((id: string) => model.byId.get(id)?.name ?? t("Onbekend apparaat"), [model, t]);

  // --- Weergave → filters → groepen → indeling ------------------------------------------------------------------
  const base = useMemo(() => viewGraph(model, view, t), [model, view, t]);
  const hiddenKinds = useMemo(() => {
    if (only === "all") return hidden;
    return new Set((Object.keys(KINDS) as NodeKind[]).filter((k) => k !== only && k !== "location"));
  }, [only, hidden]);
  const filters: Filters = useMemo(() => ({ q: debounced, kinds: hiddenKinds, status, location, network, relations: hiddenRelations, alertsOnly, application, minCpu, minMemory, minLatency, only: onlyIds }),
    [debounced, hiddenKinds, status, location, network, hiddenRelations, alertsOnly, application, minCpu, minMemory, minLatency, onlyIds]);
  // Drempels hangen af van metingen; zonder drempel hoeft de kaart niet opnieuw bij elke verversing.
  const thresholdMetrics = minCpu != null || minMemory != null || minLatency != null ? latest : null;
  const filtered = useMemo(() => {
    const graph = applyFilters(base, filters, model, thresholdMetrics ?? new Map(), typeLabel);
    if (layout !== "groepen") return graph;
    // Geclusterd: geen afgeleide locatieknooppunten, de groep zelf is de locatie.
    const ids = new Set(graph.nodes.filter((n) => n.kind !== "location").map((n) => n.id));
    return { nodes: graph.nodes.filter((n) => ids.has(n.id)), edges: graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) };
  }, [base, filters, model, thresholdMetrics, typeLabel, layout]);
  const vlans = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const n of model.nodes) if (n.vlan) map.set(n.id, [n.vlan]);
    for (const e of model.edges) if (e.vlan) for (const id of [e.source, e.target]) if (!map.has(id)) map.set(id, [e.vlan]);
    return map;
  }, [model]);
  const groupOf = useCallback((n: TopoNode) => (n.kind === "cluster" ? n.name : groupKey({ id: n.componentId ?? n.id, name: n.name, type: n.type, location: n.location }, groupMode, vlans, (type) => t(KINDS[model.byId.get(n.componentId ?? "")?.kind ?? n.kind].label) || type, t)), [groupMode, vlans, t, model]);
  const groupKeys = useMemo(() => layout === "groepen" ? [...new Set(filtered.nodes.map(groupOf))] : [], [layout, filtered, groupOf]);
  const collapsed = useMemo(() => new Set(groupKeys.filter((k) => collapse.all !== collapse.toggled.has(k))), [groupKeys, collapse]);
  const graph = useMemo(() => layout === "groepen" ? collapseGroups(filtered, groupOf, collapsed, t) : { ...filtered, clusters: new Map() }, [layout, filtered, groupOf, collapsed, t]);

  const layoutKey = `${view}|${layout}|${groupMode}|${savedLocal.size}|${graph.nodes.map((n) => n.id).join(",")}|${graph.edges.length}`;
  const computed = useMemo(() => {
    const nodes = graph.nodes;
    if (layout === "eigen") {
      const fallback = defaultPositions(nodes.map((n) => { const p = savedLocal.get(n.id) ?? n.saved; return { id: n.id, type: n.type, pos_x: p?.x ?? null, pos_y: p?.y ?? null }; }));
      return { positions: new Map(nodes.map((n) => [n.id, fallback[n.id]])), headers: [] };
    }
    if (layout === "groepen") {
      const none = new Set([t("Geen locatie"), t("Geen VLAN")]);
      return clusteredLayout(nodes.map((n) => ({ id: n.id, sortKey: n.name, group: groupOf(n) })), none, t.locale);
    }
    return { positions: computeLayout(layout, nodes.map((n) => ({ id: n.id, sortKey: `${n.kind === "location" ? "0" : "1"}${n.name}`, group: n.locationId ?? n.location ?? "" })), graph.edges), headers: [] };
  }, [layoutKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Een andere indeling of weergave begint zonder eigen verschuivingen.
  const [layoutSeen, setLayoutSeen] = useState(`${view}|${layout}`);
  if (layoutSeen !== `${view}|${layout}`) { setLayoutSeen(`${view}|${layout}`); setOverrides(new Map()); }

  // --- Selectie en accenten -------------------------------------------------------------------------------------
  const impact = useMemo(() => (view === "problemen" ? impactMap(model) : null), [view, model]);
  const highlight = useMemo(() => {
    if (!sel) return null;
    if (DEPENDENCY_HIGHLIGHT.has(view)) {
      const { upstream, downstream } = dependencyLayers(model.edges.filter(isDependencyEdge), sel);
      return { up: new Set(upstream.keys()), down: new Set(downstream.keys()) };
    }
    const near = neighbours(graph.edges, sel);
    near.delete(sel);
    return { up: near, down: new Set<string>() };
  }, [sel, view, model, graph.edges]);
  const classFor = useCallback((id: string) => {
    if (selection.length > 1) return selection.includes(id) ? "src" : "";
    if (highlight) return id === sel ? "src" : highlight.down.has(id) ? "hit" : highlight.up.has(id) ? "up" : "dim";
    if (impact) return impact.problems.has(id) ? "prob" : impact.confirmed.has(id) ? "conf" : impact.possible.has(id) ? "poss" : impact.involved.has(id) ? "inv" : "";
    return "";
  }, [selection, highlight, sel, impact]);

  // --- React Flow-objecten (stabiel tussen renders) --------------------------------------------------------------
  const connectable = editable && layout === "eigen" && (view === "overzicht" || view === "afhankelijkheden");
  const dataById = useMemo(() => new Map(graph.nodes.map((n) => {
    const host = !n.device && n.componentId ? model.byId.get(n.componentId) : undefined;
    const meta = n.kind === "cluster" ? n.version ?? "" : [typeLabel(n), n.ip ?? host?.name].filter(Boolean).join(" · ");
    const m = n.componentId ? latest.get(n.componentId) as Latest | undefined : undefined;
    const metric = n.device ? (metricText(m, "cpu_percent", t) ? `CPU ${metricText(m, "cpu_percent", t)}` : metricText(m, "latency_ms", t)) : null;
    const statusless = !n.device && n.kind !== "agent" && n.kind !== "cluster";
    return [n.id, { node: n, typeLabel: typeLabel(n), meta, metric, connectable, statusless, lifecycle: !n.device && n.kind !== "location" && n.kind !== "cluster" ? n.lifecycle : null }];
  })), [graph.nodes, model, typeLabel, latest, t, connectable]);
  const flowNodes = useMemo<Node[]>(() => [
    ...computed.headers.map((h) => ({ id: `kop:${h.key}`, type: "header", position: { x: h.x, y: h.y }, data: { label: `${h.key} (${h.count})` }, className: "nx-group", width: h.width, height: 28, draggable: false, selectable: false, connectable: false, focusable: false })),
    ...graph.nodes.map((n): FlowNode => ({
      id: n.id, type: "topo", position: overrides.get(n.id) ?? computed.positions.get(n.id) ?? { x: 0, y: 0 }, data: dataById.get(n.id)!,
      className: `nx ${classFor(n.id)}`, draggable: true, connectable,
      ariaLabel: `${n.name}, ${typeLabel(n)}${n.device ? `, ${t(HEALTH[n.health].label)}` : ""}${n.alerts.open ? `, ${t.plural(n.alerts.open, "{n} alert", "{n} alerts")}` : ""}`,
    })),
  ], [computed, graph.nodes, overrides, dataById, classFor, connectable, typeLabel, t]);
  const labelsOn = graph.edges.length <= 40;
  const flowEdges = useMemo<FlowEdge[]>(() => {
    const pairs = new Map<string, string[]>();
    for (const e of graph.edges) { const key = [e.source, e.target].sort().join("|"); pairs.set(key, [...(pairs.get(key) ?? []), e.id]); }
    const onPath = (e: TopoEdge) => !!sel && !!highlight && (e.source === sel || highlight.up.has(e.source) || highlight.down.has(e.source)) && (e.target === sel || highlight.up.has(e.target) || highlight.down.has(e.target));
    return graph.edges.map((e) => {
      const siblings = pairs.get([e.source, e.target].sort().join("|"))!;
      const offset = siblings.length > 1 ? siblings.indexOf(e.id) - (siblings.length - 1) / 2 : 0;
      const broken = e.status === "offline" || e.status === "degraded";
      const text = e.record?.table === "connection" || e.label
        ? [e.label || (e.connectionType && CONNECTION_TYPES[e.connectionType] ? t(CONNECTION_TYPES[e.connectionType]) : e.connectionType), e.vlan ? t("VLAN {vlan}", { vlan: e.vlan }) : "", broken ? t(CONNECTION_STATUS[e.status]).toLowerCase() : ""].filter(Boolean).join(" · ")
        : null;
      return { id: e.id, source: e.source, target: e.target, type: "topo", selected: e.id === edgeSel,
        data: { relation: e.relation, status: e.status, origin: e.origin, width: edgeWidth(e), offset, highlight: onPath(e), labelText: text && (broken || labelsOn || e.id === edgeSel) ? text : null } };
    });
  }, [graph.edges, sel, highlight, edgeSel, labelsOn, t]);

  // --- Acties -----------------------------------------------------------------------------------------------------
  const refresh = () => { setRefreshKey((k) => k + 1); startRefresh(() => router.refresh()); };
  const onMoved = useCallback((id: string, position: XY) => {
    setOverrides((current) => new Map(current).set(id, position));
    const node = model.byId.get(id);
    if (!editable || layout !== "eigen" || !node?.device) return;
    clearTimeout(saveTimers.current.get(id));
    const timer = setTimeout(async () => {
      const result = await updatePosition(id, position.x, position.y);
      if (saveTimers.current.get(id) === timer) saveTimers.current.delete(id);
      if (!result.ok) setNotice(t.loose(result.error ?? "De positie kon niet worden opgeslagen."));
    }, 400);
    saveTimers.current.set(id, timer);
  }, [editable, layout, model, t]);

  async function onConnect(source: string, target: string) {
    if (!connectable || !model.byId.get(source)?.device || !model.byId.get(target)?.device) return;
    if (model.edges.some((e) => e.record?.table === "dependency" && e.source === source && e.target === target)) { setNotice(t("Deze afhankelijkheid bestaat al.")); return; }
    const result = await addDependency(source, target);
    setNotice(result.ok ? t("{source} hangt nu af van {target}.", { source: name(source), target: name(target) }) : t.loose(result.error ?? "De afhankelijkheid kon niet worden toegevoegd."));
    startRefresh(() => router.refresh());
  }
  async function remove(record: NonNullable<TopoEdge["record"]>, description: string) {
    if (!window.confirm(t("Weet je zeker dat je {description} wilt verwijderen? Het apparaat zelf blijft bestaan.", { description }))) return;
    setBusy(true);
    const result = record.table === "dependency" ? await removeDependency(record.id) : await removeTopologyConnection(record.id);
    setBusy(false);
    setNotice(result.ok ? t("Verwijderd.") : t.loose(result.error ?? "Verwijderen is niet gelukt."));
    setEdgeSel(null);
    startRefresh(() => router.refresh());
  }
  async function saveLayout() {
    const entries = graph.nodes.filter((n) => n.device).map((n) => [n.id, overrides.get(n.id) ?? computed.positions.get(n.id)] as const).filter((e): e is readonly [string, XY] => !!e[1]);
    if (!entries.length || !window.confirm(t("De huidige indeling op {mode} wordt de vaste plek van {n} apparaten. Doorgaan?", { mode: t(LAYOUTS[layout]).toLowerCase(), n: entries.length }))) return;
    setBusy(true);
    const results = await Promise.all(entries.map(([id, p]) => updatePosition(id, Math.round(p.x), Math.round(p.y))));
    setBusy(false);
    const failed = results.filter((r) => !r.ok).length;
    if (failed) { setNotice(t("{failed} van {total} posities konden niet worden opgeslagen.", { failed, total: entries.length })); return; }
    setSavedLocal((current) => { const next = new Map(current); for (const [id, p] of entries) next.set(id, { x: Math.round(p.x), y: Math.round(p.y) }); return next; });
    setGroup("none"); setLayoutChoice("eigen"); setOverrides(new Map());
    startRefresh(() => router.refresh());
    setNotice(t("Indeling opgeslagen."));
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.current?.requestFullscreen?.().catch(() => setNotice(t("Volledig scherm is in deze browser niet beschikbaar.")));
  }
  function changeView(next: ViewKey) { setView(next); setEdgeSel(null); setOnlyIds(null); }
  function changeLayout(next: LayoutKey) {
    setLayoutChoice(next);
    if (next === "groepen") { if (group === "none") setGroup("location"); } else setGroup("none");
  }
  function changeGroup(next: GroupMode) { setGroup(next); setLayoutChoice(next === "none" ? null : "groepen"); }
  function resetFilters() {
    setQuery(""); setOnly("all"); setHidden(new Set()); setHiddenRelations(new Set()); setStatus("all"); setLocation(""); setNetwork("");
    setAlertsOnly(false); setApplication(""); setMinCpu(null); setMinMemory(null); setMinLatency(null); setOnlyIds(null);
  }
  function pickFigure(target: FigureTarget) {
    resetFilters();
    if (target === "online" || target === "offline") { changeView("overzicht"); setStatus(target); }
    else if (target === "degraded") { changeView("overzicht"); setStatus("online"); setAlertsOnly(true); }
    else if (target === "alerts") changeView("problemen");
    else if (target === "connections") changeView("netwerk");
    else if (target === "traffic") changeView("verkeer");
    else if (target === "latency") changeView("metingen");
    else changeView("overzicht");
  }
  const menuFor = useCallback((id: string): MenuItem[] => {
    const n = model.byId.get(id) ?? graph.nodes.find((x) => x.id === id);
    if (!n) return [];
    if (id.startsWith(CLUSTER_PREFIX)) return [{ label: t("Groep uitklappen"), run: () => expand(id) }];
    const items: MenuItem[] = [];
    if (n.device) items.push({ label: t("Apparaat openen"), run: () => { activity.startNavigation(); router.push(deviceHref(n.id)); } });
    if (n.device) items.push({ label: t("Afhankelijkheden tonen"), run: () => { changeView("afhankelijkheden"); setSelection([n.id]); } });
    if (n.device) items.push({ label: t("Impact tonen"), run: () => { changeView("problemen"); setSelection([n.id]); } });
    items.push({ label: t("Alleen buren tonen"), run: () => setOnlyIds(neighbours(model.edges, n.id)) });
    if (n.kind !== "location") items.push({ label: t("Dit type verbergen"), run: () => setHidden((h) => new Set(h).add(n.kind)) });
    items.push({ label: t("Naam kopiëren"), run: () => { void navigator.clipboard?.writeText(n.name); } });
    return items;
  }, [model, graph.nodes, t, router]);
  function expand(id: string) {
    if (!id.startsWith(CLUSTER_PREFIX)) return;
    const key = id.slice(CLUSTER_PREFIX.length);
    setCollapse((c) => { const toggled = new Set(c.toggled); if (toggled.has(key)) toggled.delete(key); else toggled.add(key); return { ...c, toggled }; });
  }
  const edgeById = useMemo(() => new Map(graph.edges.map((e) => [e.id, e])), [graph.edges]);
  const edgeTip = useCallback((id: string) => { const e = edgeById.get(id); return e ? <EdgeFacts edge={e} model={model} /> : null; }, [edgeById, model]);
  const minimapColor = useCallback((id: string) => {
    if (id === sel) return "var(--ac)";
    const n = graph.nodes.find((x) => x.id === id);
    if (!n?.device) return "var(--ln2)";
    return n.health === "offline" ? "var(--da)" : n.health === "unknown" ? "var(--wa)" : n.alerts.open ? "var(--wa)" : "var(--ln2)";
  }, [graph.nodes, sel]);

  // --- Tellingen voor legenda en tekstoverzicht -------------------------------------------------------------------
  const kindCounts = useMemo(() => { const c = new Map<NodeKind, number>(); for (const n of base.nodes) c.set(n.kind, (c.get(n.kind) ?? 0) + 1); return c; }, [base]);
  const relationCounts = useMemo(() => { const c = new Map<Relation, number>(); for (const e of base.edges) c.set(e.relation, (c.get(e.relation) ?? 0) + 1); return c; }, [base]);
  const legendKinds = useMemo(() => (Object.keys(KINDS) as NodeKind[]).filter((k) => KINDS[k].source !== null && k !== "cluster" && (kindCounts.get(k) ?? 0) > 0), [kindCounts]);
  const applications = useMemo(() => model.nodes.filter((n) => n.device && (n.kind === "application" || n.kind === "database" || n.kind === "cloud")).sort((a, b) => a.name.localeCompare(b.name, t.locale)), [model, t]);
  const shownDevices = graph.nodes.filter((n) => n.device).length;
  const selectedNode = sel ? model.byId.get(sel) ?? graph.nodes.find((n) => n.id === sel) : undefined;
  const selectedEdge = edgeSel ? edgeById.get(edgeSel) : undefined;
  const isMap = VIEWS[view].map;
  const filtersActive = !!(debounced || only !== "all" || hidden.size || hiddenRelations.size || status !== "all" || location || network || alertsOnly || application || minCpu != null || minMemory != null || minLatency != null || onlyIds);
  const updated = latestApi.at ?? new Date(loadedAt);

  return <>
    {capped && <p role="status" className="topo-note">{t("Deze omgeving is te groot om volledig te laden: per bron zijn de eerste 20.000 rijen getoond. Gebruik filters of de geclusterde indeling.")}</p>}
    {notice && <p role="status" className="flash">{notice} <button type="button" className="ml-2 text-xs underline" onClick={() => setNotice("")}>{t("Sluiten")}</button></p>}
    <div className="topo-head-tools">
      <span className="text-xs text-mu" aria-live="polite">{t("Bijgewerkt {time}", { time: t.time(updated, { hour: "2-digit", minute: "2-digit", second: "2-digit" }) })}</span>
      <label className="flex items-center gap-1.5 text-xs text-mu">{t("Automatisch verversen")}
        <select className="input h-8 w-auto py-0 text-xs" value={auto} disabled={!ready} onChange={(e) => setAuto(Number(e.target.value) as (typeof AUTO_REFRESH)[number])}>
          {AUTO_REFRESH.map((s) => <option key={s} value={s}>{s === 0 ? t("Uit") : s < 60 ? t("Elke {n} s", { n: s }) : t("Elke {n} min", { n: s / 60 })}</option>)}
        </select></label>
      <button type="button" className={`btn${refreshing ? " is-pending" : ""}`} aria-busy={refreshing} disabled={!ready || refreshing} onClick={refresh}>{t("Vernieuwen")}</button>
    </div>

    {/* Tot de hydratie zijn de tabs uitgeschakeld; dan is de balk zelf focusbaar, zodat scrollen met het toetsenbord kan. */}
    <div className="topo-views" role="tablist" aria-label={t("Topologieweergaven")} tabIndex={ready ? undefined : 0}>
      {(Object.keys(VIEWS) as ViewKey[]).map((key) => <button key={key} type="button" role="tab" aria-selected={view === key} disabled={!ready} onClick={() => changeView(key)}>{t(VIEWS[key].label)}</button>)}
    </div>

    <SummaryStrip summary={summary} metrics={summaryApi.data} loading={summaryApi.loading} onPick={pickFigure} />

    <div className="topology-toolbar" role="search" aria-label={t("Topologie filteren")}>
      <input value={query} disabled={!ready} onChange={(e) => setQuery(e.target.value)} className="input h-9 py-1 text-sm" placeholder={t("Zoek naam, hostname, IP, locatie")} aria-label={t("Zoek in topologie")} maxLength={100} />
      <select value={only} disabled={!ready} onChange={(e) => setOnly(e.target.value as NodeKind | "all")} className="input h-9 w-auto py-1 text-sm" aria-label={t("Filter op type")}>
        <option value="all">{t("Alle typen")}</option>{legendKinds.map((k) => <option key={k} value={k}>{t(KINDS[k].label)}</option>)}
      </select>
      <select value={status} disabled={!ready} onChange={(e) => setStatus(e.target.value as Health | "all")} className="input h-9 w-auto py-1 text-sm" aria-label={t("Filter op status")}>
        <option value="all">{t("Alle statussen")}</option>{Object.entries(HEALTH).map(([k, { label }]) => <option key={k} value={k}>{t(label)}</option>)}
      </select>
      {isMap && <label className="flex items-center gap-1.5 text-sm text-mu">{t("Indeling")}
        <select value={layout} disabled={!ready} onChange={(e) => changeLayout(e.target.value as LayoutKey)} className="input h-9 w-auto py-1 text-sm text-ink">{(Object.keys(LAYOUTS) as LayoutKey[]).map((k) => <option key={k} value={k}>{t(LAYOUTS[k])}</option>)}</select>
      </label>}
      {isMap && <label className="flex items-center gap-1.5 text-sm text-mu">{t("Groeperen")}
        <select value={group} disabled={!ready} onChange={(e) => changeGroup(e.target.value as GroupMode)} className="input h-9 w-auto py-1 text-sm text-ink">{Object.entries(GROUP_MODES).map(([k, l]) => <option key={k} value={k}>{k === "none" ? t("Niet groeperen") : t(l)}</option>)}</select>
      </label>}
      {editable && isMap && layout !== "eigen" && <button type="button" onClick={saveLayout} disabled={busy} className="btn">{t("Indeling bewaren")}</button>}
      <span className="text-xs text-mu" aria-live="polite">{shownDevices === devicesCount ? t("{n} apparaten", { n: devicesCount }) : t("{shown} van {total} apparaten", { shown: shownDevices, total: devicesCount })}</span>
      {filtersActive && <button type="button" className="text-xs text-ac hover:underline" onClick={resetFilters}>{t("Filters wissen")}</button>}
    </div>

    <details className="topo-more">
      <summary>{t("Meer filters en periode")}</summary>
      <div className="topo-more-body">
        <RangePicker range={range} disabled={!ready} onChange={(key, from, to) => { setRangeKey(key); if (key === "custom" && from && to) setCustom({ from, to }); }} />
        <div className="topo-more-grid">
          <label>{t("Locatie")}<select className="input" value={location} onChange={(e) => setLocation(e.target.value)} disabled={!ready}><option value="">{t("Alle locaties")}</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
          <label>{t("Netwerk of VLAN")}<select className="input" value={network} onChange={(e) => setNetwork(e.target.value)} disabled={!ready}><option value="">{t("Alle netwerken")}</option>{networks.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label>
          <label>{t("Applicatie of dienst")}<select className="input" value={application} onChange={(e) => setApplication(e.target.value)} disabled={!ready}><option value="">{t("Alle")}</option>{applications.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label>{t("CPU vanaf (%)")}<input className="input" type="number" min={0} max={100} value={minCpu ?? ""} onChange={(e) => setMinCpu(e.target.value === "" ? null : Number(e.target.value))} disabled={!ready} /></label>
          <label>{t("Geheugen vanaf (%)")}<input className="input" type="number" min={0} max={100} value={minMemory ?? ""} onChange={(e) => setMinMemory(e.target.value === "" ? null : Number(e.target.value))} disabled={!ready} /></label>
          <label>{t("Latentie vanaf (ms)")}<input className="input" type="number" min={0} value={minLatency ?? ""} onChange={(e) => setMinLatency(e.target.value === "" ? null : Number(e.target.value))} disabled={!ready} /></label>
          <label className="topo-check"><input type="checkbox" checked={alertsOnly} onChange={(e) => setAlertsOnly(e.target.checked)} disabled={!ready} />{t("Alleen met open alerts")}</label>
        </div>
        <p className="text-xs text-mu">{t("Drempels gelden voor de laatste meting per apparaat; een apparaat zonder meting valt dan buiten de selectie.")}</p>
      </div>
    </details>

    {onlyIds && <p className="topo-note">{t.plural(onlyIds.size, "Alleen {n} knooppunt getoond.", "Alleen {n} knooppunten getoond.")} <button type="button" className="text-ac hover:underline" onClick={() => setOnlyIds(null)}>{t("Alles tonen")}</button></p>}
    <ViewNote view={view} model={model} graphEdges={graph.edges} />

    {isMap && <>
      {layout === "groepen" && groupKeys.length > 0 && <div className="topo-groups" role="group" aria-label={t("Groepen in- en uitklappen")}>
        <button type="button" className="btn" onClick={() => setCollapse({ all: true, toggled: new Set() })}>{t("Alles inklappen")}</button>
        <button type="button" className="btn" onClick={() => setCollapse({ all: false, toggled: new Set() })}>{t("Alles uitklappen")}</button>
        {groupKeys.sort((a, b) => a.localeCompare(b, t.locale)).map((key) => <button key={key} type="button" className="topo-chip" aria-pressed={!collapsed.has(key)} onClick={() => expand(`${CLUSTER_PREFIX}${key}`)}>{key}</button>)}
      </div>}
      {large && layout === "groepen" && collapse.all && <p className="topo-note">{t("Grote topologie: groepen zijn ingeklapt. Klap een groep uit om de apparaten te zien.")}</p>}
      <div ref={stage} className={`topo-stage${fullscreen ? " is-fullscreen" : ""}`}>
        {graph.nodes.length ? <TopologyMap nodes={flowNodes} edges={flowEdges} connectable={connectable} focusId={initial.focus} fitKey={layoutKey}
          onSelect={(ids) => { if (!ids.length) return; setSelection((current) => (ids.join() === current.join() ? current : ids)); setEdgeSel(null); }}
          onClear={() => { setSelection([]); setEdgeSel(null); }}
          onEdgeSelect={(id) => { setEdgeSel(id); if (id) setSelection([]); }}
          onMoved={onMoved} onConnect={onConnect} onExpand={expand} menuFor={menuFor} edgeTip={edgeTip} minimapColor={minimapColor}
          onReset={() => setOverrides(new Map())} onFullscreen={toggleFullscreen} fullscreen={fullscreen}
          ariaLabel={t("Topologiekaart. Tab naar een apparaat en druk Enter om het te selecteren.")} />
          : <div className="topo-empty"><p>{model.nodes.length ? t("Niets te tonen in deze weergave met deze filters.") : t("Nog geen apparaten vastgelegd.")}</p>{filtersActive && <button type="button" className="btn" onClick={resetFilters}>{t("Filters wissen")}</button>}</div>}
        <div className="topo-side">
          {selectedEdge ? <EdgePanel edge={selectedEdge} model={model} editable={editable} busy={busy} onRemove={remove} onClose={() => setEdgeSel(null)} />
            : selection.length > 1 ? <SelectionPanel ids={selection} model={model} onOnly={() => setOnlyIds(new Set(selection))} onClear={() => setSelection([])} onSelect={(id) => setSelection([id])} />
            : selectedNode ? <NodePanel node={selectedNode} model={model} latest={selectedNode.componentId ? latest.get(selectedNode.componentId) as Latest | undefined : undefined} range={range} refreshKey={refreshKey}
                editable={editable} busy={busy} onRemove={remove} onSelect={(id) => setSelection([id])} onShowDependencies={(id) => { changeView("afhankelijkheden"); setSelection([id]); }} />
            : <section className="topo-panel" aria-label={t("Geselecteerd apparaat")}><div className="topo-panel-body text-sm text-mu">
                <p>{t("Selecteer een apparaat met de muis of met Tab en Enter om status, verbindingen en impact te zien.")}</p>
                <p className="mt-2">{t("Shift + slepen selecteert meerdere knooppunten; Ctrl of Cmd + klik voegt er een toe. Rechtsklik opent acties. Beweeg over een lijn voor details.")}</p>
                {editable && <p className="mt-2">{t(" Sleep of gebruik de pijltjestoetsen om te verplaatsen; trek een lijn tussen twee apparaten om een afhankelijkheid vast te leggen. Verwijderen kan alleen hier, met bevestiging.").trim()}</p>}
              </div></section>}
        </div>
      </div>
      {layout === "groepen" && <p className="mt-1 text-xs text-mu">{groupMode === "vlan" ? t("VLAN's zijn afgeleid uit geregistreerde verbindingen; een apparaat met meerdere VLAN's staat bij het eerste. ") : ""}{t("Dubbelklik op een ingeklapte groep om hem uit te klappen. Kies Eigen indeling om verbindingen te tekenen.")}</p>}
      <Legend kinds={legendKinds} hidden={hidden} onToggleKind={(k) => setHidden((h) => { const next = new Set(h); if (next.has(k)) next.delete(k); else next.add(k); return next; })}
        hiddenRelations={hiddenRelations} onToggleRelation={(r) => setHiddenRelations((h) => { const next = new Set(h); if (next.has(r)) next.delete(r); else next.add(r); return next; })}
        counts={kindCounts} relationCounts={relationCounts} />
      {view === "problemen" && impact && <ProblemTable model={model} impact={impact} onSelect={(id) => setSelection([id])} />}
      <TextOverview nodes={graph.nodes.filter((n) => n.device)} model={model} typeLabel={typeLabel} onSelect={(id) => setSelection([id])} />
    </>}
    {view === "verkeer" && <TrafficView model={model} graph={filtered} range={range} refreshKey={refreshKey} />}
    {view === "metingen" && <MetricsView model={model} devices={filtered.nodes.filter((n) => n.device)} range={range} refreshKey={refreshKey} />}
  </>;
}

/** Een korte, eerlijke toelichting per weergave: wat er staat en welke bron ontbreekt. */
function ViewNote({ view, model, graphEdges }: { view: ViewKey; model: TopologyModel; graphEdges: TopoEdge[] }) {
  const t = useT();
  if (view === "netwerk") {
    const links = graphEdges.filter((e) => e.record?.table === "connection");
    const measured = links.filter((e) => edgeTraffic(e) != null).length, observed = links.filter((e) => e.origin === "observed").length;
    return <p className="topo-note">{t("Lijndikte is het gemeten verkeer op de poort van een verbinding (collector, SNMP). {measured} van {total} verbindingen hebben een meting; {observed} zijn waargenomen via LLDP/CDP.", { measured, total: links.length, observed })}</p>;
  }
  if (view === "infrastructuur") return <p className="topo-note">{t("Locatie → apparaat → virtuele machine of container → workload. Racks en datacenters zijn niet als eigen object vastgelegd; de locatie van een apparaat is het hoogste niveau.")}</p>;
  if (view === "applicaties") return <p className="topo-note">{t("Verzoeken per seconde, foutpercentage en responstijd staan bij Metingen voor diensten die ze melden; zonder APM- of tracingbron ontbreken ze. Wel zichtbaar: geregistreerde afhankelijkheden, API-koppelingen en workloads.")}</p>;
  if (view === "afhankelijkheden") return <p className="topo-note">{t("Selecteer een knooppunt: stroomopwaarts (waar het van afhangt) kleurt blauw, stroomafwaarts (wat erdoor geraakt wordt) oranje. Alle afhankelijkheden zijn handmatig vastgelegd.")}</p>;
  if (view === "problemen") return <p className="topo-note">{t("Rood: een gemeten probleem. Oranje doorgetrokken: stroomafwaarts afhankelijk én zelf een probleem (bevestigde impact). Oranje gestreept: stroomafwaarts afhankelijk zonder eigen probleem (mogelijke impact). Grijs: directe afhankelijkheden van een probleem. NEXORA wijst geen oorzaak aan.")}</p>;
  if (view === "cloud") {
    const any = model.nodes.some((n) => n.kind === "cloud" || n.kind === "container" || n.kind === "virtual_machine" || n.kind === "kubernetes");
    return <p className="topo-note">{any ? t("Cloudresources, clusters, virtuele machines en containers uit de inventaris. ") : ""}{t("Er is geen cloud- of Kubernetes-API gekoppeld: namespaces en pods van een orkestrator komen niet vanzelf binnen; alleen wat als apparaat of workload is vastgelegd.")}</p>;
  }
  return null;
}

function ProblemTable({ model, impact, onSelect }: { model: TopologyModel; impact: ReturnType<typeof impactMap>; onSelect: (id: string) => void }) {
  const t = useT();
  const deps = model.edges.filter(isDependencyEdge);
  const rows = [...impact.problems].map(([id, reasons]) => ({ node: model.byId.get(id)!, reasons, downstream: [...dependencyLayers(deps, id).downstream.keys()] }))
    .sort((a, b) => b.node.alerts.critical - a.node.alerts.critical || b.downstream.length - a.downstream.length);
  return <section className="panel mt-3" aria-labelledby="topo-problems">
    <div className="panel-head"><h2 id="topo-problems">{t("Problemen en mogelijke impact")}<span className="count">{rows.length}</span></h2></div>
    {rows.length ? <div className="overflow-x-auto"><table className="data-table">
      <thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Wat er gemeten is")}</th><th scope="col">{t("Bevestigd geraakt")}</th><th scope="col">{t("Mogelijk geraakt")}</th></tr></thead>
      <tbody>{rows.map(({ node, reasons, downstream }) => <tr key={node.id} data-sev={node.health === "offline" || node.alerts.critical ? "critical" : "warning"}>
        <th scope="row"><button type="button" className="topo-link" onClick={() => onSelect(node.id)}>{node.name}</button><span className="sub">{t(KINDS[node.kind].label)}</span></th>
        <td>{reasons.map((r) => t(r)).join("; ")}</td>
        <td>{downstream.filter((id) => impact.problems.has(id)).map((id) => model.byId.get(id)?.name).join(", ") || <span className="text-mu">—</span>}</td>
        <td>{downstream.filter((id) => !impact.problems.has(id)).map((id) => model.byId.get(id)?.name).join(", ") || <span className="text-mu">—</span>}</td>
      </tr>)}</tbody>
    </table></div> : <p className="panel-body text-sm text-mu">{t("Geen gemeten problemen: geen apparaten offline of onbekend, geen open alerts en geen verbroken verbindingen.")}</p>}
  </section>;
}

function TextOverview({ nodes, model, typeLabel, onSelect }: { nodes: TopoNode[]; model: TopologyModel; typeLabel: (n: TopoNode) => string; onSelect: (id: string) => void }) {
  const t = useT();
  const name = (id: string) => model.byId.get(id)?.name ?? t("Onbekend apparaat");
  const deps = model.edges.filter((e) => e.record?.table === "dependency");
  return <details className="panel mt-3">
    <summary className="panel-head cursor-pointer text-sm font-semibold">{t.plural(nodes.length, "Afhankelijkheden als tekst (1 apparaat)", "Afhankelijkheden als tekst ({n} apparaten)")}</summary>
    <div className="overflow-x-auto">
      <table className="data-table">
        <thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Hangt af van")}</th><th scope="col">{t("Gebruikt door")}</th><th scope="col"><span className="sr-only">{t("Actie")}</span></th></tr></thead>
        <tbody>
          {nodes.slice(0, 500).map((n) => <tr key={n.id}>
            <th scope="row" className="font-medium">{n.name}<div className="sub">{typeLabel(n)}</div></th>
            <td>{t(HEALTH[n.health].label)}</td>
            <td>{deps.filter((d) => d.source === n.id).map((d) => name(d.target)).join(", ") || <span className="text-mu">{t("Niets")}</span>}</td>
            <td>{deps.filter((d) => d.target === n.id).map((d) => name(d.source)).join(", ") || <span className="text-mu">{t("Niemand")}</span>}</td>
            <td><button type="button" className="text-xs text-ac hover:underline" onClick={() => onSelect(n.id)}>{t("Selecteer")}</button></td>
          </tr>)}
          {!nodes.length && <tr><td colSpan={5} className="text-mu">{t("Geen apparaten binnen deze filters.")}</td></tr>}
        </tbody>
      </table>
      {nodes.length > 500 && <p className="border-t border-ln px-3 py-2 text-xs text-mu">{t("De eerste 500 van {n}.", { n: nodes.length })}</p>}
    </div>
  </details>;
}

