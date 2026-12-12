"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { logError } from "@/lib/log";
import { LOCALES, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, parseLocale, translator, type Locale } from "@/lib/i18n";
import type { ActionResult } from "./(app)/actions";

async function writeLocaleCookie(locale: Locale) {
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", sameSite: "lax", maxAge: LOCALE_COOKIE_MAX_AGE, secure: process.env.NODE_ENV === "production" });
}

/**
 * Slaat de taal op: altijd in het cookie (de volgende pagina rendert direct in die taal) en, als er een
 * gebruiker is ingelogd, in diens profiel zodat de keuze meegaat naar andere apparaten.
 */
export async function setLocale(locale: Locale): Promise<ActionResult> {
  // Meldingen in de gekozen taal: wie Engels kiest, leest een fout al in het Engels.
  const t = translator(parseLocale(locale));
  if (!LOCALES.includes(locale)) return { ok: false, error: t("Kies Nederlands of English.") };
  await writeLocaleCookie(locale);
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: true };
  // Profiel is per gebruiker, niet per organisatie; RLS (profiles_update) staat alleen het eigen profiel toe.
  const { error } = await supabase.from("profiles").update({ locale }).eq("id", data.user.id);
  if (error) {
    await logError("locale.save_failed", error);
    return { ok: false, error: t("De taal is op dit apparaat bewaard, maar niet in je profiel.") };
  }
  return { ok: true };
}

/** Na het inloggen: neem de opgeslagen taal uit het profiel over in het cookie. */
export async function syncLocaleCookieFromProfile(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("locale").eq("id", userId).maybeSingle();
  if (error) { await logError("locale.load_failed", error); return; }
  if (data) await writeLocaleCookie(parseLocale(data.locale));
}
