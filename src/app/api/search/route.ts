import { NextResponse, type NextRequest } from "next/server";
import { getContextOrNull } from "@/lib/org";
import { logError } from "@/lib/log";
import { normaliseQuery, toSearchHits } from "@/lib/search";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

/** Globaal zoeken binnen de actieve organisatie; de database beslist via RLS wat iemand mag zien. */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getContextOrNull();
    if (!ctx?.org) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401, headers });
    const q = normaliseQuery(request.nextUrl.searchParams.get("q") ?? "");
    if (!q) return NextResponse.json({ hits: [] }, { headers });
    const { data, error } = await ctx.supabase.rpc("search_all", { p_org: ctx.orgId, p_q: q });
    if (error) throw error;
    return NextResponse.json({ hits: toSearchHits(data ?? [], await getT()) }, { headers });
  } catch (error) {
    await logError("search.failed", error);
    return NextResponse.json({ error: "Zoeken is nu niet beschikbaar." }, { status: 503, headers });
  }
}
