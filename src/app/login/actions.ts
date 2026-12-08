"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const back = (kind: "error" | "message", text: string): never => redirect(`/login?${kind}=${encodeURIComponent(text)}`);

export async function signIn(fd: FormData) {
  const supabase = await createClient();
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  const requestedNext = String(fd.get("next") ?? "/dashboard");
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : "/dashboard";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) back("error", "Vul een geldig e-mailadres en wachtwoord van minimaal 8 tekens in.");
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) back("error", "Inloggen mislukt: controleer e-mailadres en wachtwoord.");
  redirect(next);
}

export async function signUp(fd: FormData) {
  const supabase = await createClient();
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) back("error", "Vul een geldig e-mailadres en wachtwoord van minimaal 8 tekens in.");
  const { data, error } = await supabase.auth.signUp({
    email, password,
    options: { data: { full_name: String(fd.get("name") ?? "").trim() } },
  });
  if (error) { console.error("Registratie mislukt", { code: error.code, message: error.message }); back("error", "Registratie is niet gelukt. Probeer het opnieuw."); }
  if (!data.session) back("message", "Account aangemaakt. Bevestig je e-mailadres en log daarna in.");
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
