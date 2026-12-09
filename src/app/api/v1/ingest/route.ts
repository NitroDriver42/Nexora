import { NextResponse, type NextRequest } from "next/server";
import { MAX_BODY_BYTES, bearerToken, describeIssues, ingestSchema, toHttp } from "@/lib/ingest";
import { readJsonBody } from "@/lib/api-body";
import { createAnonClient } from "@/lib/supabase/anon";
import { clientIp, sha256Hex } from "@/lib/security";
import { logError } from "@/lib/log";

export const dynamic = "force-dynamic";

/** POST /api/v1/ingest: heartbeat, metingen en inventaris van één apparaat (docs/INTEGRATIE.md). */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return NextResponse.json({ error: "Gebruik Authorization: Bearer <sleutel>." }, { status: 401, headers: { ...headers, "WWW-Authenticate": "Bearer" } });

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status, headers });
  const parsed = ingestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Ongeldige payload.", details: describeIssues(parsed.error) }, { status: 400, headers });

  try {
    const { data, error } = await createAnonClient().rpc("ingest", {
      p_token: token, p_payload: parsed.data, p_ip_key: sha256Hex(`ip|${clientIp(request.headers)}`),
    });
    if (error) throw error;
    const result = toHttp(data);
    return NextResponse.json(result.body, { status: result.status, headers: result.headers });
  } catch (error) {
    await logError("api.ingest_failed", error);
    return NextResponse.json({ error: "Verwerken is mislukt. Probeer het later opnieuw." }, { status: 500, headers });
  }
}
