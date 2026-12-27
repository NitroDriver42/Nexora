import Link from "next/link";
import MonitoringPanel from "../../dashboard/MonitoringPanel";
import Status from "@/components/Status";
import { eventSeverity } from "@/lib/severity";
import { getContext } from "@/lib/org";
import { seriesFromRollup, type Period } from "@/lib/monitoring";
import { loadRollup, loadStorageForecast } from "@/lib/metrics-server";
import { logError } from "@/lib/log";
import { sourceLabel, type Component, type MonitoringEvent } from "@/lib/types";
import { deviceHref } from "@/lib/routes";
import { FORECAST } from "@/lib/capacity";
import LoadMeter from "@/components/LoadMeter";
import { formatAvailability, formatDateTime, formatSeconds } from "@/lib/alerts";
import { getT } from "@/lib/i18n/server";

const PERIODS = new Set<Period>(["1h", "6h", "24h", "7d", "30d"]);
const METRICS_A = ["cpu_percent", "memory_percent", "network_in_mbps", "network_out_mbps"];
const PERIOD_MS: Record<Period, number> = { "1h": 3_600_000, "6h": 21_600_000, "24h": 86_400_000, "7d": 604_800_000, "30d": 2_592_000_000 };
type Availability = { component_id: string; online_s: number; offline_s: number; unknown_s: number; maintenance_s: number; measured_from: string; availability: number | null };
const METRICS_B = ["latency_ms", "packet_loss_percent", "uptime_percent", "storage_used_percent"];

export default async function InfrastructureMonitoring({ searchParams }: { searchParams: Promise<{ range?: string; component?: string }> }) {
  const { range, component } = await searchParams;
  const period: Period = PERIODS.has(range as Period) ? range as Period : "24h";
  const [{ supabase, orgId }, t] = await Promise.all([getContext(), getT()]);
  const componentsResult = await supabase.from("components").select("id,name").eq("org_id", orgId).order("name");
  if (componentsResult.error) {
    await logError("monitoring.components_load_failed", componentsResult.error);
    throw new Error("De apparatenlijst kon niet worden geladen.");
  }
  const components = (componentsResult.data ?? []) as Pick<Component, "id" | "name">[];
  const ids = components.map((item) => item.id);
  const selected = component && ids.includes(component) ? component : null;
  const names = Object.fromEntries(components.map((item) => [item.id, item.name]));
  const to = new Date();
  const [rollupA, rollupB, eventsResult, availabilityResult, forecast] = await Promise.all([
    ids.length ? loadRollup(supabase, orgId, METRICS_A, period, selected) : Promise.resolve([]),
    ids.length ? loadRollup(supabase, orgId, METRICS_B, period, selected) : Promise.resolve([]),
    ids.length ? supabase.from("infrastructure_events").select("id,component_id,severity,message,source,created_at").eq("org_id", orgId).order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: [], error: null }),
    ids.length ? supabase.rpc("availability", { p_org: orgId, p_from: new Date(to.getTime() - PERIOD_MS[period]).toISOString(), p_to: to.toISOString() }) : Promise.resolve({ data: [], error: null }),
    ids.length ? loadStorageForecast(supabase, orgId, selected) : Promise.resolve([]),
  ]);
  if (availabilityResult.error) await logError("monitoring.availability_failed", availabilityResult.error);
  const availability = ((availabilityResult.data ?? []) as Availability[])
    .filter((row) => !selected || row.component_id === selected)
    .sort((a, b) => (a.availability ?? 101) - (b.availability ?? 101) || (names[a.component_id] ?? "").localeCompare(names[b.component_id] ?? "", t.locale));
  if (eventsResult.error) await logError("monitoring.events_load_failed", eventsResult.error);
  const failed = rollupA === null || rollupB === null || !!eventsResult.error || !!availabilityResult.error;
  const rows = [...(rollupA ?? []), ...(rollupB ?? [])];
  const scope = selected ? names[selected] : t("alle apparaten");
  const avg = t("gemiddeld · {scope}", { scope }), total = t("totaal · {scope}", { scope });
  const charts = [
    { title: t("CPU en geheugen"), unit: "%", note: avg, series: seriesFromRollup(rows, [{ key: "cpu_percent", label: "CPU", color: "", field: "avg_value" }, { key: "memory_percent", label: t("Geheugen"), color: "", field: "avg_value" }]) },
    { title: t("Netwerkverkeer"), unit: "Mb/s", note: total, series: seriesFromRollup(rows, [{ key: "network_in_mbps", label: t("Inkomend"), color: "", field: "total_value" }, { key: "network_out_mbps", label: t("Uitgaand"), color: "", field: "total_value" }]) },
    { title: t("Latentie"), unit: "ms", note: avg, series: seriesFromRollup(rows, [{ key: "latency_ms", label: t("Latentie"), color: "", field: "avg_value" }]) },
    { title: t("Pakketverlies"), unit: "%", note: avg, series: seriesFromRollup(rows, [{ key: "packet_loss_percent", label: t("Pakketverlies"), color: "", field: "avg_value" }]) },
    { title: t("Beschikbaarheid"), unit: "%", note: avg, series: seriesFromRollup(rows, [{ key: "uptime_percent", label: t("Uptime"), color: "", field: "avg_value" }]) },
    { title: t("Opslag gebruikt"), unit: "%", note: avg, series: seriesFromRollup(rows, [{ key: "storage_used_percent", label: t("Opslag"), color: "", field: "avg_value" }]) },
  ];
  const events = (eventsResult.data ?? []) as Pick<MonitoringEvent, "id" | "component_id" | "severity" | "message" | "source" | "created_at">[];

  return (
    <div className="space-y-4">
      <p className="text-sm text-mu">{t("Alleen opgeslagen metingen. Een apparaat waarvan de metingen uitblijven staat op onbekend; een apparaat dat nooit is gemeten op niet gemeten.")}</p>
      {failed && <p role="alert" className="flash text-sm">{t("Niet alle metingen of gebeurtenissen konden worden geladen. Vernieuw de pagina of probeer het later opnieuw.")}</p>}
      <MonitoringPanel period={period} selectedComponent={selected ?? "all"} devices={components} charts={charts} columns={2} />
      <section className="panel" aria-labelledby="mon-storage">
        <div className="panel-head"><h2 id="mon-storage">{t("Opslag loopt vol")}{forecast && <span className="count">{forecast.length}</span>}</h2><span className="text-xs text-mu">{t("verwacht binnen {n} dagen op {p}%", { n: FORECAST.horizonDays, p: FORECAST.full })}</span></div>
        {!forecast ? <p className="panel-body text-sm text-mu">{t("De voorspelling is nu niet beschikbaar.")}</p>
          : forecast.length ? <><div className="overflow-x-auto"><table className="data-table min-w-[560px]">
          <thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Vol over")}</th><th scope="col">{t("Nu gebruikt")}</th><th scope="col">{t("Groei per dag")}</th><th scope="col">{t("Verwachte datum")}</th></tr></thead>
          <tbody>{forecast.map((row) => <tr key={row.componentId} data-sev="warning">
            <td><Link href={deviceHref(row.componentId)}>{names[row.componentId] ?? t("Onbekend apparaat")}</Link></td>
            <td><Status severity="warning" label={t.plural(row.daysLeft, "ongeveer 1 dag", "ongeveer {n} dagen")} /></td>
            <td><LoadMeter value={row.current} t={t} /></td>
            <td className="mono">+{t.num(row.perDay, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%</td>
            <td className="mono"><time dateTime={row.fullOn}>{t.date(row.fullOn, { day: "numeric", month: "long", timeZone: "Europe/Amsterdam" })}</time></td>
          </tr>)}</tbody>
        </table></div><p className="border-t border-ln px-3 py-2 text-xs text-mu">{t("Een rechte lijn door de daggemiddelden van de laatste {n} dagen. Een schatting: opruimen of een grote kopie verandert de uitkomst.", { n: FORECAST.days })}</p></>
          : <p className="panel-body text-sm text-mu">{t("Geen opslag die volgens de metingen van de laatste {n} dagen binnenkort volloopt.", { n: FORECAST.days })}</p>}
      </section>
      <section className="panel" aria-labelledby="mon-availability">
        <div className="panel-head"><h2 id="mon-availability">{t("Gemeten beschikbaarheid")}<span className="count">{availability.length}</span></h2><span className="text-xs text-mu">{t("{scope} · onderhoud telt niet mee", { scope })}</span></div>
        {availability.length ? <div className="overflow-x-auto"><table className="data-table min-w-[640px]">
          <thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Beschikbaar")}</th><th scope="col">{t("Offline")}</th><th scope="col">{t("Onderhoud")}</th><th scope="col">{t("Onbekend")}</th><th scope="col">{t("Gemeten vanaf")}</th></tr></thead>
          <tbody>{availability.slice(0, 25).map((row) => <tr key={row.component_id}>
            <td><Link href={deviceHref(row.component_id)}>{names[row.component_id] ?? t("Onbekend apparaat")}</Link></td>
            <td className={row.availability != null && row.availability < 99 ? "font-semibold" : ""}>{formatAvailability(row.availability, t)}</td>
            <td>{formatSeconds(row.offline_s, t)}</td><td>{formatSeconds(row.maintenance_s, t)}</td><td>{formatSeconds(row.unknown_s, t)}</td>
            <td>{formatDateTime(row.measured_from, t)}</td>
          </tr>)}</tbody>
        </table>{availability.length > 25 && <p className="border-t border-ln px-3 py-2 text-xs text-mu">{t("De 25 laagste van {n} gemeten apparaten.", { n: availability.length })}</p>}</div>
          : <p className="panel-body text-sm text-mu">{t("Nog geen gemeten beschikbaarheid in deze periode. Die wordt berekend uit heartbeats van de agent of de ingest-API, niet uit handmatige status of demodata.")}</p>}
      </section>
      <section className="panel" aria-labelledby="mon-events">
        <div className="panel-head"><h2 id="mon-events">{t("Gebeurtenissen")}<span className="count">{events.length}</span></h2><Link href="/infrastructure/history">{t("Geschiedenis")}</Link></div>
        {events.length ? <ul className="feed">{events.map((event) => <li key={event.id}>
          <time dateTime={event.created_at}>{t.dateTime(event.created_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
          <span><Status severity={eventSeverity(event.severity)} label={null} /><Link href={event.component_id ? `/infrastructure/environment/${event.component_id}` : "/infrastructure/history"}>{event.message}</Link>
            <small>{event.component_id ? `${names[event.component_id] ?? t("Onbekend apparaat")} · ` : ""}{t(sourceLabel(event.source))}</small></span>
        </li>)}</ul> : <p className="panel-body text-sm text-mu">{t("Nog geen gebeurtenissen.")}</p>}
      </section>
    </div>
  );
}
