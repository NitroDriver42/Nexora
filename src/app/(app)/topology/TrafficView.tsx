"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import MetricChart from "@/components/MetricChart";
import { Spinner } from "@/components/Loader";
import { useT } from "@/components/I18nProvider";
import { deviceHref } from "@/lib/routes";
import { CONNECTION_TYPES } from "@/lib/types";
import { KINDS, edgeTraffic, edgeUtilization, type TopoNode, type TopologyModel, type ViewGraph } from "@/lib/topology-model";
import { apiUrl, chartSeries, formatRate, formatValue, scaleRate, type TimeRange } from "@/lib/topology-metrics";
import { useTopologyApi } from "./useTopologyApi";
import Sankey, { type Flow } from "./Sankey";
import { num, type SeriesResponse, type StatsResponse } from "./api-types";

/**
 * Verkeersstromen (ADR 0025). Een stroom tussen twee apparaten bestaat alleen als een collector de poort van een
 * vastgelegde verbinding meet: dat is het enige verkeer per verbinding dat NEXORA kent. Verkeer per apparaat komt uit
 * de agent of collector (network_in/out) over de gekozen periode. Niets wordt geschat of verdeeld.
 */
export default function TrafficView({ model, graph, range, refreshKey }: { model: TopologyModel; graph: ViewGraph; range: TimeRange; refreshKey: number }) {
  const t = useT();
  const [type, setType] = useState("");
  const [direction, setDirection] = useState<"total" | "in" | "out">("total");
  const stats = useTopologyApi<StatsResponse>(apiUrl({ soort: "statistiek", metrics: "network_in_mbps,network_out_mbps,latency_ms,packet_loss_percent", perApparaat: "1" }, range), refreshKey);
  const conns = useTopologyApi<StatsResponse>(apiUrl({ soort: "statistiek", metrics: "active_connections", perApparaat: "1" }, range), refreshKey);
  const series = useTopologyApi<SeriesResponse>(apiUrl({ soort: "reeks", metrics: "network_in_mbps,network_out_mbps" }, range), refreshKey);
  const visible = useMemo(() => new Set(graph.nodes.map((n) => n.id)), [graph]);

  const flows: Flow[] = useMemo(() => model.edges
    .filter((e) => e.record?.table === "connection" && visible.has(e.source) && visible.has(e.target) && (!type || e.connectionType === type))
    .flatMap((e) => {
      const value = direction === "in" ? e.inMbps : direction === "out" ? e.outMbps : edgeTraffic(e);
      return value != null && value > 0 ? [{ id: e.id, source: e.source, target: e.target, sourceName: model.byId.get(e.source)?.name ?? "?", targetName: model.byId.get(e.target)?.name ?? "?", value }] : [];
    }), [model, visible, type, direction]);
  const flowEdges = model.edges.filter((e) => flows.some((f) => f.id === e.id));

  const perDevice = useMemo(() => {
    const rows = new Map<string, Record<string, { avg: number; max: number; samples: number }>>();
    for (const r of [...(stats.data?.rows ?? []), ...(conns.data?.rows ?? [])]) {
      if (!r.component_id || !visible.has(r.component_id)) continue;
      const record = rows.get(r.component_id) ?? {};
      record[r.metric] = { avg: num(r.avg_value) ?? 0, max: num(r.max_value) ?? 0, samples: r.samples };
      rows.set(r.component_id, record);
    }
    const list = [...rows].map(([id, m]) => ({ node: model.byId.get(id) as TopoNode, m, total: (m.network_in_mbps?.avg ?? 0) + (m.network_out_mbps?.avg ?? 0) })).filter((r) => r.node);
    const sum = list.reduce((s, r) => s + r.total, 0) || 1;
    return list.sort((a, b) => b.total - a.total).map((r) => ({ ...r, share: r.total / sum }));
  }, [stats.data, conns.data, visible, model]);
  const [all, setAll] = useState(false);
  const net = scaleRate(chartSeries(series.data?.rows ?? [], [
    { key: "in", label: t("Inkomend"), color: "", metric: "network_in_mbps", field: "total_value" },
    { key: "out", label: t("Uitgaand"), color: "", metric: "network_out_mbps", field: "total_value" },
  ]));
  const loading = stats.loading || conns.loading || series.loading;
  const failed = stats.failed || conns.failed || series.failed;
  const types = [...new Set(model.edges.map((e) => e.connectionType).filter((x): x is string => !!x))];

  return <div className={`space-y-3${loading ? " is-loading" : ""}`}>
    {failed && <p role="alert" className="flash text-sm">{t("Meetgegevens zijn nu niet beschikbaar.")}</p>}
    <section className="panel">
      <div className="panel-head topo-head">
        <h2>{t("Verkeersstromen tussen apparaten")}<span className="count">{flows.length}</span></h2>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-mu">{t("Verbindingstype")}<select className="input h-8 w-auto py-0 text-xs" value={type} onChange={(e) => setType(e.target.value)}><option value="">{t("Alle")}</option>{types.map((k) => <option key={k} value={k}>{CONNECTION_TYPES[k] ? t(CONNECTION_TYPES[k]) : k}</option>)}</select></label>
          <div className="segmented is-scroll" role="group" aria-label={t("Richting")}>
            {(["total", "in", "out"] as const).map((d) => <button key={d} type="button" aria-pressed={direction === d} onClick={() => setDirection(d)}>{d === "total" ? t("Totaal") : d === "in" ? t("Inkomend") : t("Uitgaand")}</button>)}
          </div>
        </div>
      </div>
      <div className="panel-body">
        {flows.length ? <>
          <Sankey flows={flows} />
          <p className="mt-2 text-xs text-mu">{t("Huidige meting per poort, niet over de gekozen periode: de collector bewaart per poort alleen de laatste stand.")}</p>
          <div className="mt-2 overflow-x-auto"><table className="data-table">
            <thead><tr><th scope="col">{t("Bron")}</th><th scope="col">{t("Bestemming")}</th><th scope="col">{t("Soort")}</th><th scope="col" className="num">{t("Inkomend")}</th><th scope="col" className="num">{t("Uitgaand")}</th><th scope="col" className="num">{t("Bezetting")}</th><th scope="col">{t("Gemeten")}</th></tr></thead>
            <tbody>{flowEdges.map((e) => { const use = edgeUtilization(e); return <tr key={e.id}>
              <td>{model.byId.get(e.source)?.name}<span className="sub mono">{e.sourcePort}</span></td><td>{model.byId.get(e.target)?.name}<span className="sub mono">{e.targetPort}</span></td>
              <td>{e.connectionType && CONNECTION_TYPES[e.connectionType] ? t(CONNECTION_TYPES[e.connectionType]) : e.connectionType}</td>
              <td className="num mono">{formatRate(e.inMbps, t)}</td><td className="num mono">{formatRate(e.outMbps, t)}</td>
              <td className="num mono">{use == null ? "—" : `${t.num(use * 100, { maximumFractionDigits: 0 })}%`}</td>
              <td className="mono text-xs">{e.measuredAt ? t.dateTime(e.measuredAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"}</td>
            </tr>; })}</tbody>
          </table></div>
        </> : <div className="topo-empty is-inline"><p>{t("Geen gemeten verkeer per verbinding.")}</p>
          <p className="text-xs text-mu">{t("Verkeer per verbinding komt van een collector die de switchpoort meet (SNMP), op een verbinding waarbij de poortnaam is ingevuld. Koppel een collector en vul bij de verbinding de poort in om stromen te zien.")}</p></div>}
      </div>
    </section>

    {/* Halve breedte zoals op Metingen: de vaste viewBox zou de tekst over de volle breedte opblazen. */}
    <div className="topo-charts is-grid"><MetricChart title={t("Netwerkverkeer over tijd")} unit={net.unit} series={net.series} note={t("totaal over alle gemeten apparaten")} /></div>

    <section className="panel">
      <div className="panel-head topo-head"><h2>{t("Verkeer per apparaat")}<span className="count">{perDevice.length}</span></h2><span className="text-xs text-mu">{t("gemiddeld over de gekozen periode")}</span></div>
      {loading && !stats.data ? <p className="topo-loading"><Spinner /> {t("Metingen laden…")}</p> : perDevice.length ? <div className="overflow-x-auto"><table className="data-table min-w-[720px]">
        <thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col" className="num">{t("Inkomend")}</th><th scope="col" className="num">{t("Uitgaand")}</th><th scope="col" className="num">{t("Piek totaal")}</th><th scope="col" className="num">{t("Aandeel")}</th><th scope="col" className="num">{t("Verbindingen")}</th><th scope="col" className="num">{t("Latentie")}</th><th scope="col" className="num">{t("Pakketverlies")}</th></tr></thead>
        <tbody>{(all ? perDevice : perDevice.slice(0, 25)).map(({ node, m, share }) => <tr key={node.id}>
          <th scope="row"><Link href={deviceHref(node.id)}>{node.name}</Link><span className="sub">{t(KINDS[node.kind].label)}</span></th>
          <td className="num mono">{formatRate(m.network_in_mbps?.avg, t)}</td><td className="num mono">{formatRate(m.network_out_mbps?.avg, t)}</td>
          <td className="num mono">{m.network_in_mbps || m.network_out_mbps ? formatRate((m.network_in_mbps?.max ?? 0) + (m.network_out_mbps?.max ?? 0), t) : "—"}</td>
          <td className="num"><span className="topo-share"><span className="topo-bar"><i style={{ width: `${Math.round(share * 100)}%` }} /></span>{t.num(share * 100, { maximumFractionDigits: 1 })}%</span></td>
          <td className="num mono">{m.active_connections ? t.num(m.active_connections.avg, { maximumFractionDigits: 0 }) : "—"}</td>
          <td className="num mono">{formatValue(m.latency_ms?.avg, "ms", t)}</td><td className="num mono">{formatValue(m.packet_loss_percent?.avg, "%", t)}</td>
        </tr>)}</tbody>
      </table>{perDevice.length > 25 && <p className="border-t border-ln px-3 py-2 text-xs"><button type="button" className="text-ac hover:underline" onClick={() => setAll((v) => !v)}>{all ? t("Minder tonen") : t("Alle {n} tonen", { n: perDevice.length })}</button></p>}</div>
        : <p className="panel-body text-sm text-mu">{t("Geen netwerkmetingen in deze periode. Netwerkverkeer komt van de Windows-agent of een collector.")}</p>}
      <p className="border-t border-ln px-3 py-2 text-xs text-mu">{t("Foutpercentages per verbinding worden niet gemeten; pakketverlies is de beste beschikbare aanwijzing.")}</p>
    </section>
  </div>;
}
