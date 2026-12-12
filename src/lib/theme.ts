/**
 * Thema (master prompt §12, ADR 0003 en 0020): Systeem (standaard), Licht, Donker en Windows Vista Aero.
 * De keuze staat per gebruiker in profiles.theme_mode en, voor het renderen zonder flits,
 * in het cookie THEME_COOKIE. De server zet data-mode (en de klasse dark of vista) al in de HTML.
 */
import type { Msg } from "@/lib/i18n";

export const THEME_MODES = ["system", "light", "dark", "vista"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export const THEME_COOKIE = "nexora_theme";
export const THEME_LABELS: Record<ThemeMode, Msg> = { system: "Systeem", light: "Licht", dark: "Donker", vista: "Windows Vista Aero" };
/** Een jaar; het cookie bevat alleen de modus, geen persoonsgegevens. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Klasse op <html>: Donker en Vista staan al in de server-HTML; Systeem krijgt dark pas in de browser. */
export function themeClass(mode: ThemeMode): string | undefined {
  return mode === "dark" ? "dark" : mode === "vista" ? "vista" : undefined;
}

export function parseThemeMode(value: unknown): ThemeMode {
  return value === "light" || value === "dark" || value === "vista" ? value : "system";
}

/**
 * Inline in <head>: alleen nodig voor Systeem, waar de server de voorkeur van het besturingssysteem
 * niet kent. Zet de klasse dark vóór de eerste paint en volgt wijzigingen van het systeemthema.
 * Wijzig je deze tekst, werk dan THEME_SCRIPT_HASH in src/lib/csp.ts bij; tests/theme.test.ts controleert dat.
 */
export const themeInitScript = `(function(){var d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)");function a(){var t=d.getAttribute("data-mode");d.classList.toggle("dark",t==="dark"||(t!=="light"&&t!=="vista"&&m.matches));}a();m.addEventListener("change",a);})();`;
