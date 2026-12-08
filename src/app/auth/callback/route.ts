import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Bevestigingslink uit de e-mail: wisselt de code om voor een sessie.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const requestedNext = searchParams.get("next") ?? "/dashboard";
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : "/dashboard";
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent("De bevestigingslink is ongeldig of verlopen.")}`);
  }
  return NextResponse.redirect(`${origin}${next}`);
}
