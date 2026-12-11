import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { bearerToken, describeIssues, toHttp } from "@/lib/ingest";
import { readJsonBody } from "@/lib/api-body";
import { createAnonClient } from "@/lib/supabase/anon";
import { clientIp, sha256Hex } from "@/lib/security";
import { logError } from "@/lib/log";

type Options<S extends z.ZodType> = {
  maxBytes: number; schema: S; event: string;
  call: (client: ReturnType<typeof createAnonClient>, token: string, payload: z.output<S>, ipKey: string) => PromiseLike<{ data: unknown; error: unknown }>;
};

/** Gedeelde afhandeling van API-aanroepen met een apparaatsleutel: sleutel, omvang, vorm, en dan de databasefunctie. */
export async function deviceCall<S extends z.ZodType>(request: NextRequest, { maxBytes, schema, event, call }: Options<S>) {
  const headers = { "Cache-Control": "no-store" };
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return NextResponse.json({ error: "Gebruik Authorization: Bearer <sleutel>." }, { status: 401, headers: { ...headers, "WWW-Authenticate": "Bearer" } });
  const body = await readJsonBody(request, maxBytes);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status, headers });
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Ongeldige payload.", details: describeIssues(parsed.error) }, { status: 400, headers });
  try {
    const { data, error } = await call(createAnonClient(), token, parsed.data, sha256Hex(`ip|${clientIp(request.headers)}`));
    if (error) throw error;
    const result = toHttp(data);
    return NextResponse.json(result.body, { status: result.status, headers: result.headers });
  } catch (error) {
    await logError(event, error);
    return NextResponse.json({ error: "Verwerken is mislukt. Probeer het later opnieuw." }, { status: 500, headers });
  }
}
