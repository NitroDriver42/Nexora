import { z } from "zod";

/**
 * Contract van de publieke API (master prompt §8.6, docs/INTEGRATIE.md, docs/openapi.yaml).
 * De route valideert hier; de databasefunctie controleert alles nog een keer, want die is publiek aanroepbaar.
 * Onbekende velden worden genegeerd (en niet doorgegeven), zodat nieuwere clients blijven werken.
 */
export const MAX_BODY_BYTES = 1_000_000;
export const MAX_METRICS = 500;
export const MAX_SOFTWARE = 5000;

const isoTime = z.iso.datetime({ offset: true });
const mac = z.string().regex(/^[0-9a-fA-F]{2}([:-][0-9a-fA-F]{2}){5}$/, "ongeldig MAC-adres");

export const ingestSchema = z.object({
  schema: z.literal("1"),
  device: z.object({
    component_id: z.uuid().optional(),
    agent_id: z.uuid().optional(),
    hostname: z.string().trim().min(1).max(255).optional(),
    serial: z.string().trim().min(1).max(200).optional(),
    macs: z.array(mac).max(32).optional(),
  }).optional(),
  sent_at: isoTime.optional(),
  sequence: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  heartbeat: z.object({
    interval_s: z.number().int().min(10).max(3600),
    uptime_s: z.number().int().min(0).max(1e11).optional(),
  }).optional(),
  // De naam wordt in de database per meting tegen de toegestane lijst gehouden; afwijkingen komen terug als "rejections".
  metrics: z.array(z.object({
    name: z.string().min(1).max(60),
    value: z.number(),
    unit: z.string().max(20).optional(),
    at: isoTime.optional(),
  })).max(MAX_METRICS).optional(),
  inventory: z.object({
    os: z.object({ name: z.string().trim().min(1).max(100), version: z.string().trim().max(60).optional() }).optional(),
    software: z.array(z.object({
      name: z.string().trim().min(1).max(300),
      version: z.string().max(100).optional(),
      vendor: z.string().max(200).optional(),
    })).max(MAX_SOFTWARE).optional(),
  }).optional(),
});
export type IngestPayload = z.infer<typeof ingestSchema>;

export const enrollSchema = z.object({
  token: z.string().min(1).max(100),
  agent_version: z.string().trim().max(40).optional(),
});

/** Leest `Authorization: Bearer <token>`. Geeft null bij een ontbrekende of misvormde header. */
export function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+([A-Za-z0-9_]{1,100})$/);
  return match ? match[1] : null;
}

/** Korte, leesbare samenvatting van Zod-fouten (hoogstens 10), zonder de ingestuurde waarden te herhalen. */
export function describeIssues(error: z.ZodError): string[] {
  return error.issues.slice(0, 10).map((issue) => `${issue.path.join(".") || "(body)"}: ${issue.message}`);
}

const ALLOWED_STATUS = new Set([200, 201, 202, 400, 401, 403, 404, 409, 413, 429]);

/** Zet het antwoord van de databasefunctie om naar HTTP. Onverwachte vormen worden een 500 zonder details. */
export function toHttp(result: unknown): { status: number; body: Record<string, unknown>; headers: Record<string, string> } {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    return { status: 500, body: { error: "Onverwacht antwoord." }, headers };
  }
  const { status, retry_after: retryAfter, ...body } = result as Record<string, unknown>;
  const code = typeof status === "number" && ALLOWED_STATUS.has(status) ? status : 500;
  if (code === 429 && typeof retryAfter === "number" && retryAfter > 0) headers["Retry-After"] = String(Math.ceil(retryAfter));
  return { status: code, body: code === 500 ? { error: "Onverwacht antwoord." } : body, headers };
}
