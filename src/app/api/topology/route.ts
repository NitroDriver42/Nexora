import { NextResponse, type NextRequest } from "next/server";
import { getContextOrNull } from "@/lib/org";
import { logError } from "@/lib/log";
import { allPages } from "@/lib/paged";
import { API_QUERY, bucketFor, previousRange, resolveRange, type TimeRange } from "@/lib/topology-metrics";
import type { AppSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

type Ctx = { supabase: AppSupabaseClient; orgId: string };

/**
 * Meetgegevens voor de topologiepagina (ADR 0025), los van de kaart opgehaald: een andere periode of verversen bouwt
 * de kaart dus niet opnieuw op. Alles gebeurt met de sessie van de gebruiker en altijd voor de actieve organisatie;
 * de databasefuncties controleren het lidmaatschap en RLS beslist bij gewone tabellen.
 */
export async function GET(request: NextRequest) {
  const ctx = await getContextOrNull().catch(() => null);
  if (!ctx?.org || !ctx.orgId) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401, headers });
  const parsed = API_QUERY.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Ongeldige aanvraag." }, { status: 400, headers });
  const q = parsed.data;
  try {
    const c: Ctx = { supabase: ctx.supabase, orgId: ctx.orgId };
    const body = await handle(c, q);
    if (body === null) return NextResponse.json({ error: "Niet gevonden." }, { status: 404, headers });
    return NextResponse.json(body, { headers });
  } catch (error) {
    await logError("topology.api_failed", error, { kind: q.soort });
    return NextResponse.json({ error: "Meetgegevens zijn nu niet beschikbaar." }, { status: 503, headers });
  }
}

async function handle({ supabase, orgId }: Ctx, q: ReturnType<typeof API_QUERY.parse>) {
  const check = <D>(result: { data: D; error: unknown }) => { if (result.error) throw result.error; return result.data; };
  // Functieresultaten vallen ook onder de grens van 1000 rijen per verzoek (RISKS R3): in blokken, met vaste volgorde.
  const series = (range: TimeRange, metrics: string[], bucket = range.bucket, components?: string[]) => allPages((a, b) => supabase.rpc("topology_metric_series", {
    p_org: orgId, p_metrics: metrics, p_from: range.from, p_to: range.to, p_bucket: bucket, ...(components?.length ? { p_components: components } : {}),
  }).order("bucket").order("component_id").order("metric").range(a, b), 40_000);
  const stats = (range: TimeRange, metrics: string[], byComponent = false) => allPages((a, b) => supabase.rpc("topology_metric_stats", {
    p_org: orgId, p_metrics: metrics, p_from: range.from, p_to: range.to, p_by_component: byComponent,
  }).order("component_id").order("metric").range(a, b), 80_000);

  switch (q.soort) {
    case "laatste": {
      const since = new Date(Date.now() - 2 * 86_400_000 + 60_000).toISOString();
      return { at: new Date().toISOString(), rows: check(await allPages((a, b) => supabase.rpc("topology_metric_latest", { p_org: orgId, p_since: since }).order("component_id").order("metric").range(a, b), 200_000)) ?? [] };
    }
    case "reeks": {
      const range = resolveRange(q.periode, q.van, q.tot);
      return { range, rows: check(await series(range, q.metrics, range.bucket, q.apparaten)) ?? [] };
    }
    case "statistiek": {
      const range = resolveRange(q.periode, q.van, q.tot);
      return { range, rows: check(await stats(range, q.metrics, q.perApparaat === "1")) ?? [] };
    }
    case "samenvatting": {
      // Doorvoer: totaal over apparaten per tijdvak, gemiddeld over de periode. Latentie: gemiddelde van alle metingen.
      const range = resolveRange(q.periode, q.van, q.tot), before = previousRange(range);
      const coarse = bucketFor(Date.parse(range.to) - Date.parse(range.from), 40);
      const nothing = Promise.resolve({ data: null, error: null, capped: false });
      const [now, prev, latNow, latPrev] = await Promise.all([
        series(range, ["network_in_mbps", "network_out_mbps"], coarse), before ? series(before, ["network_in_mbps", "network_out_mbps"], coarse) : nothing,
        stats(range, ["latency_ms"]), before ? stats(before, ["latency_ms"]) : nothing,
      ]);
      const throughput = (rows: { bucket: string; total_value: number }[] | null) => {
        const perBucket = new Map<string, number>();
        for (const row of rows ?? []) perBucket.set(row.bucket, (perBucket.get(row.bucket) ?? 0) + Number(row.total_value));
        return perBucket.size ? [...perBucket.values()].reduce((a, b) => a + b, 0) / perBucket.size : null;
      };
      const latency = (rows: { avg_value: number; samples: number }[] | null) => rows?.[0] ? { value: Number(rows[0].avg_value), samples: rows[0].samples } : null;
      return {
        range,
        throughput: { now: throughput(check(now)), previous: throughput(check(prev)) },
        latency: { now: latency(check(latNow))?.value ?? null, previous: latency(check(latPrev))?.value ?? null, samples: latency(check(latNow))?.samples ?? 0 },
      };
    }
    case "tijdlijn": {
      const range = resolveRange(q.periode, q.van, q.tot);
      const [states, opened, resolved, events, maintenance] = await Promise.all([
        supabase.from("monitoring_state_history").select("id,component_id,state,started_at,ended_at").eq("org_id", orgId).gte("started_at", range.from).lte("started_at", range.to).order("started_at", { ascending: false }).limit(300),
        supabase.from("alerts").select("id,component_id,severity,title,opened_at,resolved_at,status").eq("org_id", orgId).gte("opened_at", range.from).lte("opened_at", range.to).order("opened_at", { ascending: false }).limit(200),
        supabase.from("alerts").select("id,component_id,severity,title,opened_at,resolved_at,status").eq("org_id", orgId).gte("resolved_at", range.from).lte("resolved_at", range.to).order("resolved_at", { ascending: false }).limit(200),
        supabase.from("infrastructure_events").select("id,component_id,event_type,severity,message,source,created_at").eq("org_id", orgId).gte("created_at", range.from).lte("created_at", range.to).order("created_at", { ascending: false }).limit(200),
        supabase.from("maintenance_windows").select("id,name,scope_type,component_id,component_type,location_id,recurrence,starts_at,ends_at").eq("org_id", orgId).lte("starts_at", range.to).order("starts_at", { ascending: false }).limit(100),
      ]);
      return { range, states: check(states) ?? [], opened: check(opened) ?? [], resolved: check(resolved) ?? [], events: check(events) ?? [], maintenance: check(maintenance) ?? [] };
    }
    case "beschikbaarheid": {
      const to = new Date(), periods = [["1h", 3_600_000], ["24h", 86_400_000], ["7d", 7 * 86_400_000], ["30d", 30 * 86_400_000]] as const;
      const results = await Promise.all(periods.map(([, ms]) => allPages((a, b) => supabase.rpc("availability", { p_org: orgId, p_from: new Date(to.getTime() - ms).toISOString(), p_to: to.toISOString() }).order("component_id").range(a, b))));
      return { periods: Object.fromEntries(periods.map(([key], i) => [key, check(results[i]) ?? []])) };
    }
    case "apparaat": {
      // Eerst controleren dat het apparaat bij de actieve organisatie hoort; anders 404, ook als RLS het zou tonen.
      const device = check(await supabase.from("components").select("id").eq("org_id", orgId).eq("id", q.id).maybeSingle());
      if (!device) return null;
      const range = resolveRange(q.periode, q.van, q.tot);
      const [history, alerts, states, maintenance] = await Promise.all([
        supabase.rpc("infrastructure_history", { p_org: orgId, p_component: q.id, p_limit: 40 }),
        supabase.from("alerts").select("id,severity,title,status,opened_at,resolved_at,occurrences").eq("org_id", orgId).eq("component_id", q.id).order("opened_at", { ascending: false }).limit(40),
        supabase.from("monitoring_state_history").select("id,state,started_at,ended_at").eq("org_id", orgId).eq("component_id", q.id).order("started_at", { ascending: false }).limit(40),
        supabase.from("maintenance_windows").select("id,name,recurrence,starts_at,ends_at").eq("org_id", orgId).eq("component_id", q.id).order("starts_at", { ascending: false }).limit(20),
      ]);
      return { range, history: check(history) ?? [], alerts: check(alerts) ?? [], states: check(states) ?? [], maintenance: check(maintenance) ?? [] };
    }
  }
}
