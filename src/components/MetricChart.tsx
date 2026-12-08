"use client";

import { useMemo, useState } from "react";
import type { ChartSeries } from "@/lib/monitoring";
import { sourceLabel } from "@/lib/types";

type Props = { title: string; unit: string; series: ChartSeries[]; componentNames: Record<string, string> };

const numeric = (value: number) => value.toLocaleString("nl-NL", { maximumFractionDigits: 1 });

export default function MetricChart({ title, unit, series, componentNames }: Props) {
  const [selected, setSelected] = useState<{ label: string; at: string; value: number; componentId: string; source: string } | null>(null);
  const points = useMemo(() => series.flatMap((item) => item.points), [series]);
  const extent = useMemo(() => {
    if (!points.length) return null;
    const times = points.map((point) => new Date(point.at).getTime());
    const values = points.map((point) => point.value);
    return { minTime: Math.min(...times), maxTime: Math.max(...times), minValue: Math.min(0, ...values), maxValue: Math.max(1, ...values) };
  }, [points]);
  const x = (at: string) => !extent || extent.maxTime === extent.minTime ? 28 : 28 + ((new Date(at).getTime() - extent.minTime) / (extent.maxTime - extent.minTime)) * 252;
  const y = (value: number) => !extent || extent.maxValue === extent.minValue ? 70 : 8 + (1 - (value - extent.minValue) / (extent.maxValue - extent.minValue)) * 62;
  const stats = (item: ChartSeries) => item.points.length ? { min: Math.min(...item.points.map((p) => p.value)), max: Math.max(...item.points.map((p) => p.value)), avg: item.points.reduce((sum, p) => sum + p.value, 0) / item.points.length } : null;

  return <section className="monitor-chart card">
    <div className="mb-3 flex items-start justify-between gap-3"><div><h2>{title}</h2><p className="text-xs text-mu">Klik op een meetpunt voor de bron en tijd.</p></div><span className="text-xs text-mu">{unit}</span></div>
    {!extent ? <p className="py-8 text-center text-sm text-mu">Geen metingen beschikbaar voor de gekozen periode.</p> : <>
      <svg viewBox="0 0 300 92" className="h-44 w-full overflow-visible" role="img" aria-label={`${title}, interactieve meetgrafiek`}>
        {[8, 39, 70].map((line) => <line key={line} x1="28" y1={line} x2="280" y2={line} className="stroke-ln" strokeWidth=".6" />)}
        <text x="0" y="12" className="fill-mu text-[7px]">{numeric(extent.maxValue)}</text><text x="0" y="73" className="fill-mu text-[7px]">{numeric(extent.minValue)}</text>
        {series.map((item, seriesIndex) => {
          const path = item.points.map((point, index) => `${index ? "L" : "M"}${x(point.at)},${y(point.value)}`).join(" ");
          return <g key={`${item.label}-${item.key}-${seriesIndex}`}><path d={path} fill="none" stroke={item.color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
            {item.points.map((point, pointIndex) => <circle key={`${point.componentId}-${point.at}-${point.value}-${pointIndex}`} cx={x(point.at)} cy={y(point.value)} r="2.6" fill={item.color} className="cursor-pointer focus:outline-none" tabIndex={0}
              onClick={() => setSelected({ label: item.label, ...point })} onKeyDown={(event) => event.key === "Enter" && setSelected({ label: item.label, ...point })}><title>{`${item.label}: ${numeric(point.value)} ${unit}`}</title></circle>)}
          </g>;
        })}
      </svg>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">{series.filter((item) => item.points.length).map((item, index) => { const summary = stats(item)!; return <span key={`${item.label}-${item.key}-${index}`}><i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: item.color }} />{item.label}: gem. {numeric(summary.avg)}, piek {numeric(summary.max)}, min. {numeric(summary.min)}</span>; })}</div>
      {selected && <p className="mt-3 border-t border-ln pt-3 text-xs"><b>{selected.label}</b>: {numeric(selected.value)} {unit} op {new Date(selected.at).toLocaleString("nl-NL")}, {componentNames[selected.componentId] ?? "onbekend apparaat"} <span className="text-mu">({sourceLabel(selected.source as "manual" | "integration" | "demo")})</span></p>}
    </>}
  </section>;
}
