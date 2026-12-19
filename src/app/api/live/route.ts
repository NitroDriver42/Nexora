import { NextResponse, type NextRequest } from "next/server";
import { getContextOrNull } from "@/lib/org";
import { logError } from "@/lib/log";
import { DEMO_POLL_MS, NO_LIVE_STATE, parseCursor } from "@/lib/live";
import { alertNews, latestActivity } from "@/lib/live-server";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

/**
 * Stand van zaken voor open schermen (ADR 0017): aantal actieve alerts en een stempel die verandert als er iets nieuws is.
 * Met `?na=<cursor>` ook de alerts die sindsdien zijn opengegaan, voor de pop-up in de app (ADR 0031). De cursor is
 * het nummer van de laatste regel in `alert_activity`; alles met de sessie van de gebruiker, dus onder RLS.
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getContextOrNull();
    if (!ctx?.org) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401, headers });
    const demo = ctx.environment === "demo";
    if (demo) {
      // De simulatie zet een stap als die aan de beurt is (ADR 0027). Mislukt dat, dan toont het scherm de laatste stand.
      const tick = await ctx.supabase.rpc("demo_tick", { p_org: ctx.orgId });
      if (tick.error) await logError("simulation.tick_failed", tick.error);
    }
    const since = parseCursor(request.nextUrl.searchParams.get("na"));
    const [{ data, error }, cursor] = await Promise.all([
      ctx.supabase.rpc("live_state", { p_org: ctx.orgId }).maybeSingle(),
      latestActivity(ctx.supabase, ctx.orgId),
    ]);
    if (error) throw error;
    const news = since !== null && cursor !== null && cursor > since ? await alertNews(ctx.supabase, ctx.orgId, since) : undefined;
    return NextResponse.json({
      org: ctx.orgId, ...(data ?? NO_LIVE_STATE), ...(demo ? { pollMs: DEMO_POLL_MS } : {}),
      ...(cursor !== null ? { cursor } : {}), ...(news?.length ? { news } : {}),
    }, { headers });
  } catch (error) {
    await logError("live.state_failed", error);
    return NextResponse.json({ error: "De actuele stand is nu niet beschikbaar." }, { status: 503, headers });
  }
}
