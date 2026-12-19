"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import MetricChart from "@/components/MetricChart";
import Status, { HealthStatus } from "@/components/Status";
import { Spinner } from "@/components/Loader";
import { useT } from "@/components/I18nProvider";
import { formatAvailability } from "@/lib/alerts";
import type { ChartSeries } from "@/lib/monitoring";
import { deviceHref } from "@/lib/routes";
import { KINDS, type TopoNode, type TopologyModel } from "@/lib/topology-model";
import { METRIC_INFO, apiUrl, chartSeries, formatRate, formatValue, heatStep, scaleRate, type MetricKey, type SeriesDef, type TimeRange } from "@/lib/topology-metrics";
import { useTopologyApi } from "./useTopologyApi";
import { num, type AvailabilityResponse, type SeriesResponse, type StatsResponse, type StatsRow, type TimelineResponse } from "./api-types";

const COLORS = ["", "", "var(--chart-3)"];

/**
 * Monitoringgrafieken bij de topologie (ADR 0025). Alle grafieken gebruiken dezelfde periode. Zonder keuze: gemiddeld
 * over alle apparaten. Met een keuze: tot drie apparaten naast elkaar (kleur volgt het apparaat, niet de rangorde).
 * Een grafiek zonder databron zegt dat, in plaats van een lege of verzonnen lijn te tonen.
 */
export default function MetricsView({ model, devices, range, refreshKey }: { model: TopologyModel; devices: TopoNode[]; range: TimeRange; refreshKey: number }) {
  const t = useT();
  const [compare, setCompare] = useState<string[]>([]);
  const ids = compare.join(",");
  const aggA = useTopologyApi<SeriesResponse>(apiUrl({ soort: "reeks", metrics: "cpu_percent,memory_percent,network_in_mbps,network_out_mbps" }, range), refreshKey);
  const aggB = useTopologyApi<SeriesResponse>(apiUrl({ soort: "reeks", metrics: "latency_ms,packet_loss_percent,active_connections,uptime_percent" }, range), refreshKey);
  const cmpA = useTopologyApi<SeriesResponse>(ids ? apiUrl({ soort: "reeks", metrics: "cpu_percent,memory_percent,network_in_mbps,network_out_mbps", apparaten: ids }, range) : null, refreshKey);
  const cmpB = useTopologyApi<SeriesResponse>(ids ? apiUrl({ soort: "reeks", metrics: "latency_ms,packet_loss_percent,active_connections", apparaten: ids }, range) : null, refreshKey);
  // Diensten: alleen waar die metingen bestaan (in de demo; productie heeft er geen bron voor).
  const aggC = useTopologyApi<SeriesResponse>(apiUrl({ soort: "reeks", metrics: "error_rate_percent,requests_per_second,response_time_ms", apparaten: ids || undefined }, range), refreshKey);
  const stats = useTopologyApi<StatsResponse>(apiUrl({ soort: "statistiek", metrics: "cpu_percent,memory_percent,latency_ms,packet_loss_percent" }, range), refreshKey);
  const per = useTopologyApi<StatsResponse>(apiUrl({ soort: "statistiek", metrics: "cpu_percent,memory_percent,latency_ms,packet_loss_percent", perApparaat: "1" }, range), refreshKey);
  const perNet = useTopologyApi<StatsResponse>(apiUrl({ soort: "statistiek", metrics: "network_in_mbps,network_out_mbps", perApparaat: "1" }, range), refreshKey);
  const failed = [aggA, aggB, aggC, cmpA, cmpB, stats, per, perNet].some((s) => s.failed);
  const loading = [aggA, aggB, aggC, cmpA, cmpB, stats, per, perNet].some((s) => s.loading);
  const serviceRows = aggC.data?.rows ?? [];
  const hasService = (metric: string) => serviceRows.some((r) => r.metric === metric);

  const names = useMemo(() => new Map(devices.map((d) => [d.id, d.name])), [devices]);
  const statOf = (metric: string) => stats.data?.rows.find((r) => r.metric === metric);
  const rows = ids ? [...(cmpA.data?.rows ?? []), ...(cmpB.data?.rows ?? [])] : [...(aggA.data?.rows ?? []), ...(aggB.data?.rows ?? [])];
  const scope = ids ? t("per apparaat") : t("gemiddeld over alle apparaten");
  /** Gemiddelde en hoogste over alle apparaten, of één lijn per gekozen apparaat. */
  const defs = (metric: MetricKey, field: SeriesDef["field"] = "avg_value", second: SeriesDef["field"] | null = "max_value"): SeriesDef[] => ids
    ? compare.map((id, i) => ({ key: `${metric}:${id}`, label: names.get(id) ?? "?", color: COLORS[i], metric, field: "avg_value", component: id }))
    : [{ key: metric, label: t("Gemiddeld"), color: "", metric, field }, ...(second ? [{ key: `${metric}:2`, label: t("Hoogste"), color: "", metric, field: second }] : [])];
  const throughput: ChartSeries[] = ids
    ? compare.map((id, i) => {
      const pts = new Map<string, number>();
      for (const r of rows) if (r.component_id === id && (r.metric === "network_in_mbps" || r.metric === "network_out_mbps")) pts.set(r.bucket, (pts.get(r.bucket) ?? 0) + Number(r.avg_value));
      return { key: id, label: names.get(id) ?? "?", color: COLORS[i], points: [...pts].sort((a, b) => Date.parse(a[0]) - Date.parse(b[0])).map(([at, value]) => ({ at, value })) };
    })
    : (() => {
      const base = chartSeries(rows, [{ key: "in", label: t("Inkomend"), color: "", metric: "network_in_mbps", field: "total_value" }, { key: "out", label: t("Uitgaand"), color: "", metric: "network_out_mbps", field: "total_value" }]);
      const total = new Map<string, number>();
      for (const s of base) for (const p of s.points) total.set(p.at, (total.get(p.at) ?? 0) + p.value);
      return [...base, { key: "total", label: t("Totaal"), color: "var(--chart-3)", points: [...total].sort((a, b) => Date.parse(a[0]) - Date.parse(b[0])).map(([at, value]) => ({ at, value })) }];
    })();
  const net = scaleRate(throughput);

  return <div className={`space-y-3${loading ? " is-loading" : ""}`}>
    {failed && <p role="alert" className="flash text-sm">{t("Niet alle meetgegevens konden worden geladen. Vernieuw of probeer het later opnieuw.")}</p>}
    <CompareBar devices={devices} compare={compare} onChange={setCompare} />
    <div className="topo-charts is-grid">
      <ChartBlock stat={statOf("cpu_percent")} unit="%">
        <MetricChart title={t("CPU-gebruik")} unit="%" note={scope} series={chartSeries(rows, defs("cpu_percent"))} />
      </ChartBlock>
      <ChartBlock stat={statOf("memory_percent")} unit="%" note={t("Vrij geheugen en geheugendruk worden niet gemeten; alleen het gebruikte percentage.")}>
        <MetricChart title={t("Geheugengebruik")} unit="%" note={scope} series={chartSeries(rows, defs("memory_percent"))} />
      </ChartBlock>
      <ChartBlock note={t("Totaal = inkomend + uitgaand per tijdvak. Bandbreedtebezetting per poort staat bij Verkeer.")}>
        <MetricChart title={t("Netwerkdoorvoer")} unit={net.unit} note={ids ? t("in + uit per apparaat") : t("totaal over alle apparaten")} series={net.series} />
      </ChartBlock>
      <ChartBlock stat={statOf("latency_ms")} unit="ms" percentiles>
        <MetricChart title={t("Netwerklatentie")} unit="ms" note={scope} series={chartSeries(rows, defs("latency_ms"))} />
      </ChartBlock>
      <ChartBlock stat={statOf("packet_loss_percent")} unit="%" note={t("Bron: de collector of agent die het apparaat meet; bestemming: het apparaat zelf.")}>
        <MetricChart title={t("Pakketverlies")} unit="%" note={scope} series={chartSeries(rows, defs("packet_loss_percent"))} />
      </ChartBlock>
      <ChartBlock note={t("Nieuwe, gesloten en mislukte verbindingen worden niet gemeten; alleen het aantal actieve verbindingen.")}>
        <MetricChart title={t("Verbindingsactiviteit")} unit="" note={scope} series={chartSeries(rows, defs("active_connections", "avg_value", null))} />
      </ChartBlock>
      {hasService("error_rate_percent")
        ? <ChartBlock note={t("Alleen diensten die een foutpercentage melden (API-gateways, containers, applicaties).")}><MetricChart title={t("Foutpercentage")} unit="%" note={scope} series={chartSeries(serviceRows, defs("error_rate_percent"))} /></ChartBlock>
        : <NoSource title={t("Foutpercentage")} text={t("Er is geen bron voor fouten per service of verbinding (geen APM, tracing of loganalyse gekoppeld). Deze grafiek blijft leeg tot zo'n bron bestaat.")} />}
      {hasService("requests_per_second")
        ? <ChartBlock note={t("Alleen diensten die verzoeken tellen (API-gateways, databases, containers, applicaties).")}><MetricChart title={t("Verzoeken per seconde")} unit="req/s" note={scope} series={chartSeries(serviceRows, defs("requests_per_second"))} /></ChartBlock>
        : <NoSource title={t("Verzoeken per seconde")} text={t("Er is geen bron voor verzoeken per service (geen APM, load balancer- of gatewaylogs gekoppeld). Aantallen, geslaagde en mislukte verzoeken worden dus niet getoond.")} />}
      {hasService("response_time_ms") && <ChartBlock><MetricChart title={t("Responstijd")} unit="ms" note={scope} series={chartSeries(serviceRows, defs("response_time_ms"))} /></ChartBlock>}
    </div>
    <Heatmap devices={devices} rows={[...(per.data?.rows ?? []), ...(perNet.data?.rows ?? [])]} loading={per.loading && !per.data} />
    <Distribution devices={devices} model={model} rows={perNet.data?.rows ?? []} />
    <Availability devices={devices} refreshKey={refreshKey} uptime={chartSeries(aggB.data?.rows ?? [], [{ key: "up", label: t("Uptime"), color: "", metric: "uptime_percent", field: "avg_value" }])} />
    <Timeline model={model} range={range} refreshKey={refreshKey} />
  </div>;
}

function CompareBar({ devices, compare, onChange }: { devices: TopoNode[]; compare: string[]; onChange: (ids: string[]) => void }) {
  const t = useT();
  const options = devices.filter((d) => !compare.includes(d.id)).sort((a, b) => a.name.localeCompare(b.name, t.locale));
  return <div className="topo-compare" role="group" aria-label={t("Apparaten vergelijken")}>
    <span className="text-sm text-mu">{t("Vergelijken (max. 3)")}</span>
    {compare.map((id, i) => <span key={id} className="topo-chip is-static"><i className="topo-swatch" style={{ background: i === 2 ? "var(--chart-3)" : `var(--chart-${i + 1})` }} aria-hidden="true" />{devices.find((d) => d.id === id)?.name}
      <button type="button" className="topo-chip-x" aria-label={t("{name} niet meer vergelijken", { name: devices.find((d) => d.id === id)?.name ?? "" })} onClick={() => onChange(compare.filter((x) => x !== id))}>×</button></span>)}
    {compare.length < 3 && <select className="input h-8 w-auto py-0 text-sm" value="" onChange={(e) => e.target.value && onChange([...compare, e.target.value])} aria-label={t("Apparaat toevoegen aan vergelijking")}>
      <option value="">{t("Apparaat toevoegen…")}</option>{options.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
    </select>}
    {compare.length > 0 && <button type="button" className="text-xs text-ac hover:underline" onClick={() => onChange([])}>{t("Terug naar gemiddelde")}</button>}
  </div>;
}

function ChartBlock({ children, stat, unit = "", note, percentiles = false }: { children: ReactNode; stat?: StatsRow; unit?: string; note?: string; percentiles?: boolean }) {
  const t = useT();
  const v = (value: number | string | undefined) => formatValue(num(value), unit, t);
  return <div className="topo-chart-block">
    {children}
    {stat && <dl className="topo-stats">
      <div><dt>{t("Gemiddeld")}</dt><dd>{v(stat.avg_value)}</dd></div>
      <div><dt>{t("Minimum")}</dt><dd>{v(stat.min_value)}</dd></div>
      <div><dt>{t("Maximum")}</dt><dd>{v(stat.max_value)}</dd></div>
      {percentiles ? <>
        <div><dt>P50</dt><dd>{v(stat.p50)}</dd></div><div><dt>P90</dt><dd>{v(stat.p90)}</dd></div><div><dt>P95</dt><dd>{v(stat.p95)}</dd></div><div><dt>P99</dt><dd>{v(stat.p99)}</dd></div>
      </> : <div><dt>P95</dt><dd>{v(stat.p95)}</dd></div>}
      <div><dt>{t("Metingen")}</dt><dd>{t.num(stat.samples)}</dd></div>
    </dl>}
    {note && <p className="topo-chart-note">{note}</p>}
  </div>;
}

function NoSource({ title, text }: { title: string; text: string }) {
  const t = useT();
  return <section className="panel monitor-chart topo-nosource"><div className="panel-head topo-head"><h2>{title}</h2><span className="tag">{t("Geen databron")}</span></div><p className="panel-body text-sm text-mu">{text}</p></section>;
}

const HEAT_METRICS: MetricKey[] = ["cpu_percent", "memory_percent", "latency_ms", "packet_loss_percent", "network_in_mbps"];

/** Warmtekaart: één tegel per apparaat, één tint van licht naar donker. Getal staat in de tegel; kleur is nooit de enige aanwijzing. */
function Heatmap({ devices, rows, loading }: { devices: TopoNode[]; rows: StatsRow[]; loading: boolean }) {
  const t = useT();
  const [metric, setMetric] = useState<MetricKey>("cpu_percent");
  const [field, setField] = useState<"avg_value" | "max_value">("avg_value");
  const values = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) {
      if (!r.component_id) continue;
      if (metric === "network_in_mbps") { if (r.metric === "network_in_mbps" || r.metric === "network_out_mbps") map.set(r.component_id, (map.get(r.component_id) ?? 0) + (num(r[field]) ?? 0)); }
      else if (r.metric === metric) map.set(r.component_id, num(r[field]) ?? 0);
    }
    return map;
  }, [rows, metric, field]);
  const list = devices.filter((d) => values.has(d.id)).sort((a, b) => values.get(b.id)! - values.get(a.id)!);
  const max = Math.max(0, ...values.values());
  const unit = METRIC_INFO[metric].unit;
  const show = (v: number) => (metric === "network_in_mbps" ? formatRate(v, t) : formatValue(v, unit, t));
  return <section className="panel" aria-labelledby="topo-heat">
    <div className="panel-head topo-head">
      <h2 id="topo-heat">{t("Belasting per apparaat")}<span className="count">{list.length}</span></h2>
      <div className="flex flex-wrap items-center gap-2">
        <div className="segmented is-scroll" role="group" aria-label={t("Meetwaarde")}>{HEAT_METRICS.map((k) => <button key={k} type="button" aria-pressed={metric === k} onClick={() => setMetric(k)}>{k === "network_in_mbps" ? t("Netwerk") : t(METRIC_INFO[k].label)}</button>)}</div>
        <div className="segmented is-scroll" role="group" aria-label={t("Gemiddelde of piek")}><button type="button" aria-pressed={field === "avg_value"} onClick={() => setField("avg_value")}>{t("Gemiddeld")}</button><button type="button" aria-pressed={field === "max_value"} onClick={() => setField("max_value")}>{t("Piek")}</button></div>
      </div>
    </div>
    {loading ? <p className="topo-loading"><Spinner /> {t("Metingen laden…")}</p> : list.length ? <>
      <ul className="heat-grid">{list.slice(0, 120).map((d) => { const v = values.get(d.id)!; const step = heatStep(v, metric, max) ?? 0; return <li key={d.id} className={`heat-cell heat-${step}`}>
        <Link href={deviceHref(d.id)} title={`${d.name}: ${show(v)}`}><span className="heat-name">{d.name}</span><span className="heat-value">{show(v)}</span></Link>
      </li>; })}</ul>
      <div className="heat-scale" aria-hidden="true"><span>{t("laag")}</span>{[0, 1, 2, 3, 4, 5].map((s) => <i key={s} className={`heat-${s}`} />)}<span>{t("hoog")}</span></div>
      {list.length > 120 && <p className="px-3 pb-2 text-xs text-mu">{t("De 120 hoogste van {n}.", { n: list.length })}</p>}
    </> : <p className="panel-body text-sm text-mu">{t("Geen metingen voor deze meetwaarde in de gekozen periode.")}</p>}
  </section>;
}

type GroupBy = "device" | "type" | "location" | "network";
/** Verdeling van netwerkverkeer: aandeel per apparaat, soort, locatie of netwerk. Eén tint; de tabelvorm staat ernaast. */
function Distribution({ devices, rows }: { devices: TopoNode[]; model: TopologyModel; rows: StatsRow[] }) {
  const t = useT();
  const [by, setBy] = useState<GroupBy>("device");
  const byId = new Map(devices.map((d) => [d.id, d]));
  const totals = new Map<string, number>();
  for (const r of rows) {
    const d = r.component_id ? byId.get(r.component_id) : undefined;
    if (!d) continue;
    const key = by === "device" ? d.name : by === "type" ? t(KINDS[d.kind].label) : by === "location" ? d.location ?? t("Geen locatie") : d.network ?? t("Geen netwerk");
    totals.set(key, (totals.get(key) ?? 0) + (num(r.avg_value) ?? 0));
  }
  const sorted = [...totals].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 12), rest = sorted.slice(12).reduce((s, [, v]) => s + v, 0);
  if (rest > 0) top.push([t("Overig"), rest]);
  const sum = sorted.reduce((s, [, v]) => s + v, 0) || 1;
  return <section className="panel" aria-labelledby="topo-dist">
    <div className="panel-head topo-head"><h2 id="topo-dist">{t("Verdeling van netwerkverkeer")}</h2>
      <div className="segmented is-scroll" role="group" aria-label={t("Groeperen")}>{(["device", "type", "location", "network"] as GroupBy[]).map((k) => <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>{k === "device" ? t("Apparaat") : k === "type" ? t("Type") : k === "location" ? t("Locatie") : t("Netwerk")}</button>)}</div>
    </div>
    {top.length ? <table className="data-table topo-bars"><caption className="sr-only">{t("Gemiddeld netwerkverkeer in de gekozen periode")}</caption>
      <thead><tr><th scope="col">{t("Groep")}</th><th scope="col">{t("Aandeel")}</th><th scope="col" className="num">{t("Gemiddeld")}</th></tr></thead>
      <tbody>{top.map(([key, v]) => <tr key={key}><th scope="row">{key}</th><td><span className="topo-bar"><i style={{ width: `${Math.max(1, (v / top[0][1]) * 100)}%` }} /></span><span className="mono text-xs">{t.num((v / sum) * 100, { maximumFractionDigits: 1 })}%</span></td><td className="num mono">{formatRate(v, t)}</td></tr>)}</tbody>
    </table> : <p className="panel-body text-sm text-mu">{t("Geen netwerkmetingen in deze periode.")}</p>}
  </section>;
}

function Availability({ devices, refreshKey, uptime }: { devices: TopoNode[]; refreshKey: number; uptime: ChartSeries[] }) {
  const t = useT();
  const api = useTopologyApi<AvailabilityResponse>(apiUrl({ soort: "beschikbaarheid" }), refreshKey);
  const ids = new Set(devices.map((d) => d.id));
  const keys = ["1h", "24h", "7d", "30d"] as const;
  const per = new Map<string, Partial<Record<(typeof keys)[number], number | null>>>();
  for (const k of keys) for (const r of api.data?.periods[k] ?? []) if (ids.has(r.component_id)) per.set(r.component_id, { ...per.get(r.component_id), [k]: r.availability });
  const avg = (k: (typeof keys)[number]) => { const list = [...per.values()].map((v) => v[k]).filter((x): x is number => x != null); return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null; };
  const rows = [...per].sort((a, b) => (a[1]["24h"] ?? 101) - (b[1]["24h"] ?? 101)).slice(0, 25);
  return <section className="panel" aria-labelledby="topo-avail">
    <div className="panel-head topo-head"><h2 id="topo-avail">{t("Beschikbaarheid")}<span className="count">{per.size}</span></h2><span className="text-xs text-mu">{t("uit heartbeats; onderhoud telt niet mee")}</span></div>
    {api.loading && !api.data ? <p className="topo-loading"><Spinner /> {t("Beschikbaarheid laden…")}</p> : per.size ? <div className="overflow-x-auto"><table className="data-table min-w-[560px]">
      <thead><tr><th scope="col">{t("Apparaat")}</th>{keys.map((k) => <th key={k} scope="col" className="num">{k === "1h" ? t("Laatste uur") : k === "24h" ? t("24 uur") : k === "7d" ? t("7 dagen") : t("30 dagen")}</th>)}</tr></thead>
      <tbody>
        <tr className="font-semibold"><th scope="row">{t("Gemiddeld")}</th>{keys.map((k) => <td key={k} className="num mono">{formatAvailability(avg(k), t)}</td>)}</tr>
        {rows.map(([id, v]) => <tr key={id}><th scope="row"><Link href={deviceHref(id)}>{devices.find((d) => d.id === id)?.name}</Link></th>{keys.map((k) => <td key={k} className="num mono">{formatAvailability(v[k] ?? null, t)}</td>)}</tr>)}
      </tbody></table>{per.size > 25 && <p className="border-t border-ln px-3 py-2 text-xs text-mu">{t("De 25 laagste van {n} gemeten apparaten.", { n: per.size })}</p>}</div>
      : <p className="panel-body text-sm text-mu">{t("Nog geen gemeten beschikbaarheid. Die wordt berekend uit heartbeats van de agent of de ingest-API, niet uit handmatige status of demodata.")}</p>}
    {/* Halve breedte, net als de andere grafieken: de vaste viewBox zou de tekst over de volle breedte opblazen. */}
    {uptime.some((s) => s.points.length) && <div className="topo-charts is-grid border-t border-ln"><MetricChart title={t("Gerapporteerde uptime")} unit="%" series={uptime} note={t("meetwaarde uptime_percent zoals aangeleverd")} /></div>}
  </section>;
}

type Category = "status" | "alert" | "event" | "maintenance";
function Timeline({ model, range, refreshKey }: { model: TopologyModel; range: TimeRange; refreshKey: number }) {
  const t = useT();
  const api = useTopologyApi<TimelineResponse>(apiUrl({ soort: "tijdlijn" }, range), refreshKey);
  const [hidden, setHidden] = useState(new Set<Category>());
  const name = (id: string | null | undefined) => (id ? model.byId.get(id)?.name ?? t("Onbekend apparaat") : null);
  const items = useMemo(() => {
    if (!api.data) return [];
    const d = api.data;
    const list: { at: string; key: string; cat: Category; body: ReactNode }[] = [
      ...d.states.map((s) => ({ at: s.started_at, key: `s${s.id}`, cat: "status" as const, body: <><b>{name(s.component_id)}</b> {s.state === "online" || s.state === "offline" || s.state === "unknown" || s.state === "maintenance" ? <HealthStatus health={s.state} /> : s.state}</> })),
      ...d.opened.map((a) => ({ at: a.opened_at, key: `o${a.id}`, cat: "alert" as const, body: <><Status severity={a.severity === "critical" ? "critical" : "warning"} label={null} /> <b>{name(a.component_id)}</b> {a.title}<small>{t("alert geopend")}</small></> })),
      ...d.resolved.map((a) => ({ at: a.resolved_at!, key: `r${a.id}`, cat: "alert" as const, body: <><Status severity="ok" label={null} /> <b>{name(a.component_id)}</b> {a.title}<small>{t("alert opgelost")}</small></> })),
      ...d.events.map((e) => ({ at: e.created_at, key: `e${e.id}`, cat: "event" as const, body: <>{name(e.component_id) && <b>{name(e.component_id)} </b>}{e.message}<small>{e.source === "demo" ? t("Demodata") : e.event_type}</small></> })),
      ...d.maintenance.filter((m) => Date.parse(m.starts_at) >= Date.parse(range.from) || m.recurrence !== "once").map((m) => ({ at: m.starts_at, key: `m${m.id}`, cat: "maintenance" as const, body: <>{m.name}<small>{t("onderhoud")}{m.recurrence !== "once" ? ` · ${m.recurrence === "daily" ? t("dagelijks") : t("wekelijks")}` : ""}</small></> })),
    ];
    return list.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [api.data, range.from]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = new Map<Category, number>();
  for (const i of items) counts.set(i.cat, (counts.get(i.cat) ?? 0) + 1);
  const shown = items.filter((i) => !hidden.has(i.cat)).slice(0, 150);
  const days = new Map<string, typeof shown>();
  for (const i of shown) { const day = t.date(i.at, { weekday: "long", day: "numeric", month: "long" }); days.set(day, [...(days.get(day) ?? []), i]); }
  const label: Record<Category, string> = { status: t("Statuswijzigingen"), alert: t("Alerts"), event: t("Gebeurtenissen"), maintenance: t("Onderhoud") };
  return <section className="panel" aria-labelledby="topo-timeline">
    <div className="panel-head topo-head"><h2 id="topo-timeline">{t("Tijdlijn van de systeemstatus")}<span className="count">{items.length}</span></h2>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Soorten gebeurtenissen")}>{(Object.keys(label) as Category[]).map((c) => <button key={c} type="button" className="topo-chip" aria-pressed={!hidden.has(c)} onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(c)) n.delete(c); else n.add(c); return n; })}>{label[c]}<span className="count">{counts.get(c) ?? 0}</span></button>)}</div>
    </div>
    {api.loading && !api.data ? <p className="topo-loading"><Spinner /> {t("Tijdlijn laden…")}</p> : api.failed ? <p role="alert" className="panel-body text-sm text-da">{t("De tijdlijn is nu niet beschikbaar.")}</p>
      : shown.length ? <div className="topo-timeline" tabIndex={0} role="region" aria-label={t("Tijdlijn van de systeemstatus")}>{[...days].map(([day, list]) => <div key={day}><p className="feed-day">{day}</p><ul className="feed">{list.map((i) => <li key={i.key}><time dateTime={i.at}>{t.time(i.at, { hour: "2-digit", minute: "2-digit" })}</time><span>{i.body}</span></li>)}</ul></div>)}</div>
      : <p className="panel-body text-sm text-mu">{t("Niets vastgelegd in deze periode.")}</p>}
    <p className="border-t border-ln px-3 py-2 text-xs text-mu">{t("Deployments worden niet vastgelegd: daarvoor is geen bron gekoppeld. Verbroken verbindingen staan als gebeurtenis in de lijst.")}</p>
  </section>;
}
