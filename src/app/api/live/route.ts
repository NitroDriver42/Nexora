import { NextResponse } from "next/server";
import { getContextOrNull } from "@/lib/org";
import { logError } from "@/lib/log";
import { NO_LIVE_STATE } from "@/lib/live";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

/** Stand van zaken voor open schermen (ADR 0017): aantal actieve alerts en een stempel die verandert als er iets nieuws is. */
export async function GET() {
  try {
    const ctx = await getContextOrNull();
    if (!ctx?.org) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401, headers });
    const { data, error } = await ctx.supabase.rpc("live_state", { p_org: ctx.orgId }).maybeSingle();
    if (error) throw error;
    return NextResponse.json({ org: ctx.orgId, ...(data ?? NO_LIVE_STATE) }, { headers });
  } catch (error) {
    await logError("live.state_failed", error);
    return NextResponse.json({ error: "De actuele stand is nu niet beschikbaar." }, { status: 503, headers });
  }
}
