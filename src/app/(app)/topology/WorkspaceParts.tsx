"use client";

import { useState } from "react";
import KindIcon from "@/components/KindIcon";
import { useT } from "@/components/I18nProvider";
import { KINDS, RELATIONS, RELATION_ORDER, type NodeKind, type Relation, type Summary } from "@/lib/topology-model";
import { RANGES, change, formatRate, type RangeKey, type TimeRange } from "@/lib/topology-metrics";
import { LineSample } from "./MapParts";
import type { SummaryResponse } from "./api-types";

export type FigureTarget = "all" | "online" | "offline" | "degraded" | "connections" | "alerts" | "traffic" | "latency";

/**
 * Kerncijfers als één strook (DESIGN §13: geen tellerkaarten). Elk cijfer is een knop naar de passende gefilterde
 * weergave. Doorvoer en latentie komen uit metingen over de gekozen periode, met de vorige periode ernaast.
 */
export function SummaryStrip({ summary, metrics, loading, onPick }: { summary: Summary; metrics: SummaryResponse | null; loading: boolean; onPick: (target: FigureTarget) => void }) {
  const t = useT();
  const trend = (now: number | null | undefined, previous: number | null | undefined) => {
    const pct = change(now ?? null, previous ?? null);
    if (pct == null) return previous == null && now != null ? t("geen vorige periode") : null;
    const rounded = Math.round(pct);
    return rounded === 0 ? t("gelijk aan vorige periode") : t("{sign}{n}% t.o.v. vorige periode", { sign: rounded > 0 ? "+" : "−", n: Math.abs(rounded) });
  };
  const cells: { key: FigureTarget; label: string; value: string; sub: string | null; tone?: string }[] = [
    { key: "all", label: t("Knooppunten"), value: t.num(summary.total), sub: t("{n} niet gemeten", { n: t.num(summary.unmeasured) }) },
    { key: "online", label: t("Online"), value: t.num(summary.online), sub: summary.maintenance ? t("{n} in onderhoud", { n: t.num(summary.maintenance) }) : null, tone: summary.online ? "ok" : undefined },
    { key: "offline", label: t("Offline"), value: t.num(summary.offline), sub: summary.unknown ? t("{n} onbekend", { n: t.num(summary.unknown) }) : null, tone: summary.offline ? "da" : undefined },
    { key: "degraded", label: t("Verstoord"), value: t.num(summary.degraded), sub: t("online met open alert"), tone: summary.degraded ? "wa" : undefined },
    { key: "connections", label: t("Actieve verbindingen"), value: `${t.num(summary.activeConnections)} / ${t.num(summary.connections)}`, sub: summary.brokenConnections ? t("{n} verstoord of verbroken", { n: t.num(summary.brokenConnections) }) : null, tone: summary.brokenConnections ? "wa" : undefined },
    { key: "alerts", label: t("Open alerts"), value: t.num(summary.openAlerts), sub: null, tone: summary.openAlerts ? "da" : undefined },
    { key: "traffic", label: t("Doorvoer"), value: metrics?.throughput.now == null ? "—" : formatRate(metrics.throughput.now, t), sub: metrics ? (metrics.throughput.now == null ? t("geen metingen") : trend(metrics.throughput.now, metrics.throughput.previous)) : null },
    { key: "latency", label: t("Gem. latentie"), value: metrics?.latency.now == null ? "—" : `${t.num(metrics.latency.now, { maximumFractionDigits: 1 })} ms`, sub: metrics ? (metrics.latency.now == null ? t("geen metingen") : trend(metrics.latency.now, metrics.latency.previous)) : null },
  ];
  return <div className={`topo-figures${loading ? " is-loading" : ""}`} aria-label={t("Kerncijfers")} role="group">
    {cells.map((c) => <button key={c.key} type="button" className={`topo-figure${c.tone ? ` tone-${c.tone}` : ""}`} onClick={() => onPick(c.key)}>
      <span className="topo-figure-label">{c.label}</span>
      <span className="topo-figure-value">{c.value}</span>
      {c.sub && <span className="topo-figure-sub">{c.sub}</span>}
    </button>)}
  </div>;
}

/** Periode voor alle grafieken en meetwaarden tegelijk, met een eigen periode (van-tot). */
export function RangePicker({ range, onChange, disabled }: { range: TimeRange; onChange: (key: RangeKey, from?: string, to?: string) => void; disabled: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(range.key === "custom");
  const local = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const [from, setFrom] = useState(local(range.from)), [to, setTo] = useState(local(range.to));
  const valid = !!from && !!to && Date.parse(from) < Date.parse(to);
  return <div className="topo-range">
    <div className="segmented is-scroll" role="group" aria-label={t("Meetperiode")}>
      {RANGES.map((r) => <button key={r.value} type="button" aria-pressed={range.key === r.value} disabled={disabled} onClick={() => { setOpen(false); onChange(r.value); }}>{t(r.label)}</button>)}
      <button type="button" aria-pressed={range.key === "custom"} aria-expanded={open} disabled={disabled} onClick={() => setOpen((v) => !v)}>{t("Eigen periode")}</button>
    </div>
    {open && <form className="topo-range-custom" onSubmit={(event) => { event.preventDefault(); if (valid) onChange("custom", new Date(from).toISOString(), new Date(to).toISOString()); }}>
      <label>{t("Van")}<input type="datetime-local" className="input" value={from} onChange={(e) => setFrom(e.target.value)} disabled={disabled} /></label>
      <label>{t("Tot")}<input type="datetime-local" className="input" value={to} onChange={(e) => setTo(e.target.value)} disabled={disabled} /></label>
      <button type="submit" className="btn" disabled={disabled || !valid}>{t("Toepassen")}</button>
      <span className="text-xs text-mu">{t("Hoogstens 30 dagen terug; losse metingen worden niet langer bewaard.")}</span>
    </form>}
  </div>;
}

/** Legenda die ook bedient: soorten en lijnen aan- en uitzetten. Soorten zonder databron staan er, uitgeschakeld. */
export function Legend({ kinds, hidden, onToggleKind, hiddenRelations, onToggleRelation, counts, relationCounts }: {
  kinds: NodeKind[]; hidden: Set<NodeKind>; onToggleKind: (k: NodeKind) => void; hiddenRelations: Set<Relation>; onToggleRelation: (r: Relation) => void;
  counts: Map<NodeKind, number>; relationCounts: Map<Relation, number>;
}) {
  const t = useT();
  const missing = (Object.keys(KINDS) as NodeKind[]).filter((k) => KINDS[k].source === null);
  return <div className="topo-legend">
    <div className="topo-legend-row" role="group" aria-label={t("Soorten knooppunten tonen of verbergen")}>
      <span className="topo-legend-title">{t("Knooppunten")}</span>
      {kinds.map((k) => <button key={k} type="button" className="topo-chip" aria-pressed={!hidden.has(k)} onClick={() => onToggleKind(k)}>
        <KindIcon kind={k} className="kind-icon is-small" />{t(KINDS[k].label)}<span className="count">{counts.get(k) ?? 0}</span>
      </button>)}
      {missing.map((k) => <span key={k} className="topo-chip is-missing" title={KINDS[k].note ? t(KINDS[k].note!) : undefined}><KindIcon kind={k} className="kind-icon is-small" />{t(KINDS[k].label)}<span className="sr-only"> — {KINDS[k].note ? t(KINDS[k].note!) : ""}</span><span aria-hidden="true" className="count">{t("geen bron")}</span></span>)}
    </div>
    <div className="topo-legend-row" role="group" aria-label={t("Soorten lijnen tonen of verbergen")}>
      <span className="topo-legend-title">{t("Lijnen")}</span>
      {RELATION_ORDER.map((r) => <button key={r} type="button" className="topo-chip" aria-pressed={!hiddenRelations.has(r)} onClick={() => onToggleRelation(r)} disabled={!relationCounts.get(r)}>
        <LineSample relation={r} />{t(RELATIONS[r].label)}<span className="count">{relationCounts.get(r) ?? 0}</span>
      </button>)}
    </div>
    <div className="topo-legend-row topo-legend-key">
      <span className="topo-legend-title">{t("Betekenis")}</span>
      <span><LineSample relation="network" observed /> {t("stip aan het begin: waargenomen door een collector")}</span>
      <span><LineSample relation="network" tone="wa" /> {t("verstoord")}</span>
      <span><LineSample relation="network" tone="da" /> {t("verbroken")}</span>
      <span>{t("dikte: gemeten verkeer op de poort")}</span>
    </div>
  </div>;
}
