import { NextResponse } from "next/server";
import { HEALTH, toHealth } from "@/lib/health";
import { getContextOrNull } from "@/lib/org";
import { logError } from "@/lib/log";
import type { Component, Dep, Finding } from "@/lib/types";
import { getT } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n";

/** Antwoordtaal en regellabels volgen de taal van de gebruiker; de chat herkent beide sets labels. */
const LANGUAGE: Record<Locale, { name: string; labels: string }> = {
  nl: { name: "het Nederlands", labels: "'Feit:', 'Risico:' of 'Aanbeveling:'" },
  en: { name: "het Engels (English)", labels: "'Fact:', 'Risk:' of 'Recommendation:'" },
};
const system = (locale: Locale) => `Je bent de NEXORA AI Assistant voor een IT-beheerder.
Antwoord in ${LANGUAGE[locale].name}, kort, en UITSLUITEND op basis van de DATA die je krijgt.
Staat iets niet in de data, zeg dat dan expliciet. Verzin nooit componenten of feiten.
Begin elke regel met ${LANGUAGE[locale].labels} zodat feiten, risico's en aanbevelingen gescheiden blijven.
Je voert nooit zelf wijzigingen door; je kunt alleen adviseren.`;

export async function POST(req: Request) {
  const [ctx, t] = await Promise.all([getContextOrNull(), getT()]);
  if (!ctx?.org) return NextResponse.json({ error: t("Niet ingelogd") }, { status: 401 });
  const body: unknown = await req.json().catch(() => null);
  const raw = body && typeof body === "object" && "question" in body ? body.question : "";
  const question = (typeof raw === "string" ? raw : "").slice(0, 500).trim();
  if (!question) return NextResponse.json({ error: t("Lege vraag") }, { status: 400 });
  // Zonder sleutel geen aanroep, dus ook geen quotum verbruiken.
  const key = process.env.OPENAI_API_KEY;
  if (!key) return NextResponse.json({ answer: t("Feit: er is nog geen OPENAI_API_KEY ingesteld, dus de AI-assistent is uitgeschakeld.") });
  // Het limiet (30 per uur) ligt vast in public.consume_ai_quota; de client kan het niet ophogen.
  const quota = await ctx.supabase.rpc("consume_ai_quota", { p_org_id: ctx.orgId });
  if (quota.error) {
    await logError("ai.quota_check_failed", quota.error);
    return NextResponse.json({ error: t("De AI-dienst is tijdelijk niet beschikbaar.") }, { status: 503 });
  }
  if (quota.data !== true) {
    return NextResponse.json(
      { error: t("Je hebt het AI-limiet bereikt. Probeer het later opnieuw.") },
      { status: 429, headers: { "Retry-After": "3600" } },
    );
  }

  const { supabase, orgId } = ctx;
  const [c, d, f] = await Promise.all([
    supabase.from("device_overview").select("id,name,type,os_or_version,criticality,owner_name,health").eq("org_id", orgId),
    supabase.from("dependencies").select("component_id,depends_on_id").eq("org_id", orgId),
    supabase.from("risk_findings").select("component_id,priority,title,recommendation").eq("org_id", orgId),
  ]);
  const failed = c.error ?? d.error ?? f.error;
  if (failed) {
    await logError("ai.context_load_failed", failed);
    return NextResponse.json({ error: t("De gegevens voor de AI-assistent konden niet worden geladen.") }, { status: 503 });
  }
  const comps = c.data ?? [];
  const visibleIds = new Set(comps.map((component) => component.id));
  const nm = (id: string) => comps.find((x) => x.id === id)?.name;
  // Privacy: alleen wat nodig is. Geen IP-adressen, hostnamen of vrije tekstvelden naar de AI-aanbieder.
  const data = {
    componenten: comps.map((x) => ({ naam: x.name, type: x.type, versie: x.os_or_version, kritiek: x.criticality, heeft_eigenaar: !!x.owner_name, status: HEALTH[toHealth(x.health)].label })),
    afhankelijkheden: ((d.data ?? []) as Dep[])
      .filter((x) => visibleIds.has(x.component_id) && visibleIds.has(x.depends_on_id))
      .map((x) => `${nm(x.component_id)} hangt af van ${nm(x.depends_on_id)}`),
    risicos: ((f.data ?? []) as Finding[])
      .filter((x) => visibleIds.has(x.component_id))
      .map((x) => ({ component: nm(x.component_id), prioriteit: x.priority, titel: x.title, aanbeveling: x.recommendation })),
  };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      signal: controller.signal,
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini", temperature: 0.2,
        messages: [{ role: "system", content: system(t.locale) }, { role: "user", content: `DATA:\n${JSON.stringify(data)}\n\nVRAAG: ${question}` }],
      }),
    });
  } catch (error) {
    await logError("ai.upstream_unreachable", error);
    return NextResponse.json({ error: t("De AI-dienst reageert niet binnen 30 seconden.") }, { status: 504 });
  } finally {
    clearTimeout(timeout);
  }
  if (!res.ok) {
    await logError("ai.upstream_error", { name: "UpstreamError", code: String(res.status) });
    return NextResponse.json({ error: t("De AI-dienst gaf een fout terug.") }, { status: 502 });
  }
  const json = await res.json();
  return NextResponse.json({ answer: String(json.choices?.[0]?.message?.content ?? t("Geen antwoord ontvangen.")) });
}
