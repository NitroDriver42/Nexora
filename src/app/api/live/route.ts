import { NextResponse } from "next/server";
import { getContextOrNull } from "@/lib/org";
import { logError } from "@/lib/log";
import { DEMO_POLL_MS, NO_LIVE_STATE } from "@/lib/live";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

/** Stand van zaken voor open schermen (ADR 0017): aantal actieve alerts en een stempel die verandert als er iets nieuws is. */
export async function GET() {
  try {
    const ctx = await getContextOrNull();
    if (!ctx?.org) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401, headers });
    const demo = ctx.environment === "demo";
    if (demo) {
      // De simulatie zet een stap als die aan de beurt is (ADR 0027). Mislukt dat, dan toont het scherm de laatste stand.
      const tick = await ctx.supabase.rpc("demo_tick", { p_org: ctx.orgId });
      if (tick.error) await logError("simulation.tick_failed", tick.error);
    }
    const { data, error } = await ctx.supabase.rpc("live_state", { p_org: ctx.orgId }).maybeSingle();
    if (error) throw error;
    return NextResponse.json({ org: ctx.orgId, ...(data ?? NO_LIVE_STATE), ...(demo ? { pollMs: DEMO_POLL_MS } : {}) }, { headers });
  } catch (error) {
    await logError("live.state_failed", error);
    return NextResponse.json({ error: "De actuele stand is nu niet beschikbaar." }, { status: 503, headers });
  }
}
