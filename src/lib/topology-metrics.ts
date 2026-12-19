/**
 * Tijdsperiodes, meetwaarden en weergave van getallen voor Topologie 2.0 (ADR 0025). Zuiver; gedeeld door de API-route
 * (validatie) en de client (weergave). Losse metingen leven 30 dagen, dus een periode begint nooit eerder.
 */
import { z } from "zod";
import { m, type Msg, type T } from "@/lib/i18n";
import type { ChartSeries } from "@/lib/monitoring";

export const RANGES = [
  { value: "15m", label: m("15 min"), ms: 15 * 60_000 },
  { value: "1h", label: m("1 uur"), ms: 3_600_000 },
  { value: "6h", label: m("6 uur"), ms: 6 * 3_600_000 },
  { value: "24h", label: m("24 uur"), ms: 24 * 3_600_000 },
  { value: "7d", label: m("7 dagen"), ms: 7 * 86_400_000 },
  { value: "30d", label: m("30 dagen"), ms: 30 * 86_400_000 },
] as const;
export type RangeKey = (typeof RANGES)[number]["value"] | "custom";
export const MAX_BACK_MS = 30 * 86_400_000;
const MIN_SPAN_MS = 5 * 60_000;

/** Tijdvakken die PostgreSQL als interval leest, van fijn naar grof. */
const BUCKETS: [string, number][] = [
  ["1 minute", 60_000], ["5 minutes", 300_000], ["15 minutes", 900_000], ["1 hour", 3_600_000],
  ["2 hours", 7_200_000], ["6 hours", 21_600_000], ["12 hours", 43_200_000], ["1 day", 86_400_000],
];
/** Het fijnste tijdvak met hoogstens `points` punten (standaard 150): genoeg detail, weinig DOM. */
export function bucketFor(spanMs: number, points = 150): string {
  return (BUCKETS.find(([, ms]) => spanMs / ms <= points) ?? BUCKETS[BUCKETS.length - 1])[0];
}
export const bucketMs = (bucket: string) => BUCKETS.find(([b]) => b === bucket)?.[1] ?? 60_000;

export type TimeRange = { key: RangeKey; from: string; to: string; bucket: string };

export const isRangeKey = (value: string): value is RangeKey => value === "custom" || RANGES.some((r) => r.value === value);

/**
 * Vaste periode of een eigen periode (van-tot). Een ongeldige eigen periode valt terug op 24 uur; `null` als de
 * invoer niet te lezen is. Het begin ligt nooit verder dan 30 dagen terug en het eind nooit in de toekomst.
 */
export function resolveRange(key: string, from?: string | null, to?: string | null, now = new Date()): TimeRange {
  const end = now.getTime();
  if (key === "custom" && from && to) {
    const a = Date.parse(from), b = Date.parse(to);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      const start = Math.max(a, end - MAX_BACK_MS), stop = Math.min(b, end);
      if (stop - start >= MIN_SPAN_MS) return { key: "custom", from: new Date(start).toISOString(), to: new Date(stop).toISOString(), bucket: bucketFor(stop - start) };
    }
  }
  const range = RANGES.find((r) => r.value === key) ?? RANGES[3];
  return { key: range.value, from: new Date(end - range.ms).toISOString(), to: new Date(end).toISOString(), bucket: bucketFor(range.ms) };
}

/**
 * De periode ervoor, even lang: voor "ten opzichte van de vorige periode". Losse metingen leven 30 dagen
 * (app.purge_metric_samples); ligt de vorige periode (deels) verder terug, dan valt er niets eerlijk te vergelijken
 * en is het antwoord null (de pagina zegt dan "geen vorige periode").
 */
export function previousRange(range: TimeRange, now = new Date()): TimeRange | null {
  const span = Date.parse(range.to) - Date.parse(range.from);
  const from = Date.parse(range.from) - span;
  if (from < now.getTime() - MAX_BACK_MS) return null;
  return { ...range, from: new Date(from).toISOString(), to: range.from };
}

/** Meetwaarden die in metric_samples kunnen staan (check-constraint). */
export const METRICS = ["cpu_percent", "memory_percent", "storage_used_percent", "storage_total_gb", "network_in_mbps", "network_out_mbps", "latency_ms", "packet_loss_percent", "uptime_percent", "temperature_c", "active_connections",
  "requests_per_second", "error_rate_percent", "response_time_ms", "disk_iops", "query_latency_ms", "cache_hit_percent", "container_restarts", "pod_count"] as const;
export type MetricKey = (typeof METRICS)[number];
export const METRIC_INFO: Record<MetricKey, { label: Msg; unit: string }> = {
  cpu_percent: { label: m("CPU"), unit: "%" },
  memory_percent: { label: m("Geheugen"), unit: "%" },
  storage_used_percent: { label: m("Opslag"), unit: "%" },
  storage_total_gb: { label: m("Opslag totaal"), unit: "GB" },
  network_in_mbps: { label: m("Inkomend"), unit: "Mb/s" },
  network_out_mbps: { label: m("Uitgaand"), unit: "Mb/s" },
  latency_ms: { label: m("Latentie"), unit: "ms" },
  packet_loss_percent: { label: m("Pakketverlies"), unit: "%" },
  uptime_percent: { label: m("Uptime"), unit: "%" },
  temperature_c: { label: m("Temperatuur"), unit: "°C" },
  active_connections: { label: m("Actieve verbindingen"), unit: "" },
  requests_per_second: { label: m("Verzoeken per seconde"), unit: "req/s" },
  error_rate_percent: { label: m("Foutpercentage"), unit: "%" },
  response_time_ms: { label: m("Responstijd"), unit: "ms" },
  disk_iops: { label: m("Schijf-IOPS"), unit: "IOPS" },
  query_latency_ms: { label: m("Querylatentie"), unit: "ms" },
  cache_hit_percent: { label: m("Cachetreffers"), unit: "%" },
  container_restarts: { label: m("Containerherstarts"), unit: "" },
  pod_count: { label: m("Pods"), unit: "" },
};

// ---------------------------------------------------------------------------------------------------------------
// API-invoer (GET /api/topology)

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const metricList = z.string().transform((s) => s.split(",").filter(Boolean)).pipe(z.array(z.enum(METRICS)).min(1).max(4));
const range = { periode: z.string().refine(isRangeKey).default("24h"), van: z.string().max(40).optional(), tot: z.string().max(40).optional() };
export const API_QUERY = z.discriminatedUnion("soort", [
  z.object({ soort: z.literal("laatste") }),
  z.object({ soort: z.literal("reeks"), metrics: metricList, apparaten: z.string().transform((s) => s.split(",").filter(Boolean)).pipe(z.array(uuid).max(8)).optional(), ...range }),
  z.object({ soort: z.literal("statistiek"), metrics: metricList, perApparaat: z.enum(["0", "1"]).default("0"), ...range }),
  z.object({ soort: z.literal("samenvatting"), ...range }),
  z.object({ soort: z.literal("tijdlijn"), ...range }),
  z.object({ soort: z.literal("beschikbaarheid") }),
  z.object({ soort: z.literal("apparaat"), id: uuid, ...range }),
]);
export type ApiQuery = z.infer<typeof API_QUERY>;

/** Querystring voor de API, met de periode erbij. */
export function apiUrl(params: Record<string, string | undefined>, range?: TimeRange): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  if (range) { search.set("periode", range.key); if (range.key === "custom") { search.set("van", range.from); search.set("tot", range.to); } }
  return `/api/topology?${search}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Getallen

/** Mb/s leesbaar: vanaf 1000 als Gb/s, onder 1 als kb/s. */
export function formatRate(mbps: number | null | undefined, t: T): string {
  if (mbps == null || !Number.isFinite(mbps)) return "—";
  if (Math.abs(mbps) >= 1000) return `${t.num(mbps / 1000, { maximumFractionDigits: 2 })} Gb/s`;
  if (Math.abs(mbps) > 0 && Math.abs(mbps) < 1) return `${t.num(mbps * 1000, { maximumFractionDigits: 0 })} kb/s`;
  return `${t.num(mbps, { maximumFractionDigits: 1 })} Mb/s`;
}
export function formatValue(value: number | null | undefined, unit: string, t: T): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (unit === "Mb/s") return formatRate(value, t);
  return `${t.num(value, { maximumFractionDigits: unit === "ms" && value < 10 ? 2 : 1 })}${unit ? (unit === "%" ? "%" : ` ${unit}`) : ""}`;
}

/** Schaal een reeks in Mb/s naar Gb/s als de grootste waarde dat vraagt; één eenheid per grafiek. */
export function scaleRate(series: ChartSeries[]): { series: ChartSeries[]; unit: string } {
  const max = Math.max(0, ...series.flatMap((s) => s.points.map((p) => p.value)));
  if (max < 1000) return { series, unit: "Mb/s" };
  return { series: series.map((s) => ({ ...s, points: s.points.map((p) => ({ ...p, value: p.value / 1000 })) })), unit: "Gb/s" };
}

/** Verandering ten opzichte van de vorige periode, of null als een van beide ontbreekt. */
export function change(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** Stap 0-5 voor de warmtekaart (één tint, licht naar donker). Percentages absoluut, de rest relatief aan het maximum. */
export function heatStep(value: number | null, metric: MetricKey, max: number): number | null {
  if (value == null) return null;
  const fraction = metric.endsWith("_percent") && metric !== "packet_loss_percent" ? value / 100
    : metric === "latency_ms" ? Math.log10(1 + value) / Math.log10(1 + Math.max(200, max))
    : metric === "packet_loss_percent" ? Math.min(1, value / 10)
    : max > 0 ? value / max : 0;
  return Math.max(0, Math.min(5, Math.round(fraction * 5)));
}

type Field = "avg_value" | "min_value" | "max_value" | "total_value";
export type SeriesInputRow = { bucket: string; component_id: string | null; metric: string } & Record<Field, number | string>;
export type SeriesDef = { key: string; label: string; color: string; metric: string; field: Field; component?: string | null };
/** Rijen van topology_metric_series naar grafiekreeksen. Een reeks zonder punten blijft leeg (de grafiek zegt dat). */
export function chartSeries(rows: SeriesInputRow[], defs: SeriesDef[]): ChartSeries[] {
  return defs.map(({ field, metric, component, ...def }) => ({
    ...def,
    points: rows.filter((r) => r.metric === metric && (component === undefined || r.component_id === component))
      .sort((a, b) => Date.parse(a.bucket) - Date.parse(b.bucket))
      .map((r) => ({ at: r.bucket, value: Number(r[field]) })),
  }));
}

/** Een meting is actueel als ze jonger is dan 15 minuten; anders historisch. */
export const isFresh = (at: string, now = Date.now()) => now - Date.parse(at) < 15 * 60_000;
