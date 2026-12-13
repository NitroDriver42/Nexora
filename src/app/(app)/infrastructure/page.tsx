import Link from "next/link";
import Status from "@/components/Status";
import { eventSeverity } from "@/lib/severity";
import type { Health } from "@/lib/health";
import { getContext } from "@/lib/org";
import { HARDWARE_CATEGORIES, inventorySource } from "@/lib/hardware";
import EmptyProduction from "@/components/EmptyProduction";
import { type Component, type MetricSample, type MonitoringEvent } from "@/lib/types";
import { m, type T } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

type Scan = { id: string; component_id: string; source: string; software_count: number; scanned_at: string };
type ComponentSummary = Pick<Component, "id" | "name" | "type">;

function Stat({ label, value, href, note, tone = "" }: { label: string; value: number | string; href: string; note: string; tone?: "" | "critical" | "warning" }) {
  return (
    <Link href={href} className={`stat-card ${tone}`}>
      <div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note">{note}</div>
    </Link>
  );
}

const TZ = "Europe/Amsterdam";
const clock = (t: T, value: string) => t.time(value, { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const day = (t: T, value: string) => t.date(value, { day: "numeric", month: "short", timeZone: TZ });
const when = (t: T, value: string) => new Date(value).toDateString() === new Date().toDateString() ? clock(t, value) : day(t, value);
const pct = (t: T, value: number) => `${t.num(value, { maximumFractionDigits: 1 })}%`;

/** Een smalle meter: de waarde als balk tot 100%, oranje vanaf 80, rood vanaf 90. Het getal staat ernaast. */
function Meter({ value, t }: { value: number | undefined; t: T }) {
  if (value === undefined) return <span className="text-mu">—</span>;
  const tone = value >= 90 ? "var(--da)" : value >= 80 ? "var(--wa)" : "var(--chart-1)";
  return <span className="meter"><span className="meter-track" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: tone }} /></span><span className="mono">{pct(t, value)}</span></span>;
}

export default async function InfrastructureOverview() {
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  const componentResult = await supabase.from("components")
    .select("id,name,type", { count: "exact" })
    .eq("org_id", orgId).order("name");
  if (componentResult.error) throw new Error(componentResult.error.message);
  const components = (componentResult.data ?? []) as ComponentSummary[];
  const componentIds = components.map((item) => item.id);

  const healthCount = (health: Health) => supabase.from("device_overview").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("health", health);
  const categories = HARDWARE_CATEGORIES.map((item) => item.value);
  const [hardwareResults, softwareResult, agentResult, onlineResult, offlineResult, unmeasuredResult, scansResult, eventsResult, samplesResult, connectionResult] = await Promise.all([
    Promise.all(categories.map((category) => supabase.from("hardware_inventory")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId).eq("category", category))),
    supabase.from("software_inventory").select("id", { count: "exact", head: true })
      .eq("org_id", orgId),
    supabase.rpc("agent_overview", { p_org: orgId }),
    healthCount("online"), healthCount("offline"), healthCount("unmeasured"),
    componentIds.length
      ? supabase.from("inventory_scans").select("id, component_id, source, software_count, scanned_at")
          .eq("org_id", orgId).order("scanned_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: [], error: null }),
    componentIds.length
      ? supabase.from("infrastructure_events").select("id, component_id, event_type, severity, message, source, created_at")
          .eq("org_id", orgId).not("component_id", "is", null).order("created_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: [], error: null }),
    componentIds.length
      ? supabase.from("metric_samples").select("id, component_id, metric, value, unit, source, recorded_at")
          .eq("org_id", orgId).order("recorded_at", { ascending: false }).limit(1000)
      : Promise.resolve({ data: [], error: null }),
    componentIds.length
      ? supabase.from("topology_connections").select("id", { count: "exact", head: true })
          .eq("org_id", orgId)
      : Promise.resolve({ count: 0, error: null }),
  ]);
  for (const result of hardwareResults) if (result.error) throw new Error(result.error.message);
  if (softwareResult.error) throw new Error(softwareResult.error.message);
  if (agentResult.error) throw new Error(agentResult.error.message);
  if (onlineResult.error) throw new Error(onlineResult.error.message);
  if (scansResult.error) throw new Error(scansResult.error.message);
  if (eventsResult.error) throw new Error(eventsResult.error.message);
  if (samplesResult.error) throw new Error(samplesResult.error.message);
  if (connectionResult.error) throw new Error(connectionResult.error.message);
  if (unmeasuredResult.error) throw new Error(unmeasuredResult.error.message);
  if (offlineResult.error) throw new Error(offlineResult.error.message);

  const hardwareCounts = new Map(categories.map((category, index) => [category, hardwareResults[index].count ?? 0]));
  const hardwareTotal = [...hardwareCounts.values()].reduce((sum, count) => sum + count, 0);
  const componentNames = Object.fromEntries(components.map((item) => [item.id, item.name]));
  const scans = ((scansResult.data ?? []) as Scan[]).slice(0, 6);
  const events = (eventsResult.data ?? []) as MonitoringEvent[];
  const warningCount = events.filter((event) => event.severity === "warning" || event.severity === "critical").length;
  const samples = (samplesResult.data ?? []) as MetricSample[];
  // Laatste CPU- en geheugenmeting per apparaat (de metingen staan nieuwste eerst), de drukste bovenaan.
  const latest = new Map<string, { cpu?: number; memory?: number; at: string }>();
  for (const sample of samples) {
    if (sample.metric !== "cpu_percent" && sample.metric !== "memory_percent") continue;
    const entry = latest.get(sample.component_id) ?? { at: sample.recorded_at };
    if (sample.metric === "cpu_percent" && entry.cpu === undefined) entry.cpu = Number(sample.value);
    if (sample.metric === "memory_percent" && entry.memory === undefined) entry.memory = Number(sample.value);
    latest.set(sample.component_id, entry);
  }
  const busiest = [...latest.entries()].filter(([id]) => componentNames[id])
    .sort((a, b) => (b[1].cpu ?? -1) - (a[1].cpu ?? -1) || (b[1].memory ?? -1) - (a[1].memory ?? -1)).slice(0, 10);
  const deviceCounts = [
    [m("Servers"), hardwareCounts.get("server") ?? 0],
    [m("Laptops en desktops"), (hardwareCounts.get("laptop") ?? 0) + (hardwareCounts.get("desktop") ?? 0)],
    [m("Netwerkapparatuur"), ["network_switch", "router", "firewall", "access_point"].reduce((sum, category) => sum + (hardwareCounts.get(category as typeof categories[number]) ?? 0), 0)],
    [m("Virtuele machines"), hardwareCounts.get("virtual_machine") ?? 0],
    [m("Opslag"), hardwareCounts.get("nas") ?? 0],
  ] as const;
  const maxDevices = Math.max(1, ...deviceCounts.map(([, count]) => count));
  const totalComponents = componentResult.count ?? components.length;

  const offline = offlineResult.count ?? 0;
  return (
    <div className="space-y-6">
      {environment === "production" && totalComponents === 0 && <EmptyProduction role={role} />}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <section aria-labelledby="inventaris-kop">
          <div className="section-head"><h2 id="inventaris-kop">{t("Inventaris")}</h2><span className="section-meta">{t("wat is vastgelegd")}</span></div>
          <div className="stat-grid">
            <Stat label={t("Apparaten")} value={totalComponents} note={t("in deze omgeving")} href="/infrastructure/environment" />
            <Stat label={t("Hardware")} value={hardwareTotal} note={t("geregistreerde onderdelen")} href="/infrastructure/environment?hardware=1" />
            <Stat label={t("Software")} value={softwareResult.count ?? 0} note={t("installaties")} href="/infrastructure/software" />
            <Stat label={t("Verbindingen")} value={connectionResult.count ?? 0} note={t("fysiek en logisch")} href="/infrastructure/network" />
          </div>
        </section>
        <section aria-labelledby="meting-kop">
          <div className="section-head"><h2 id="meting-kop">{t("Meting")}</h2><span className="section-meta">{environment === "demo" ? t("volgens de demodata") : t("alleen gemeten status")}</span></div>
          <div className="stat-grid">
            <Stat label={t("Online")} value={onlineResult.count ?? 0} note={t("gemeten")} href="/infrastructure/environment?status=online" />
            <Stat label={t("Offline")} value={offline} note={t("gemeten")} tone={offline ? "critical" : ""} href="/infrastructure/environment?status=offline" />
            <Stat label={t("Niet gemeten")} value={unmeasuredResult.count ?? 0} note={t("geen agent, API of collector")} href="/infrastructure/environment?status=unmeasured" />
            <Stat label={t("Aangesloten")} value={agentResult.data?.length ?? 0} note={t("met een eigen sleutel")} href="/infrastructure/discovery" />
            <Stat label={t("Waarschuwingen")} value={warningCount} note={t("in recente gebeurtenissen")} tone={warningCount ? "warning" : ""} href="/infrastructure/history" />
          </div>
        </section>
      </div>
      <p className="text-xs text-mu">{environment === "demo"
        ? t("Alle cijfers komen uit de fictieve demo-inventaris en gesimuleerde metingen.")
        : t("Alle cijfers komen uit de productie-inventaris en opgeslagen metingen; demogegevens staan in een aparte omgeving.")} {t("Een apparaat telt pas als online wanneer dat is gemeten.")}</p>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="panel" aria-labelledby="belasting-kop">
          <div className="panel-head"><h2 id="belasting-kop">{t("Hoogste belasting")}<span className="count">{busiest.length}</span></h2><Link href="/infrastructure/monitoring">{t("Monitoring")}</Link></div>
          {busiest.length ? <div className="overflow-x-auto"><table className="data-table">
            <thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col">{t("CPU")}</th><th scope="col">{t("Geheugen")}</th><th scope="col" className="num hide-sm">{t("Gemeten")}</th></tr></thead>
            <tbody>{busiest.map(([id, value]) => <tr key={id} data-sev={(value.cpu ?? 0) >= 90 || (value.memory ?? 0) >= 90 ? "critical" : (value.cpu ?? 0) >= 80 || (value.memory ?? 0) >= 80 ? "warning" : undefined}>
              <td><Link href={`/infrastructure/environment/${id}`} className="mono">{componentNames[id]}</Link></td>
              <td><Meter value={value.cpu} t={t} /></td>
              <td><Meter value={value.memory} t={t} /></td>
              <td className="num hide-sm"><time className="mono text-mu" dateTime={value.at}>{when(t, value.at)}</time></td>
            </tr>)}</tbody>
          </table></div> : <p className="panel-body text-sm text-mu">{t("Nog geen CPU- of geheugenmetingen.")}</p>}
        </section>
        <section className="panel" aria-labelledby="categorie-kop">
          <div className="panel-head"><h2 id="categorie-kop">{t("Hardware per categorie")}</h2><Link href="/infrastructure/environment?hardware=1">{t("Hardware")}</Link></div>
          <div className="px-4 py-1">{deviceCounts.map(([label, count]) => <div className="distribution-row" key={label}>
            <span>{t(label)}</span><div className="distribution-track" aria-hidden="true"><i style={{ width: `${(count / maxDevices) * 100}%` }} /></div><b>{count}</b>
          </div>)}</div>
          <p className="border-t border-ln px-4 py-2 text-xs text-mu">{t("Servers en netwerkapparatuur zijn gegroepeerd uit de hardware-inventaris.")}</p>
        </section>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <section className="panel" aria-labelledby="wijzigingen-kop">
          <div className="panel-head"><h2 id="wijzigingen-kop">{t("Recente gebeurtenissen")}</h2><Link href="/infrastructure/history">{t("Volledige geschiedenis")}</Link></div>
          {events.length ? <ul className="feed">{events.map((event) => <li key={event.id}>
            <time dateTime={event.created_at}>{when(t, event.created_at)}</time>
            <span className="node"><Status severity={eventSeverity(event.severity)} label={null} /></span>
            <span><Link href={event.component_id ? `/infrastructure/environment/${event.component_id}` : "/topology"}>{event.message}</Link><small>{event.component_id ? componentNames[event.component_id] ?? t("Apparaat") : t("Infrastructuur")}</small></span>
          </li>)}</ul> : <p className="panel-body text-sm text-mu">{t("Er zijn nog geen infrastructuurgebeurtenissen.")}</p>}
        </section>
        <section className="panel" aria-labelledby="scans-kop">
          <div className="panel-head"><h2 id="scans-kop">{t("Laatste inventarisaties")}</h2><Link href="/infrastructure/discovery">{t("Aangesloten apparaten")}</Link></div>
          {scans.length ? <ul className="feed">{scans.map((scan) => <li key={scan.id}>
            <time dateTime={scan.scanned_at}>{when(t, scan.scanned_at)}</time>
            <span className="node"><Status severity="info" label={null} /></span>
            <span><Link href={`/infrastructure/environment/${scan.component_id}`}>{componentNames[scan.component_id]}</Link><small>{t("{n} software-items", { n: scan.software_count })} · {t(inventorySource(scan.source))}</small></span>
          </li>)}</ul> : <p className="panel-body text-sm text-mu">{t("Er zijn nog geen inventarisaties opgeslagen.")}</p>}
        </section>
      </div>
    </div>
  );
}
