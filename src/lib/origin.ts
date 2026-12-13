import { headers } from "next/headers";

/** Het adres waarop de gebruiker NEXORA geopend heeft; voor voorbeelden en installatieopdrachten. */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "nexora.example"}`;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Het adres voor links die iemand anders opent, zoals een uitnodiging (ADR 0023). SITE_URL wint, zodat een link in
 * productie altijd naar het echte domein wijst. Zonder SITE_URL: het adres van dit verzoek, met http voor localhost.
 */
export function siteOrigin(siteUrl: string | undefined, host: string | null, forwardedHost: string | null, forwardedProto: string | null): string {
  if (siteUrl) {
    try {
      const url = new URL(siteUrl);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch { /* ongeldige SITE_URL: val terug op het verzoek */ }
  }
  // Proxies sturen soms een lijst ("a, b"): de eerste is die van de bezoeker. Alleen een kale hostnaam met poort telt.
  const first = (value: string | null) => value?.split(",")[0]?.trim() || null;
  const name = [first(forwardedHost), first(host)].find((candidate) => candidate && HOST.test(candidate)) ?? "localhost:3000";
  const hostname = name.replace(/:\d+$/, "").toLowerCase();
  const asked = first(forwardedProto);
  const proto = asked === "http" || asked === "https" ? asked : LOCAL_HOSTS.has(hostname) ? "http" : "https";
  return `${proto}://${name}`;
}

const HOST = /^(\[[0-9a-f:]+\]|[a-z0-9-]+(\.[a-z0-9-]+)*)(:\d{1,5})?$/i;

export async function publicOrigin(): Promise<string> {
  const h = await headers();
  return siteOrigin(process.env.SITE_URL, h.get("host"), h.get("x-forwarded-host"), h.get("x-forwarded-proto"));
}
