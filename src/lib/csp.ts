/**
 * Content-Security-Policy per verzoek. Next.js leest de nonce uit de request-header
 * `content-security-policy` en zet die op zijn eigen inline scripts (self.__next_f).
 * Zonder nonce blokkeert de browser die scripts en hydrateert de app niet.
 *
 * Het thema-initscript (src/lib/theme.ts) staat er daarnaast met zijn hash in;
 * tests/theme.test.ts bewaakt dat die hash klopt.
 */
export const THEME_SCRIPT_HASH = "sha256-wfMUjfLyyUKt5lPmz9RXuYbmWV1/otUQjiYGJrC+sMk=";

export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export function buildCsp(nonce: string, development: boolean): string {
  const scriptSrc = ["'self'", `'nonce-${nonce}'`, `'${THEME_SCRIPT_HASH}'`];
  // React Refresh in `next dev` gebruikt eval; in productie nooit.
  if (development) scriptSrc.push("'unsafe-eval'");
  const connectSrc = ["'self'", "https://*.supabase.co", "wss://*.supabase.co"];
  // Alleen voor hot reload en een lokale Supabase tijdens het ontwikkelen.
  if (development) connectSrc.push("http://127.0.0.1:*", "http://localhost:*", "ws://127.0.0.1:*", "ws://localhost:*");
  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.supabase.co",
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(" ")}`,
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
