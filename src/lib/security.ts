import { createHash } from "node:crypto";
import type { T } from "@/lib/i18n";

const BASE = "http://nexora.invalid";

/**
 * Geeft een veilig intern pad terug om na het inloggen naartoe te gaan.
 * Weigert alles wat een browser als ander domein kan lezen, zoals `//x`, `/\x`,
 * `/%5Cx` of tekens die de URL-parser negeert (tabs, regeleinden).
 */
export function safeNext(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
  let decoded: string;
  try { decoded = decodeURIComponent(value); } catch { return fallback; }
  if (decoded.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(decoded)) return fallback;
  let url: URL;
  try { url = new URL(value, BASE); } catch { return fallback; }
  if (url.origin !== BASE) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Eerste adres uit x-forwarded-for (gezet door de hostingproxy), anders x-real-ip. */
export function clientIp(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || headers.get("x-real-ip")?.trim();
  return ip && ip.length <= 100 ? ip : "onbekend";
}

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Sleutels voor de loginlimiet: alleen hashes, zodat IP-adressen en e-mailadressen niet leesbaar in de database staan. */
export function authRateLimitKeys(email: string, ip: string) {
  return { ipKey: sha256Hex(`ip|${ip}`), accountKey: sha256Hex(`account|${email.trim().toLowerCase()}|${ip}`) };
}

export function waitMessage(seconds: number, t: T): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return t.plural(minutes, "Te veel pogingen. Probeer het over {n} minuut opnieuw.", "Te veel pogingen. Probeer het over {n} minuten opnieuw.");
}
