import Link from "next/link";
import { getContext, getEnvironment } from "@/lib/org";
import { averageLatest, formatMetric, latestValues, periodStart, seriesFor, type Period } from "@/lib/monitoring";
import { logError } from "@/lib/log";
import { CRIT, PRIO_ORDER, TYPES, sourceLabel, tone, type Component, type Finding, type MetricSample, type MonitoringEvent, type Risk, type Workload } from "@/lib/types";
import MonitoringPanel from "./MonitoringPanel";
import SubmitButton from "@/components/SubmitButton";
import { refreshDemoTelemetry } from "../actions";
const METRIC_ROW_LIMIT = 1000;

type AuditActivity = { id: number; record_id: string | null; action: string; table_name: string; created_at: string; new_data: Record<string, unknown> | null; old_data: Record<string, unknown> | null };
const periods = new Set<Period>(["1h", "6h", "24h", "7d", "30d"]);
const num = (value: number | null, suffix = "") => value == null ? "—" : `${value.toLocaleString("nl-NL", { maximumFractionDigits: 1 })}${suffix}`;

function Stat({ label, value, note, tone: variant = "" }: { label: string; value: string | number; note: string; tone?: string }) {
  return <div className={`stat-card ${variant}`}><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></div>;
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string; component?: string; env?: string }> }) {
  const { range, component, env } = await searchParams;
  const period: Period = periods.has(range as Period) ? range as Period : "24h";
  const environment = await getEnvironment(env);
  const { supabase, org, orgId, role } = await getContext();
  const componentsResult = await supabase.from("components").select("*").eq("org_id", orgId).eq("is_demo", environment === "test").order("name");
  // Zonder apparatenlijst is geen enkel getal op deze pagina betrouwbaar: dan de foutpagina (met referentie).
  if (componentsResult.error) {
    await logError("dashboard.components_load_failed", componentsResult.error);
    throw new Error("De apparatenlijst kon niet worden geladen.");
  }
  const comps = (componentsResult.data ?? []) as Component[];
  const componentIds = comps.map((item) => item.id);
  const [findingsResult, risksResult, workloadsResult, eventResult, auditResult, samplesResult] = await Promise.all([
    componentIds.length ? supabase.from("risk_findings").select("*").eq("org_id", orgId).in("component_id", componentIds) : Promise.resolve({ data: [] }),
    componentIds.length ? supabase.from("risks").select("id,component_id,title,description,priority,status,recommendation,created_at").eq("org_id", orgId).in("component_id", componentIds).in("status", ["open", "in_progress"]) : Promise.resolve({ data: [] }),
    componentIds.length ? supabase.from("component_workloads").select("*").eq("org_id", orgId).in("component_id", componentIds) : Promise.resolve({ data: [] }),
    componentIds.length ? supabase.from("infrastructure_events").select("*").eq("org_id", orgId).in("component_id", componentIds).order("created_at", { ascending: false }).limit(8) : Promise.resolve({ data: [] }),
    componentIds.length
      ? supabase.from("audit_log").select("id,record_id,action,table_name,created_at,new_data,old_data").eq("org_id", orgId).in("record_id", componentIds).order("created_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: [] }),
    componentIds.length ? (() => {
      let query = supabase.from("metric_samples").select("*").eq("org_id", orgId).in("component_id", componentIds).gte("recorded_at", periodStart(period)).order("recorded_at", { ascending: false }).limit(METRIC_ROW_LIMIT);
      if (component && comps.some((item) => item.id === component)) query = query.eq("component_id", component);
      return query;
    })() : Promise.resolve({ data: [] }),
  ]);
  // Overige onderdelen mogen ontbreken, maar dan zeggen we dat in plaats van nullen te tonen.
  const sections = [["bevindingen", findingsResult], ["risico's", risksResult], ["services", workloadsResult], ["signalen", eventResult], ["activiteit", auditResult], ["telemetrie", samplesResult]] as const;
  const unavailable = sections.filter(([, result]) => "error" in result && result.error).map(([label]) => label);
  for (const [label, result] of sections) if ("error" in result && result.error) await logError("dashboard.section_load_failed", result.error, { section: label });
  const truncated = (samplesResult.data?.length ?? 0) >= METRIC_ROW_LIMIT;
  const selectedComponent = component && comps.some((item) => item.id === component) ? component : "all";
  const samples = ((samplesResult.data ?? []) as MetricSample[]).slice().reverse();
  const findings = ((findingsResult.data ?? []) as Finding[]).sort((a, b) => PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority]);
  const risks = (risksResult.data ?? []) as Risk[];
  const workloads = (workloadsResult.data ?? []) as Workload[];
  const events = (eventResult.data ?? []) as MonitoringEvent[];
  const audits = (auditResult.data ?? []) as AuditActivity[];
  const names = Object.fromEntries(comps.map((item) => [item.id, item.name]));
  const online = comps.filter((item) => item.status === "active").length;
  const offline = comps.filter((item) => item.status === "offline").length;
  const attention = comps.filter((item) => item.status === "maintenance" || item.is_outdated || item.criticality === "critical").length;
  const cpu = averageLatest(samples, "cpu_percent");
  const memory = averageLatest(samples, "memory_percent");
  const storageUsed = averageLatest(samples, "storage_used_percent");
  const latest = latestValues(samples);
  const storageTotal = latest.filter((sample) => sample.metric === "storage_total_gb").reduce((sum, sample) => sum + Number(sample.value), 0) || null;
  const network = latest.filter((sample) => sample.metric === "network_in_mbps" || sample.metric === "network_out_mbps").reduce((sum, sample) => sum + Number(sample.value), 0) || null;
  const activeConnections = latest.filter((sample) => sample.metric === "active_connections").reduce((sum, sample) => sum + Number(sample.value), 0) || null;
  const activeServices = workloads.filter((item) => item.status === "running").length;
  const byType = comps.reduce<Record<string, number>>((all, item) => ({ ...all, [item.type]: (all[item.type] ?? 0) + 1 }), {});
  const maxType = Math.max(1, ...Object.values(byType));
  const seriesByDevice = (definitions: { key: string; label: string }[]) => {
    const palette = ["#1d6fd1", "#c76a00", "#c0392b", "#2f8f5b", "#7a5fb0", "#5d6773"];
    const ids = [...new Set(samples.map((sample) => sample.component_id))];
    return ids.flatMap((id, index) => seriesFor(samples.filter((sample) => sample.component_id === id), definitions.map((definition, metricIndex) => ({
      ...definition, label: selectedComponent === "all" ? `${names[id] ?? "Onbekend"} · ${definition.label}` : definition.label,
      color: palette[(index * definitions.length + metricIndex) % palette.length],
    }))));
  };
  const charts = {
    resources: seriesByDevice([{ key: "cpu_percent", label: "CPU" }, { key: "memory_percent", label: "RAM" }]),
    network: seriesByDevice([{ key: "network_in_mbps", label: "Download" }, { key: "network_out_mbps", label: "Upload" }]),
    availability: seriesByDevice([{ key: "latency_ms", label: "Latency" }, { key: "packet_loss_percent", label: "Packet loss" }, { key: "uptime_percent", label: "Uptime" }]),
  };
  const auditLabel = (row: AuditActivity) => {
    const data = row.new_data ?? row.old_data ?? {};
    return `${row.action === "INSERT" ? "Toegevoegd" : row.action === "UPDATE" ? "Gewijzigd" : "Verwijderd"}: ${String(data.name ?? data.title ?? row.table_name)}`;
  };
  return <>
    {role === "admin" && environment === "test" && <form action={refreshDemoTelemetry} className="mb-3"><SubmitButton className="btn">Demodata verversen</SubmitButton></form>}
    <div className="page-heading"><div><p className="eyebrow">Operations overview · {environment === "test" ? "Demo-omgeving" : "Productieomgeving"}</p><h1>{org.name}</h1><p className="lead mb-0">{environment === "test" ? "Fictieve infrastructuur voor testen en demonstraties." : "Alleen werkelijk aangesloten en geregistreerde productieapparaten."}</p></div><Link href={`/infrastructure/topology?env=${environment}`} className="btn">Open topologie</Link></div>
    {unavailable.length > 0 && <p role="alert" className="card mt-4 border-wa bg-was text-sm">Niet alle gegevens konden worden geladen ({unavailable.join(", ")}). Deze onderdelen kunnen leeg of onvolledig lijken; vernieuw de pagina of probeer het later opnieuw.</p>}
    {truncated && <p role="status" className="card mt-4 text-sm">Grafieken tonen de laatste {METRIC_ROW_LIMIT.toLocaleString("nl-NL")} metingen van deze periode; oudere metingen zijn weggelaten. Kies een kortere periode of één apparaat voor het volledige beeld.</p>}
    {comps.length === 0 && <p className="card mt-4 text-sm">{environment === "production" ? "De productieomgeving is leeg: er zijn nog geen echte apparaten aangesloten." : "Geen fictieve apparaten beschikbaar."} <Link className="text-ac underline" href={`/infrastructure/topology?env=${environment}`}>Open de topologie</Link>.</p>}
    <section className="mt-4"><p className="section-kicker">Infrastructuur</p><div className="stat-grid">
      <Stat label="Geregistreerd" value={comps.length} note="apparaten en systemen" />
      <Stat label="Online" value={online} note="status actief" tone="healthy" />
      <Stat label="Offline" value={offline} note="vereist aandacht" tone={offline ? "critical" : ""} />
      <Stat label="Aandacht" value={attention} note="kritiek, onderhoud of verouderd" tone={attention ? "warning" : ""} />
      <Stat label="Netwerkbelasting" value={num(network, " Mb/s")} note="som van beschikbare samples" />
      <Stat label="Gem. CPU" value={formatMetric(cpu)} note="laatste meting per apparaat" />
      <Stat label="Gem. RAM" value={formatMetric(memory)} note="laatste meting per apparaat" />
      <Stat label="Opslag" value={storageTotal ? `${num(storageTotal, " GB")} · ${formatMetric(storageUsed)}` : "—"} note="capaciteit en gemiddeld gebruikt" />
      <Stat label="Actieve services" value={activeServices || "—"} note="handmatig of via integratie als actief" />
      <Stat label="Netwerkverbindingen" value={num(activeConnections)} note="laatste telemetrie" />
    </div></section>
    <MonitoringPanel period={period} selectedComponent={selectedComponent} devices={comps.map(({ id, name }) => ({ id, name }))} componentNames={names} charts={charts} />
    <div className="mt-4 grid gap-3 xl:grid-cols-[1.15fr_.85fr]">
      <section className="card"><div className="flex items-center justify-between"><div><p className="section-kicker">Inventaris</p><h2>Apparaten per categorie</h2></div><Link href="/infrastructure/environment" className="text-sm text-ac hover:underline">Alle apparaten</Link></div>
        {Object.entries(byType).map(([type, count]) => <div key={type} className="distribution-row"><span>{TYPES[type] ?? type}</span><div className="distribution-track"><i style={{ width: `${(count / maxType) * 100}%` }} /></div><b>{count}</b></div>)}
        {!comps.length && <p className="text-sm text-mu">Nog geen inventarisgegevens.</p>}
      </section>
      <section className="card"><div className="flex items-center justify-between"><div><p className="section-kicker">Risico&apos;s</p><h2>Prioriteit</h2></div><Link href="/risks" className="text-sm text-ac hover:underline">Alle risico&apos;s</Link></div>
        {[...findings, ...risks].slice(0, 5).map((item) => <Link href={item.component_id ? `/infrastructure/environment/${item.component_id}` : "/risks"} key={`${item.component_id}-${item.title}`} className="risk-row"><span className={`tag ${tone(item.priority)}`}>{CRIT[item.priority] ?? item.priority}</span><span>{item.title}</span></Link>)}
        {!findings.length && !risks.length && <p className="text-sm text-mu">Geen openstaande bevindingen of risico&apos;s.</p>}
      </section>
      <section className="card xl:col-span-2"><div className="flex items-center justify-between"><div><p className="section-kicker">Activiteit</p><h2>Recente wijzigingen en signalen</h2></div><Link href="/audit" className="text-sm text-ac hover:underline">Auditlog</Link></div>
        <div className="activity-list">{events.map((event) => <Link key={event.id} href={event.component_id ? `/infrastructure/environment/${event.component_id}` : "/infrastructure/topology"} className="activity-row"><span className={`status-dot ${event.severity === "critical" ? "is-critical" : event.severity === "warning" ? "is-warning" : ""}`} /><span><b>{event.message}</b><small>{sourceLabel(event.source)} · {new Date(event.created_at).toLocaleString("nl-NL")}</small></span></Link>)}
          {!events.length && audits.map((audit) => <Link key={audit.id} href={audit.table_name === "components" && audit.record_id ? `/infrastructure/environment/${audit.record_id}` : "/audit"} className="activity-row"><span className="status-dot" /><span><b>{auditLabel(audit)}</b><small>{new Date(audit.created_at).toLocaleString("nl-NL")}</small></span></Link>)}
          {!events.length && !audits.length && <p className="text-sm text-mu">Nog geen activiteiten geregistreerd.</p>}</div>
      </section>
    </div>
  </>;
}

