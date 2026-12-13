"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { authRateLimitKeys, clientIp, waitMessage } from "@/lib/security";
import { parseInviteType, passwordProblem, validTokenHash } from "@/lib/invite";
import { logError } from "@/lib/log";
import { syncThemeCookieFromProfile } from "@/app/theme-actions";
import { syncLocaleCookieFromProfile } from "@/app/locale-actions";
import { getT } from "@/lib/i18n/server";
import { m, type Msg } from "@/lib/i18n";

const INVALID_LINK = m("De uitnodigingslink is ongeldig, al gebruikt of verlopen. Vraag de beheerder om een nieuwe link.");

/** Terug naar het formulier met een melding; het token gaat mee zolang het nog niet is gebruikt. */
function back(text: Msg | string, token?: { hash: string; type: string } | null): never {
  const params = new URLSearchParams({ error: text });
  if (token) { params.set("token_hash", token.hash); if (token.type !== "invite") params.set("type", token.type); }
  else params.set("stap", "wachtwoord");
  return redirect(`/welkom?${params.toString()}`);
}

/**
 * Activeert een uitgenodigd account (ADR 0023): het token uit de link wordt pas hier gebruikt, na een klik, zodat
 * een linkvoorbeeld in een chatprogramma het niet al verbruikt. Daarna kiest de persoon een wachtwoord.
 * Zonder token (stap=wachtwoord): de link is al gebruikt in deze sessie, alleen het wachtwoord ontbreekt nog.
 */
export async function activateAccount(form: FormData) {
  const hash = form.get("token_hash");
  const type = parseInviteType(form.get("type"));
  const token = validTokenHash(hash) ? { hash, type } : null;
  const password = String(form.get("password") ?? "");
  const repeat = String(form.get("repeat") ?? "");
  const name = String(form.get("name") ?? "").trim().slice(0, 120);

  const problem = passwordProblem(password, repeat);
  if (problem) back(problem, token);

  const supabase = await createClient();
  if (token) {
    const { ipKey, accountKey } = authRateLimitKeys(token.hash, clientIp(await headers()));
    const limit = await supabase.rpc("check_auth_rate_limit", { p_action: "signup", p_ip_key: ipKey, p_account_key: accountKey });
    if (limit.error) { await logError("auth.rate_limit_failed", limit.error, { action: "activate" }); back(m("Inloggen is tijdelijk niet beschikbaar. Probeer het later opnieuw."), token); }
    if (typeof limit.data === "number" && limit.data > 0) back(waitMessage(limit.data, await getT()), token);
    const verified = await supabase.auth.verifyOtp({ type: token.type, token_hash: token.hash });
    if (verified.error || !verified.data.user) return redirect(`/login?error=${encodeURIComponent(INVALID_LINK)}`);
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return redirect(`/login?error=${encodeURIComponent(INVALID_LINK)}`);
  const updated = await supabase.auth.updateUser({ password, ...(name ? { data: { full_name: name } } : {}) });
  if (updated.error) {
    await logError("auth.activate_password_failed", updated.error);
    // Het token is gebruikt en er is een sessie: alleen het wachtwoord opnieuw kiezen.
    back(m("Het wachtwoord kon niet worden opgeslagen. Kies een ander wachtwoord."));
  }
  if (name) {
    const profile = await supabase.from("profiles").update({ full_name: name }).eq("id", user.id);
    if (profile.error) await logError("auth.activate_profile_failed", profile.error);
  }
  await syncThemeCookieFromProfile(user.id);
  await syncLocaleCookieFromProfile(user.id);
  redirect("/dashboard");
}
