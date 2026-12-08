import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";
import { cache } from "react";

export type Org = { id: string; name: string; settings: Record<string, unknown> };

/** Huidige gebruiker + eerste organisatie + rol. Geeft null als er geen sessie of organisatie is. */
export const getContextOrNull = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("memberships")
    .select("role, org_id, organizations(id, name, settings)")
    .eq("user_id", user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!data) return { supabase, user, org: null, orgId: null, role: null };
  const o = Array.isArray(data.organizations) ? data.organizations[0] : data.organizations;
  return { supabase, user, org: o as Org, orgId: data.org_id as string, role: data.role as Role };
});

export async function getContext() {
  const ctx = await getContextOrNull();
  if (!ctx) redirect("/login");
  if (!ctx.org) redirect("/onboarding");
  return { supabase: ctx.supabase, user: ctx.user, org: ctx.org, orgId: ctx.orgId!, role: ctx.role! };
}

export async function getEnvironment(override?: string) {
  if (override === "production") return "production" as const;
  if (override === "test") return "test" as const;
  const cookieStore = await cookies();
  return cookieStore.get("nexora_environment")?.value === "production" ? "production" as const : "test" as const;
}
