import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/security";
import { publicOrigin } from "@/lib/origin";
import { m } from "@/lib/i18n";

// Bevestigingslink uit de e-mail: wisselt de code om voor een sessie.
// Het adres komt uit SITE_URL of het verzoek zelf, niet uit request.url: achter `next start` is dat de hostnaam van
// de server (localhost), niet het adres dat de bezoeker opende (ADR 0024).
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = await publicOrigin();
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(m("De bevestigingslink is ongeldig of verlopen."))}`);
  }
  return NextResponse.redirect(`${origin}${next}`);
}
