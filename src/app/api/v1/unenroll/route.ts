import { NextResponse, type NextRequest } from "next/server";
import { bearerToken, toHttp } from "@/lib/ingest";
import { createAnonClient } from "@/lib/supabase/anon";
import { clientIp, sha256Hex } from "@/lib/security";
import { logError } from "@/lib/log";

export const dynamic = "force-dynamic";

/** POST /api/v1/unenroll: een apparaat trekt zijn eigen sleutel in, bijvoorbeeld bij het verwijderen van de agent. */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return NextResponse.json({ error: "Gebruik Authorization: Bearer <apparaatsleutel>." }, { status: 401, headers: { ...headers, "WWW-Authenticate": "Bearer" } });
  try {
    const { data, error } = await createAnonClient().rpc("unenroll_device", { p_token: token, p_ip_key: sha256Hex(`ip|${clientIp(request.headers)}`) });
    if (error) throw error;
    const result = toHttp(data);
    return NextResponse.json(result.body, { status: result.status, headers: result.headers });
  } catch (error) {
    await logError("api.unenroll_failed", error);
    return NextResponse.json({ error: "Afmelden is mislukt. Probeer het later opnieuw." }, { status: 500, headers });
  }
}
