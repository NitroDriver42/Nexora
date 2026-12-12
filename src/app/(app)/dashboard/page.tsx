import Link from "next/link";
import EmptyProduction from "@/components/EmptyProduction";
import Icon from "@/components/Icon";
import Status, { HealthStatus } from "@/components/Status";
import { eventSeverity, prioritySeverity, type Severity } from "@/lib/severity";
import { HEALTH, countHealth, dashboardSummary, toHealth, type Health } from "@/lib/health";
import { getContext } from "@/lib/org";
import { seriesFromRollup, type Period } from "@/lib/monitoring";
import { loadRollup } from "@/lib/metrics-server";
import { logError } from "@/lib/log";
import { PRIO_ORDER, TYPES, sourceLabel, type MonitoringEvent } from "@/lib/types";
import MonitoringPanel from "./MonitoringPanel";
import SubmitButton from "@/components/SubmitButton";
import { refreshDemoTelemetry } from "../actions";
import { m, type T } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

type Device = { id: string; name: string; type: string; health: Health; is_outdated: boolean; criticality: string; location_id: string | null };
type Issue = { key: string; severity: Severity; order: number; title: string; detail: string; href: string; componentId: string | null };
type AuditActivity = { id: number; record_id: string | null; action: string; table_name: string; created_at: string; new_data: Record<string, unknown> | null; old_data: Record<string, unknown> | null };

const BAR: Record<Health, string> = { online: "var(--ok)", maintenance: "var(--inf)", unknown: "var(--wa)", offline: "var(--da)", unmeasured: "var(--ln2)", retired: "var(--ln)" };
// In de donkere statusband: de lichtere statustinten, zodat elk segment afsteekt.
const CONSOLE_BAR: Record<Health, string> = { online: "var(--console-ok)", maintenance: "var(--console-inf)", unknown: "var(--console-wa)", offline: "var(--console-da)", unmeasured: "var(--console-unk)", retired: "var(--console-ln)" };
const periods = new Set<Period>(["1h", "6h", "24h", "7d", "30d"]);
const deviceHref = (id: string) => `/infrastructure/environment/${id}`;
const clock = (t: T, at: string) => t.time(at, { hour: "2-digit", minute: "2-digit" });
const day = (t: T, at: string) => t.date(at, { day: "numeric", month: "short" });
const isToday = (at: string) => new Date(at).toDateString() === new Date().toDateString();

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string; component?: string }> }) {
  const { range, component } = await searchParams;
  const period: Period = periods.has(range as Period) ? range as Period : "24h";
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  const componentsResult = await supabase.from("device_overview").select("id,name,type,health,is_outdated,criticality,location_id").eq("org_id", orgId).order("name");
  // Zonder apparatenlijst is geen enkel getal op deze pagina betrouwbaar: dan de foutpagina (met referentie).
  if (componentsResult.error) {
    await logError("dashboard.components_load_failed", componentsResult.error);
    throw new Error("De apparatenlijst kon niet worden geladen."); // alleen voor de log; de foutpagina toont een eigen tekst
  }
  const comps: Device[] = (componentsResult.data ?? []).map((item) => ({ ...item, health: toHealth(item.health) }));
  const ids = comps.map((item) => item.id);
  const selectedComponent = component && ids.includes(component) ? component : null;
  const none = Promise.resolve({ data: [], error: null });
  const [locationsResult, findingsResult, risksResult, eventResult, auditResult, rollup, alertsResult, pendingResult, appliedResult, rulesResult] = await Promise.all([
    ids.length ? supabase.from("locations").select("id,name").eq("org_id", orgId).order("name") : none,
    ids.length ? supabase.from("risk_findings").select("component_id,priority,title").eq("org_id", orgId) : none,
    ids.length ? supabase.from("risks").select("id,component_id,title,priority,status").eq("org_id", orgId).in("status", ["open", "in_progress"]) : none,
    ids.length ? supabase.from("infrastructure_events").select("id,component_id,severity,message,source,created_at").eq("org_id", orgId).order("created_at", { ascending: false }).limit(8) : none,
    ids.length ? supabase.from("audit_log").select("id,record_id,action,table_name,created_at,new_data,old_data").eq("org_id", orgId).order("created_at", { ascending: false }).limit(6) : none,
    ids.length ? loadRollup(supabase, orgId, ["cpu_percent", "memory_percent", "network_in_mbps", "network_out_mbps"], period, selectedComponent) : Promise.resolve([]),
    ids.length ? supabase.from("alerts").select("severity").eq("org_id", orgId).neq("status", "resolved").is("suppressed_reason", null).limit(1000) : none,
    // Automatisering: dezelfde tabellen als de pagina Automatisering, alleen tellers en de nieuwste voorstellen.
    supabase.from("automation_tasks").select("id,title,component_id,created_at", { count: "exact" }).eq("org_id", orgId).eq("status", "pending").order("created_at", { ascending: false }).limit(4),
    supabase.from("automation_tasks").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "applied"),
    supabase.from("automation_rules").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("enabled", true),
  ]);
  // Ontbrekende onderdelen benoemen in plaats van nullen tonen.
  const sections = [[m("locaties"), locationsResult], [m("bevindingen"), findingsResult], [m("risico's"), risksResult], [m("gebeurtenissen"), eventResult], [m("activiteit"), auditResult], [m("alerts"), alertsResult], [m("automatisering"), pendingResult], [m("uitgevoerde voorstellen"), appliedResult], [m("regels"), rulesResult]] as const;
  const unavailable: string[] = sections.filter(([, result]) => result.error).map(([label]) => t(label));
  for (const [label, result] of sections) if (result.error) await logError("dashboard.section_load_failed", result.error, { section: label });
  if (rollup === null) unavailable.push(t("metingen"));

  const names = Object.fromEntries(comps.map((item) => [item.id, item.name]));
  const locations = (locationsResult.data ?? []) as { id: string; name: string }[];
  const locationName = Object.fromEntries(locations.map((item) => [item.id, item.name]));
  const byLocation = (locationId: string | null) => locationId ? locationName[locationId] ?? null : null;
  const counts = countHealth(comps);
  const outdated = comps.filter((item) => item.is_outdated).length;
  const activeAlerts = (alertsResult.data ?? []) as { severity: string }[];
  const criticalAlerts = activeAlerts.filter((alert) => alert.severity === "critical").length;

  // Wat aandacht vraagt: offline en onbekende apparaten, daarna open risico's en bevindingen op ernst.
  const issues: Issue[] = [
    ...comps.filter((item) => item.health === "offline" || item.health === "unknown").map((item) => ({
      key: `status-${item.id}`, severity: HEALTH[item.health].severity, order: item.health === "offline" ? 0 : 1, title: item.health === "offline" ? t("{name} is offline", { name: item.name }) : t("Status van {name} is onbekend", { name: item.name }),
      detail: [t.loose(TYPES[item.type] ?? item.type), byLocation(item.location_id)].filter(Boolean).join(" · "), href: deviceHref(item.id), componentId: item.id,
    })),
    ...((risksResult.data ?? []) as { id: string; component_id: string | null; title: string; priority: string }[]).map((risk) => ({
      key: `risk-${risk.id}`, severity: prioritySeverity(risk.priority), order: 1 + (PRIO_ORDER[risk.priority] ?? 3), title: risk.title,
      detail: risk.component_id && names[risk.component_id] ? `${t("Risico")} · ${names[risk.component_id]}` : t("Risico"), href: "/risks", componentId: risk.component_id,
    })),
    ...((findingsResult.data ?? []) as { component_id: string | null; priority: string | null; title: string | null }[]).filter((finding) => finding.title).map((finding, index) => ({
      key: `finding-${finding.component_id}-${index}`, severity: prioritySeverity(finding.priority ?? "normal"), order: 1 + (PRIO_ORDER[finding.priority ?? "normal"] ?? 3), title: finding.title!,
      detail: finding.component_id && names[finding.component_id] ? `${t("Bevinding")} · ${names[finding.component_id]}` : t("Bevinding"), href: finding.component_id ? deviceHref(finding.component_id) : "/risks", componentId: finding.component_id,
    })),
  ].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, t.locale));
  const critical = issues.filter((issue) => issue.severity === "critical").length;
  const warnings = issues.filter((issue) => issue.severity === "warning").length;

  const offlineLocations = [...new Set(comps.filter((item) => item.health === "offline").map((item) => byLocation(item.location_id)))].filter((name) => name !== null);
  // Een offline apparaat zonder locatie: dan is "allemaal in ..." niet waar.
  const everyOfflineLocated = comps.every((item) => item.health !== "offline" || byLocation(item.location_id));
  const summary = dashboardSummary(counts, critical - counts.offline, warnings - counts.unknown, everyOfflineLocated ? offlineLocations : [], t);

  const events = (eventResult.data ?? []) as Pick<MonitoringEvent, "id" | "component_id" | "severity" | "message" | "source" | "created_at">[];
  const audits = (auditResult.data ?? []) as AuditActivity[];
  const auditLabel = (row: AuditActivity) => {
    const data = row.new_data ?? row.old_data ?? {};
    return `${row.action === "INSERT" ? t("Toegevoegd") : row.action === "UPDATE" ? t("Gewijzigd") : t("Verwijderd")}: ${String(data.name ?? data.title ?? row.table_name)}`;
  };
  const rows = rollup ?? [];
  const charts = [
    { title: t("CPU en geheugen"), unit: "%", note: selectedComponent ? names[selectedComponent] : t("gemiddeld over apparaten"), series: seriesFromRollup(rows, [{ key: "cpu_percent", label: "CPU", color: "", field: "avg_value" }, { key: "memory_percent", label: t("Geheugen"), color: "", field: "avg_value" }]) },
    { title: t("Netwerkverkeer"), unit: "Mb/s", note: selectedComponent ? names[selectedComponent] : t("totaal over apparaten"), series: seriesFromRollup(rows, [{ key: "network_in_mbps", label: t("Inkomend"), color: "", field: "total_value" }, { key: "network_out_mbps", label: t("Uitgaand"), color: "", field: "total_value" }]) },
  ];
  const byType = Object.entries(comps.reduce<Record<string, number>>((all, item) => ({ ...all, [item.type]: (all[item.type] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const maxType = Math.max(1, ...byType.map(([, n]) => n));
  const when = (at: string) => isToday(at) ? clock(t, at) : day(t, at);

  const pendingTasks = (pendingResult.data ?? []) as { id: string; title: string; component_id: string | null; created_at: string }[];
  const flow = { pending: pendingResult.count ?? pendingTasks.length, applied: appliedResult.count ?? 0, rules: rulesResult.count ?? 0 };
  const healthOrder: Health[] = ["offline", "unknown", "maintenance", "online", "unmeasured"];
  const stamp = t.time(new Date(), { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });

  return <>
    <header className="page-heading">
      <div>
        <h1>{t("Overzicht")}</h1>
        <p className="page-meta"><span><span className="mono">{t.num(comps.length)}</span> {comps.length === 1 ? t("apparaat") : t("apparaten")}</span>{locations.length > 0 && <span><span className="mono">{locations.length}</span> {locations.length === 1 ? t("locatie") : t("locaties")}</span>}<span>{t("Stand van")} <time className="mono">{stamp}</time></span></p>
      </div>
      {role === "admin" && environment === "demo" && <form action={refreshDemoTelemetry}><SubmitButton className="btn">{t("Demodata verversen")}</SubmitButton></form>}
    </header>
    {unavailable.length > 0 && <p role="alert" className="flash mb-4 text-sm">{t("Niet alle gegevens konden worden geladen ({list}). Deze onderdelen kunnen leeg of onvolledig lijken; vernieuw de pagina of probeer het later opnieuw.", { list: unavailable.join(", ") })}</p>}
    {comps.length === 0 ? (environment === "production"
      ? <EmptyProduction role={role} />
      : <p className="card text-sm">{t("Geen fictieve apparaten beschikbaar. Een beheerder kan de demodata verversen.")}</p>) : <div className="space-y-5">

      <section className={`console is-${summary.severity}`} aria-labelledby="samenvatting">
        <div className="console-state summary">
          <h2 id="samenvatting"><Status severity={summary.severity} label={null} />{summary.title}</h2>
          {summary.text && <p>{summary.text}</p>}
          {issues.length > 0 && <a href="#aandacht" className="console-link">{t("Bekijk wat aandacht vraagt")}</a>}
        </div>
        <div className="console-readouts">
          <Link href="/alerts" className={`console-cell ${criticalAlerts ? "is-critical" : activeAlerts.length ? "is-warning" : ""}`}><span className="console-label"><Icon name="bell" />{t("Alerts")}</span><span className="console-value">{activeAlerts.length}</span><span className="console-note">{activeAlerts.length ? `${t("{n} kritiek", { n: criticalAlerts })} · ${t.plural(activeAlerts.length - criticalAlerts, "{n} waarschuwing§een", "{n} waarschuwing§meer")}` : t("geen actieve alerts")}</span></Link>
          <a href="#aandacht" className={`console-cell ${critical ? "is-critical" : warnings ? "is-warning" : ""}`}><span className="console-label"><Icon name="warning" />{t("Aandacht")}</span><span className="console-value">{issues.length}</span><span className="console-note">{t("{n} kritiek", { n: critical })} · {t.plural(warnings, "{n} waarschuwing§een", "{n} waarschuwing§meer")}{issues.length - critical - warnings ? ` · ${t("{n} overig", { n: issues.length - critical - warnings })}` : ""}</span></a>
          <Link href="/infrastructure/environment?status=offline" className={`console-cell ${counts.offline ? "is-critical" : ""}`}><span className="console-label"><Icon name="critical" />{t("Offline")}</span><span className="console-value">{counts.offline}</span><span className="console-note">{counts.unknown ? t("en {n} onbekend", { n: counts.unknown }) : counts.offline ? (everyOfflineLocated && offlineLocations.length === 1 ? offlineLocations[0] : t("meerdere locaties")) : counts.measured ? t("geen storing") : t("niets gemeten")}</span></Link>
          <Link href="/infrastructure/environment?status=unmeasured" className="console-cell"><span className="console-label"><Icon name="monitor" />{t("Gemeten")}</span><span className="console-value">{counts.measured}<small>/ {counts.inUse}</small></span><span className="console-note">{counts.unmeasured ? t("{n} niet gemeten", { n: counts.unmeasured }) : counts.inUse ? t("geen apparaat zonder meting") : t("geen apparaten in gebruik")}</span></Link>
          <Link href="/infrastructure/software" className={`console-cell ${outdated ? "is-warning" : ""}`}><span className="console-label"><Icon name="clock" />{t("Verouderd")}</span><span className="console-value">{outdated}</span><span className="console-note">{t("software of firmware")}</span></Link>
          <Link href="/automation" className={`console-cell ${flow.pending ? "is-warning" : ""}`}><span className="console-label"><Icon name="automation" />{t("Voorstellen")}</span><span className="console-value">{flow.pending}</span><span className="console-note">{t("wacht op goedkeuring")}</span></Link>
        </div>
        <div className="console-health">
          <span className="console-label">{t.plural(counts.inUse, "Status van {n} apparaat in gebruik", "Status van {n} apparaten in gebruik")}</span>
          <div className="health-bar" aria-hidden="true">{healthOrder.map((health) => counts[health] ? <i key={health} style={{ flexGrow: counts[health], background: CONSOLE_BAR[health] }} /> : null)}</div>
          <div className="health-legend">{healthOrder.map((health) => <Link key={health} href={`/infrastructure/environment?status=${health}`}><i style={{ background: CONSOLE_BAR[health] }} aria-hidden="true" />{t(HEALTH[health].label)}<b>{counts[health]}</b></Link>)}</div>
        </div>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <div className="min-w-0 space-y-5">
          <section className="panel" id="aandacht" aria-labelledby="aandacht-kop">
            <div className="panel-head"><h2 id="aandacht-kop">{t("Wat aandacht vraagt")}<span className="count">{issues.length}</span></h2><Link href="/risks">{t("Alle risico's")}</Link></div>
            {issues.length ? <div className="overflow-x-auto"><table className="data-table">
              <thead><tr><th scope="col">{t("Ernst")}</th><th scope="col">{t("Melding")}</th><th scope="col" className="hide-sm">{t("Apparaat")}</th></tr></thead>
              <tbody>{issues.slice(0, 10).map((issue) => <tr key={issue.key} data-sev={issue.severity}>
                <td className="w-36"><Status severity={issue.severity} /></td>
                <td><Link href={issue.href}>{issue.title}</Link><span className="sub">{issue.detail}</span></td>
                <td className="hide-sm">{issue.componentId && names[issue.componentId] ? <Link href={deviceHref(issue.componentId)} className="mono">{names[issue.componentId]}</Link> : <span className="text-mu">—</span>}</td>
              </tr>)}</tbody>
            </table>{issues.length > 10 && <p className="border-t border-ln px-3 py-2 text-xs text-mu">{t("Nog {n} punten; zie Risico's en de apparatenlijst.", { n: issues.length - 10 })}</p>}</div>
              : <p className="panel-body text-sm text-mu">{t("Niets openstaand.")}</p>}
          </section>

          <section className="panel" aria-labelledby="locaties-kop">
            <div className="panel-head"><h2 id="locaties-kop">{t("Locaties")}</h2><Link href="/infrastructure/network">{t("Netwerk")}</Link></div>
            {locations.length ? locations.map((location) => {
              const here = comps.filter((item) => item.location_id === location.id);
              const parts = (Object.keys(BAR) as Health[]).map((health) => ({ health, n: here.filter((item) => item.health === health).length }));
              return <div key={location.id} className="location-row">
                <b>{location.name}</b><span className="mono text-mu">{here.length}</span>
                <div className="bar" aria-hidden="true">{parts.map((part) => part.n ? <i key={part.health} style={{ flexGrow: part.n, background: BAR[part.health] }} /> : null)}</div>
                <div className="counts">{parts.filter((part) => part.n).map((part) => <span key={part.health} className="inline-flex items-center gap-1"><HealthStatus health={part.health} /><span className="mono">{part.n}</span></span>)}</div>
              </div>;
            }) : <p className="panel-body text-sm text-mu">{t("Nog geen locaties vastgelegd.")}</p>}
          </section>
        </div>

        <aside className="min-w-0 space-y-5" aria-label={t("Activiteit en automatisering")}>
          <section className="panel" aria-labelledby="gebeurtenissen-kop">
            <div className="panel-head"><h2 id="gebeurtenissen-kop">{t("Gebeurtenissen")}</h2><Link href="/infrastructure/history">{t("Geschiedenis")}</Link></div>
            {events.length ? <ul className="feed">{events.map((event) => <li key={event.id}>
              <time dateTime={event.created_at}>{when(event.created_at)}</time>
              <span className="node"><Status severity={eventSeverity(event.severity)} label={null} /></span>
              <span><Link href={event.component_id ? deviceHref(event.component_id) : "/infrastructure/history"}>{event.message}</Link>
                <small>{event.component_id ? `${names[event.component_id] ?? t("Onbekend apparaat")} · ` : ""}{t(sourceLabel(event.source))}</small></span>
            </li>)}</ul>
              : audits.length ? <ul className="feed">{audits.map((audit) => <li key={audit.id}><time dateTime={audit.created_at}>{when(audit.created_at)}</time><span className="node"><Status severity="info" label={null} /></span><span><Link href="/audit">{auditLabel(audit)}</Link></span></li>)}</ul>
                : <p className="panel-body text-sm text-mu">{t("Nog geen gebeurtenissen.")}</p>}
          </section>

          <section className="panel" aria-labelledby="automatisering-kop">
            <div className="panel-head"><h2 id="automatisering-kop">{t("Automatisering")}</h2><Link href="/automation">{t("Alle voorstellen")}</Link></div>
            <div className="flow-counts">
              <Link href="/automation" className={flow.pending ? "is-waiting" : ""}><b>{flow.pending}</b><span>{t("wacht op goedkeuring")}</span></Link>
              <div><b>{flow.applied}</b><span>{t("uitgevoerd")}</span></div>
              <div><b>{flow.rules}</b><span>{flow.rules === 1 ? t("regel actief") : t("regels actief")}</span></div>
            </div>
            {pendingTasks.length ? <ul className="flow-list">{pendingTasks.map((task) => <li key={task.id}>
              <Link href="/automation">{task.title}</Link>
              <small>{task.component_id && names[task.component_id] ? `${names[task.component_id]} · ` : ""}{when(task.created_at)}</small>
              <span className="tag tag-wa">{t("Wacht")}</span>
            </li>)}</ul> : <p className="panel-body text-sm text-mu">{t("Geen voorstellen die op een besluit wachten.")}</p>}
          </section>

        </aside>
      </div>

      <section aria-labelledby="metingen-kop">
        <div className="section-head"><h2 id="metingen-kop">{t("Metingen")}</h2><Link href="/infrastructure/monitoring">{t("Alle metingen")}</Link></div>
        <MonitoringPanel period={period} selectedComponent={selectedComponent ?? "all"} devices={comps.map(({ id, name }) => ({ id, name }))} charts={charts} />
      </section>

      <section className="panel" aria-labelledby="typen-kop">
        <div className="panel-head"><h2 id="typen-kop">{t("Apparaten per type")}</h2><Link href="/infrastructure/environment">{t("Alle apparaten")}</Link></div>
        <div className="grid gap-x-8 px-4 py-1 md:grid-cols-2">{byType.map(([type, n]) => <div key={type} className="distribution-row"><span>{t.loose(TYPES[type] ?? type)}</span><div className="distribution-track" aria-hidden="true"><i style={{ width: `${(n / maxType) * 100}%` }} /></div><b>{n}</b></div>)}</div>
      </section>
    </div>}
  </>;
}
