import Link from "next/link";
import MetricChart from "@/components/MetricChart";
import { getContext } from "@/lib/org";
import { seriesFor } from "@/lib/monitoring";
import { HARDWARE_CATEGORIES, inventorySource } from "@/lib/hardware";
import EmptyProduction from "@/components/EmptyProduction";
import { STATUS, TYPES, type Component, type MetricSample, type MonitoringEvent } from "@/lib/types";

type Scan = { id: string; component_id: string; source: string; software_count: number; scanned_at: string };
type ComponentSummary = Pick<Component, "id" | "name" | "type" | "status">;

function Stat({ label, value, href, note }: { label: string; value: number | string; href: string; note: string }) {
  return (
    <Link href={href} className="stat-card block transition-colors hover:border-ac">
      <div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note">{note}</div>
    </Link>
  );
}

function dateLabel(value: string): string {
  return new Date(value).toLocaleString("nl-NL");
}

export default async function InfrastructureOverview() {
  const { supabase, orgId, role, environment } = await getContext();
  const componentResult = await supabase.from("components")
    .select("id,name,type,status", { count: "exact" })
    .eq("org_id", orgId).order("name");
  if (componentResult.error) throw new Error(componentResult.error.message);
  const components = (componentResult.data ?? []) as ComponentSummary[];
  const componentIds = components.map((item) => item.id);

  const categories = HARDWARE_CATEGORIES.map((item) => item.value);
  const [hardwareResults, softwareResult, agentResult, watchedResult, onlineResult, scansResult, eventsResult, samplesResult, connectionResult, activeResult, offlineResult] = await Promise.all([
    Promise.all(categories.map((category) => supabase.from("hardware_inventory")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId).eq("category", category))),
    supabase.from("software_inventory").select("id", { count: "exact", head: true })
      .eq("org_id", orgId),
    supabase.rpc("agent_overview", { p_org: orgId }),
    supabase.from("monitoring_states").select("component_id", { count: "exact", head: true }).eq("org_id", orgId),
    supabase.from("monitoring_states").select("component_id", { count: "exact", head: true }).eq("org_id", orgId).eq("state", "online"),
    componentIds.length
      ? supabase.from("inventory_scans").select("id, component_id, source, software_count, scanned_at")
          .eq("org_id", orgId).in("component_id", componentIds).order("scanned_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: [], error: null }),
    componentIds.length
      ? supabase.from("infrastructure_events").select("id, component_id, event_type, severity, message, source, created_at")
          .eq("org_id", orgId).in("component_id", componentIds).order("created_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: [], error: null }),
    componentIds.length
      ? supabase.from("metric_samples").select("id, component_id, metric, value, unit, source, recorded_at")
          .eq("org_id", orgId).in("component_id", componentIds).order("recorded_at", { ascending: false }).limit(1000)
      : Promise.resolve({ data: [], error: null }),
    componentIds.length
      ? supabase.from("topology_connections").select("id", { count: "exact", head: true })
          .eq("org_id", orgId).in("source_component_id", componentIds).in("target_component_id", componentIds)
      : Promise.resolve({ count: 0, error: null }),
    supabase.from("components").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "active"),
    supabase.from("components").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "offline"),
  ]);
  for (const result of hardwareResults) if (result.error) throw new Error(result.error.message);
  if (softwareResult.error) throw new Error(softwareResult.error.message);
  if (agentResult.error) throw new Error(agentResult.error.message);
  if (watchedResult.error) throw new Error(watchedResult.error.message);
  if (onlineResult.error) throw new Error(onlineResult.error.message);
  if (scansResult.error) throw new Error(scansResult.error.message);
  if (eventsResult.error) throw new Error(eventsResult.error.message);
  if (samplesResult.error) throw new Error(samplesResult.error.message);
  if (connectionResult.error) throw new Error(connectionResult.error.message);
  if (activeResult.error) throw new Error(activeResult.error.message);
  if (offlineResult.error) throw new Error(offlineResult.error.message);

  const hardwareCounts = new Map(categories.map((category, index) => [category, hardwareResults[index].count ?? 0]));
  const hardwareTotal = [...hardwareCounts.values()].reduce((sum, count) => sum + count, 0);
  const componentNames = Object.fromEntries(components.map((item) => [item.id, item.name]));
  const scans = ((scansResult.data ?? []) as Scan[]).slice(0, 6);
  const events = (eventsResult.data ?? []) as MonitoringEvent[];
  const warningCount = events.filter((event) => event.severity === "warning" || event.severity === "critical").length;
  const samples = (samplesResult.data ?? []) as MetricSample[];
  const chartSeries = components.flatMap((component, index) => seriesFor(
    samples.filter((sample) => sample.component_id === component.id),
    [
      { key: "cpu_percent", label: `${component.name} · CPU`, color: ["#087eae", "#a83b56", "#675ba2"][index % 3] },
      { key: "memory_percent", label: `${component.name} · RAM`, color: ["#249a70", "#b45e12", "#427694"][index % 3] },
    ],
  ));
  const deviceCounts = [
    ["Servers", hardwareCounts.get("server") ?? 0],
    ["Laptops & desktops", (hardwareCounts.get("laptop") ?? 0) + (hardwareCounts.get("desktop") ?? 0)],
    ["Network devices", ["network_switch", "router", "firewall", "access_point"].reduce((sum, category) => sum + (hardwareCounts.get(category as typeof categories[number]) ?? 0), 0)],
    ["Virtual machines", hardwareCounts.get("virtual_machine") ?? 0],
    ["Storage", hardwareCounts.get("nas") ?? 0],
  ] as const;
  const maxDevices = Math.max(1, ...deviceCounts.map(([, count]) => count));
  const active = activeResult.count ?? 0;
  const offline = offlineResult.count ?? 0;
  const totalComponents = componentResult.count ?? components.length;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-ln bg-sf px-4 py-3 text-sm text-mu">
        {environment === "demo"
          ? "Alle cijfers hieronder komen uit de fictieve demo-inventaris en gesimuleerde metingen."
          : "Alle cijfers hieronder komen uit de productie-inventaris en opgeslagen metingen; demogegevens staan in een aparte omgeving."} Een geregistreerd apparaat is niet automatisch online.
      </div>
      {environment === "production" && totalComponents === 0 && <EmptyProduction role={role} />}
      <section>
        <p className="section-kicker">Momentopname</p>
        <div className="stat-grid">
          <Stat label="Hardwarecomponenten" value={hardwareTotal} note="Geregistreerde hardware" href="/infrastructure/environment?hardware=1" />
          <Stat label="IT-componenten" value={totalComponents} note="Geregistreerd in deze omgeving" href="/infrastructure/environment" />
          <Stat label="Actief gemarkeerd" value={active} note="Volgens de inventaris" href="/infrastructure/environment" />
          <Stat label="Offline gemarkeerd" value={offline} note="Expliciet als offline geregistreerd" href="/infrastructure/environment" />
          <Stat label="Nu online" value={onlineResult.count ?? 0} note={`Van ${watchedResult.count ?? 0} apparaten die zich melden`} href="/infrastructure/monitoring" />
          <Stat label="Software-installaties" value={softwareResult.count ?? 0} note="Geregistreerde software-installaties" href="/infrastructure/software" />
          <Stat label="Aangesloten apparaten" value={agentResult.data?.length ?? 0} note="Met een eigen sleutel" href="/infrastructure/discovery" />
          <Stat label="Waarschuwingen" value={warningCount} note="In de meest recente gebeurtenissen" href="/infrastructure/history" />
          <Stat label="Netwerkverbindingen" value={connectionResult.count ?? 0} note="Fysieke en logische verbindingen" href="/infrastructure/network" />
        </div>
      </section>
      <div className="grid gap-3 xl:grid-cols-2">
        <section className="card">
          <p className="section-kicker">Verdeling</p><h2>Hardware per categorie</h2>
          {deviceCounts.map(([label, count]) => <div className="distribution-row" key={label}>
            <span>{label}</span><div className="distribution-track"><i style={{ width: `${(count / maxDevices) * 100}%` }} /></div><b>{count}</b>
          </div>)}
          <p className="mt-2 text-xs text-mu">{TYPES.server} en netwerkcategorieën zijn gegroepeerd uit de hardware-inventaris.</p>
        </section>
        <MetricChart title="Recente CPU- en RAM-metingen" unit="%" series={chartSeries} componentNames={componentNames} />
        <section className="card">
          <div className="flex items-center justify-between gap-2"><div><p className="section-kicker">Detectie</p><h2>Laatste inventarisaties</h2></div><Link className="text-sm text-ac hover:underline" href="/infrastructure/discovery">Aangesloten apparaten</Link></div>
          <div className="activity-list">{scans.map((scan) => <Link className="activity-row" href={`/infrastructure/environment/${scan.component_id}`} key={scan.id}>
            <span className="status-dot" /><span><b>{componentNames[scan.component_id]}</b><small>{dateLabel(scan.scanned_at)} · {scan.software_count} software-items · {inventorySource(scan.source)}</small></span>
          </Link>)}
            {!scans.length && <p className="text-sm text-mu">Er zijn nog geen inventarisaties opgeslagen.</p>}
          </div>
        </section>
        <section className="card">
          <div className="flex items-center justify-between gap-2"><div><p className="section-kicker">Activity</p><h2>Recente infrastructuurwijzigingen</h2></div><Link className="text-sm text-ac hover:underline" href="/infrastructure/history">Volledige historie</Link></div>
          <div className="activity-list">{events.map((event) => <Link className="activity-row" href={event.component_id ? `/infrastructure/environment/${event.component_id}` : "/topology"} key={event.id}>
            <span className={`status-dot ${event.severity === "critical" ? "is-critical" : event.severity === "warning" ? "is-warning" : ""}`} />
            <span><b>{event.message}</b><small>{event.component_id ? componentNames[event.component_id] ?? "Apparaat" : "Infrastructuur"} · {dateLabel(event.created_at)}</small></span>
          </Link>)}
            {!events.length && <p className="text-sm text-mu">Er zijn nog geen infrastructuurgebeurtenissen.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
