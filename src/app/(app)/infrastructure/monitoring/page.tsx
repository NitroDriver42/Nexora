import Link from "next/link";
import MetricChart from "@/components/MetricChart";
import MonitoringPanel from "../../dashboard/MonitoringPanel";
import { getContext } from "@/lib/org";
import { periodStart, seriesFor, type Period } from "@/lib/monitoring";
import type { Component, MetricSample, MonitoringEvent } from "@/lib/types";

const PERIODS = new Set<Period>(["1h", "6h", "24h", "7d", "30d"]);
const PALETTE = ["#087eae", "#249a70", "#b45e12", "#a83b56", "#675ba2", "#427694"];

export default async function InfrastructureMonitoring({ searchParams }: { searchParams: Promise<{ range?: string; component?: string }> }) {
  const { range, component } = await searchParams;
  const period: Period = PERIODS.has(range as Period) ? range as Period : "24h";
  const { supabase, orgId } = await getContext();
  const componentsResult = await supabase.from("components").select("id,name,is_demo")
    .eq("org_id", orgId).eq("is_demo", false).order("name");
  if (componentsResult.error) throw new Error(componentsResult.error.message);
  const components = (componentsResult.data ?? []) as Pick<Component, "id" | "name" | "is_demo">[];
  const componentIds = components.map((item) => item.id);
  const selectedComponent = component && componentIds.includes(component) ? component : "all";
  const samplesResult = componentIds.length
    ? await supabase.from("metric_samples").select("id,component_id,metric,value,unit,source,recorded_at")
        .eq("org_id", orgId).in("component_id", componentIds).gte("recorded_at", periodStart(period))
        .order("recorded_at", { ascending: false }).limit(1000)
    : { data: [], error: null };
  if (samplesResult.error) throw new Error(samplesResult.error.message);
  const samples = (samplesResult.data ?? []) as MetricSample[];
  const ids = selectedComponent === "all" ? [...new Set(samples.map((sample) => sample.component_id))] : [selectedComponent];
  const names = Object.fromEntries(components.map((item) => [item.id, item.name]));
  const makeSeries = (definitions: { key: string; label: string }[]) => ids.flatMap((id, index) =>
    seriesFor(samples.filter((sample) => sample.component_id === id), definitions.map((definition, metricIndex) => ({
      ...definition,
      label: selectedComponent === "all" ? `${names[id] ?? "Onbekend"} · ${definition.label}` : definition.label,
      color: PALETTE[(index * definitions.length + metricIndex) % PALETTE.length],
    }))));
  const charts = {
    resources: makeSeries([{ key: "cpu_percent", label: "CPU" }, { key: "memory_percent", label: "RAM" }]),
    network: makeSeries([{ key: "network_in_mbps", label: "Download" }, { key: "network_out_mbps", label: "Upload" }]),
    availability: makeSeries([{ key: "latency_ms", label: "Latency" }, { key: "packet_loss_percent", label: "Packet loss" }, { key: "uptime_percent", label: "Uptime" }]),
  };
  const eventsResult = componentIds.length
    ? await supabase.from("infrastructure_events").select("id,component_id,event_type,severity,message,source,created_at")
        .eq("org_id", orgId).in("component_id", componentIds).order("created_at", { ascending: false }).limit(20)
    : { data: [], error: null };
  if (eventsResult.error) throw new Error(eventsResult.error.message);
  const events = (eventsResult.data ?? []) as MonitoringEvent[];

  return (
    <div className="space-y-4">
      <div className="page-heading"><div><p className="eyebrow">Operational health</p><h2>Monitoring &amp; Health</h2><p className="text-sm text-mu">Alleen opgeslagen meetgegevens en expliciet geregistreerde status worden getoond.</p></div><Link href="/dashboard" className="btn">Dashboard</Link></div>
      <div className="rounded-xl border border-ln bg-sf px-4 py-3 text-sm text-mu">Inventarisatie bevestigt dat een apparaat is geregistreerd; dit betekent niet dat het apparaat online is. Zonder recente meting is de monitoringstatus onbekend.</div>
      <MonitoringPanel period={period} selectedComponent={selectedComponent} devices={components.map(({ id, name }) => ({ id, name }))} componentNames={names} charts={charts} />
      <section className="card">
        <p className="section-kicker">Recent</p><h2>Monitoringwaarschuwingen en gebeurtenissen</h2>
        <div className="activity-list">{events.map((event) => <Link className="activity-row" href={event.component_id ? `/infrastructure/environment/${event.component_id}` : "/infrastructure/history"} key={event.id}>
          <span className={`status-dot ${event.severity === "critical" ? "is-critical" : event.severity === "warning" ? "is-warning" : ""}`} />
          <span><b>{event.message}</b><small>{names[event.component_id ?? ""] ?? "Infrastructuur"} · {event.severity} · {new Date(event.created_at).toLocaleString("nl-NL")}</small></span>
        </Link>)}
          {!events.length && <p className="mt-2 text-sm text-mu">Geen monitoringgebeurtenissen voor de productie-inventaris.</p>}
        </div>
      </section>
      <div className="grid gap-3 md:grid-cols-3">
        <MetricChart title="Opslagcapaciteit" unit="%" series={makeSeries([{ key: "storage_used_percent", label: "Opslag gebruikt" }])} componentNames={names} />
        <MetricChart title="Uptime" unit="%" series={makeSeries([{ key: "uptime_percent", label: "Beschikbaarheid" }])} componentNames={names} />
        <MetricChart title="Actieve verbindingen" unit="verbindingen" series={makeSeries([{ key: "active_connections", label: "Verbindingen" }])} componentNames={names} />
      </div>
    </div>
  );
}
