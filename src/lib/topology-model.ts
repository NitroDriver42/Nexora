/**
 * Topologie 2.0 (ADR 0025): één model voor alle topologieweergaven. Zuivere functies, zonder React, zodat ze los te
 * testen zijn. Alles hier komt uit bestaande tabellen: components/device_overview, dependencies, topology_connections,
 * network_neighbours, network_ports, alerts, component_workloads, locations, networks, collectors en agent_overview.
 * Er wordt niets verzonnen: een soort zonder databron staat in KINDS met `source: null` en verschijnt nooit als knooppunt.
 */
import { m, type Msg, type T } from "@/lib/i18n";
import { toHealth, type Health } from "@/lib/health";

// ---------------------------------------------------------------------------------------------------------------
// Soorten knooppunten en relaties

export type NodeKind =
  | "physical_server" | "virtual_machine" | "network_device" | "router" | "switch" | "firewall" | "access_point"
  | "application" | "service" | "database" | "container" | "kubernetes" | "cloud" | "storage" | "external"
  | "api_gateway" | "load_balancer" | "agent" | "workstation" | "location" | "other" | "cluster";

/** Waar een soort vandaan komt. `null`: er is geen databron, dus zo'n knooppunt bestaat niet. */
type KindSource = "components" | "workloads" | "agents" | "derived" | null;

export const KINDS: Record<NodeKind, { label: Msg; source: KindSource; note?: Msg }> = {
  physical_server: { label: m("Fysieke server"), source: "components" },
  virtual_machine: { label: m("Virtuele machine"), source: "components" },
  network_device: { label: m("Netwerkapparaat"), source: "components" },
  router: { label: m("Router"), source: "components" },
  switch: { label: m("Switch"), source: "components" },
  firewall: { label: m("Firewall"), source: "components" },
  access_point: { label: m("Access point"), source: "components" },
  application: { label: m("Applicatie"), source: "components" },
  service: { label: m("Service"), source: "workloads", note: m("Uit geregistreerde workloads (service of proces) van een apparaat.") },
  database: { label: m("Database"), source: "components" },
  container: { label: m("Container"), source: "components" },
  kubernetes: { label: m("Kubernetes-cluster"), source: "components" },
  cloud: { label: m("Cloudresource"), source: "components" },
  storage: { label: m("Opslag"), source: "components" },
  external: { label: m("Externe dienst"), source: null, note: m("Geen eigen type; leg een externe dienst vast als cloudservice.") },
  api_gateway: { label: m("API-gateway"), source: "components" },
  load_balancer: { label: m("Load balancer"), source: "components" },
  agent: { label: m("Monitoringagent"), source: "agents", note: m("Uit aangesloten agents en collectors.") },
  workstation: { label: m("Werkstation"), source: "components" },
  location: { label: m("Locatie"), source: "derived" },
  other: { label: m("Overig"), source: "components" },
  cluster: { label: m("Groep"), source: "derived" },
};

/** Soort per componenttype (enum component_type). */
const KIND_BY_TYPE: Record<string, NodeKind> = {
  application: "application", server: "physical_server", database: "database", cloud_service: "cloud", firewall: "firewall",
  network: "network_device", router: "router", switch: "switch", access_point: "access_point", storage: "storage",
  workstation: "workstation", virtual_machine: "virtual_machine", container: "container", other: "other",
  kubernetes: "kubernetes", load_balancer: "load_balancer", api_gateway: "api_gateway",
};
export const kindOfType = (type: string): NodeKind => KIND_BY_TYPE[type] ?? "other";
const KIND_BY_WORKLOAD: Record<string, NodeKind> = {
  application: "application", service: "service", process: "service", container: "container", virtual_machine: "virtual_machine", database: "database", other: "service",
};

export type Relation = "network" | "dependency" | "database" | "api" | "data_flow" | "hierarchy" | "cloud";
export const RELATIONS: Record<Relation, { label: Msg; directed: boolean }> = {
  network: { label: m("Netwerkverbinding"), directed: false },
  dependency: { label: m("Serviceafhankelijkheid"), directed: true },
  database: { label: m("Databaseverbinding"), directed: true },
  api: { label: m("API-communicatie"), directed: true },
  data_flow: { label: m("Gegevensstroom"), directed: true },
  hierarchy: { label: m("Infrastructuurhiërarchie"), directed: true },
  cloud: { label: m("Cloudafhankelijkheid"), directed: true },
};
export const RELATION_ORDER = Object.keys(RELATIONS) as Relation[];

/** Herkomst van een lijn: waargenomen door een collector, met de hand vastgelegd of afgeleid uit gegevens. */
export type Origin = "observed" | "manual" | "derived";
export type EdgeStatus = "active" | "degraded" | "offline" | "none";

// ---------------------------------------------------------------------------------------------------------------
// Invoer (rijen zoals de pagina ze ophaalt)

export type DeviceRow = {
  id: string; name: string; type: string; criticality: string; status: string; health: string | null;
  ip_address: unknown; hostname: string | null; location: string | null; location_id: string | null; network_id: string | null;
  os_or_version: string | null; owner_name: string | null; department: string | null; vendor: string | null; model: string | null;
  monitoring_source: string; last_seen_at: string | null; heartbeat_at: string | null; pos_x: number | null; pos_y: number | null;
};
export type DependencyRow = { id: string; component_id: string; depends_on_id: string };
export type ConnectionRow = {
  id: string; source_component_id: string; target_component_id: string; kind: string; connection_type: string;
  source_interface: string | null; target_interface: string | null; label: string | null; vlan: string | null; subnet: unknown; status: string; updated_at: string;
};
export type NeighbourRow = { connection_id: string | null; protocol: string; last_seen_at: string };
export type PortRow = { component_id: string; name: string; alias: string | null; in_mbps: number | null; out_mbps: number | null; speed_mbps: number | null; status: string; measured_at: string };
export type AlertRow = { id: string; component_id: string; severity: string; title: string; opened_at: string; status: string; rule_type: string };
export type WorkloadRow = { id: string; component_id: string; kind: string; name: string; version: string | null; status: string; source: string; last_verified_at: string | null };
export type LocationRow = { id: string; name: string; city: string | null };
export type NetworkRow = { id: string; name: string; vlan_id: number | null; cidr: unknown; location_id: string | null };
export type AgentRow = { component_id: string; agent_version: string | null; last_used_at: string | null; monitoring_state: string | null };
export type CollectorRow = { id: string; component_id: string; enabled: boolean; last_contact_at: string | null };

export type TopologyInput = {
  devices: DeviceRow[]; dependencies: DependencyRow[]; connections: ConnectionRow[]; neighbours: NeighbourRow[]; ports: PortRow[];
  alerts: AlertRow[]; workloads: WorkloadRow[]; locations: LocationRow[]; networks: NetworkRow[]; agents: AgentRow[]; collectors: CollectorRow[];
};

// ---------------------------------------------------------------------------------------------------------------
// Model

export type AlertSummary = { open: number; critical: number; warning: number };
export type TopoNode = {
  id: string; kind: NodeKind; name: string; type: string;
  /** Het apparaat waar dit knooppunt bij hoort: zichzelf, de host van een workload of agent; null voor locaties. */
  componentId: string | null;
  /** Echte apparaten uit components; workloads, agents en locaties zijn afgeleid en worden nooit opgeslagen. */
  device: boolean;
  health: Health; lifecycle: string; criticality: string;
  ip: string | null; hostname: string | null; os: string | null; location: string | null; locationId: string | null;
  networkId: string | null; network: string | null; vlan: string | null;
  owner: string | null; department: string | null; vendor: string | null; model: string | null;
  monitoringSource: string; lastSeen: string | null; version: string | null;
  /** Herkomst van de gegevens over dit knooppunt (ADR 0025 §gegevensintegriteit). */
  source: "measured" | "manual" | "demo" | "derived";
  alerts: AlertSummary; saved: { x: number; y: number } | null;
};
export type TopoEdge = {
  id: string; source: string; target: string; relation: Relation; status: EdgeStatus; origin: Origin;
  label: string | null; connectionType: string | null; vlan: string | null; kind: "physical" | "logical" | null;
  sourcePort: string | null; targetPort: string | null; protocol: string | null;
  /** Gemeten verkeer op de poort van deze verbinding (Mb/s), alleen als een collector de poort meet. */
  inMbps: number | null; outMbps: number | null; speedMbps: number | null; measuredAt: string | null;
  /** Rij in de database, om te kunnen verwijderen. Afgeleide lijnen hebben er geen. */
  record: { table: "connection" | "dependency"; id: string } | null;
};
export type TopologyModel = { nodes: TopoNode[]; edges: TopoEdge[]; byId: Map<string, TopoNode>; environment: "production" | "demo" };

const NO_ALERTS: AlertSummary = { open: 0, critical: 0, warning: 0 };
const ip = (value: unknown) => (typeof value === "string" && value ? value.replace(/\/32$/, "") : null);
const norm = (value: string | null | undefined) => value?.trim().toLowerCase() ?? "";

/** Verbindingstype → relatiecategorie. De richting en de soort van het doel verfijnen dat. */
export function relationOfConnection(connectionType: string, targetKind: NodeKind | undefined): Relation {
  if (connectionType === "api") return targetKind === "database" ? "database" : targetKind === "cloud" ? "cloud" : "api";
  if (connectionType === "storage") return "data_flow";
  if (connectionType === "virtual") return "hierarchy";
  if (targetKind === "cloud") return "cloud";
  if (targetKind === "database" && connectionType === "other") return "database";
  return "network";
}
export function relationOfDependency(targetKind: NodeKind | undefined): Relation {
  return targetKind === "database" ? "database" : targetKind === "cloud" ? "cloud" : "dependency";
}

/** Gemeten poort bij een interfacenaam (naam of alias, hoofdletterongevoelig). */
function findPort(ports: Map<string, PortRow[]>, componentId: string, iface: string | null): PortRow | null {
  const wanted = norm(iface);
  if (!wanted) return null;
  return ports.get(componentId)?.find((p) => norm(p.name) === wanted || norm(p.alias) === wanted) ?? null;
}

export function buildModel(input: TopologyInput, environment: "production" | "demo"): TopologyModel {
  const locations = new Map(input.locations.map((l) => [l.id, l]));
  const networks = new Map(input.networks.map((n) => [n.id, n]));
  const alerts = new Map<string, AlertSummary>();
  for (const a of input.alerts) {
    const current = alerts.get(a.component_id) ?? { ...NO_ALERTS };
    current.open += 1;
    if (a.severity === "critical") current.critical += 1; else current.warning += 1;
    alerts.set(a.component_id, current);
  }
  const demo = environment === "demo";
  const nodes: TopoNode[] = input.devices.map((d) => {
    const network = d.network_id ? networks.get(d.network_id) : undefined;
    const health = toHealth(d.health);
    return {
      id: d.id, kind: kindOfType(d.type), name: d.name, type: d.type, componentId: d.id, device: true,
      health, lifecycle: d.status, criticality: d.criticality,
      ip: ip(d.ip_address), hostname: d.hostname, os: d.os_or_version,
      location: (d.location_id ? locations.get(d.location_id)?.name : null) ?? d.location, locationId: d.location_id,
      networkId: d.network_id, network: network?.name ?? null, vlan: network?.vlan_id != null ? String(network.vlan_id) : null,
      owner: d.owner_name, department: d.department, vendor: d.vendor, model: d.model,
      monitoringSource: d.monitoring_source, lastSeen: d.heartbeat_at ?? d.last_seen_at, version: d.os_or_version,
      source: demo ? "demo" : health === "unmeasured" || health === "retired" ? "manual" : "measured",
      alerts: alerts.get(d.id) ?? NO_ALERTS, saved: d.pos_x != null && d.pos_y != null ? { x: d.pos_x, y: d.pos_y } : null,
    };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));

  // Afgeleide knooppunten: workloads en agents bij hun apparaat. Alleen als het apparaat bestaat.
  for (const w of input.workloads) {
    const host = byId.get(w.component_id);
    if (!host) continue;
    const node: TopoNode = {
      ...host, id: `workload:${w.id}`, kind: KIND_BY_WORKLOAD[w.kind] ?? "service", name: w.name, type: w.kind, componentId: host.id, device: false,
      health: "unmeasured", lifecycle: w.status, version: w.version, ip: null, hostname: null, alerts: NO_ALERTS, saved: null,
      source: w.source === "demo" ? "demo" : w.source === "integration" ? "measured" : "manual", lastSeen: w.last_verified_at,
    };
    nodes.push(node); byId.set(node.id, node);
  }
  const collectorHosts = new Set(input.collectors.map((c) => c.component_id));
  const agentHosts = new Map(input.agents.map((a) => [a.component_id, a]));
  for (const hostId of new Set([...agentHosts.keys(), ...collectorHosts])) {
    const host = byId.get(hostId);
    if (!host) continue;
    const agent = agentHosts.get(hostId);
    const collector = input.collectors.find((c) => c.component_id === hostId);
    const node: TopoNode = {
      ...host, id: `agent:${hostId}`, kind: "agent", name: collector ? `${host.name} · collector` : `${host.name} · agent`, type: collector ? "collector" : "agent",
      componentId: hostId, device: false, version: agent?.agent_version ?? null, ip: null, hostname: null, alerts: NO_ALERTS, saved: null,
      lastSeen: collector?.last_contact_at ?? agent?.last_used_at ?? null, source: "measured", health: host.health,
    };
    nodes.push(node); byId.set(node.id, node);
  }

  const observed = new Map<string, NeighbourRow>();
  for (const n of input.neighbours) if (n.connection_id) observed.set(n.connection_id, n);
  const ports = new Map<string, PortRow[]>();
  for (const p of input.ports) ports.set(p.component_id, [...(ports.get(p.component_id) ?? []), p]);

  const edges: TopoEdge[] = [];
  const seen = new Set<string>();
  for (const c of input.connections) {
    if (!byId.has(c.source_component_id) || !byId.has(c.target_component_id) || c.source_component_id === c.target_component_id) continue;
    const neighbour = observed.get(c.id);
    // Verkeer: de gemeten poort aan de bronkant, anders aan de doelkant (dan zijn in en uit omgedraaid).
    const sourcePort = findPort(ports, c.source_component_id, c.source_interface);
    const targetPort = sourcePort ? null : findPort(ports, c.target_component_id, c.target_interface);
    const port = sourcePort ?? targetPort;
    const status: EdgeStatus = c.status === "active" || c.status === "degraded" || c.status === "offline" ? c.status : "none";
    edges.push({
      id: `${c.kind === "physical" ? "physical" : "logical"}:${c.id}`, source: c.source_component_id, target: c.target_component_id,
      relation: relationOfConnection(c.connection_type, byId.get(c.target_component_id)?.kind), status,
      origin: neighbour ? "observed" : "manual", label: c.label, connectionType: c.connection_type, vlan: c.vlan,
      kind: c.kind === "physical" ? "physical" : "logical", sourcePort: c.source_interface, targetPort: c.target_interface, protocol: neighbour?.protocol ?? null,
      inMbps: port ? (sourcePort ? port.in_mbps : port.out_mbps) : null, outMbps: port ? (sourcePort ? port.out_mbps : port.in_mbps) : null,
      speedMbps: port?.speed_mbps ?? null, measuredAt: port?.measured_at ?? null, record: { table: "connection", id: c.id },
    });
    seen.add(`${c.source_component_id}>${c.target_component_id}`);
  }
  for (const d of input.dependencies) {
    if (!byId.has(d.component_id) || !byId.has(d.depends_on_id) || d.component_id === d.depends_on_id) continue;
    edges.push({
      id: `dependency:${d.id}`, source: d.component_id, target: d.depends_on_id, relation: relationOfDependency(byId.get(d.depends_on_id)?.kind),
      status: "none", origin: "manual", label: null, connectionType: null, vlan: null, kind: null, sourcePort: null, targetPort: null, protocol: null,
      inMbps: null, outMbps: null, speedMbps: null, measuredAt: null, record: { table: "dependency", id: d.id },
    });
  }
  // Workloads en agents draaien op hun apparaat: een afgeleide hiërarchielijn van host naar knooppunt.
  for (const node of nodes) {
    if (node.device || !node.componentId) continue;
    edges.push(derivedEdge(`runs:${node.id}`, node.componentId, node.id, "hierarchy"));
  }
  return { nodes, edges, byId, environment };
}

export function derivedEdge(id: string, source: string, target: string, relation: Relation): TopoEdge {
  return { id, source, target, relation, status: "none", origin: "derived", label: null, connectionType: null, vlan: null, kind: null,
    sourcePort: null, targetPort: null, protocol: null, inMbps: null, outMbps: null, speedMbps: null, measuredAt: null, record: null };
}

/** Verkeer op een lijn in Mb/s (in + uit), of null als het niet gemeten wordt. */
export const edgeTraffic = (e: TopoEdge) => (e.inMbps == null && e.outMbps == null ? null : (e.inMbps ?? 0) + (e.outMbps ?? 0));
/** Bezetting 0-1 bij een bekende poortsnelheid. */
export const edgeUtilization = (e: TopoEdge) => { const traffic = edgeTraffic(e); return traffic == null || !e.speedMbps ? null : Math.min(1, traffic / e.speedMbps); };

/** Lijndikte: 1,5 px zonder meting, oplopend (logaritmisch) tot 6 px bij veel verkeer. */
export function edgeWidth(e: TopoEdge): number {
  const traffic = edgeTraffic(e);
  if (traffic == null || traffic <= 0) return e.kind === "physical" ? 2 : 1.5;
  return Math.min(6, 2 + Math.log10(1 + traffic) * 1.3);
}

// ---------------------------------------------------------------------------------------------------------------
// Afhankelijkheden en impact

type DepEdge = { source: string; target: string };
/** Alle knooppunten stroomopwaarts (waar `id` van afhangt) en stroomafwaarts (wat van `id` afhangt), met diepte. */
export function dependencyLayers(edges: DepEdge[], id: string): { upstream: Map<string, number>; downstream: Map<string, number> } {
  const out = new Map<string, string[]>(), into = new Map<string, string[]>();
  for (const e of edges) {
    out.set(e.source, [...(out.get(e.source) ?? []), e.target]);
    into.set(e.target, [...(into.get(e.target) ?? []), e.source]);
  }
  const walk = (next: Map<string, string[]>) => {
    const depth = new Map<string, number>();
    let frontier = [id], level = 0;
    while (frontier.length) {
      level += 1;
      const following: string[] = [];
      for (const current of frontier) for (const n of next.get(current) ?? []) {
        if (n === id || depth.has(n)) continue;
        depth.set(n, level); following.push(n);
      }
      frontier = following;
    }
    return depth;
  };
  return { upstream: walk(out), downstream: walk(into) };
}

/** Afhankelijkheidslijnen (geen netwerk of hiërarchie): wie gebruikt wie. */
export const isDependencyEdge = (e: TopoEdge) => e.relation === "dependency" || e.relation === "database" || e.relation === "cloud" || e.relation === "api" || e.relation === "data_flow";

/** Heeft dit knooppunt een probleem? Alleen gemeten feiten: offline, onbekend, open alerts of een verbroken lijn. */
export function problemOf(node: TopoNode, edges: TopoEdge[]): Msg[] {
  const reasons: Msg[] = [];
  if (node.health === "offline") reasons.push(m("Offline gemeten"));
  if (node.health === "unknown") reasons.push(m("Status onbekend: metingen blijven uit"));
  if (node.alerts.critical) reasons.push(m("Open kritieke alert"));
  else if (node.alerts.warning) reasons.push(m("Open waarschuwing"));
  if (edges.some((e) => (e.source === node.id || e.target === node.id) && (e.status === "offline" || e.status === "degraded"))) reasons.push(m("Verstoorde of verbroken verbinding"));
  return reasons;
}

export type Impact = {
  /** Knooppunten met een eigen, gemeten probleem. */
  problems: Map<string, Msg[]>;
  /** Stroomafwaarts geraakt én zelf een probleem: bevestigde impact. */
  confirmed: Set<string>;
  /** Stroomafwaarts afhankelijk, maar zonder eigen probleem: mogelijke impact. */
  possible: Set<string>;
  /** Waar de probleemknooppunten zelf van afhangen (direct): betrokken afhankelijkheden, geen oorzaak. */
  involved: Set<string>;
};
export function impactMap(model: TopologyModel): Impact {
  const deps = model.edges.filter(isDependencyEdge);
  const problems = new Map<string, Msg[]>();
  for (const n of model.nodes) if (n.device) { const reasons = problemOf(n, model.edges); if (reasons.length) problems.set(n.id, reasons); }
  const confirmed = new Set<string>(), possible = new Set<string>(), involved = new Set<string>();
  for (const id of problems.keys()) {
    const { upstream, downstream } = dependencyLayers(deps, id);
    for (const [n] of downstream) (problems.has(n) ? confirmed : possible).add(n);
    for (const [n, depth] of upstream) if (depth === 1 && !problems.has(n)) involved.add(n);
  }
  for (const n of confirmed) possible.delete(n);
  for (const n of possible) involved.delete(n);
  return { problems, confirmed, possible, involved };
}

// ---------------------------------------------------------------------------------------------------------------
// Weergaven

export const VIEWS = {
  overzicht: { label: m("Overzicht"), map: true },
  netwerk: { label: m("Netwerk"), map: true },
  infrastructuur: { label: m("Infrastructuur"), map: true },
  applicaties: { label: m("Applicaties"), map: true },
  afhankelijkheden: { label: m("Afhankelijkheden"), map: true },
  verkeer: { label: m("Verkeer"), map: false },
  problemen: { label: m("Problemen en impact"), map: true },
  cloud: { label: m("Cloud en containers"), map: true },
  metingen: { label: m("Metingen"), map: false },
} as const satisfies Record<string, { label: Msg; map: boolean }>;
export type ViewKey = keyof typeof VIEWS;
export const parseView = (value: string | null | undefined): ViewKey => (value && Object.hasOwn(VIEWS, value) ? value as ViewKey : "overzicht");

const NETWORK_KINDS = new Set<NodeKind>(["router", "switch", "firewall", "network_device", "access_point"]);
const INFRA_KINDS = new Set<NodeKind>(["physical_server", "virtual_machine", "storage", "container", "cloud", "router", "switch", "firewall", "network_device", "access_point", "workstation", "other", "agent", "load_balancer", "kubernetes"]);
const APP_KINDS = new Set<NodeKind>(["application", "service", "database", "cloud", "container", "api_gateway", "load_balancer"]);
const CLOUD_KINDS = new Set<NodeKind>(["cloud", "container", "virtual_machine", "kubernetes", "api_gateway", "load_balancer", "database", "storage"]);

export type ViewGraph = { nodes: TopoNode[]; edges: TopoEdge[] };

function closeOver(model: TopologyModel, keep: Set<string>, edges: TopoEdge[]): ViewGraph {
  return { nodes: model.nodes.filter((n) => keep.has(n.id)), edges: edges.filter((e) => keep.has(e.source) && keep.has(e.target)) };
}

/** Knooppunten en lijnen van een weergave, vóór filters. Afgeleide knooppunten (locaties) worden hier gemaakt. */
export function viewGraph(model: TopologyModel, view: ViewKey, t: T): ViewGraph {
  const devices = model.nodes.filter((n) => n.device);
  const deviceEdges = model.edges.filter((e) => model.byId.get(e.source)?.device && model.byId.get(e.target)?.device);
  if (view === "overzicht" || view === "verkeer" || view === "metingen") return { nodes: devices, edges: deviceEdges };
  if (view === "netwerk") {
    const edges = deviceEdges.filter((e) => e.relation === "network" || e.relation === "data_flow");
    const keep = new Set(devices.filter((n) => NETWORK_KINDS.has(n.kind)).map((n) => n.id));
    for (const e of edges) { keep.add(e.source); keep.add(e.target); }
    return closeOver(model, keep, edges);
  }
  if (view === "afhankelijkheden") {
    const edges = deviceEdges.filter(isDependencyEdge);
    const keep = new Set(edges.flatMap((e) => [e.source, e.target]));
    return closeOver(model, keep, edges);
  }
  if (view === "problemen") {
    const impact = impactMap(model);
    const keep = new Set([...impact.problems.keys(), ...impact.confirmed, ...impact.possible, ...impact.involved]);
    const edges = deviceEdges.filter((e) => isDependencyEdge(e) || e.status === "offline" || e.status === "degraded");
    return closeOver(model, keep, edges);
  }
  if (view === "applicaties") {
    const keep = new Set(model.nodes.filter((n) => APP_KINDS.has(n.kind)).map((n) => n.id));
    // Workloads hangen aan hun host; neem de host mee zodat zichtbaar is waar iets draait.
    const edges = model.edges.filter((e) => isDependencyEdge(e) || (e.relation === "hierarchy" && !model.byId.get(e.target)?.device && model.byId.get(e.target)?.kind !== "agent"));
    for (const e of edges) if (keep.has(e.source) || keep.has(e.target)) { keep.add(e.source); keep.add(e.target); }
    for (const id of [...keep]) if (model.byId.get(id)?.kind === "agent") keep.delete(id);
    return closeOver(model, keep, edges);
  }
  // Infrastructuur en cloud: een hiërarchie met locaties bovenaan. Virtuele verbindingen maken host → gast.
  const kinds = view === "cloud" ? CLOUD_KINDS : INFRA_KINDS;
  const members = model.nodes.filter((n) => kinds.has(n.kind));
  const keep = new Set(members.map((n) => n.id));
  const edges: TopoEdge[] = [];
  const hosted = new Set<string>();
  for (const e of model.edges) {
    if (e.relation !== "hierarchy") continue;
    const a = model.byId.get(e.source), b = model.byId.get(e.target);
    if (!a || !b) continue;
    // Bij een virtuele verbinding is de gast de virtuele machine of container; anders volgt de lijn de opgeslagen richting.
    const guestFirst = a.device && b.device && (a.kind === "virtual_machine" || a.kind === "container") && b.kind !== "virtual_machine" && b.kind !== "container";
    const [host, guest] = guestFirst ? [b, a] : [a, b];
    if (view === "cloud" && !keep.has(guest.id)) continue;
    if (view === "infrastructuur" && guest.kind !== "agent" && !guest.device && !kinds.has(guest.kind)) continue;
    keep.add(host.id); keep.add(guest.id); hosted.add(guest.id);
    edges.push({ ...derivedEdge(`host:${e.id}`, host.id, guest.id, "hierarchy"), record: e.record, origin: e.origin, status: e.status });
  }
  const locationNodes = new Map<string, TopoNode>();
  for (const id of keep) {
    const n = model.byId.get(id);
    if (!n || hosted.has(id)) continue;
    const isCloud = n.kind === "cloud";
    const key = isCloud ? "cloud" : n.locationId ?? (n.location?.trim() ? `naam:${n.location.trim()}` : "geen");
    if (!locationNodes.has(key)) {
      const name = isCloud ? t("Cloud") : key === "geen" ? t("Geen locatie") : n.location ?? t("Geen locatie");
      locationNodes.set(key, { ...n, id: `loc:${key}`, kind: "location", name, type: "location", componentId: null, device: false, health: "unmeasured",
        ip: null, hostname: null, os: null, alerts: NO_ALERTS, saved: null, source: "derived", lifecycle: "active", lastSeen: null, version: null });
    }
    edges.push(derivedEdge(`at:${id}`, `loc:${key}`, id, "hierarchy"));
  }
  return { nodes: [...[...locationNodes.values()], ...model.nodes.filter((n) => keep.has(n.id))], edges };
}

// ---------------------------------------------------------------------------------------------------------------
// Filters

export type LatestMetrics = Map<string, Record<string, { value: number; at: string; source: string }>>;
export type Filters = {
  q: string; kinds: Set<NodeKind>; status: Health | "all"; location: string; network: string; relations: Set<Relation>;
  alertsOnly: boolean; application: string; minCpu: number | null; minMemory: number | null; minLatency: number | null;
  /** Alleen deze knooppunten (bijvoorbeeld de buren van een knooppunt uit het contextmenu). */
  only: Set<string> | null;
};
export const emptyFilters = (): Filters => ({ q: "", kinds: new Set(), status: "all", location: "", network: "", relations: new Set(), alertsOnly: false, application: "", minCpu: null, minMemory: null, minLatency: null, only: null });

/** Zoektekst van een knooppunt: naam, hostname, IP, locatie, netwerk, OS, eigenaar en type. */
export const searchText = (n: TopoNode, typeLabel: string) => [n.name, n.hostname, n.ip, n.location, n.network, n.vlan && `vlan ${n.vlan}`, n.os, n.owner, n.vendor, n.model, typeLabel].filter(Boolean).join(" ").toLowerCase();

/**
 * Past filters toe. `kinds` en `relations` zijn verborgen soorten. Afgeleide knooppunten (locaties) blijven staan zolang er
 * iets onder hangt. Drempels gelden alleen voor apparaten met een meting; zonder meting valt een apparaat erbuiten.
 */
export function applyFilters(graph: ViewGraph, filters: Filters, model: TopologyModel, metrics: LatestMetrics, typeLabel: (n: TopoNode) => string): ViewGraph {
  const q = filters.q.trim().toLowerCase();
  let appScope: Set<string> | null = null;
  if (filters.application && model.byId.has(filters.application)) {
    const deps = model.edges.filter(isDependencyEdge);
    const { upstream, downstream } = dependencyLayers(deps, filters.application);
    appScope = new Set([filters.application, ...upstream.keys(), ...downstream.keys()]);
    for (const e of model.edges) if (e.relation === "hierarchy" && (appScope.has(e.source) || appScope.has(e.target))) { appScope.add(e.source); appScope.add(e.target); }
  }
  const metric = (id: string | null, key: string) => (id ? metrics.get(id)?.[key]?.value ?? null : null);
  const passes = (n: TopoNode) => {
    if (n.kind === "location") return true;
    if (filters.only && !filters.only.has(n.id)) return false;
    if (filters.kinds.has(n.kind)) return false;
    if (filters.status !== "all" && n.health !== filters.status) return false;
    if (filters.location && n.locationId !== filters.location && n.location !== filters.location) return false;
    if (filters.network && n.networkId !== filters.network) return false;
    if (filters.alertsOnly && !n.alerts.open) return false;
    if (appScope && !appScope.has(n.id)) return false;
    const thresholds: [number | null, string][] = [[filters.minCpu, "cpu_percent"], [filters.minMemory, "memory_percent"], [filters.minLatency, "latency_ms"]];
    for (const [min, key] of thresholds) { if (min == null) continue; const value = metric(n.componentId, key); if (value == null || value < min) return false; }
    if (q && !searchText(n, typeLabel(n)).includes(q)) return false;
    return true;
  };
  const nodes = graph.nodes.filter(passes);
  let ids = new Set(nodes.map((n) => n.id));
  const edges = graph.edges.filter((e) => !filters.relations.has(e.relation) && ids.has(e.source) && ids.has(e.target));
  // Een locatie zonder zichtbaar kind valt weg.
  const parents = new Set(edges.map((e) => e.source));
  const kept = nodes.filter((n) => n.kind !== "location" || parents.has(n.id));
  ids = new Set(kept.map((n) => n.id));
  return { nodes: kept, edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)) };
}

/** Direct verbonden knooppunten (alle relaties), voor "alleen buren tonen". */
export function neighbours(edges: TopoEdge[], id: string): Set<string> {
  const out = new Set([id]);
  for (const e of edges) { if (e.source === id) out.add(e.target); if (e.target === id) out.add(e.source); }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Groeperen en inklappen (grote topologieën)

export const CLUSTER_PREFIX = "groep:";
export type ClusterInfo = { key: string; members: string[]; worst: Health; alerts: number };

const HEALTH_ORDER: Health[] = ["offline", "unknown", "maintenance", "online", "unmeasured", "retired"];
export const worstHealth = (list: Health[]): Health => HEALTH_ORDER.find((h) => list.includes(h)) ?? "unmeasured";

/**
 * Vervangt de leden van ingeklapte groepen door één groepsknooppunt. Lijnen gaan naar dat knooppunt; dubbele lijnen
 * tussen dezelfde twee punten worden samengevoegd (het aantal staat in `label`). Lijnen binnen één groep vallen weg.
 */
export function collapseGroups(graph: ViewGraph, groupOf: (n: TopoNode) => string, collapsed: Set<string>, t: T): ViewGraph & { clusters: Map<string, ClusterInfo> } {
  if (!collapsed.size) return { ...graph, clusters: new Map() };
  const target = new Map<string, string>();
  const clusters = new Map<string, ClusterInfo & { healths: Health[] }>();
  for (const n of graph.nodes) {
    if (n.kind === "location") continue;
    const key = groupOf(n);
    if (!collapsed.has(key)) continue;
    const id = `${CLUSTER_PREFIX}${key}`;
    target.set(n.id, id);
    const c = clusters.get(key) ?? { key, members: [], worst: "unmeasured" as Health, alerts: 0, healths: [] };
    c.members.push(n.id); c.healths.push(n.health); c.alerts += n.alerts.open;
    clusters.set(key, c);
  }
  const nodes = graph.nodes.filter((n) => !target.has(n.id));
  for (const c of clusters.values()) {
    c.worst = worstHealth(c.healths);
    const first = graph.nodes.find((n) => n.id === c.members[0])!;
    nodes.push({ ...first, id: `${CLUSTER_PREFIX}${c.key}`, kind: "cluster", name: c.key, type: "cluster", componentId: null, device: false, health: c.worst,
      ip: null, hostname: null, os: null, alerts: { open: c.alerts, critical: 0, warning: 0 }, saved: null, source: "derived",
      version: t.plural(c.members.length, "{n} knooppunt", "{n} knooppunten") });
  }
  const merged = new Map<string, TopoEdge & { count: number }>();
  for (const e of graph.edges) {
    const source = target.get(e.source) ?? e.source, dest = target.get(e.target) ?? e.target;
    if (source === dest) continue;
    if (source === e.source && dest === e.target) { merged.set(e.id, { ...e, count: 1 }); continue; }
    const key = `${source}>${dest}>${e.relation}`;
    const existing = merged.get(key);
    if (existing) {
      existing.count += 1;
      existing.status = rankStatus(existing.status) >= rankStatus(e.status) ? existing.status : e.status;
      if (e.inMbps != null || e.outMbps != null) { existing.inMbps = (existing.inMbps ?? 0) + (e.inMbps ?? 0); existing.outMbps = (existing.outMbps ?? 0) + (e.outMbps ?? 0); }
    } else merged.set(key, { ...e, id: `samen:${key}`, source, target: dest, record: null, origin: "derived", count: 1 });
  }
  const edges = [...merged.values()].map(({ count, ...e }) => count > 1 ? { ...e, label: t("{n} verbindingen", { n: count }) } : e);
  return { nodes, edges, clusters };
}
const rankStatus = (s: EdgeStatus) => (s === "offline" ? 3 : s === "degraded" ? 2 : s === "active" ? 1 : 0);

// ---------------------------------------------------------------------------------------------------------------
// Kerncijfers

export type Summary = { total: number; online: number; offline: number; degraded: number; unknown: number; unmeasured: number; maintenance: number; connections: number; activeConnections: number; brokenConnections: number; openAlerts: number };
/** "Verstoord": online gemeten, maar met een open alert. Status zelf komt alleen uit device_overview (ADR 0017). */
export function summarize(model: TopologyModel): Summary {
  const devices = model.nodes.filter((n) => n.device);
  const connections = model.edges.filter((e) => e.record?.table === "connection");
  return {
    total: devices.length,
    online: devices.filter((n) => n.health === "online").length,
    offline: devices.filter((n) => n.health === "offline").length,
    degraded: devices.filter((n) => n.health === "online" && n.alerts.open > 0).length,
    unknown: devices.filter((n) => n.health === "unknown").length,
    unmeasured: devices.filter((n) => n.health === "unmeasured").length,
    maintenance: devices.filter((n) => n.health === "maintenance").length,
    connections: connections.length,
    activeConnections: connections.filter((e) => e.status === "active").length,
    brokenConnections: connections.filter((e) => e.status === "offline" || e.status === "degraded").length,
    openAlerts: devices.reduce((sum, n) => sum + n.alerts.open, 0),
  };
}
