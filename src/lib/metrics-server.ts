import type { AppSupabaseClient } from "@/lib/supabase/server";
import { BUCKETS, periodStart, type Period, type RollupRow } from "@/lib/monitoring";
import { logError } from "@/lib/log";
import { allPages } from "@/lib/paged";
import { forecastDevices, type CapacityRow } from "@/lib/capacity";

/**
 * Samengevatte meetreeksen uit public.metric_series: gemiddelde en totaal per tijdvak over alle
 * apparaten van de organisatie, of over één apparaat. Geeft bij een fout `null` (de pagina zegt dat).
 */
export async function loadRollup(supabase: AppSupabaseClient, orgId: string, metrics: string[], period: Period, componentId?: string | null): Promise<RollupRow[] | null> {
  const { data, error } = await supabase.rpc("metric_series", {
    p_org: orgId, p_metrics: metrics, p_from: periodStart(period), p_bucket: BUCKETS[period], ...(componentId ? { p_component: componentId } : {}),
  });
  if (error) { await logError("metrics.rollup_failed", error, { period }); return null; }
  return (data ?? []) as RollupRow[];
}

/** Apparaten waarvan de opslag binnenkort volloopt (lib/capacity), voor de organisatie of één apparaat. `null` bij een fout. */
export async function loadStorageForecast(supabase: AppSupabaseClient, orgId: string, componentId?: string | null) {
  const { data, error } = await allPages((a, b) => supabase.rpc("storage_daily", { p_org: orgId, ...(componentId ? { p_component: componentId } : {}) })
    .order("component_id").order("bucket").range(a, b));
  if (error) { await logError("metrics.forecast_failed", error); return null; }
  return forecastDevices(data as CapacityRow[]);
}
