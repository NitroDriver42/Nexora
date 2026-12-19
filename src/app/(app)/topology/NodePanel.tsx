"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import KindIcon from "@/components/KindIcon";
import MetricChart from "@/components/MetricChart";
import Status, { ConnectionStatus, HealthStatus } from "@/components/Status";
import { Spinner } from "@/components/Loader";
import { useT } from "@/components/I18nProvider";
import type { T } from "@/lib/i18n";
import { HEALTH } from "@/lib/health";
import { relativeTime } from "@/lib/monitoring-status";
import { deviceHardwareHref, deviceHref } from "@/lib/routes";
import { CRIT } from "@/lib/types";
import { KINDS, RELATIONS, dependencyLayers, edgeTraffic, edgeUtilization, isDependencyEdge, type TopoEdge, type TopoNode, type TopologyModel } from "@/lib/topology-model";
import { METRIC_INFO, apiUrl, chartSeries, formatRate, formatValue, isFresh, scaleRate, type MetricKey, type TimeRange } from "@/lib/topology-metrics";
import { useTopologyApi } from "./useTopologyApi";
import type { NodeResponse, SeriesResponse } from "./api-types";

export type Latest = Record<string, { value: number; at: string; source: string }>;
type Remove = (record: NonNullable<TopoEdge["record"]>, description: string) => void;

const TABS = ["overzicht", "prestaties", "afhankelijkheden", "alerts", "gebeurtenissen", "metadata"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL = { overzicht: "Overzicht", prestaties: "Prestaties", afhankelijkheden: "Afhankelijkheden", alerts: "Alerts", gebeurtenissen: "Gebeurtenissen", metadata: "Metadata" } as const;

/** Herkomst van een waarde, altijd zichtbaar: gemeten, handmatig, demo of historisch. */
export function SourceTag({ source, at }: { source: string; at?: string | null }) {
  const t = useT();
  const text = source === "demo" ? t("Demodata") : source === "manual" ? t("Handmatig ingevoerd") : at && !isFresh(at) ? t("Historisch") : t("Gemeten");
  return <span className={`tag ${source === "demo" ? "tag-wa" : source === "manual" ? "" : at && !isFresh(at) ? "" : "tag-inf"}`}>{text}</span>;
}

export function metricText(latest: Latest | undefined, key: MetricKey, t: T) {
  const value = latest?.[key];
  return value ? formatValue(value.value, METRIC_INFO[key].unit, t) : null;
}

// Alleen wat het apparaat meldt, verschijnt: diensten, databases en clusters hebben hun eigen meetwaarden.
const KEY_METRICS: MetricKey[] = ["cpu_percent", "memory_percent", "latency_ms", "packet_loss_percent", "network_in_mbps", "network_out_mbps", "storage_used_percent", "temperature_c",
  "requests_per_second", "error_rate_percent", "response_time_ms", "query_latency_ms", "cache_hit_percent", "disk_iops", "pod_count", "container_restarts"];

export function NodePanel({ node, model, latest, range, refreshKey, editable, busy, onRemove, onSelect, onShowDependencies }: {
  node: TopoNode; model: TopologyModel; latest: Latest | undefined; range: TimeRange; refreshKey: number; editable: boolean; busy: boolean;
  onRemove: Remove; onSelect: (id: string) => void; onShowDependencies: (id: string) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("overzicht");
  const typeLabel = (n: TopoNode) => t(KINDS[n.kind].label);
  const name = (id: string) => model.byId.get(id)?.name ?? t("Onbekend apparaat");
  const deps = useMemo(() => model.edges.filter(isDependencyEdge), [model]);
  const layers = useMemo(() => dependencyLayers(deps, node.id), [deps, node.id]);
  const direct = model.edges.filter((e) => e.record && (e.source === node.id || e.target === node.id));

  if (!node.device) return <DerivedPanel node={node} model={model} onSelect={onSelect} />;
  const hit = [...layers.downstream.keys()];
  return <section className="topo-panel" aria-label={t("Geselecteerd apparaat")}>
    <header className="topo-panel-head">
      <span className="topo-panel-icon"><KindIcon kind={node.kind} /></span>
      <div className="min-w-0"><h2>{node.name}</h2><p className="text-xs text-mu">{typeLabel(node)}{node.location ? ` · ${node.location}` : ""}</p></div>
      <HealthStatus health={node.health} />
    </header>
    <div className="topo-tabs" role="tablist" aria-label={t("Onderdelen van het apparaat")}>
      {TABS.map((key) => <button key={key} type="button" role="tab" id={`tab-${key}`} aria-controls={`paneel-${key}`} aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)}
        onKeyDown={(event) => { if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return; const i = (TABS.indexOf(tab) + (event.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length; setTab(TABS[i]); document.getElementById(`tab-${TABS[i]}`)?.focus(); }}>
        {t(TAB_LABEL[key])}{key === "alerts" && node.alerts.open > 0 && <span className="count">{node.alerts.open}</span>}
      </button>)}
    </div>
    <div className="topo-panel-body" role="tabpanel" id={`paneel-${tab}`} aria-labelledby={`tab-${tab}`}>
      {tab === "overzicht" && <>
        <dl className="kv">
          <div><dt>{t("Type")}</dt><dd>{typeLabel(node)}</dd></div>
          <div><dt>{t("Status")}</dt><dd><HealthStatus health={node.health} /></dd></div>
          <div><dt>{t("Locatie")}</dt><dd>{node.location ?? <span className="text-mu">{t("Niet vastgelegd")}</span>}</dd></div>
          <div><dt>{t("Hostname")}</dt><dd className="mono">{node.hostname ?? <span className="text-mu">—</span>}</dd></div>
          <div><dt>{t("IP-adres")}</dt><dd className="mono">{node.ip ?? <span className="text-mu">—</span>}</dd></div>
          <div><dt>{t("Laatste update")}</dt><dd className="mono">{node.lastSeen ? relativeTime(node.lastSeen, t) : <span className="text-mu">{t("Nooit gemeten")}</span>}</dd></div>
        </dl>
        <h3 className="topo-panel-sub">{t("Belangrijkste metingen")}</h3>
        <KeyMetrics latest={latest} />
        <p className="mt-3 text-sm">{hit.length ? t.plural(hit.length, "Bij uitval geraakt: {n} apparaat ({names}).", "Bij uitval geraakt: {n} apparaten ({names}).", { names: hit.slice(0, 8).map(name).join(", ") + (hit.length > 8 ? " …" : "") }) : t("Geen andere apparaten hangen hiervan af.")}</p>
        {direct.length > 0 && <ul className="topo-list mt-2">
          {direct.map((e) => <RelationItem key={e.id} edge={e} self={node.id} name={name} editable={editable} busy={busy} onRemove={onRemove} />)}
        </ul>}
      </>}
      {tab === "prestaties" && <Performance id={node.id} range={range} refreshKey={refreshKey} />}
      {tab === "afhankelijkheden" && <Dependencies node={node} model={model} layers={layers} onSelect={onSelect} onShow={() => onShowDependencies(node.id)} />}
      {tab === "alerts" && <NodeHistory id={node.id} range={range} refreshKey={refreshKey} part="alerts" open={node.alerts} />}
      {tab === "gebeurtenissen" && <NodeHistory id={node.id} range={range} refreshKey={refreshKey} part="events" open={node.alerts} />}
      {tab === "metadata" && <dl className="kv">
        <div><dt>{t("Belang")}</dt><dd>{CRIT[node.criticality] ? t(CRIT[node.criticality]) : node.criticality}</dd></div>
        <div><dt>{t("Omgeving")}</dt><dd>{model.environment === "demo" ? <span className="tag tag-wa">{t("Demo")}</span> : t("Productie")}</dd></div>
        <div><dt>{t("Eigenaar")}</dt><dd>{node.owner ?? <span className="text-mu">{t("Niet vastgelegd")}</span>}</dd></div>
        <div><dt>{t("Afdeling")}</dt><dd>{node.department ?? <span className="text-mu">—</span>}</dd></div>
        <div><dt>{t("Systeemtype")}</dt><dd>{typeLabel(node)} <span className="mono text-xs text-mu">({node.type})</span></dd></div>
        <div><dt>{t("Besturingssysteem")}</dt><dd>{node.os ?? <span className="text-mu">—</span>}</dd></div>
        <div><dt>{t("Leverancier en model")}</dt><dd>{[node.vendor, node.model].filter(Boolean).join(" ") || <span className="text-mu">—</span>}</dd></div>
        <div><dt>{t("Netwerk")}</dt><dd>{node.network ? `${node.network}${node.vlan ? ` · ${t("VLAN {vlan}", { vlan: node.vlan })}` : ""}` : <span className="text-mu">—</span>}</dd></div>
        <div><dt>{t("Meetbron")}</dt><dd className="mono">{node.monitoringSource}</dd></div>
        <div><dt>{t("Gegevens")}</dt><dd><SourceTag source={node.source === "measured" ? "integration" : node.source} at={node.lastSeen} /></dd></div>
      </dl>}
    </div>
    <footer className="topo-panel-actions">
      <Link className="btn" href={deviceHref(node.id)}>{t("Apparaat openen")}</Link>
      <Link className="btn" href={deviceHardwareHref(node.id)}>{t("Hardware")}</Link>
      <Link className="btn" href={`/infrastructure/monitoring?component=${node.id}`}>{t("Monitoring")}</Link>
      <Link className="btn" href={`/infrastructure/history?apparaat=${node.id}`}>{t("Geschiedenis")}</Link>
      {node.alerts.open > 0 && <Link className="btn" href={`/alerts?q=${encodeURIComponent(node.name)}`}>{t("Alerts")}</Link>}
    </footer>
  </section>;
}

function KeyMetrics({ latest }: { latest: Latest | undefined }) {
  const t = useT();
  const shown = KEY_METRICS.filter((key) => latest?.[key]);
  if (!shown.length) return <p className="text-sm text-mu">{t("Geen metingen van dit apparaat in de afgelopen twee dagen.")}</p>;
  return <dl className="topo-metrics">{shown.map((key) => { const v = latest![key]; return <div key={key}>
    <dt>{t(METRIC_INFO[key].label)}</dt><dd className="mono">{formatValue(v.value, METRIC_INFO[key].unit, t)}</dd>
    <dd className="text-xs text-mu"><SourceTag source={v.source} at={v.at} /> {relativeTime(v.at, t)}</dd>
  </div>; })}</dl>;
}

function RelationItem({ edge: e, self, name, editable, busy, onRemove }: { edge: TopoEdge; self: string; name: (id: string) => string; editable: boolean; busy: boolean; onRemove: Remove }) {
  const t = useT();
  const otherId = e.source === self ? e.target : e.source;
  const other = name(otherId);
  let text: string;
  if (e.record?.table === "dependency") text = e.source === self ? t("Hangt af van {name}", { name: other }) : t("Gebruikt door {name}", { name: other });
  else {
    const here = e.source === self ? e.sourcePort : e.targetPort;
    text = `${e.kind === "physical" ? t("Fysiek verbonden met {other}", { other }) : t("Logisch verbonden met {other}", { other })}${here ? t(" via {port}", { port: here }) : ""}${e.vlan ? ` (${t("VLAN {vlan}", { vlan: e.vlan })})` : ""}`;
  }
  const description = e.record?.table === "dependency" ? t("de afhankelijkheid \"{text}\"", { text }) : t("de verbinding met {other}", { other });
  return <li>
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span>{text}</span>{e.record?.table === "connection" && <ConnectionStatus status={e.status === "none" ? "unknown" : e.status} />}{e.origin === "observed" && <span className="tag tag-inf">{t("Waargenomen")}</span>}</span>
    {editable && e.record && <button type="button" disabled={busy} className="text-xs text-da hover:underline" onClick={() => onRemove(e.record!, description)}>{t("Verwijderen")}</button>}
  </li>;
}

function Dependencies({ node, model, layers, onSelect, onShow }: { node: TopoNode; model: TopologyModel; layers: ReturnType<typeof dependencyLayers>; onSelect: (id: string) => void; onShow: () => void }) {
  const t = useT();
  const rows = (map: Map<string, number>) => [...map].sort((a, b) => a[1] - b[1] || (model.byId.get(a[0])?.name ?? "").localeCompare(model.byId.get(b[0])?.name ?? "", t.locale));
  const list = (map: Map<string, number>, empty: string) => map.size ? <ul className="topo-list">{rows(map).map(([id, depth]) => { const n = model.byId.get(id); if (!n) return null; return <li key={id}>
    <button type="button" className="topo-link" onClick={() => onSelect(id)}><KindIcon kind={n.kind} className="kind-icon is-small" />{n.name}</button>
    <span className="flex items-center gap-2"><span className="tag">{depth === 1 ? t("direct") : t("indirect · niveau {n}", { n: depth })}</span>{n.device && <HealthStatus health={n.health} />}</span>
  </li>; })}</ul> : <p className="text-sm text-mu">{empty}</p>;
  const connected = model.edges.filter((e) => !isDependencyEdge(e) && e.relation !== "hierarchy" && (e.source === node.id || e.target === node.id)).map((e) => (e.source === node.id ? e.target : e.source));
  const workloads = model.nodes.filter((n) => !n.device && n.componentId === node.id && n.kind !== "agent");
  const databases = [...layers.upstream.keys()].filter((id) => model.byId.get(id)?.kind === "database");
  return <>
    <h3 className="topo-panel-sub">{t("Stroomopwaarts: waar dit apparaat van afhangt")}</h3>
    {list(layers.upstream, t("Hangt nergens van af."))}
    <h3 className="topo-panel-sub">{t("Stroomafwaarts: wat van dit apparaat afhangt")}</h3>
    {list(layers.downstream, t("Niets hangt hiervan af."))}
    <h3 className="topo-panel-sub">{t("Verbonden systemen")}</h3>
    {connected.length ? <p className="text-sm">{[...new Set(connected)].map((id) => model.byId.get(id)?.name ?? "").join(", ")}</p> : <p className="text-sm text-mu">{t("Geen netwerkverbindingen vastgelegd.")}</p>}
    <h3 className="topo-panel-sub">{t("Gerelateerde services en databases")}</h3>
    {workloads.length || databases.length ? <ul className="topo-list">
      {workloads.map((w) => <li key={w.id}><span><KindIcon kind={w.kind} className="kind-icon is-small" /> {w.name}{w.version ? ` ${w.version}` : ""}</span><SourceTag source={w.source === "measured" ? "integration" : w.source} /></li>)}
      {databases.map((id) => <li key={id}><button type="button" className="topo-link" onClick={() => onSelect(id)}><KindIcon kind="database" className="kind-icon is-small" />{model.byId.get(id)?.name}</button><span className="tag">{t("database")}</span></li>)}
    </ul> : <p className="text-sm text-mu">{t("Geen geregistreerde services of databases.")}</p>}
    <button type="button" className="btn mt-3" onClick={onShow}>{t("Toon in afhankelijkheden")}</button>
  </>;
}

function Performance({ id, range, refreshKey }: { id: string; range: TimeRange; refreshKey: number }) {
  const t = useT();
  const a = useTopologyApi<SeriesResponse>(apiUrl({ soort: "reeks", metrics: "cpu_percent,memory_percent,network_in_mbps,network_out_mbps", apparaten: id }, range), refreshKey);
  const b = useTopologyApi<SeriesResponse>(apiUrl({ soort: "reeks", metrics: "latency_ms,packet_loss_percent", apparaten: id }, range), refreshKey);
  if ((a.loading && !a.data) || (b.loading && !b.data)) return <p className="topo-loading"><Spinner /> {t("Metingen laden…")}</p>;
  if (a.failed || b.failed) return <p role="alert" className="flash text-sm">{t("Meetgegevens zijn nu niet beschikbaar.")}</p>;
  const rows = [...(a.data?.rows ?? []), ...(b.data?.rows ?? [])];
  const net = scaleRate(chartSeries(rows, [
    { key: "in", label: t("Inkomend"), color: "", metric: "network_in_mbps", field: "avg_value" },
    { key: "out", label: t("Uitgaand"), color: "", metric: "network_out_mbps", field: "avg_value" },
  ]));
  return <div className={`topo-charts${a.loading || b.loading ? " is-loading" : ""}`}>
    <MetricChart title={t("CPU en geheugen")} unit="%" series={chartSeries(rows, [{ key: "cpu", label: "CPU", color: "", metric: "cpu_percent", field: "avg_value" }, { key: "mem", label: t("Geheugen"), color: "", metric: "memory_percent", field: "avg_value" }])} />
    <MetricChart title={t("Netwerkverkeer")} unit={net.unit} series={net.series} />
    <MetricChart title={t("Latentie")} unit="ms" series={chartSeries(rows, [{ key: "lat", label: t("Gemiddeld"), color: "", metric: "latency_ms", field: "avg_value" }, { key: "max", label: t("Hoogste"), color: "", metric: "latency_ms", field: "max_value" }])} />
  </div>;
}

function NodeHistory({ id, range, refreshKey, part, open }: { id: string; range: TimeRange; refreshKey: number; part: "alerts" | "events"; open: TopoNode["alerts"] }) {
  const t = useT();
  const api = useTopologyApi<NodeResponse>(apiUrl({ soort: "apparaat", id }, range), refreshKey);
  if (api.loading && !api.data) return <p className="topo-loading"><Spinner /> {t("Geschiedenis laden…")}</p>;
  if (api.failed || !api.data) return <p role="alert" className="flash text-sm">{t("De geschiedenis is nu niet beschikbaar.")}</p>;
  const { alerts, states, history, maintenance } = api.data;
  const time = (at: string) => <time className="mono" dateTime={at}>{t.dateTime(at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>;
  if (part === "alerts") {
    const groups: [string, typeof alerts][] = [
      [t("Open"), alerts.filter((a) => a.status !== "resolved")],
      [t("Kritieke meldingen"), alerts.filter((a) => a.status === "resolved" && a.severity === "critical")],
      [t("Waarschuwingen"), alerts.filter((a) => a.status === "resolved" && a.severity !== "critical")],
    ];
    return <>
      <p className="text-sm text-mu">{t.plural(open.open, "{n} open alert", "{n} open alerts")}{open.critical ? ` · ${t.plural(open.critical, "{n} kritiek", "{n} kritiek")}` : ""}</p>
      {groups.map(([title, list]) => <div key={title}><h3 className="topo-panel-sub">{title}<span className="count">{list.length}</span></h3>
        {list.length ? <ul className="feed">{list.map((a) => <li key={a.id}>{time(a.opened_at)}<span><Status severity={a.severity === "critical" ? "critical" : "warning"} label={null} /> {a.title}{a.resolved_at && <small>{t("Opgelost {when}", { when: relativeTime(a.resolved_at, t) })}</small>}</span></li>)}</ul> : <p className="text-sm text-mu">{t("Geen.")}</p>}
      </div>)}
    </>;
  }
  const items: { at: string; key: string; body: ReactNode }[] = [
    ...states.map((s) => ({ at: s.started_at, key: `s${s.id}`, body: <><HealthLabel state={s.state} /> <span className="text-mu">{t("statuswijziging")}</span></> })),
    ...history.map((h) => ({ at: h.at, key: h.key, body: <>{h.title}<small>{h.kind === "change" ? t("configuratiewijziging") : h.kind === "scan" ? t("inventarisatie") : t("gebeurtenis")}{h.actor ? ` · ${h.actor}` : ""}</small></> })),
    ...maintenance.map((m) => ({ at: m.starts_at, key: `m${m.id}`, body: <>{m.name}<small>{t("onderhoud")}{m.recurrence !== "once" ? ` · ${m.recurrence === "daily" ? t("dagelijks") : t("wekelijks")}` : ""}</small></> })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 60);
  return <>
    {items.length ? <ul className="feed">{items.map((item) => <li key={item.key}>{time(item.at)}<span>{item.body}</span></li>)}</ul> : <p className="text-sm text-mu">{t("Geen statuswijzigingen, onderhoud of gebeurtenissen vastgelegd.")}</p>}
    <p className="mt-2 text-xs text-mu">{t("Deployments worden niet vastgelegd: daarvoor is geen bron gekoppeld.")}</p>
  </>;
}

function HealthLabel({ state }: { state: string }) {
  const key = state === "online" || state === "offline" || state === "unknown" || state === "maintenance" ? state : null;
  return key ? <HealthStatus health={key} /> : <span className="mono">{state}</span>;
}

/** Workload, agent, locatie of ingeklapte groep: geen eigen metingen, wel context en een weg naar het apparaat. */
function DerivedPanel({ node, model, onSelect }: { node: TopoNode; model: TopologyModel; onSelect: (id: string) => void }) {
  const t = useT();
  const host = node.componentId ? model.byId.get(node.componentId) : undefined;
  return <section className="topo-panel" aria-label={t("Geselecteerd knooppunt")}>
    <header className="topo-panel-head">
      <span className="topo-panel-icon"><KindIcon kind={node.kind} /></span>
      <div className="min-w-0"><h2>{node.name}</h2><p className="text-xs text-mu">{t(KINDS[node.kind].label)}</p></div>
    </header>
    <div className="topo-panel-body">
      <dl className="kv">
        {host && <div><dt>{t("Draait op")}</dt><dd><button type="button" className="topo-link" onClick={() => onSelect(host.id)}>{host.name}</button></dd></div>}
        {node.version && <div><dt>{node.kind === "cluster" ? t("Omvang") : t("Versie")}</dt><dd className="mono">{node.version}</dd></div>}
        {node.kind !== "location" && node.kind !== "cluster" && <div><dt>{t("Herkomst")}</dt><dd><SourceTag source={node.source === "measured" ? "integration" : node.source} at={node.lastSeen} /></dd></div>}
        {node.lastSeen && <div><dt>{t("Laatste contact")}</dt><dd className="mono">{relativeTime(node.lastSeen, t)}</dd></div>}
      </dl>
      <p className="mt-3 text-sm text-mu">{node.kind === "location" ? t("Een locatie is afgeleid uit de vastgelegde locatie van apparaten.") : node.kind === "cluster" ? t("Een ingeklapte groep. Dubbelklik op de kaart om hem uit te klappen.") : t(KINDS[node.kind].note ?? "Afgeleid uit geregistreerde gegevens; er zijn geen eigen metingen.")}</p>
    </div>
  </section>;
}

export function EdgePanel({ edge, model, editable, busy, onRemove, onClose }: { edge: TopoEdge; model: TopologyModel; editable: boolean; busy: boolean; onRemove: Remove; onClose: () => void }) {
  const t = useT();
  const a = model.byId.get(edge.source), b = model.byId.get(edge.target);
  const traffic = edgeTraffic(edge), use = edgeUtilization(edge);
  return <section className="topo-panel" aria-label={t("Geselecteerde verbinding")}>
    <header className="topo-panel-head"><div className="min-w-0"><h2>{a?.name ?? "?"} → {b?.name ?? "?"}</h2><p className="text-xs text-mu">{t(RELATIONS[edge.relation].label)}</p></div>
      <button type="button" className="btn" onClick={onClose}>{t("Sluiten")}</button></header>
    <div className="topo-panel-body"><EdgeFacts edge={edge} model={model} />
      {traffic != null && <p className="mt-2 text-xs text-mu">{t("Verkeer gemeten op poort {port}.", { port: edge.sourcePort ?? edge.targetPort ?? "?" })}{use != null ? ` ${t("Bezetting {n}%.", { n: t.num(use * 100, { maximumFractionDigits: 0 }) })}` : ""}</p>}
      {editable && edge.record && <button type="button" disabled={busy} className="btn mt-3 text-da" onClick={() => onRemove(edge.record!, edge.record!.table === "dependency" ? t("de afhankelijkheid \"{text}\"", { text: `${a?.name} → ${b?.name}` }) : t("de verbinding met {other}", { other: b?.name ?? "" }))}>{t("Verwijderen")}</button>}
    </div>
  </section>;
}

/** Feiten over een lijn; ook gebruikt in de zweeftekst op de kaart. */
export function EdgeFacts({ edge, model }: { edge: TopoEdge; model: TopologyModel }) {
  const t = useT();
  const traffic = edgeTraffic(edge);
  const origin = edge.origin === "observed" ? t("Waargenomen ({protocol})", { protocol: (edge.protocol ?? "LLDP/CDP").toUpperCase() }) : edge.origin === "manual" ? t("Handmatig vastgelegd") : t("Afgeleid uit registratie");
  return <dl className="kv is-tight">
    <div><dt>{t("Bron")}</dt><dd>{model.byId.get(edge.source)?.name ?? "?"}{edge.sourcePort ? <span className="mono text-mu"> · {edge.sourcePort}</span> : null}</dd></div>
    <div><dt>{t("Bestemming")}</dt><dd>{model.byId.get(edge.target)?.name ?? "?"}{edge.targetPort ? <span className="mono text-mu"> · {edge.targetPort}</span> : null}</dd></div>
    <div><dt>{t("Soort")}</dt><dd>{t(RELATIONS[edge.relation].label)}{edge.vlan ? ` · ${t("VLAN {vlan}", { vlan: edge.vlan })}` : ""}</dd></div>
    <div><dt>{t("Verkeer")}</dt><dd className="mono">{traffic == null ? <span className="text-mu">{t("niet gemeten")}</span> : `${formatRate(edge.inMbps, t)} ↓ · ${formatRate(edge.outMbps, t)} ↑`}</dd></div>
    <div><dt>{t("Latentie")}</dt><dd className="text-mu">{t("niet per verbinding gemeten")}</dd></div>
    <div><dt>{t("Foutpercentage")}</dt><dd className="text-mu">{t("geen bron")}</dd></div>
    <div><dt>{t("Status")}</dt><dd>{edge.status === "none" ? <span className="text-mu">{t("geen status")}</span> : <ConnectionStatus status={edge.status} />}</dd></div>
    <div><dt>{t("Herkomst")}</dt><dd>{origin}</dd></div>
  </dl>;
}

export function SelectionPanel({ ids, model, onOnly, onClear, onSelect }: { ids: string[]; model: TopologyModel; onOnly: () => void; onClear: () => void; onSelect: (id: string) => void }) {
  const t = useT();
  const nodes = ids.map((id) => model.byId.get(id)).filter((n): n is TopoNode => !!n);
  const counts = new Map<string, number>();
  for (const n of nodes) if (n.device) counts.set(n.health, (counts.get(n.health) ?? 0) + 1);
  return <section className="topo-panel" aria-label={t("Selectie")}>
    <header className="topo-panel-head"><div><h2>{t.plural(nodes.length, "{n} knooppunt geselecteerd", "{n} knooppunten geselecteerd")}</h2>
      <p className="text-xs text-mu">{[...counts].map(([h, n]) => `${n} ${t(HEALTH[h as keyof typeof HEALTH].label).toLowerCase()}`).join(" · ")}</p></div></header>
    <div className="topo-panel-body">
      <ul className="topo-list">{nodes.slice(0, 40).map((n) => <li key={n.id}><button type="button" className="topo-link" onClick={() => onSelect(n.id)}><KindIcon kind={n.kind} className="kind-icon is-small" />{n.name}</button>{n.device && <HealthStatus health={n.health} />}</li>)}</ul>
      {nodes.length > 40 && <p className="text-xs text-mu">{t("De eerste 40.")}</p>}
      <div className="mt-3 flex flex-wrap gap-2"><button type="button" className="btn" onClick={onOnly}>{t("Alleen selectie tonen")}</button><button type="button" className="btn" onClick={onClear}>{t("Selectie wissen")}</button></div>
    </div>
  </section>;
}
