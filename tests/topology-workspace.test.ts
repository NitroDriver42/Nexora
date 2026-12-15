import { describe, expect, it } from "vitest";
import { translator } from "@/lib/i18n";
import {
  applyFilters, buildModel, collapseGroups, dependencyLayers, edgeWidth, emptyFilters, impactMap, kindOfType, relationOfConnection,
  summarize, viewGraph, type DeviceRow, type TopologyInput,
} from "@/lib/topology-model";
import { circularLayout, clusteredLayout, computeLayout, forceLayout, gridLayout, hierarchicalLayout, parseLayout, type LayoutEdge, type LayoutNode } from "@/lib/topology-layout";
import { API_QUERY, apiUrl, bucketFor, change, chartSeries, formatRate, heatStep, isFresh, previousRange, resolveRange } from "@/lib/topology-metrics";
import { parseWorkspace, workspaceSearch } from "@/lib/topology-url";
import { allPages } from "@/lib/paged";

const nl = translator("nl");
const en = translator("en");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function device(n: number, extra: Partial<DeviceRow> = {}): DeviceRow {
  return {
    id: id(n), name: `Apparaat ${n}`, type: "server", criticality: "medium", status: "active", health: "online",
    ip_address: `10.0.0.${n}/32`, hostname: `host-${n}`, location: null, location_id: null, network_id: null,
    os_or_version: null, owner_name: null, department: null, vendor: null, model: null, monitoring_source: "agent",
    last_seen_at: null, heartbeat_at: null, pos_x: null, pos_y: null, ...extra,
  };
}
const empty = (): TopologyInput => ({ devices: [], dependencies: [], connections: [], neighbours: [], ports: [], alerts: [], workloads: [], locations: [], networks: [], agents: [], collectors: [] });
const connection = (n: number, source: number, target: number, extra: Partial<TopologyInput["connections"][number]> = {}) => ({
  id: id(1000 + n), source_component_id: id(source), target_component_id: id(target), kind: "physical", connection_type: "ethernet",
  source_interface: null, target_interface: null, label: null, vlan: null, subnet: null, status: "active", updated_at: "2026-12-01T00:00:00Z", ...extra,
});
const dependency = (n: number, from: number, on: number) => ({ id: id(2000 + n), component_id: id(from), depends_on_id: id(on) });
const alert = (n: number, on: number, severity = "warning") => ({ id: id(3000 + n), component_id: id(on), severity, title: "x", opened_at: "2026-12-01T00:00:00Z", status: "open", rule_type: "threshold" });

describe("topologiemodel", () => {
  it("zet apparaten om naar knooppunten met soort, locatie, IP en alerts", () => {
    const input = { ...empty(), devices: [device(1, { location_id: id(90) }), device(2, { type: "switch", health: null })], locations: [{ id: id(90), name: "Utrecht", city: null }], alerts: [alert(1, 1, "critical"), alert(2, 1)] };
    const model = buildModel(input, "production");
    const a = model.byId.get(id(1))!, b = model.byId.get(id(2))!;
    expect(a.kind).toBe("physical_server");
    expect(b.kind).toBe("switch");
    expect(a.location).toBe("Utrecht");
    expect(a.ip).toBe("10.0.0.1");
    expect(a.alerts).toEqual({ open: 2, critical: 1, warning: 1 });
    expect(a.source).toBe("measured");
    // Zonder gemeten status: handmatig vastgelegd, nooit als live gemeten.
    expect(b.health).toBe("unmeasured");
    expect(b.source).toBe("manual");
    expect(kindOfType("onbekend")).toBe("other");
  });

  it("markeert in de demo-omgeving alles als demodata", () => {
    const model = buildModel({ ...empty(), devices: [device(1)] }, "demo");
    expect(model.nodes[0].source).toBe("demo");
  });

  it("onderscheidt waargenomen en handmatige verbindingen en koppelt poortverkeer", () => {
    const input = {
      ...empty(), devices: [device(1, { type: "switch" }), device(2), device(3)],
      connections: [connection(1, 1, 2, { source_interface: "Gi1/0/1" }), connection(2, 3, 1, { target_interface: "gi1/0/2" }), connection(3, 1, 1), connection(4, 1, 99)],
      neighbours: [{ connection_id: id(1001), protocol: "lldp", last_seen_at: "2026-12-01T00:00:00Z" }],
      ports: [
        { component_id: id(1), name: "Gi1/0/1", alias: null, in_mbps: 10, out_mbps: 30, speed_mbps: 1000, status: "up", measured_at: "2026-12-01T00:00:00Z" },
        { component_id: id(1), name: "x", alias: "GI1/0/2", in_mbps: 5, out_mbps: 7, speed_mbps: null, status: "up", measured_at: "2026-12-01T00:00:00Z" },
      ],
    };
    const model = buildModel(input, "production");
    // Een lus naar zichzelf en een verbinding naar een onbekend apparaat vallen weg.
    expect(model.edges).toHaveLength(2);
    const [observed, manual] = model.edges;
    expect(observed.origin).toBe("observed");
    expect(observed.protocol).toBe("lldp");
    expect([observed.inMbps, observed.outMbps, observed.speedMbps]).toEqual([10, 30, 1000]);
    expect(manual.origin).toBe("manual");
    // Gemeten aan de doelkant: in en uit omgedraaid, gevonden via de alias.
    expect([manual.inMbps, manual.outMbps]).toEqual([7, 5]);
    expect(edgeWidth(observed)).toBeGreaterThan(edgeWidth({ ...observed, inMbps: null, outMbps: null }));
    expect(edgeWidth({ ...observed, inMbps: 1e9, outMbps: 0 })).toBe(6);
  });

  it("leidt relatiesoorten af uit het verbindingstype en het doel", () => {
    expect(relationOfConnection("api", "database")).toBe("database");
    expect(relationOfConnection("api", "application")).toBe("api");
    expect(relationOfConnection("storage", "storage")).toBe("data_flow");
    expect(relationOfConnection("virtual", "virtual_machine")).toBe("hierarchy");
    expect(relationOfConnection("ethernet", "cloud")).toBe("cloud");
    expect(relationOfConnection("ethernet", "switch")).toBe("network");
  });

  it("maakt workloads en agents als afgeleide knooppunten met een hiërarchielijn naar hun host", () => {
    const input = {
      ...empty(), devices: [device(1)],
      workloads: [{ id: id(50), component_id: id(1), kind: "database", name: "PostgreSQL", version: "16", status: "running", source: "manual", last_verified_at: null },
        { id: id(51), component_id: id(99), kind: "service", name: "Wees", version: null, status: "running", source: "manual", last_verified_at: null }],
      agents: [{ component_id: id(1), agent_version: "1.2", last_used_at: null, monitoring_state: null }],
    };
    const model = buildModel(input, "production");
    expect(model.nodes.map((n) => n.id).sort()).toEqual([`agent:${id(1)}`, id(1), `workload:${id(50)}`].sort());
    const workload = model.byId.get(`workload:${id(50)}`)!;
    expect(workload.device).toBe(false);
    expect(workload.kind).toBe("database");
    expect(workload.health).toBe("unmeasured");
    expect(model.edges.filter((e) => e.relation === "hierarchy").map((e) => e.source)).toEqual([id(1), id(1)]);
    expect(model.edges.every((e) => e.origin === "derived" || e.record)).toBe(true);
  });

  it("geeft lagen stroomop- en stroomafwaarts met diepte, ook bij een lus", () => {
    const edges = [{ source: "a", target: "b" }, { source: "b", target: "c" }, { source: "c", target: "a" }, { source: "d", target: "b" }];
    const { upstream, downstream } = dependencyLayers(edges, "b");
    expect(Object.fromEntries(upstream)).toEqual({ c: 1, a: 2 });
    expect(Object.fromEntries(downstream)).toEqual({ a: 1, d: 1, c: 2 });
  });

  it("scheidt bevestigde van mogelijke impact en wijst geen oorzaak aan", () => {
    // 2 hangt af van 1, 3 hangt af van 2, 4 hangt af van 1. 1 is offline, 3 heeft een open alert.
    const input = { ...empty(), devices: [device(1, { health: "offline" }), device(2), device(3), device(4), device(5)], dependencies: [dependency(1, 2, 1), dependency(2, 3, 2), dependency(3, 4, 1), dependency(4, 1, 5)], alerts: [alert(1, 3)] };
    const impact = impactMap(buildModel(input, "production"));
    expect([...impact.problems.keys()].sort()).toEqual([id(1), id(3)]);
    expect([...impact.confirmed]).toEqual([id(3)]);
    expect([...impact.possible].sort()).toEqual([id(2), id(4)]);
    // 5 is waar het probleem zelf van afhangt: betrokken, niet "de oorzaak".
    expect([...impact.involved]).toEqual([id(5)]);
  });

  it("telt kerncijfers alleen over echte apparaten; verstoord is online met een open alert", () => {
    const input = {
      ...empty(), devices: [device(1), device(2, { health: "offline" }), device(3, { health: "maintenance" })],
      alerts: [alert(1, 1)], connections: [connection(1, 1, 2), connection(2, 2, 3, { status: "offline" })],
      workloads: [{ id: id(50), component_id: id(1), kind: "service", name: "w", version: null, status: "running", source: "manual", last_verified_at: null }],
    };
    expect(summarize(buildModel(input, "production"))).toEqual({
      total: 3, online: 1, offline: 1, degraded: 1, unknown: 0, unmeasured: 0, maintenance: 1, connections: 2, activeConnections: 1, brokenConnections: 1, openAlerts: 1,
    });
  });

  it("filtert op zoektekst, soort, status, drempels en verborgen lijnen", () => {
    const model = buildModel({ ...empty(), devices: [device(1), device(2, { type: "switch", health: "offline" }), device(3)], connections: [connection(1, 1, 2)], dependencies: [dependency(1, 3, 1)] }, "production");
    const graph = viewGraph(model, "overzicht", nl);
    const label = () => "";
    const run = (patch: Partial<ReturnType<typeof emptyFilters>>, metrics = new Map()) => applyFilters(graph, { ...emptyFilters(), ...patch }, model, metrics, label).nodes.map((n) => n.id).sort();
    expect(run({ q: "10.0.0.2" })).toEqual([id(2)]);
    expect(run({ q: "HOST-3" })).toEqual([id(3)]);
    expect(run({ kinds: new Set(["switch"]) })).toEqual([id(1), id(3)]);
    expect(run({ status: "offline" })).toEqual([id(2)]);
    // Drempel: alleen apparaten met een meting boven de waarde; zonder meting valt een apparaat weg.
    const metrics = new Map([[id(1), { cpu_percent: { value: 91, at: "2026-12-01T00:00:00Z", source: "agent" } }], [id(3), { cpu_percent: { value: 12, at: "2026-12-01T00:00:00Z", source: "agent" } }]]);
    expect(run({ minCpu: 80 }, metrics)).toEqual([id(1)]);
    const hidden = applyFilters(graph, { ...emptyFilters(), relations: new Set(["dependency"]) }, model, new Map(), label);
    expect(hidden.edges.map((e) => e.relation)).toEqual(["network"]);
    // Applicatiefilter: alleen de afhankelijkheidsketen van het gekozen knooppunt.
    expect(run({ application: id(3) })).toEqual([id(1), id(3)]);
  });

  it("bouwt de infrastructuurweergave met locaties bovenaan en laat lege locaties weg na filteren", () => {
    const model = buildModel({ ...empty(), devices: [device(1, { location: "Zwolle" }), device(2, { location: "Zwolle" }), device(3)] }, "production");
    const graph = viewGraph(model, "infrastructuur", nl);
    const locations = graph.nodes.filter((n) => n.kind === "location").map((n) => n.name).sort();
    expect(locations).toEqual(["Geen locatie", "Zwolle"]);
    const filtered = applyFilters(graph, { ...emptyFilters(), q: "host-3" }, model, new Map(), () => "");
    expect(filtered.nodes.filter((n) => n.kind === "location").map((n) => n.name)).toEqual(["Geen locatie"]);
  });

  it("klapt groepen in tot één knooppunt met de slechtste status en voegt lijnen samen", () => {
    const model = buildModel({ ...empty(), devices: [device(1), device(2, { health: "offline" }), device(3, { type: "switch" })], connections: [connection(1, 1, 3), connection(2, 2, 3, { status: "degraded" }), connection(3, 1, 2)] }, "production");
    const graph = viewGraph(model, "overzicht", nl);
    const result = collapseGroups(graph, (n) => n.kind, new Set(["physical_server"]), nl);
    const cluster = result.nodes.find((n) => n.id === "groep:physical_server")!;
    expect(cluster.health).toBe("offline");
    expect(result.nodes).toHaveLength(2);
    // Twee lijnen naar de switch worden één; de lijn binnen de groep valt weg.
    expect(result.edges).toHaveLength(1);
    expect(result.edges[0].label).toBe("2 verbindingen");
    expect(result.edges[0].status).toBe("degraded");
    expect(result.edges[0].record).toBeNull();
  });
});

describe("indelingen", () => {
  const nodes = (n: number): LayoutNode[] => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, sortKey: `n${String(i).padStart(5, "0")}`, group: `g${i % 7}` }));

  it("accepteert alleen bekende indelingen", () => {
    expect(parseLayout("kracht")).toBe("kracht");
    expect(parseLayout("constructor")).toBeNull();
  });

  it("legt een hiërarchie van boven naar beneden en van links naar rechts", () => {
    const list = nodes(4);
    const edges = [{ source: "n0", target: "n1" }, { source: "n1", target: "n2" }, { source: "n0", target: "n2" }];
    const tb = hierarchicalLayout(list, edges, "TB");
    for (const e of edges) expect(tb.get(e.source)!.y).toBeLessThan(tb.get(e.target)!.y);
    const lr = hierarchicalLayout(list, edges, "LR");
    for (const e of edges) expect(lr.get(e.source)!.x).toBeLessThan(lr.get(e.target)!.x);
    // Het losse knooppunt krijgt ook een plek.
    expect(tb.has("n3")).toBe(true);
  });

  it("blijft niet hangen op lussen", () => {
    const list = nodes(3);
    const positions = hierarchicalLayout(list, [{ source: "n0", target: "n1" }, { source: "n1", target: "n2" }, { source: "n2", target: "n0" }]);
    expect(positions.size).toBe(3);
  });

  it("geeft elk knooppunt een eigen, eindige positie en is deterministisch", () => {
    const list = nodes(60);
    const edges = list.slice(1).map((n, i) => ({ source: `n${Math.floor(i / 3)}`, target: n.id }));
    for (const layout of ["hierarchisch", "stroom", "kracht", "cirkel", "raster"] as const) {
      const positions = computeLayout(layout, list, edges);
      expect(positions.size, layout).toBe(60);
      expect([...positions.values()].every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)), layout).toBe(true);
      expect(new Set([...positions.values()].map((p) => `${p.x},${p.y}`)).size, layout).toBe(60);
      expect(computeLayout(layout, list, edges), layout).toEqual(positions);
    }
  });

  it("zet groepen in kolommen met een kop en de 'geen'-groep achteraan", () => {
    const list = [{ id: "a", sortKey: "a", group: "Zwolle" }, { id: "b", sortKey: "b", group: "Geen locatie" }, { id: "c", sortKey: "c", group: "Amersfoort" }];
    const { positions, headers } = clusteredLayout(list, new Set(["Geen locatie"]), "nl");
    expect(headers.map((h) => h.key)).toEqual(["Amersfoort", "Zwolle", "Geen locatie"]);
    expect(positions.get("c")!.x).toBeLessThan(positions.get("a")!.x);
  });

  it("rekent een grote topologie (1000 knooppunten, 2000 lijnen) binnen de tijd", () => {
    const list = nodes(1000);
    // Deterministische pseudo-willekeur: steeds dezelfde graaf.
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const edges: LayoutEdge[] = Array.from({ length: 2000 }, () => ({ source: `n${Math.floor(next() * 1000)}`, target: `n${Math.floor(next() * 1000)}` }));
    const timings: Record<string, number> = {};
    const time = (name: string, run: () => Map<string, unknown>) => {
      const start = performance.now();
      const result = run();
      timings[name] = Math.round(performance.now() - start);
      expect(result.size, name).toBe(1000);
    };
    time("hierarchisch", () => hierarchicalLayout(list, edges, "TB"));
    time("kracht", () => forceLayout(list, edges));
    time("cirkel", () => circularLayout(list));
    time("raster", () => gridLayout(list));
    time("groepen", () => clusteredLayout(list.map((n) => ({ ...n, group: n.group! })), new Set(), "nl").positions);
    // Ruime grenzen voor een trage CI-machine; de gemeten tijden staan in het auditverslag.
    console.info("indeling 1000/2000 (ms):", JSON.stringify(timings));
    expect(timings.hierarchisch).toBeLessThan(2000);
    expect(timings.kracht).toBeLessThan(4000);
  });

  it("bouwt, filtert en klapt een groot model snel", () => {
    const input = { ...empty(), devices: Array.from({ length: 2000 }, (_, i) => device(i + 1, { type: ["server", "switch", "database", "application"][i % 4], location: `L${i % 12}` })) };
    input.connections = Array.from({ length: 3000 }, (_, i) => connection(i, (i % 2000) + 1, ((i * 7) % 2000) + 1));
    input.dependencies = Array.from({ length: 1500 }, (_, i) => dependency(i, (i % 2000) + 1, ((i * 13 + 5) % 2000) + 1));
    const start = performance.now();
    const model = buildModel(input, "production");
    const graph = viewGraph(model, "overzicht", nl);
    const filtered = applyFilters(graph, { ...emptyFilters(), q: "host-1" }, model, new Map(), () => "");
    const collapsed = collapseGroups(graph, (n) => n.location ?? "", new Set(Array.from({ length: 12 }, (_, i) => `L${i}`)), nl);
    const impact = impactMap(model);
    const ms = Math.round(performance.now() - start);
    console.info("model 2000 apparaten / 4500 lijnen (ms):", ms);
    expect(filtered.nodes.length).toBeGreaterThan(0);
    expect(collapsed.nodes).toHaveLength(12);
    expect(impact.problems.size).toBe(0);
    expect(ms).toBeLessThan(3000);
  });
});

describe("meetperiodes en API-invoer", () => {
  const now = new Date("2026-12-15T12:00:00Z");

  it("kiest een tijdvak met hoogstens 150 punten", () => {
    expect(bucketFor(15 * 60_000)).toBe("1 minute");
    expect(bucketFor(24 * 3_600_000)).toBe("15 minutes");
    expect(bucketFor(30 * 86_400_000)).toBe("6 hours");
    expect(bucketFor(400 * 86_400_000)).toBe("1 day");
  });

  it("begrenst een eigen periode tot 30 dagen terug en niet in de toekomst", () => {
    const r = resolveRange("custom", "2026-01-01T00:00:00Z", "2027-01-01T00:00:00Z", now);
    expect(r.key).toBe("custom");
    expect(r.from).toBe("2026-11-15T12:00:00.000Z");
    expect(r.to).toBe(now.toISOString());
    // Te kort of onleesbaar: terug naar 24 uur.
    expect(resolveRange("custom", "2026-12-15T11:58:00Z", "2026-12-15T12:00:00Z", now).key).toBe("24h");
    expect(resolveRange("custom", "gisteren", "vandaag", now).key).toBe("24h");
    expect(resolveRange("toString", null, null, now).key).toBe("24h");
    const prev = previousRange(resolveRange("1h", null, null, now), now);
    expect([prev?.from, prev?.to]).toEqual(["2026-12-15T10:00:00.000Z", "2026-12-15T11:00:00.000Z"]);
    // Metingen leven 30 dagen: bij 7 dagen valt de vorige periode erbinnen, bij 30 dagen niet (geen vergelijking).
    expect(previousRange(resolveRange("7d", null, null, now), now)?.from).toBe("2026-12-01T12:00:00.000Z");
    expect(previousRange(resolveRange("30d", null, null, now), now)).toBeNull();
    expect(previousRange(resolveRange("custom", "2026-11-25T12:00:00Z", "2026-12-10T12:00:00Z", now), now)).toBeNull();
  });

  it("valideert API-verzoeken streng", () => {
    expect(API_QUERY.safeParse({ soort: "reeks", metrics: "cpu_percent,memory_percent" }).success).toBe(true);
    expect(API_QUERY.safeParse({ soort: "reeks", metrics: "cpu_percent; drop table" }).success).toBe(false);
    expect(API_QUERY.safeParse({ soort: "reeks", metrics: "cpu_percent,memory_percent,latency_ms,uptime_percent,temperature_c" }).success).toBe(false);
    expect(API_QUERY.safeParse({ soort: "reeks", metrics: "cpu_percent", apparaten: "niet-een-uuid" }).success).toBe(false);
    expect(API_QUERY.safeParse({ soort: "reeks", metrics: "cpu_percent", apparaten: Array.from({ length: 9 }, (_, i) => id(i)).join(",") }).success).toBe(false);
    expect(API_QUERY.safeParse({ soort: "apparaat", id: "1 or 1=1" }).success).toBe(false);
    expect(API_QUERY.safeParse({ soort: "samenvatting", periode: "1y" }).success).toBe(false);
    expect(API_QUERY.safeParse({ soort: "alles" }).success).toBe(false);
  });

  it("zet van en tot alleen in de URL bij een eigen periode", () => {
    expect(apiUrl({ soort: "samenvatting" }, resolveRange("6h", null, null, now))).toBe("/api/topology?soort=samenvatting&periode=6h");
    const custom = apiUrl({ soort: "tijdlijn", leeg: undefined }, resolveRange("custom", "2026-12-14T00:00:00Z", "2026-12-15T00:00:00Z", now));
    expect(custom).toContain("periode=custom&van=2026-12-14");
    expect(custom).not.toContain("leeg");
  });

  it("schrijft verkeer in kb/s, Mb/s of Gb/s en berekent verandering", () => {
    expect(formatRate(0.5, en)).toBe("500 kb/s");
    expect(formatRate(12.34, en)).toBe("12.3 Mb/s");
    expect(formatRate(1500, en)).toBe("1.5 Gb/s");
    expect(formatRate(null, en)).toBe("—");
    expect(change(110, 100)).toBeCloseTo(10);
    expect(change(5, 0)).toBeNull();
    expect(change(null, 3)).toBeNull();
  });

  it("geeft de warmtekaart zes stappen", () => {
    expect(heatStep(null, "cpu_percent", 100)).toBeNull();
    expect(heatStep(0, "cpu_percent", 100)).toBe(0);
    expect(heatStep(100, "cpu_percent", 100)).toBe(5);
    expect(heatStep(50, "network_in_mbps", 100)).toBe(3);
    expect(heatStep(50, "packet_loss_percent", 100)).toBe(5);
  });

  it("maakt reeksen per apparaat op tijdvolgorde en laat ontbrekende reeksen leeg", () => {
    const rows = [
      { bucket: "2026-12-15T11:00:00Z", component_id: id(1), metric: "cpu_percent", avg_value: "20", min_value: 1, max_value: 30, total_value: 0 },
      { bucket: "2026-12-15T10:00:00Z", component_id: id(1), metric: "cpu_percent", avg_value: 10, min_value: 1, max_value: 30, total_value: 0 },
      { bucket: "2026-12-15T10:00:00Z", component_id: id(2), metric: "cpu_percent", avg_value: 99, min_value: 1, max_value: 30, total_value: 0 },
    ];
    const [one, missing] = chartSeries(rows, [
      { key: "a", label: "A", color: "var(--chart-1)", metric: "cpu_percent", field: "avg_value", component: id(1) },
      { key: "b", label: "B", color: "var(--chart-2)", metric: "memory_percent", field: "avg_value" },
    ]);
    expect(one.points.map((p) => p.value)).toEqual([10, 20]);
    expect(missing.points).toEqual([]);
    expect(isFresh("2026-12-15T11:50:00Z", now.getTime())).toBe(true);
    expect(isFresh("2026-12-15T11:40:00Z", now.getTime())).toBe(false);
  });
});

describe("werkruimte in de URL", () => {
  it("begrijpt oude links en weigert onbekende waarden", () => {
    const s = parseWorkspace({ type: "server", status: "offline", groep: "location", focus: id(1), q: "x".repeat(300) });
    expect(s.only).toBe("physical_server");
    expect(s.status).toBe("offline");
    expect(s.group).toBe("location");
    expect(s.focus).toBe(id(1));
    expect(s.q).toHaveLength(100);
    const bad = parseWorkspace({ weergave: "__proto__", indeling: "constructor", status: "kapot", focus: "1;drop", netwerk: "abc", app: "x", cpu: "500", periode: "1y", verberg: "switch,bogus" });
    expect([bad.view, bad.layout, bad.status, bad.focus, bad.network, bad.application, bad.minCpu, bad.range]).toEqual(["overzicht", null, "all", null, "", "", null, "24h"]);
    expect([...bad.hidden]).toEqual(["switch"]);
  });

  it("schrijft alleen afwijkingen van de standaard en leest ze identiek terug", () => {
    expect(workspaceSearch(parseWorkspace({}))).toBe("");
    const raw = { weergave: "problemen", indeling: "kracht", verberg: "agent,switch", lijnen: "hierarchy", alerts: "1", cpu: "80", periode: "custom", van: "2026-12-14T00:00:00.000Z", tot: "2026-12-15T00:00:00.000Z" };
    const search = workspaceSearch(parseWorkspace(raw));
    const again = Object.fromEntries(new URLSearchParams(search));
    expect(again).toEqual(raw);
    expect(workspaceSearch(parseWorkspace(again))).toBe(search);
  });
});

describe("ophalen in blokken (grens van 1000 rijen)", () => {
  const source = (total: number) => {
    const calls: [number, number][] = [];
    const page = (from: number, to: number) => { calls.push([from, to]); return Promise.resolve({ data: Array.from({ length: Math.max(0, Math.min(to, total - 1) - from + 1) }, (_, i) => from + i), error: null }); };
    return { calls, page };
  };

  it("haalt alles op, ook boven 1000 rijen, zonder dubbelen", async () => {
    const { calls, page } = source(2500);
    const result = await allPages(page);
    expect(result.data).toHaveLength(2500);
    expect(new Set(result.data).size).toBe(2500);
    expect(result.capped).toBe(false);
    expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("stopt na een vol laatste blok pas bij een leeg blok en meldt een bereikte grens", async () => {
    const exact = source(1000);
    expect((await allPages(exact.page)).data).toHaveLength(1000);
    expect(exact.calls).toHaveLength(2);
    const big = source(5000);
    const capped = await allPages(big.page, 1500);
    expect(capped.data).toHaveLength(1500);
    expect(capped.capped).toBe(true);
    expect(big.calls).toEqual([[0, 999], [1000, 1499]]);
  });

  it("geeft een fout door zonder verder te vragen", async () => {
    let n = 0;
    const result = await allPages(() => { n += 1; return Promise.resolve({ data: null, error: { message: "kapot" } }); });
    expect(result.error).toEqual({ message: "kapot" });
    expect(n).toBe(1);
  });
});
