import Link from "next/link";
import EmptyProduction from "@/components/EmptyProduction";
import Icon from "@/components/Icon";
import Status, { ComponentStatus, eventSeverity, prioritySeverity, type Severity } from "@/components/Status";
import { getContext } from "@/lib/org";
import { seriesFromRollup, type Period } from "@/lib/monitoring";
import { loadRollup } from "@/lib/metrics-server";
import { logError } from "@/lib/log";
import { PRIO_ORDER, TYPES, sourceLabel, type MonitoringEvent } from "@/lib/types";
import MonitoringPanel from "./MonitoringPanel";
import SubmitButton from "@/components/SubmitButton";
import { refreshDemoTelemetry } from "../actions";

type Device = { id: string; name: string; type: string; status: string; is_outdated: boolean; criticality: string; location_id: string | null };
type Issue = { key: string; severity: Severity; order: number; title: string; detail: string; href: string; componentId: string | null };
type AuditActivity = { id: number; record_id: string | null; action: string; table_name: string; created_at: string; new_data: Record<string, unknown> | null; old_data: Record<string, unknown> | null };

const periods = new Set<Period>(["1h", "6h", "24h", "7d", "30d"]);
const deviceHref = (id: string) => `/infrastructure/environment/${id}`;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("nl-NL")} ${n === 1 ? one : many}`;
const clock = (at: string) => new Date(at).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
const day = (at: string) => new Date(at).toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
const isToday = (at: string) => new Date(at).toDateString() === new Date().toDateString();

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string; component?: string }> }) {
  const { range, component } = await searchParams;
  const period: Period = periods.has(range as Period) ? range as Period : "24h";
  const { supabase, orgId, role, environment } = await getContext();
  const componentsResult = await supabase.from("components").select("id,name,type,status,is_outdated,criticality,location_id").eq("org_id", orgId).order("name");
  // Zonder apparatenlijst is geen enkel getal op deze pagina betrouwbaar: dan de foutpagina (met referentie).
  if (componentsResult.error) {
    await logError("dashboard.components_load_failed", componentsResult.error);
    throw new Error("De apparatenlijst kon niet worden geladen.");
  }
  const comps = (componentsResult.data ?? []) as Device[];
  const ids = comps.map((item) => item.id);
  const selectedComponent = component && ids.includes(component) ? component : null;
  const none = Promise.resolve({ data: [], error: null });
  const [locationsResult, findingsResult, risksResult, eventResult, auditResult, rollup, alertsResult] = await Promise.all([
    ids.length ? supabase.from("locations").select("id,name").eq("org_id", orgId).order("name") : none,
    ids.length ? supabase.from("risk_findings").select("component_id,priority,title").eq("org_id", orgId).in("component_id", ids) : none,
    ids.length ? supabase.from("risks").select("id,component_id,title,priority,status").eq("org_id", orgId).in("status", ["open", "in_progress"]) : none,
    ids.length ? supabase.from("infrastructure_events").select("id,component_id,severity,message,source,created_at").eq("org_id", orgId).order("created_at", { ascending: false }).limit(8) : none,
    ids.length ? supabase.from("audit_log").select("id,record_id,action,table_name,created_at,new_data,old_data").eq("org_id", orgId).order("created_at", { ascending: false }).limit(6) : none,
    ids.length ? loadRollup(supabase, orgId, ["cpu_percent", "memory_percent", "network_in_mbps", "network_out_mbps"], period, selectedComponent) : Promise.resolve([]),
    ids.length ? supabase.from("alerts").select("severity").eq("org_id", orgId).neq("status", "resolved").is("suppressed_reason", null).limit(1000) : none,
  ]);
  // Ontbrekende onderdelen benoemen in plaats van nullen tonen.
  const sections = [["locaties", locationsResult], ["bevindingen", findingsResult], ["risico's", risksResult], ["gebeurtenissen", eventResult], ["activiteit", auditResult], ["alerts", alertsResult]] as const;
  const unavailable: string[] = sections.filter(([, result]) => result.error).map(([label]) => label);
  for (const [label, result] of sections) if (result.error) await logError("dashboard.section_load_failed", result.error, { section: label });
  if (rollup === null) unavailable.push("metingen");

  const names = Object.fromEntries(comps.map((item) => [item.id, item.name]));
  const locations = (locationsResult.data ?? []) as { id: string; name: string }[];
  const locationName = Object.fromEntries(locations.map((item) => [item.id, item.name]));
  const byLocation = (locationId: string | null) => locationId ? locationName[locationId] ?? null : null;
  const count = (status: string) => comps.filter((item) => item.status === status).length;
  const online = count("active"), offline = count("offline"), maintenance = count("maintenance");
  const outdated = comps.filter((item) => item.is_outdated).length;
  const activeAlerts = (alertsResult.data ?? []) as { severity: string }[];
  const criticalAlerts = activeAlerts.filter((alert) => alert.severity === "critical").length;

  // Wat aandacht vraagt: offline apparaten, daarna open risico's en bevindingen op ernst.
  const issues: Issue[] = [
    ...comps.filter((item) => item.status === "offline").map((item) => ({
      key: `offline-${item.id}`, severity: "critical" as const, order: 0, title: `${item.name} is offline`,
      detail: [TYPES[item.type] ?? item.type, byLocation(item.location_id)].filter(Boolean).join(" · "), href: deviceHref(item.id), componentId: item.id,
    })),
    ...((risksResult.data ?? []) as { id: string; component_id: string | null; title: string; priority: string }[]).map((risk) => ({
      key: `risk-${risk.id}`, severity: prioritySeverity(risk.priority), order: 1 + (PRIO_ORDER[risk.priority] ?? 3), title: risk.title,
      detail: risk.component_id && names[risk.component_id] ? `Risico · ${names[risk.component_id]}` : "Risico", href: "/risks", componentId: risk.component_id,
    })),
    ...((findingsResult.data ?? []) as { component_id: string | null; priority: string | null; title: string | null }[]).filter((finding) => finding.title).map((finding, index) => ({
      key: `finding-${finding.component_id}-${index}`, severity: prioritySeverity(finding.priority ?? "normal"), order: 1 + (PRIO_ORDER[finding.priority ?? "normal"] ?? 3), title: finding.title!,
      detail: finding.component_id && names[finding.component_id] ? `Bevinding · ${names[finding.component_id]}` : "Bevinding", href: finding.component_id ? deviceHref(finding.component_id) : "/risks", componentId: finding.component_id,
    })),
  ].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "nl"));
  const critical = issues.filter((issue) => issue.severity === "critical").length;
  const warnings = issues.filter((issue) => issue.severity === "warning").length;

  // Eén zin bovenaan: wat is er aan de hand?
  const offlineLocations = [...new Set(comps.filter((item) => item.status === "offline").map((item) => byLocation(item.location_id)).filter(Boolean))];
  const summary: { severity: Severity; title: string; text: string } = offline > 0
    ? { severity: "critical", title: `${plural(offline, "apparaat is", "apparaten zijn")} offline`, text: `${offlineLocations.length === 1 ? `Allemaal in ${offlineLocations[0]}. ` : ""}Daarnaast ${plural(Math.max(critical - offline, 0), "ander kritiek punt", "andere kritieke punten")} en ${plural(warnings, "waarschuwing", "waarschuwingen")}.` }
    : critical + warnings > 0
      ? { severity: critical ? "critical" : "warning", title: `Geen storingen, wel ${plural(critical + warnings, "punt", "punten")} dat aandacht vraagt`, text: `${plural(critical, "kritiek punt", "kritieke punten")} en ${plural(warnings, "waarschuwing", "waarschuwingen")} bij risico's en bevindingen.` }
      : { severity: "ok", title: "Alles in orde", text: `Alle ${plural(online, "apparaat is", "apparaten zijn")} online${maintenance ? `; ${maintenance} in onderhoud` : ""}.` };

  const events = (eventResult.data ?? []) as Pick<MonitoringEvent, "id" | "component_id" | "severity" | "message" | "source" | "created_at">[];
  const audits = (auditResult.data ?? []) as AuditActivity[];
  const auditLabel = (row: AuditActivity) => {
    const data = row.new_data ?? row.old_data ?? {};
    return `${row.action === "INSERT" ? "Toegevoegd" : row.action === "UPDATE" ? "Gewijzigd" : "Verwijderd"}: ${String(data.name ?? data.title ?? row.table_name)}`;
  };
  const rows = rollup ?? [];
  const charts = [
    { title: "CPU en geheugen", unit: "%", note: selectedComponent ? names[selectedComponent] : "gemiddeld over apparaten", series: seriesFromRollup(rows, [{ key: "cpu_percent", label: "CPU", color: "", field: "avg_value" }, { key: "memory_percent", label: "Geheugen", color: "", field: "avg_value" }]) },
    { title: "Netwerkverkeer", unit: "Mb/s", note: selectedComponent ? names[selectedComponent] : "totaal over apparaten", series: seriesFromRollup(rows, [{ key: "network_in_mbps", label: "Inkomend", color: "", field: "total_value" }, { key: "network_out_mbps", label: "Uitgaand", color: "", field: "total_value" }]) },
  ];
  const byType = Object.entries(comps.reduce<Record<string, number>>((all, item) => ({ ...all, [item.type]: (all[item.type] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const maxType = Math.max(1, ...byType.map(([, n]) => n));
  const when = (at: string) => isToday(at) ? clock(at) : day(at);

  return <>
    <div className="page-heading">
      <div><h1>Overzicht</h1><p className="text-sm">{plural(comps.length, "apparaat", "apparaten")}{locations.length ? ` op ${plural(locations.length, "locatie", "locaties")}` : ""}</p></div>
      {role === "admin" && environment === "demo" && <form action={refreshDemoTelemetry}><SubmitButton className="btn">Demodata verversen</SubmitButton></form>}
    </div>
    {unavailable.length > 0 && <p role="alert" className="flash mb-4 text-sm">Niet alle gegevens konden worden geladen ({unavailable.join(", ")}). Deze onderdelen kunnen leeg of onvolledig lijken; vernieuw de pagina of probeer het later opnieuw.</p>}
    {comps.length === 0 ? (environment === "production"
      ? <EmptyProduction role={role} />
      : <p className="card text-sm">Geen fictieve apparaten beschikbaar. Een beheerder kan de demodata verversen.</p>) : <div className="space-y-4">

      <section className={`summary is-${summary.severity}`} aria-labelledby="samenvatting">
        <Status severity={summary.severity} label={null} />
        <div><h2 id="samenvatting">{summary.title}</h2><p>{summary.text}</p></div>
        {issues.length > 0 && <a href="#aandacht" className="btn">Bekijk wat aandacht vraagt</a>}
      </section>

      <div className="stat-grid">
        <Link href="/infrastructure/environment?status=active" className="stat-card healthy"><span className="stat-label"><Icon name="ok" />Online</span><div className="stat-value">{online}</div><div className="stat-note">van {comps.length}</div></Link>
        <Link href="/infrastructure/environment?status=offline" className={`stat-card ${offline ? "critical" : ""}`}><span className="stat-label"><Icon name="critical" />Offline</span><div className="stat-value">{offline}</div><div className="stat-note">{offlineLocations.length === 1 ? offlineLocations[0] : offline ? "meerdere locaties" : "geen storing"}</div></Link>
        <Link href="/infrastructure/environment?status=maintenance" className="stat-card"><span className="stat-label"><Icon name="info" />Onderhoud</span><div className="stat-value">{maintenance}</div><div className="stat-note">status onderhoud</div></Link>
        <Link href="/alerts" className={`stat-card ${criticalAlerts ? "critical" : activeAlerts.length ? "warning" : ""}`}><span className="stat-label"><Icon name="bell" />Alerts</span><div className="stat-value">{activeAlerts.length}</div><div className="stat-note">{activeAlerts.length ? `${criticalAlerts} kritiek · ${activeAlerts.length - criticalAlerts} waarschuwing` : "geen actieve alerts"}</div></Link>
        <a href="#aandacht" className={`stat-card ${critical + warnings ? "warning" : ""}`}><span className="stat-label"><Icon name="warning" />Aandacht</span><div className="stat-value">{issues.length}</div><div className="stat-note">{critical} kritiek · {warnings} waarschuwing{issues.length - critical - warnings ? ` · ${issues.length - critical - warnings} overig` : ""}</div></a>
        <Link href="/infrastructure/software" className={`stat-card ${outdated ? "warning" : ""}`}><span className="stat-label"><Icon name="clock" />Verouderd</span><div className="stat-value">{outdated}</div><div className="stat-note">software of firmware</div></Link>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="panel" id="aandacht" aria-labelledby="aandacht-kop">
          <div className="panel-head"><h2 id="aandacht-kop">Wat aandacht vraagt<span className="count">{issues.length}</span></h2><Link href="/risks">Alle risico&apos;s</Link></div>
          {issues.length ? <div className="overflow-x-auto"><table className="data-table">
            <thead><tr><th scope="col">Ernst</th><th scope="col">Melding</th><th scope="col" className="hide-sm">Apparaat</th></tr></thead>
            <tbody>{issues.slice(0, 8).map((issue) => <tr key={issue.key}>
              <td><Status severity={issue.severity} /></td>
              <td><Link href={issue.href}>{issue.title}</Link><span className="sub">{issue.detail}</span></td>
              <td className="hide-sm">{issue.componentId && names[issue.componentId] ? <Link href={deviceHref(issue.componentId)}>{names[issue.componentId]}</Link> : <span className="text-mu">—</span>}</td>
            </tr>)}</tbody>
          </table>{issues.length > 8 && <p className="border-t border-ln px-3 py-2 text-xs text-mu">Nog {issues.length - 8} punten; zie Risico&apos;s en de apparatenlijst.</p>}</div>
            : <p className="panel-body text-sm text-mu">Niets openstaand.</p>}
        </section>

        <section className="panel" aria-labelledby="gebeurtenissen-kop">
          <div className="panel-head"><h2 id="gebeurtenissen-kop">Gebeurtenissen</h2><Link href="/infrastructure/history">Geschiedenis</Link></div>
          {events.length ? <ul className="feed">{events.map((event) => <li key={event.id}>
            <time dateTime={event.created_at}>{when(event.created_at)}</time>
            <span><Status severity={eventSeverity(event.severity)} label={null} /><Link href={event.component_id ? deviceHref(event.component_id) : "/infrastructure/history"}>{event.message}</Link>
              <small>{event.component_id ? `${names[event.component_id] ?? "Onbekend apparaat"} · ` : ""}{sourceLabel(event.source)}</small></span>
          </li>)}</ul>
            : audits.length ? <ul className="feed">{audits.map((audit) => <li key={audit.id}><time dateTime={audit.created_at}>{when(audit.created_at)}</time><span><Link href="/audit">{auditLabel(audit)}</Link></span></li>)}</ul>
              : <p className="panel-body text-sm text-mu">Nog geen gebeurtenissen.</p>}
        </section>
      </div>

      <MonitoringPanel period={period} selectedComponent={selectedComponent ?? "all"} devices={comps.map(({ id, name }) => ({ id, name }))} charts={charts} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="panel" aria-labelledby="locaties-kop">
          <div className="panel-head"><h2 id="locaties-kop">Locaties</h2><Link href="/infrastructure/network">Netwerk</Link></div>
          {locations.length ? locations.map((location) => {
            const here = comps.filter((item) => item.location_id === location.id);
            const parts = (["active", "maintenance", "offline"] as const).map((status) => ({ status, n: here.filter((item) => item.status === status).length, color: status === "active" ? "var(--ok)" : status === "offline" ? "var(--da)" : "var(--inf)" }));
            const other = here.length - parts.reduce((sum, part) => sum + part.n, 0);
            return <div key={location.id} className="location-row">
              <b>{location.name}</b><span className="tabular text-mu">{plural(here.length, "apparaat", "apparaten")}</span>
              <div className="bar" aria-hidden="true">{parts.map((part) => part.n ? <i key={part.status} style={{ width: `${(part.n / Math.max(here.length, 1)) * 100}%`, background: part.color }} /> : null)}</div>
              <div className="counts">{parts.filter((part) => part.n).map((part) => <span key={part.status} className="inline-flex items-center gap-1"><ComponentStatus status={part.status} /><span className="tabular">{part.n}</span></span>)}{other > 0 && <span className="text-mu">{other} overig</span>}</div>
            </div>;
          }) : <p className="panel-body text-sm text-mu">Nog geen locaties vastgelegd.</p>}
        </section>
        <section className="panel" aria-labelledby="typen-kop">
          <div className="panel-head"><h2 id="typen-kop">Apparaten per type</h2><Link href="/infrastructure/environment">Alle apparaten</Link></div>
          <div className="px-4 pb-2">{byType.map(([type, n]) => <div key={type} className="distribution-row"><span>{TYPES[type] ?? type}</span><div className="distribution-track" aria-hidden="true"><i style={{ width: `${(n / maxType) * 100}%` }} /></div><b>{n}</b></div>)}</div>
        </section>
      </div>
    </div>}
  </>;
}
