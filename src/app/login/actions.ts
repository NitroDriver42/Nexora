"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient, type AppSupabaseClient } from "@/lib/supabase/server";
import { authRateLimitKeys, clientIp, safeNext, waitMessage } from "@/lib/security";
import { logError } from "@/lib/log";
import { syncThemeCookieFromProfile } from "@/app/theme-actions";

const back = (kind: "error" | "message", text: string, next?: string): never => {
  const extra = next && next !== "/dashboard" ? `&next=${encodeURIComponent(next)}` : "";
  return redirect(`/login?${kind}=${encodeURIComponent(text)}${extra}`);
};

/** Telt de poging mee en weigert bij te veel pogingen. Faalt gesloten: zonder werkende limiet geen inlogpoging. */
async function guard(supabase: AppSupabaseClient, action: "login" | "signup", email: string, next?: string) {
  const { ipKey, accountKey } = authRateLimitKeys(email, clientIp(await headers()));
  const { data, error } = await supabase.rpc("check_auth_rate_limit", { p_action: action, p_ip_key: ipKey, p_account_key: accountKey });
  if (error) {
    await logError("auth.rate_limit_failed", error, { action });
    back("error", "Inloggen en registreren zijn tijdelijk niet beschikbaar. Probeer het later opnieuw.", next);
  }
  if (typeof data === "number" && data > 0) back("error", waitMessage(data), next);
}

export async function signIn(fd: FormData) {
  const supabase = await createClient();
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  const next = safeNext(fd.get("next"));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) back("error", "Vul een geldig e-mailadres en wachtwoord van minimaal 8 tekens in.", next);
  await guard(supabase, "login", email, next);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return back("error", "Inloggen mislukt: controleer e-mailadres en wachtwoord.", next);
  await syncThemeCookieFromProfile(data.user.id);
  redirect(next);
}

export async function signUp(fd: FormData) {
  const supabase = await createClient();
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) back("error", "Vul een geldig e-mailadres en wachtwoord van minimaal 8 tekens in.");
  await guard(supabase, "signup", email);
  const { data, error } = await supabase.auth.signUp({
    email, password,
    options: { data: { full_name: String(fd.get("name") ?? "").trim().slice(0, 120) } },
  });
  if (error) { await logError("auth.signup_failed", error); back("error", "Registratie is niet gelukt. Probeer het opnieuw."); }
  if (!data.session) back("message", "Account aangemaakt. Bevestig je e-mailadres en log daarna in.");
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
