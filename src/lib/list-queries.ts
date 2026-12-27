/**
 * De zoekvragen achter de inventaris en de alertlijst, gedeeld door de pagina en de CSV-export (ADR 0029):
 * een export bevat zo precies wat de lijst met dezelfde filters toont, alleen zonder paginering.
 * Altijd met de sessie van de gebruiker en voor één organisatie; RLS blijft de eindgrens.
 */
import { logError } from "@/lib/log";
import { ilikeTerm, looksLikeIp, type InventoryParams } from "@/lib/inventory";
import { warrantyWindow } from "@/lib/warranty";
import type { AlertFilter, AlertParams } from "@/lib/alerts";
import type { AppSupabaseClient } from "@/lib/supabase/server";

/** Inventaris met filters en sortering; zoeken op IP-adres en dienstnaam gaat via een id-lijst. */
export async function inventoryQuery(supabase: AppSupabaseClient, orgId: string, params: InventoryParams, columns: string, count = false) {
  const extraIds: string[] = [];
  if (params.q) {
    const term = params.q.toLowerCase();
    const [workloads, ips] = await Promise.all([
      supabase.from("component_workloads").select("component_id").eq("org_id", orgId).ilike("name", `%${params.q.replace(/[%_\\]/g, "")}%`).limit(200),
      looksLikeIp(params.q) ? supabase.from("components").select("id,ip_address").eq("org_id", orgId).not("ip_address", "is", null) : Promise.resolve({ data: [], error: null }),
    ]);
    for (const result of [workloads, ips]) if (result.error) await logError("inventory.search_failed", result.error);
    extraIds.push(...(workloads.data ?? []).map((row) => row.component_id));
    extraIds.push(...((ips.data ?? []) as { id: string; ip_address: string | null }[]).filter((row) => String(row.ip_address).toLowerCase().startsWith(term)).map((row) => row.id));
  }

  const embed = `locations!components_location_id_org_id_fkey(name),hardware_inventory${params.hardware ? "!inner" : ""}(source)`;
  const select: string = `${columns},${embed}`;
  let query = supabase.from("device_overview").select(select, count ? { count: "exact" } : undefined).eq("org_id", orgId);
  if (params.type) query = query.eq("type", params.type);
  if (params.status) query = query.eq("health", params.status);
  if (params.location) query = query.eq("location_id", params.location);
  if (params.garantie) {
    const { today, soon } = warrantyWindow();
    query = query.neq("status", "retired");
    query = params.garantie === "verlopen" ? query.lt("warranty_until", today) : query.gte("warranty_until", today).lte("warranty_until", soon);
  }
  if (params.q) {
    const term = ilikeTerm(params.q);
    const ors = [`name.ilike.${term}`, `hostname.ilike.${term}`, `location.ilike.${term}`, `owner_name.ilike.${term}`];
    const ids = [...new Set(extraIds)].slice(0, 300);
    if (ids.length) ors.push(`id.in.(${ids.join(",")})`);
    query = query.or(ors.join(","));
  }
  query = query.order(params.sort === "status" ? "health_rank" : params.sort, { ascending: params.dir === "asc", nullsFirst: false });
  // Op naam en daarna id: een vaste volgorde, nodig om in blokken op te halen (lib/paged).
  if (params.sort !== "name") query = query.order("name");
  // In een object: een query is "thenable" en zou anders al bij het teruggeven van deze async functie uitgevoerd worden.
  return { query: query.order("id") };
}

const ALERT_COLUMNS = "id,severity,title,detail,status,suppressed_reason,snoozed_until,opened_at,resolved_at,occurrences,component_id";

/** Alerts voor één filter (actief, open, …), met ernst en zoeken op apparaatnaam. Zonder volgorde: die kiest de aanroeper. */
export function alertsQuery(supabase: AppSupabaseClient, orgId: string, params: AlertParams, filter: AlertFilter, head = false) {
  let query = supabase.from("alerts")
    .select(`${ALERT_COLUMNS},components!alerts_component_id_org_id_fkey${params.q ? "!inner" : ""}(name)`, { count: "exact", head })
    .eq("org_id", orgId);
  if (filter === "actief") query = query.neq("status", "resolved").is("suppressed_reason", null);
  if (filter === "open") query = query.eq("status", "open").is("suppressed_reason", null);
  if (filter === "bevestigd") query = query.eq("status", "acknowledged").is("suppressed_reason", null);
  if (filter === "onderdrukt") query = query.neq("status", "resolved").not("suppressed_reason", "is", null);
  if (filter === "opgelost") query = query.eq("status", "resolved");
  if (params.severity) query = query.eq("severity", params.severity);
  if (params.q) query = query.ilike("components.name", `%${params.q.replace(/[%_\\]/g, "")}%`);
  return query;
}

/** De volgorde van de alertlijst: opgeloste op oplostijd, de rest op ernst en dan nieuwste eerst. */
export function orderAlerts<Q extends { order: (column: string, options?: { ascending?: boolean }) => Q }>(query: Q, filter: AlertFilter): Q {
  const ordered = filter === "opgelost"
    ? query.order("resolved_at", { ascending: false })
    : query.order("severity", { ascending: true }).order("opened_at", { ascending: false });
  return ordered.order("id");
}
