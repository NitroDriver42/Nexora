import type { AppSupabaseClient } from "@/lib/supabase/server";
import { BUCKETS, periodStart, type Period, type RollupRow } from "@/lib/monitoring";
import { logError } from "@/lib/log";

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
