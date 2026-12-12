"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { logError } from "@/lib/log";
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE, THEME_MODES, type ThemeMode } from "@/lib/theme";
import type { ActionResult } from "./(app)/actions";

async function writeThemeCookie(mode: ThemeMode) {
  (await cookies()).set(THEME_COOKIE, mode, { path: "/", sameSite: "lax", maxAge: THEME_COOKIE_MAX_AGE, secure: process.env.NODE_ENV === "production" });
}

/**
 * Slaat de weergave op: altijd in het cookie (geen flits bij de volgende pagina) en, als er een
 * gebruiker is ingelogd, in diens profiel zodat de keuze meegaat naar andere apparaten.
 */
export async function setThemeMode(mode: ThemeMode): Promise<ActionResult> {
  if (!THEME_MODES.includes(mode)) return { ok: false, error: "Kies Systeem, Licht, Donker of Windows Vista Aero." };
  await writeThemeCookie(mode);
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: true };
  // Profiel is per gebruiker, niet per organisatie; RLS (profiles_update) staat alleen het eigen profiel toe.
  const { error } = await supabase.from("profiles").update({ theme_mode: mode }).eq("id", data.user.id);
  if (error) {
    await logError("theme.save_failed", error);
    return { ok: false, error: "De weergave is op dit apparaat bewaard, maar niet in je profiel." };
  }
  return { ok: true };
}

/** Na het inloggen: neem de opgeslagen voorkeur uit het profiel over in het cookie. */
export async function syncThemeCookieFromProfile(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("theme_mode").eq("id", userId).maybeSingle();
  if (error) { await logError("theme.load_failed", error); return; }
  if (data) await writeThemeCookie(THEME_MODES.includes(data.theme_mode as ThemeMode) ? (data.theme_mode as ThemeMode) : "system");
}
