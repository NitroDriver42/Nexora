"use client";

import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { ChartSeries } from "@/lib/monitoring";
import { sourceLabel } from "@/lib/types";
import { useT } from "@/components/I18nProvider";
import type { T } from "@/lib/i18n";

type Props = { title: string; unit: string; series: ChartSeries[]; componentNames?: Record<string, string>; note?: string };

const W = 600, H = 180, L = 44, R = 8, T = 10, B = 24;
// Langer dan 36 uur: datum; anders dag en tijd, zodat "15:26 … 15:16" niet verwarrend is.
const time = (t: T, at: number, long: boolean) => t.dateTime(at, long ? { day: "numeric", month: "short" } : { weekday: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Lijngrafiek zonder punt per meting: één pad per reeks en één cursor. Een punt per meting
 * (honderden focusbare SVG-elementen) maakte het dashboard traag (docs/DESIGN.md §10).
 * Muis of pijltjestoetsen verplaatsen de cursor; de uitlezing staat als tekst onder de grafiek.
 */
export default function MetricChart({ title, unit, series, componentNames = {}, note }: Props) {
  const t = useT();
  const numeric = (value: number) => t.num(value, { maximumFractionDigits: 1 });
  const visible = useMemo(() => series.filter((item) => item.points.length), [series]);
  const times = useMemo(() => [...new Set(visible.flatMap((item) => item.points.map((point) => new Date(point.at).getTime())))].sort((a, b) => a - b), [visible]);
  const [cursor, setCursor] = useState<number | null>(null);

  const extent = useMemo(() => {
    if (!times.length) return null;
    const values = visible.flatMap((item) => item.points.map((point) => point.value));
    const max = Math.max(1, ...values);
    // Ronde bovengrens zodat de as leesbaar blijft.
    const step = Math.pow(10, Math.floor(Math.log10(max)));
    return { minTime: times[0], maxTime: times[times.length - 1], max: Math.ceil(max / step) * step };
  }, [times, visible]);

  if (!extent) return <section className="panel monitor-chart"><div className="panel-head"><div><h2>{title}</h2>{note && <p className="text-xs text-mu">{note}</p>}</div><span className="mono text-xs text-mu">{unit}</span></div><p className="panel-body py-10 text-center text-sm text-mu">{t("Geen metingen in de gekozen periode.")}</p></section>;

  const span = extent.maxTime - extent.minTime || 1;
  const x = (at: number) => L + ((at - extent.minTime) / span) * (W - L - R);
  const y = (value: number) => T + (1 - value / extent.max) * (H - T - B);
  const long = span > 36 * 3600_000;
  const at = cursor == null ? null : times[cursor];
  const pointAt = (item: ChartSeries) => at == null ? undefined : item.points.find((point) => new Date(point.at).getTime() === at);

  const move = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const target = extent.minTime + ((event.clientX - box.left) / box.width * W - L) / (W - L - R) * span;
    let best = 0;
    for (let i = 1; i < times.length; i++) if (Math.abs(times[i] - target) < Math.abs(times[best] - target)) best = i;
    setCursor(best);
  };
  const key = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      setCursor((current) => Math.max(0, Math.min(times.length - 1, (current ?? times.length) + (event.key === "ArrowRight" ? 1 : -1))));
    } else if (event.key === "Home") setCursor(0);
    else if (event.key === "End") setCursor(times.length - 1);
    else if (event.key === "Escape") setCursor(null);
  };
  const latest = (item: ChartSeries) => item.points[item.points.length - 1];

  const color = (index: number, item: ChartSeries) => index > 1 ? item.color : `var(--chart-${index + 1})`;
  // De laatste waarde staat in de kop, met de kleur van de lijn: legenda en uitlezing in één.
  return <section className="panel monitor-chart">
    <div className="panel-head items-start">
      <div className="min-w-0"><h2>{title}</h2>{note && <p className="text-xs text-mu">{note}</p>}</div>
      <div className="chart-now">{visible.map((item, index) => <span key={item.key + item.label}><i style={{ background: color(index, item) }} aria-hidden="true" />{item.label}<b>{numeric(latest(item).value)}<span className="ml-0.5 text-xs font-normal text-mu"> {unit}</span></b></span>)}</div>
    </div>
    <div className="panel-body pb-2 pt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" tabIndex={0}
        aria-label={`${title}. ${visible.map((item) => t("{label}: laatste waarde {value} {unit}", { label: item.label, value: numeric(latest(item).value), unit })).join("; ")}. ${t("Gebruik de pijltjestoetsen om door de tijd te lopen.")}`}
        onPointerMove={move} onPointerLeave={() => setCursor(null)} onKeyDown={key} onBlur={() => setCursor(null)}>
        {[0, .5, 1].map((fraction) => <g key={fraction}><line className={fraction ? "grid" : "grid base"} x1={L} x2={W - R} y1={y(extent.max * fraction)} y2={y(extent.max * fraction)} vectorEffect="non-scaling-stroke" />
          <text className="axis" x={L - 6} y={y(extent.max * fraction) + 4} textAnchor="end">{numeric(extent.max * fraction)}</text></g>)}
        <text className="axis" x={L} y={H - 6}>{time(t, extent.minTime, long)}</text>
        <text className="axis" x={W - R} y={H - 6} textAnchor="end">{time(t, extent.maxTime, long)}</text>
        {visible.map((item, index) => <path key={item.key + item.label} className={index % 2 ? "s2" : "s1"} fill="none" strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round"
          style={index > 1 ? { stroke: item.color } : undefined}
          d={item.points.map((point, i) => `${i ? "L" : "M"}${x(new Date(point.at).getTime()).toFixed(1)},${y(point.value).toFixed(1)}`).join("")} />)}
        {at != null && <line className="cursor" x1={x(at)} x2={x(at)} y1={T} y2={H - B} vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="mt-1 flex flex-wrap items-baseline justify-end gap-2">
        <p className="chart-readout text-mu" aria-live="polite">{at == null
          ? <span className="sr-only">{t("Nu:")} {visible.map((item) => `${item.label} ${numeric(latest(item).value)} ${unit}`).join(" · ")}</span>
          : <>{t.dateTime(at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}: {visible.map((item) => { const point = pointAt(item); return `${item.label} ${point ? `${numeric(point.value)} ${unit}` : "—"}`; }).join(" · ")}
            {visible.length === 1 && pointAt(visible[0])?.componentId && <span className="text-mu"> · {componentNames[pointAt(visible[0])!.componentId!] ?? t("onbekend apparaat")}{pointAt(visible[0])?.source ? ` (${t(sourceLabel(pointAt(visible[0])!.source!))})` : ""}</span>}</>}
        </p>
      </div>
    </div>
  </section>;
}
