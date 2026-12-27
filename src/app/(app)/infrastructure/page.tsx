import Link from "next/link";
import Status, { HealthStatus } from "@/components/Status";
import LoadMeter from "@/components/LoadMeter";
import EmptyProduction from "@/components/EmptyProduction";
import { eventSeverity } from "@/lib/severity";
import { HEALTH, toHealth, type Health } from "@/lib/health";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { allPages } from "@/lib/paged";
import { inventorySource } from "@/lib/hardware";
import { CRIT, TYPES, canEdit, type MonitoringEvent } from "@/lib/types";
import { deviceHardwareHref, deviceHref, INVENTORY, TOPOLOGY } from "@/lib/routes";
import { warrantyState } from "@/lib/warranty";
import WarrantyDate from "@/components/WarrantyDate";
import { alertHref, alertSeverity, ALERT_SEVERITY } from "@/lib/alerts";
import { relativeTime } from "@/lib/monitoring-status";
import {
  ASSET_CLASSES, EXPLORER_SORTS, assetClass, metricsSince, explorerHref, parseExplorerParams, sortAssets, summarizeClasses,
  type ExplorerAsset, type ExplorerParams, type ExplorerSort,
} from "@/lib/explorer";
import type { T } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

/**
 * Infrastructuurverkenner (Redesign 3.0, ADR 0030). Drie kolommen: klassen, apparaten en het detailpaneel van het
 * gekozen apparaat. Alles staat in de URL (klasse, status, zoeken, sortering, apparaat), dus elke weergave is te delen
 * en werkt zonder JavaScript. De volledige inventaris met toevoegen, import en export blijft op /infrastructure/environment.
 */

type DeviceRow = { id: string; name: string; type: string; health: string | null; health_rank: number | null; ip_address: unknown; location: string | null; status: string; warranty_until: string | null };
type Detail = DeviceRow & {
  hostname: string | null; criticality: string; owner_name: string | null; os_or_version: string | null; vendor: string | null; model: string | null;
  heartbeat_at: string | null; monitoring_source: string; is_outdated: boolean; department: string | null; description: string | null;
};
type AlertRow = { id: string; component_id: string; severity: string; title: string; opened_at: string; status: string };
type Latest = { component_id: string; metric: string; value: number | string; recorded_at: string };
type Scan = { id: string; component_id: string; source: string; software_count: number; scanned_at: string };

/** Zoveel rijen toont de lijst; daarboven verwijst hij naar de inventaris met paginering. */
const LIST_LIMIT = 400;
const TZ = "Europe/Amsterdam";
const when = (t: T, value: string) => new Date(value).toDateString() === new Date().toDateString()
  ? t.time(value, { hour: "2-digit", minute: "2-digit", timeZone: TZ })
  : t.date(value, { day: "numeric", month: "short", timeZone: TZ });
const HEALTH_ORDER = Object.keys(HEALTH) as Health[];
const fail = async (where: string, error: unknown, t: T) => { await logError(where, error); throw new Error(t("De infrastructuur kon niet worden geladen.")); };

export default async function InfrastructureExplorer({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseExplorerParams(await searchParams);
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);

  const since = metricsSince();
  const [devices, alerts, latest, software, hardware, connections, agents] = await Promise.all([
    allPages((a, b) => supabase.from("device_overview").select("id,name,type,health,health_rank,ip_address,location,status,warranty_until").eq("org_id", orgId).order("name").order("id").range(a, b)),
    allPages((a, b) => supabase.from("alerts").select("id,component_id,severity,title,opened_at,status").eq("org_id", orgId)
      .neq("status", "resolved").is("suppressed_reason", null).order("severity").order("opened_at", { ascending: false }).order("id").range(a, b)),
    allPages((a, b) => supabase.rpc("topology_metric_latest", { p_org: orgId, p_since: since }).in("metric", ["cpu_percent", "memory_percent"])
      .order("component_id").order("metric").range(a, b), 40_000),
    supabase.from("software_inventory").select("id", { count: "exact", head: true }).eq("org_id", orgId),
    supabase.from("hardware_inventory").select("id", { count: "exact", head: true }).eq("org_id", orgId),
    supabase.from("topology_connections").select("id", { count: "exact", head: true }).eq("org_id", orgId),
    supabase.rpc("agent_overview", { p_org: orgId }),
  ]);
  for (const [where, error] of [["devices", devices.error], ["alerts", alerts.error], ["software", software.error], ["hardware", hardware.error], ["connections", connections.error], ["agents", agents.error]] as const) {
    if (error) await fail(`infrastructure.${where}_failed`, error, t);
  }
  // Metingen zijn aanvullend: ontbreken ze, dan staat er een streepje en geen fout.
  if (latest.error) await logError("infrastructure.metrics_failed", latest.error);

  const load = new Map<string, { cpu?: number; memory?: number; at?: string }>();
  for (const row of (latest.error ? [] : latest.data) as Latest[]) {
    const entry = load.get(row.component_id) ?? {};
    if (row.metric === "cpu_percent") entry.cpu = Number(row.value);
    if (row.metric === "memory_percent") entry.memory = Number(row.value);
    if (!entry.at || row.recorded_at > entry.at) entry.at = row.recorded_at;
    load.set(row.component_id, entry);
  }
  const openAlerts = alerts.data as AlertRow[];
  const alertsByDevice = new Map<string, AlertRow[]>();
  for (const alert of openAlerts) alertsByDevice.set(alert.component_id, [...(alertsByDevice.get(alert.component_id) ?? []), alert]);

  const assets: ExplorerAsset[] = (devices.data as DeviceRow[]).map((row) => {
    const own = alertsByDevice.get(row.id) ?? [];
    return {
      id: row.id, name: row.name, type: row.type, health: toHealth(row.health), healthRank: row.health_rank ?? 99,
      ip: row.ip_address ? String(row.ip_address) : null, location: row.location,
      cpu: load.get(row.id)?.cpu, memory: load.get(row.id)?.memory,
      alerts: own.length, critical: own.filter((alert) => alert.severity === "critical").length,
    };
  });
  const expiring = (devices.data as DeviceRow[]).filter((row) => row.status !== "retired" && warrantyState(row.warranty_until) === "binnenkort").length;
  const classes = summarizeClasses(assets);
  const health = Object.fromEntries(HEALTH_ORDER.map((key) => [key, assets.filter((asset) => asset.health === key).length])) as Record<Health, number>;
  const needle = params.q.toLowerCase();
  const visible = sortAssets(assets.filter((asset) => (!params.klasse || assetClass(asset.type) === params.klasse)
    && (!params.status || asset.health === params.status)
    && (!needle || `${asset.name} ${asset.ip ?? ""} ${asset.location ?? ""}`.toLowerCase().includes(needle))), params.sort);
  const shown = visible.slice(0, LIST_LIMIT);
  const filtered = !!(params.klasse || params.status || params.q);

  const selected = params.asset ? await loadDetail(params.asset) : null;
  // Zonder gekozen apparaat laat het paneel de omgeving zien: de laatste gebeurtenissen en inventarisaties.
  const activity = selected ? null : await loadActivity();

  async function loadDetail(id: string) {
    const [device, events, softwareCount, hardwareCount, linkCount] = await Promise.all([
      supabase.from("device_overview").select("id,name,type,health,health_rank,ip_address,location,status,warranty_until,hostname,criticality,owner_name,os_or_version,vendor,model,heartbeat_at,monitoring_source,is_outdated,department,description")
        .eq("org_id", orgId).eq("id", id).maybeSingle(),
      supabase.from("infrastructure_events").select("id,component_id,event_type,severity,message,source,created_at").eq("org_id", orgId).eq("component_id", id)
        .order("created_at", { ascending: false }).limit(6),
      supabase.from("software_inventory").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("component_id", id),
      supabase.from("hardware_inventory").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("component_id", id),
      supabase.from("topology_connections").select("id", { count: "exact", head: true }).eq("org_id", orgId).or(`source_component_id.eq.${id},target_component_id.eq.${id}`),
    ]);
    const error = device.error ?? events.error ?? softwareCount.error ?? hardwareCount.error ?? linkCount.error;
    if (error) await fail("infrastructure.detail_failed", error, t);
    if (!device.data) return { missing: true as const };
    return {
      missing: false as const, device: device.data as unknown as Detail, events: (events.data ?? []) as MonitoringEvent[],
      software: softwareCount.count ?? 0, hardware: hardwareCount.count ?? 0, links: linkCount.count ?? 0,
    };
  }
  async function loadActivity() {
    const [events, scans] = await Promise.all([
      supabase.from("infrastructure_events").select("id,component_id,event_type,severity,message,source,created_at").eq("org_id", orgId)
        .not("component_id", "is", null).order("created_at", { ascending: false }).limit(8),
      supabase.from("inventory_scans").select("id,component_id,source,software_count,scanned_at").eq("org_id", orgId).order("scanned_at", { ascending: false }).limit(5),
    ]);
    if (events.error ?? scans.error) await fail("infrastructure.activity_failed", events.error ?? scans.error, t);
    return { events: (events.data ?? []) as MonitoringEvent[], scans: (scans.data ?? []) as Scan[] };
  }

  const names = new Map(assets.map((asset) => [asset.id, asset.name]));
  const href = (change: Partial<ExplorerParams>) => explorerHref(params, change);
  const groups = params.klasse
    ? [{ key: params.klasse, label: ASSET_CLASSES.find((item) => item.key === params.klasse)!.label, rows: shown }]
    : ASSET_CLASSES.map((item) => ({ key: item.key, label: item.label, rows: shown.filter((asset) => assetClass(asset.type) === item.key) })).filter((group) => group.rows.length);
  const columns = 6;

  // Een lege productieomgeving krijgt alleen de uitleg; een verkenner met lege kolommen zegt niets.
  if (environment === "production" && assets.length === 0) return <EmptyProduction role={role} />;

  return <div className="space-y-4">

    <section className="explorer-ribbon" aria-labelledby="omgeving-kop">
      <div className="ribbon-state">
        <h2 id="omgeving-kop" className="sr-only">{t("Toestand van de omgeving")}</h2>
        <p className="ribbon-total"><Link href={INVENTORY}><b>{assets.length}</b> {t.plural(assets.length, "apparaat", "apparaten")}</Link></p>
        <p className="ribbon-note">{environment === "demo" ? t("Fictieve demo-inventaris met gesimuleerde metingen.") : t("Een apparaat telt pas als online wanneer dat is gemeten.")}</p>
      </div>
      <div className="ribbon-health">
        <div className="ribbon-bar" role="img" aria-label={HEALTH_ORDER.filter((key) => health[key]).map((key) => `${health[key]} ${t(HEALTH[key].label).toLowerCase()}`).join(", ") || t("Geen apparaten")}>
          {HEALTH_ORDER.map((key) => health[key] ? <i key={key} className={`hb-${key}`} style={{ flexGrow: health[key] }} /> : null)}
        </div>
        <ul className="ribbon-legend">
          {HEALTH_ORDER.map((key) => <li key={key}>
            <Link href={href({ status: params.status === key ? "" : key, asset: "" })} aria-current={params.status === key ? "true" : undefined} prefetch={false}>
              <span className={`legend-key hb-${key}`} aria-hidden="true" />{t(HEALTH[key].label)} <b>{health[key]}</b>
            </Link>
          </li>)}
        </ul>
      </div>
      <dl className="ribbon-readings">
        <div><dt>{t("Open alerts")}</dt><dd><Link href="/alerts" className={openAlerts.some((alert) => alert.severity === "critical") ? "is-critical" : openAlerts.length ? "is-warning" : ""}>{openAlerts.length}</Link></dd></div>
        <div><dt>{t("Agents")}</dt><dd><Link href="/infrastructure/discovery">{agents.data?.length ?? 0}</Link></dd></div>
        <div><dt>{t("Hardware")}</dt><dd><Link href={`${INVENTORY}?hardware=1`}>{hardware.count ?? 0}</Link></dd></div>
        <div><dt>{t("Software")}</dt><dd><Link href="/infrastructure/software">{software.count ?? 0}</Link></dd></div>
        <div><dt>{t("Einde garantie")}</dt><dd><Link href={`${INVENTORY}?garantie=binnenkort&sort=warranty_until`} title={t("Garantie loopt binnen 90 dagen af")}>{expiring}</Link></dd></div>
        <div><dt>{t("Verbindingen")}</dt><dd><Link href="/infrastructure/network">{connections.count ?? 0}</Link></dd></div>
      </dl>
    </section>

    <div className={`explorer${selected ? " has-selection" : ""}`}>
      <nav className="class-rail" aria-label={t("Klassen")}>
        <p className="rail-title">{t("Klassen")}</p>
        <ul>
          <li><Link href={href({ klasse: "", asset: "" })} aria-current={!params.klasse ? "page" : undefined} prefetch={false}>
            <span className="rail-name">{t("Alle infrastructuur")}</span><span className="rail-count">{assets.length}</span>
          </Link></li>
          {classes.map((item) => <li key={item.key}>
            <Link href={href({ klasse: item.key, asset: "" })} aria-current={params.klasse === item.key ? "page" : undefined} prefetch={false} className={item.total ? undefined : "is-empty"}>
              <span className="rail-name">{t(item.label)}</span>
              <span className="rail-count">{item.total}</span>
              {item.total > 0 && <span className="rail-health" aria-hidden="true">{HEALTH_ORDER.map((key) => item.health[key] ? <i key={key} className={`hb-${key}`} style={{ flexGrow: item.health[key] }} /> : null)}</span>}
              {item.alerts > 0 && <span className="rail-alerts">{t.plural(item.alerts, "1 alert", "{n} alerts")}</span>}
            </Link>
          </li>)}
        </ul>
      </nav>

      <section className="asset-browser" aria-labelledby="apparaten-kop">
        <div className="browser-head">
          <h2 id="apparaten-kop">{params.klasse ? t(ASSET_CLASSES.find((item) => item.key === params.klasse)!.label) : t("Alle infrastructuur")}<span className="count">{visible.length}</span></h2>
          <form method="get" action="/infrastructure" className="browser-tools" role="search" aria-label={t("Apparaten filteren")}>
            {params.klasse && <input type="hidden" name="klasse" value={params.klasse} />}
            {params.status && <input type="hidden" name="status" value={params.status} />}
            <input name="q" defaultValue={params.q} maxLength={100} placeholder={t("Naam, IP-adres of locatie")} className="input" aria-label={t("Zoek apparaat")} />
            <select name="sort" defaultValue={params.sort} className="input w-auto" aria-label={t("Sorteren op")}>
              {(Object.keys(EXPLORER_SORTS) as ExplorerSort[]).map((key) => <option key={key} value={key}>{t(EXPLORER_SORTS[key])}</option>)}
            </select>
            <button className="btn">{t("Toon")}</button>
            {filtered && <Link href={explorerHref({ klasse: "", status: "", q: "", sort: params.sort, asset: "" })} className="btn" prefetch={false}>{t("Wissen")}</Link>}
          </form>
        </div>
        {params.status && <p className="browser-filter">{t("Alleen met status {status}.", { status: t(HEALTH[params.status].label).toLowerCase() })} <Link href={href({ status: "", asset: "" })} prefetch={false}>{t("Toon alle statussen")}</Link></p>}
        <div className="queue-scroll browser-scroll" tabIndex={0} role="region" aria-label={t("Apparatenlijst")}>
          <table className="data-table asset-table">
            <thead><tr>
              <th scope="col">{t("Status")}</th><th scope="col">{t("Apparaat")}</th><th scope="col" className="hide-sm">{t("IP-adres")}</th>
              <th scope="col" className="hide-md">{t("Locatie")}</th><th scope="col" className="hide-sm">{t("Belasting")}</th><th scope="col" className="num">{t("Alerts")}</th>
            </tr></thead>
            {groups.map((group) => <tbody key={group.key}>
              {!params.klasse && <tr className="group-row"><th scope="colgroup" colSpan={columns}>{t(group.label)}<span className="count">{group.rows.length}</span></th></tr>}
              {group.rows.map((asset) => {
                const current = params.asset === asset.id;
                const sev = asset.health === "offline" || asset.critical ? "critical" : asset.health === "unknown" || asset.alerts ? "warning" : undefined;
                return <tr key={asset.id} data-sev={sev} aria-current={current ? "true" : undefined} className={current ? "is-selected" : undefined}>
                  <td><HealthStatus health={asset.health} /></td>
                  <td><Link href={href({ asset: current ? "" : asset.id })} prefetch={false} className="asset-name">{asset.name}</Link><span className="sub">{TYPES[asset.type] ? t(TYPES[asset.type]) : asset.type}</span></td>
                  <td className="hide-sm mono">{asset.ip ?? <span className="text-mu">—</span>}</td>
                  <td className="hide-md">{asset.location ?? <span className="text-mu">—</span>}</td>
                  <td className="hide-sm"><span className="load-pair"><LoadMeter value={asset.cpu} t={t} label="CPU" compact /><LoadMeter value={asset.memory} t={t} label="MEM" compact /></span></td>
                  <td className="num mono">{asset.alerts ? <span className={asset.critical ? "alert-count is-critical" : "alert-count"}>{asset.alerts}</span> : <span className="text-mu">0</span>}</td>
                </tr>;
              })}
            </tbody>)}
            {!shown.length && <tbody><tr><td colSpan={columns} className="text-mu">{assets.length ? t("Geen apparaten gevonden met deze filters.") : t("Er staan nog geen apparaten in deze omgeving.")}</td></tr></tbody>}
          </table>
        </div>
        {visible.length > shown.length && <p className="browser-foot">{t("De lijst toont de eerste {n}. Verfijn de filters of open de volledige inventaris.", { n: LIST_LIMIT })} <Link href={INVENTORY}>{t("Inventaris")}</Link></p>}
      </section>

      <aside className="inspector" aria-labelledby="inspector-kop">
        {selected?.missing === false ? <AssetInspector detail={selected} alerts={alertsByDevice.get(selected.device.id) ?? []} load={load.get(selected.device.id)} close={href({ asset: "" })} editor={canEdit(role)} t={t} />
          : selected?.missing ? <div className="inspector-body">
            <h2 id="inspector-kop">{t("Apparaat niet gevonden")}</h2>
            <p className="text-sm text-mu">{t("Dit apparaat bestaat niet (meer) in deze omgeving.")}</p>
            <Link href={href({ asset: "" })} className="btn" prefetch={false}>{t("Sluiten")}</Link>
          </div>
          : <div className="inspector-body is-idle">
            <h2 id="inspector-kop">{t("Omgeving")}</h2>
            <p className="text-sm text-mu">{t("Kies een apparaat in de lijst voor status, belasting, alerts en gebeurtenissen.")}</p>
            <h3 className="inspector-section">{t("Recente gebeurtenissen")}</h3>
            {activity?.events.length ? <ul className="feed is-compact">{activity.events.map((event) => <li key={event.id}>
              <time dateTime={event.created_at}>{when(t, event.created_at)}</time>
              <span className="node"><Status severity={eventSeverity(event.severity)} label={null} /></span>
              <span>{event.component_id ? <Link href={href({ asset: event.component_id })} prefetch={false}>{event.message}</Link> : event.message}<small>{event.component_id ? names.get(event.component_id) ?? t("Apparaat") : t("Infrastructuur")}</small></span>
            </li>)}</ul> : <p className="text-sm text-mu">{t("Er zijn nog geen infrastructuurgebeurtenissen.")}</p>}
            <h3 className="inspector-section">{t("Laatste inventarisaties")}</h3>
            {activity?.scans.length ? <ul className="feed is-compact">{activity.scans.map((scan) => <li key={scan.id}>
              <time dateTime={scan.scanned_at}>{when(t, scan.scanned_at)}</time>
              <span className="node"><Status severity="info" label={null} /></span>
              <span><Link href={href({ asset: scan.component_id })} prefetch={false}>{names.get(scan.component_id) ?? t("Apparaat")}</Link><small>{t("{n} software-items", { n: scan.software_count })} · {t(inventorySource(scan.source))}</small></span>
            </li>)}</ul> : <p className="text-sm text-mu">{t("Er zijn nog geen inventarisaties opgeslagen.")}</p>}
            <p className="inspector-links"><Link href="/infrastructure/history">{t("Volledige geschiedenis")}</Link><Link href="/infrastructure/monitoring">{t("Monitoring")}</Link></p>
          </div>}
      </aside>
    </div>
  </div>;
}

type Selected = { device: Detail; events: MonitoringEvent[]; software: number; hardware: number; links: number };

/** Het detailpaneel van één apparaat: wat het is, hoe het ervoor staat, wat er open staat en waar je verder kunt. */
function AssetInspector({ detail, alerts, load, close, editor, t }: { detail: Selected; alerts: AlertRow[]; load?: { cpu?: number; memory?: number; at?: string }; close: string; editor: boolean; t: T }) {
  const { device } = detail;
  const health = toHealth(device.health);
  const klasse = ASSET_CLASSES.find((item) => item.key === assetClass(device.type))!;
  const fact = (label: string, value: React.ReactNode, mono = false) => value ? <div><dt>{label}</dt><dd className={mono ? "mono" : undefined}>{value}</dd></div> : null;
  return <div className="inspector-body">
    <div className="inspector-head">
      <p className="inspector-kicker">{t(klasse.label)} · {TYPES[device.type] ? t(TYPES[device.type]) : device.type}</p>
      <h2 id="inspector-kop">{device.name}</h2>
      <div className="inspector-state"><HealthStatus health={health} />{device.is_outdated && <Status severity="warning" label={t("Verouderd")} />}</div>
      <Link href={close} className="inspector-close" prefetch={false} aria-label={t("Detailpaneel sluiten")}>×</Link>
    </div>
    <dl className="kv is-tight">
      {fact(t("IP-adres"), device.ip_address ? String(device.ip_address) : null, true)}
      {fact(t("Hostnaam"), device.hostname, true)}
      {fact(t("Locatie"), device.location)}
      {fact(t("Eigenaar"), device.owner_name)}
      {fact(t("Afdeling"), device.department)}
      {fact(t("Kriticiteit"), CRIT[device.criticality] ? t(CRIT[device.criticality]) : device.criticality)}
      {fact(t("Systeem"), device.os_or_version)}
      {fact(t("Fabrikant en model"), [device.vendor, device.model].filter(Boolean).join(" ") || null)}
      {fact(t("Garantie tot"), device.warranty_until ? <WarrantyDate until={device.warranty_until} retired={device.status === "retired"} t={t} /> : null)}
      {fact(t("Laatste heartbeat"), device.heartbeat_at ? <time dateTime={device.heartbeat_at} title={t.dateTime(device.heartbeat_at)}>{relativeTime(device.heartbeat_at, t)}</time> : t("geen heartbeat"))}
    </dl>

    <h3 className="inspector-section">{t("Belasting")}{load?.at && <time className="section-time" dateTime={load.at}>{relativeTime(load.at, t)}</time>}</h3>
    {load ? <div className="inspector-meters"><LoadMeter value={load.cpu} t={t} label="CPU" /><LoadMeter value={load.memory} t={t} label="MEM" /></div>
      : <p className="text-sm text-mu">{t("Geen CPU- of geheugenmeting in de afgelopen 24 uur.")}</p>}

    <h3 className="inspector-section">{t("Open alerts")}<span className="count">{alerts.length}</span></h3>
    {alerts.length ? <ul className="inspector-alerts">{alerts.slice(0, 6).map((alert) => <li key={alert.id} data-sev={alertSeverity(alert.severity)}>
      <Status severity={alertSeverity(alert.severity)} label={null} />
      <Link href={`/alerts?alert=${alert.id}`}>{alert.title}</Link>
      <time dateTime={alert.opened_at}>{relativeTime(alert.opened_at, t)}</time>
      <span className="sr-only">{ALERT_SEVERITY[alert.severity] ? t(ALERT_SEVERITY[alert.severity]) : alert.severity}</span>
    </li>)}</ul> : <p className="text-sm text-mu">{t("Geen open alerts voor dit apparaat.")}</p>}

    <h3 className="inspector-section">{t("Gebeurtenissen")}</h3>
    {detail.events.length ? <ul className="feed is-compact">{detail.events.map((event) => <li key={event.id}>
      <time dateTime={event.created_at}>{when(t, event.created_at)}</time>
      <span className="node"><Status severity={eventSeverity(event.severity)} label={null} /></span>
      <span>{event.message}</span>
    </li>)}</ul> : <p className="text-sm text-mu">{t("Nog geen gebeurtenissen voor dit apparaat.")}</p>}

    <h3 className="inspector-section">{t("Samenhang")}</h3>
    <ul className="inspector-relations">
      <li><Link href={TOPOLOGY + `?focus=${device.id}`}><b className="mono">{detail.links}</b> {t.plural(detail.links, "verbinding", "verbindingen")}</Link></li>
      <li><Link href={deviceHardwareHref(device.id)}><b className="mono">{detail.hardware}</b> {t("hardware-onderdelen")}</Link></li>
      <li><Link href={deviceHref(device.id)}><b className="mono">{detail.software}</b> {t("software-installaties")}</Link></li>
    </ul>

    <div className="inspector-actions">
      <Link href={deviceHref(device.id)} className="btn btn-primary">{editor ? t("Openen en bewerken") : t("Apparaat openen")}</Link>
      <Link href={`/alerts?q=${encodeURIComponent(device.name)}`} className="btn">{t("Alerts van dit apparaat")}</Link>
    </div>
  </div>;
}
