import { NextResponse, type NextRequest } from "next/server";
import { describeIssues, enrollSchema, toHttp } from "@/lib/ingest";
import { readJsonBody } from "@/lib/api-body";
import { createAnonClient } from "@/lib/supabase/anon";
import { clientIp, sha256Hex } from "@/lib/security";
import { logError } from "@/lib/log";

export const dynamic = "force-dynamic";

/** POST /api/v1/enroll: ruilt een eenmalig enrollment-token in voor een apparaatcredential. */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  const body = await readJsonBody(request, 4_000);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status, headers });
  const parsed = enrollSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Ongeldige aanvraag.", details: describeIssues(parsed.error) }, { status: 400, headers });

  try {
    const { data, error } = await createAnonClient().rpc("enroll_device", {
      p_token: parsed.data.token, p_info: { agent_version: parsed.data.agent_version ?? null }, p_ip_key: sha256Hex(`ip|${clientIp(request.headers)}`),
    });
    if (error) throw error;
    const result = toHttp(data);
    return NextResponse.json(result.body, { status: result.status, headers: result.headers });
  } catch (error) {
    await logError("api.enroll_failed", error);
    return NextResponse.json({ error: "Aansluiten is mislukt. Probeer het later opnieuw." }, { status: 500, headers });
  }
}
