import { redirect } from "next/navigation";
import { getContextOrNull } from "@/lib/org";
import { flashError } from "@/lib/flash";
import { friendlyDbError } from "@/lib/validate";
import SubmitButton from "@/components/SubmitButton";

async function createOrg(fd: FormData) {
  "use server";
  const ctx = await getContextOrNull();
  if (!ctx) redirect("/login");
  const name = String(fd.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 100) await flashError("De organisatienaam moet 2 tot 100 tekens bevatten.");
  const { data: orgId, error } = await ctx.supabase.rpc("create_organization", { p_name: name });
  if (error || !orgId) return flashError(error ? friendlyDbError(error) : "De organisatie kon niet worden aangemaakt.");
  if (fd.get("demo")) {
    const { error: e2 } = await ctx.supabase.rpc("seed_demo_environment", { p_org: orgId });
    if (e2) await flashError(friendlyDbError(e2));
    const { error: e3 } = await ctx.supabase.rpc("seed_demo_telemetry", { p_org: orgId });
    if (e3) await flashError(friendlyDbError(e3));
  }
  redirect("/dashboard");
}

export default async function Onboarding() {
  const ctx = await getContextOrNull();
  if (!ctx) redirect("/login");
  if (ctx.org) redirect("/dashboard");
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-5">
      <h1>Welkom bij NEXORA</h1>
      <p className="text-sm text-mu">Maak je organisatie aan. Je wordt automatisch beheerder.</p>
      <form action={createOrg} className="card flex flex-col gap-3">
        <label className="text-sm text-mu">Naam van de organisatie<input name="name" required minLength={2} className="input mt-1" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="demo" defaultChecked /> Laad een fictieve demo-omgeving</label>
        <SubmitButton className="btn-primary justify-center">Organisatie aanmaken</SubmitButton>
      </form>
    </main>
  );
}
