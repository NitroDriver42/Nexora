import { redirect } from "next/navigation";
import { getContextOrNull } from "@/lib/org";
import { flashError } from "@/lib/flash";
import { friendlyDbError } from "@/lib/validate";
import SubmitButton from "@/components/SubmitButton";
import AuthStage from "@/components/AuthStage";
import Brand from "@/components/Brand";

async function createOrg(fd: FormData) {
  "use server";
  const ctx = await getContextOrNull();
  if (!ctx) redirect("/login");
  const name = String(fd.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 100) await flashError("De organisatienaam moet 2 tot 100 tekens bevatten.");
  const { data: orgId, error } = await ctx.supabase.rpc("create_organization", { p_name: name });
  if (error || !orgId) return flashError(error ? friendlyDbError(error) : "De organisatie kon niet worden aangemaakt.");
  // Demodata komt in een eigen demo-omgeving (ADR 0001); productie blijft leeg tot er echte apparaten zijn.
  if (fd.get("demo")) {
    const { error: e2 } = await ctx.supabase.rpc("create_demo_organization", { p_org: orgId });
    if (e2) await flashError(friendlyDbError(e2));
  }
  redirect("/dashboard");
}

export default async function Onboarding() {
  const ctx = await getContextOrNull();
  if (!ctx) redirect("/login");
  if (ctx.org) redirect("/dashboard");
  return (
    <main className="login-shell">
      <AuthStage />
      <section className="login-panel">
        <div className="login-panel-inner">
          <Brand className="login-panel-brand" />
          <h1>Welkom bij NEXORA</h1>
          <p className="login-lead">Maak je organisatie aan. Je wordt automatisch beheerder.</p>
          <form action={createOrg} className="login-form">
            <label>Naam van de organisatie<input name="name" required minLength={2} className="input" /></label>
            <label className="login-check"><input type="checkbox" name="demo" defaultChecked /> Laad een fictieve demo-omgeving</label>
            <SubmitButton className="btn-primary login-submit justify-center">Organisatie aanmaken</SubmitButton>
          </form>
        </div>
      </section>
    </main>
  );
}
