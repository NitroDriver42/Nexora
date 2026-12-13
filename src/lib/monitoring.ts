import type { MetricSample } from "@/lib/types";
import { m } from "@/lib/i18n";

export const PERIODS = [
  { value: "1h", label: m("1 uur"), hours: 1 },
  { value: "6h", label: m("6 uur"), hours: 6 },
  { value: "24h", label: m("24 uur"), hours: 24 },
  { value: "7d", label: m("7 dagen"), hours: 24 * 7 },
  { value: "30d", label: m("30 dagen"), hours: 24 * 30 },
] as const;

export type Period = (typeof PERIODS)[number]["value"];
export type ChartPoint = { at: string; value: number; componentId?: string; source?: MetricSample["source"] };
export type ChartSeries = { key: string; label: string; color: string; points: ChartPoint[] };

export function byTimeThenId(a: MetricSample, b: MetricSample) {
  return new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
    || a.component_id.localeCompare(b.component_id)
    || a.id.localeCompare(b.id);
}

export function periodStart(period: string, now = new Date()) {
  const selected = PERIODS.find((item) => item.value === period) ?? PERIODS[2];
  return new Date(now.getTime() - selected.hours * 60 * 60 * 1000).toISOString();
}

export function latestValues(samples: MetricSample[]) {
  const values = new Map<string, MetricSample>();
  for (const sample of samples) {
    const current = values.get(`${sample.component_id}:${sample.metric}`);
    if (!current || new Date(sample.recorded_at) > new Date(current.recorded_at)) values.set(`${sample.component_id}:${sample.metric}`, sample);
  }
  return [...values.values()];
}

export function averageLatest(samples: MetricSample[], metric: string) {
  const matching = latestValues(samples).filter((sample) => sample.metric === metric);
  if (!matching.length) return null;
  return matching.reduce((sum, sample) => sum + Number(sample.value), 0) / matching.length;
}

export function seriesFor(samples: MetricSample[], definitions: Omit<ChartSeries, "points">[]): ChartSeries[] {
  return definitions.map((definition) => ({
    ...definition,
    points: samples.filter((sample) => sample.metric === definition.key)
      .sort(byTimeThenId)
      .map((sample) => ({ at: sample.recorded_at, value: Number(sample.value), componentId: sample.component_id, source: sample.source })),
  }));
}

export function formatMetric(value: number | null, suffix = "%") {
  return value == null ? "—" : `${value.toLocaleString("nl-NL", { maximumFractionDigits: 1 })}${suffix}`;
}

/** Tijdvak per periode voor public.metric_series (max. ~180 punten per reeks). */
export const BUCKETS: Record<Period, string> = { "1h": "10 minutes", "6h": "10 minutes", "24h": "10 minutes", "7d": "4 hours", "30d": "4 hours" };

export type RollupRow = { bucket: string; metric: string; avg_value: number; total_value: number; samples: number };

/**
 * Zet samengevatte rijen om naar grafiekreeksen. `field` kiest het gemiddelde over apparaten
 * (bijv. CPU) of het totaal over apparaten (bijv. netwerkverkeer).
 */
export function seriesFromRollup(rows: RollupRow[], definitions: { key: string; label: string; color: string; field: "avg_value" | "total_value" }[]): ChartSeries[] {
  return definitions.map(({ field, ...definition }) => ({
    ...definition,
    points: rows.filter((row) => row.metric === definition.key)
      .sort((a, b) => new Date(a.bucket).getTime() - new Date(b.bucket).getTime())
      .map((row) => ({ at: row.bucket, value: Number(row[field]) })),
  }));
}
