/** Serverkant van live bijwerken: cursor en nieuwe alerts voor de pop-up in de app (ADR 0031). Altijd onder RLS. */
import { logError } from "@/lib/log";
import { NEWS_LIMIT, type AlertNews } from "@/lib/live";
import type { AppSupabaseClient } from "@/lib/supabase/server";

/** Het nummer van de laatste alertactiviteit van deze organisatie; 0 als er nog niets is gebeurd. */
export async function latestActivity(supabase: AppSupabaseClient, orgId: string): Promise<number | null> {
  const { data, error } = await supabase.from("alert_activity").select("id").eq("org_id", orgId).order("id", { ascending: false }).limit(1).maybeSingle();
  if (error) { await logError("live.cursor_failed", error); return null; }
  return data?.id ?? 0;
}

type NewsRow = {
  id: number; action: string; alert_id: string;
  alerts: { severity: string; title: string; status: string; suppressed_reason: string | null; components: { name: string } | null } | null;
};

/** Alerts die na de cursor zijn (her)opend en nu nog open en niet onderdrukt zijn; per alert één keer, de nieuwste eerst. */
export async function alertNews(supabase: AppSupabaseClient, orgId: string, since: number): Promise<AlertNews[]> {
  const { data, error } = await supabase.from("alert_activity")
    .select("id,action,alert_id,alerts!alert_activity_alert_id_org_id_fkey(severity,title,status,suppressed_reason,components!alerts_component_id_org_id_fkey(name))")
    .eq("org_id", orgId).gt("id", since).in("action", ["opened", "reopened", "unsuppressed"])
    .order("id", { ascending: false }).limit(20);
  if (error) { await logError("live.news_failed", error); return []; }
  const seen = new Set<string>();
  const news: AlertNews[] = [];
  for (const row of (data ?? []) as unknown as NewsRow[]) {
    const alert = row.alerts;
    if (!alert || alert.status === "resolved" || alert.suppressed_reason || seen.has(row.alert_id)) continue;
    seen.add(row.alert_id);
    news.push({
      activity: row.id, alert: row.alert_id, action: row.action as AlertNews["action"],
      severity: alert.severity === "critical" ? "critical" : "warning", title: alert.title, device: alert.components?.name ?? null,
    });
    if (news.length === NEWS_LIMIT) break;
  }
  return news;
}
