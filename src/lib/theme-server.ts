import { cookies } from "next/headers";
import { THEME_COOKIE, parseThemeMode, type ThemeMode } from "@/lib/theme";

/** De opgeslagen weergave voor dit verzoek (cookie); zonder keuze Systeem. */
export async function currentThemeMode(): Promise<ThemeMode> {
  return parseThemeMode((await cookies()).get(THEME_COOKIE)?.value);
}
