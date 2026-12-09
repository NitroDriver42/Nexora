/**
 * Thema (master prompt §12, ADR 0003): één stijl in drie modi. Systeem is de standaard.
 * De keuze staat per gebruiker in profiles.theme_mode en, voor het renderen zonder flits,
 * in het cookie THEME_COOKIE. De server zet data-mode (en bij Donker de klasse dark) al in de HTML.
 */
export const THEME_MODES = ["system", "light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export const THEME_COOKIE = "nexora_theme";
export const THEME_LABELS: Record<ThemeMode, string> = { system: "Systeem", light: "Licht", dark: "Donker" };
/** Een jaar; het cookie bevat alleen de modus, geen persoonsgegevens. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function parseThemeMode(value: unknown): ThemeMode {
  return value === "light" || value === "dark" ? value : "system";
}

/**
 * Inline in <head>: alleen nodig voor Systeem, waar de server de voorkeur van het besturingssysteem
 * niet kent. Zet de klasse dark vóór de eerste paint en volgt wijzigingen van het systeemthema.
 * Wijzig je deze tekst, werk dan THEME_SCRIPT_HASH in src/lib/csp.ts bij; tests/theme.test.ts controleert dat.
 */
export const themeInitScript = `(function(){var d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)");function a(){var t=d.getAttribute("data-mode");d.classList.toggle("dark",t==="dark"||(t!=="light"&&m.matches));}a();m.addEventListener("change",a);})();`;
