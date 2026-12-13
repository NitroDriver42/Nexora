import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * Opties voor de sessiecookies van Supabase (ADR 0024).
 * - httpOnly: NEXORA heeft geen Supabase-client in de browser; alleen de server leest de sessie. Zo kan een script
 *   in de pagina (bijv. via een XSS-lek) het sessietoken niet uitlezen.
 * - secure in productie: online gaat de sessie alleen over https. Lokaal (`next dev`) werkt http gewoon.
 * - sameSite lax: een andere site kan geen formulier of fetch met deze sessie versturen.
 */
export const SESSION_COOKIE_OPTIONS: CookieOptionsWithName = {
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
};
