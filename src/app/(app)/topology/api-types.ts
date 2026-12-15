// Antwoorden van GET /api/topology (src/app/api/topology/route.ts). Getallen uit numeric-kolommen komen als getal of tekst.
import type { TimeRange } from "@/lib/topology-metrics";

export type LatestRow = { component_id: string; metric: string; value: number | string; unit: string | null; source: string; recorded_at: string };
export type LatestResponse = { at: string; rows: LatestRow[] };
export type SeriesRow = { bucket: string; component_id: string | null; metric: string; avg_value: number | string; min_value: number | string; max_value: number | string; total_value: number | string; samples: number };
export type SeriesResponse = { range: TimeRange; rows: SeriesRow[] };
export type StatsRow = { component_id: string | null; metric: string; samples: number; avg_value: number | string; min_value: number | string; max_value: number | string; p50: number | string; p90: number | string; p95: number | string; p99: number | string };
export type StatsResponse = { range: TimeRange; rows: StatsRow[] };
export type SummaryResponse = { range: TimeRange; throughput: { now: number | null; previous: number | null }; latency: { now: number | null; previous: number | null; samples: number } };
export type AvailabilityRow = { component_id: string; availability: number | null; online_s: number; offline_s: number; unknown_s: number; maintenance_s: number; measured_from: string };
export type AvailabilityResponse = { periods: Record<"1h" | "24h" | "7d" | "30d", AvailabilityRow[]> };
export type StateRow = { id: number; component_id?: string; state: string; started_at: string; ended_at: string | null };
export type AlertHistoryRow = { id: string; component_id?: string; severity: string; title: string; status?: string; opened_at: string; resolved_at: string | null; occurrences?: number };
export type EventRow = { id: string; component_id: string | null; event_type: string; severity: string; message: string; source: string; created_at: string };
export type MaintenanceRow = { id: string; name: string; scope_type?: string; component_id?: string | null; component_type?: string | null; location_id?: string | null; recurrence: string; starts_at: string; ends_at: string | null };
export type TimelineResponse = { range: TimeRange; states: StateRow[]; opened: AlertHistoryRow[]; resolved: AlertHistoryRow[]; events: EventRow[]; maintenance: MaintenanceRow[] };
export type HistoryRow = { key: string; at: string; kind: string; severity: string; title: string; action: string | null; subject: string | null; source: string | null; actor: string | null };
export type NodeResponse = { range: TimeRange; history: HistoryRow[]; alerts: AlertHistoryRow[]; states: StateRow[]; maintenance: MaintenanceRow[] };

export const num = (value: number | string | null | undefined) => (value == null ? null : Number(value));
