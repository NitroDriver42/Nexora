import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logError } from "@/lib/log";

export const dynamic = "force-dynamic";

/** Openbare health check voor monitoring: geeft geen organisatie- of gebruikersgegevens terug. */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("health_check");
    if (error) throw error;
    const db = data && typeof data === "object" && !Array.isArray(data) ? data : {};
    return NextResponse.json({ status: "ok", database: "ok", schema_version: "schema_version" in db ? db.schema_version : null }, { headers });
  } catch (error) {
    await logError("health.database_unreachable", error);
    return NextResponse.json({ status: "error", database: "unreachable" }, { status: 503, headers });
  }
}
