import Link from "next/link";
import MonitoringPanel from "../../dashboard/MonitoringPanel";
import Status, { eventSeverity } from "@/components/Status";
import { getContext } from "@/lib/org";
import { seriesFromRollup, type Period } from "@/lib/monitoring";
import { loadRollup } from "@/lib/metrics-server";
import { logError } from "@/lib/log";
import { sourceLabel, type Component, type MonitoringEvent } from "@/lib/types";

const PERIODS = new Set<Period>(["1h", "6h", "24h", "7d", "30d"]);
const METRICS_A = ["cpu_percent", "memory_percent", "network_in_mbps", "network_out_mbps"];
const METRICS_B = ["latency_ms", "packet_loss_percent", "uptime_percent", "storage_used_percent"];

export default async function InfrastructureMonitoring({ searchParams }: { searchParams: Promise<{ range?: string; component?: string }> }) {
  const { range, component } = await searchParams;
  const period: Period = PERIODS.has(range as Period) ? range as Period : "24h";
  const { supabase, orgId } = await getContext();
  const componentsResult = await supabase.from("components").select("id,name").eq("org_id", orgId).order("name");
  if (componentsResult.error) {
    await logError("monitoring.components_load_failed", componentsResult.error);
    throw new Error("De apparatenlijst kon niet worden geladen.");
  }
  const components = (componentsResult.data ?? []) as Pick<Component, "id" | "name">[];
  const ids = components.map((item) => item.id);
  const selected = component && ids.includes(component) ? component : null;
  const names = Object.fromEntries(components.map((item) => [item.id, item.name]));
  const [rollupA, rollupB, eventsResult] = await Promise.all([
    ids.length ? loadRollup(supabase, orgId, METRICS_A, period, selected) : Promise.resolve([]),
    ids.length ? loadRollup(supabase, orgId, METRICS_B, period, selected) : Promise.resolve([]),
    ids.length ? supabase.from("infrastructure_events").select("id,component_id,severity,message,source,created_at").eq("org_id", orgId).order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: [], error: null }),
  ]);
  if (eventsResult.error) await logError("monitoring.events_load_failed", eventsResult.error);
  const failed = rollupA === null || rollupB === null || !!eventsResult.error;
  const rows = [...(rollupA ?? []), ...(rollupB ?? [])];
  const scope = selected ? names[selected] : "alle apparaten";
  const charts = [
    { title: "CPU en geheugen", unit: "%", note: `gemiddeld · ${scope}`, series: seriesFromRollup(rows, [{ key: "cpu_percent", label: "CPU", color: "", field: "avg_value" }, { key: "memory_percent", label: "Geheugen", color: "", field: "avg_value" }]) },
    { title: "Netwerkverkeer", unit: "Mb/s", note: `totaal · ${scope}`, series: seriesFromRollup(rows, [{ key: "network_in_mbps", label: "Inkomend", color: "", field: "total_value" }, { key: "network_out_mbps", label: "Uitgaand", color: "", field: "total_value" }]) },
    { title: "Latentie", unit: "ms", note: `gemiddeld · ${scope}`, series: seriesFromRollup(rows, [{ key: "latency_ms", label: "Latentie", color: "", field: "avg_value" }]) },
    { title: "Pakketverlies", unit: "%", note: `gemiddeld · ${scope}`, series: seriesFromRollup(rows, [{ key: "packet_loss_percent", label: "Pakketverlies", color: "", field: "avg_value" }]) },
    { title: "Beschikbaarheid", unit: "%", note: `gemiddeld · ${scope}`, series: seriesFromRollup(rows, [{ key: "uptime_percent", label: "Uptime", color: "", field: "avg_value" }]) },
    { title: "Opslag gebruikt", unit: "%", note: `gemiddeld · ${scope}`, series: seriesFromRollup(rows, [{ key: "storage_used_percent", label: "Opslag", color: "", field: "avg_value" }]) },
  ];
  const events = (eventsResult.data ?? []) as Pick<MonitoringEvent, "id" | "component_id" | "severity" | "message" | "source" | "created_at">[];

  return (
    <div className="space-y-4">
      <p className="text-sm text-mu">Alleen opgeslagen metingen en expliciet geregistreerde status. Een geregistreerd apparaat zonder recente meting heeft status onbekend.</p>
      {failed && <p role="alert" className="flash text-sm">Niet alle metingen of gebeurtenissen konden worden geladen. Vernieuw de pagina of probeer het later opnieuw.</p>}
      <MonitoringPanel period={period} selectedComponent={selected ?? "all"} devices={components} charts={charts} columns={2} />
      <section className="panel" aria-labelledby="mon-events">
        <div className="panel-head"><h2 id="mon-events">Gebeurtenissen<span className="count">{events.length}</span></h2><Link href="/infrastructure/history">Geschiedenis</Link></div>
        {events.length ? <ul className="feed">{events.map((event) => <li key={event.id}>
          <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
          <span><Status severity={eventSeverity(event.severity)} label={null} /><Link href={event.component_id ? `/infrastructure/environment/${event.component_id}` : "/infrastructure/history"}>{event.message}</Link>
            <small>{event.component_id ? `${names[event.component_id] ?? "Onbekend apparaat"} · ` : ""}{sourceLabel(event.source)}</small></span>
        </li>)}</ul> : <p className="panel-body text-sm text-mu">Nog geen gebeurtenissen.</p>}
      </section>
    </div>
  );
}
