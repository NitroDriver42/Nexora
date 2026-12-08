"use server";

import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/org";
import { flashError } from "@/lib/flash";
import { isUuid } from "@/lib/validate";
import { friendlyDbError } from "@/lib/validate";

const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const fail = async (error: { message?: string; code?: string } | null) => { if (error) { console.error("Databaseactie automatisering mislukt", error); await flashError(friendlyDbError(error)); } };
const refresh = () => {
  for (const path of ["/automation", "/dashboard", "/components", "/infrastructure", "/infrastructure/environment", "/infrastructure/history"]) {
    revalidatePath(path);
  }
};

async function admin() {
  const context = await getContext();
  if (context.role !== "admin") await flashError("Alleen beheerders mogen automatiseringen wijzigen.");
  return context;
}

export async function runAutomations() {
  const { supabase, orgId } = await admin();
  const { error } = await supabase.rpc("run_automations", { p_org: orgId });
  await fail(error); refresh();
}

export async function simulateDiscovery() {
  const { supabase, orgId } = await admin();
  const { error } = await supabase.rpc("simulate_discovery", { p_org: orgId });
  await fail(error); refresh();
}

export async function approveTask(form: FormData) {
  const { supabase } = await admin(); const id = value(form, "id"); if (!isUuid(id)) await flashError("Het gekozen taak-id is ongeldig.");
  const { error } = await supabase.rpc("approve_task", { p_task: id });
  await fail(error); refresh();
}

export async function rejectTask(form: FormData) {
  const { supabase } = await admin(); const id = value(form, "id"); if (!isUuid(id)) await flashError("Het gekozen taak-id is ongeldig.");
  const { error } = await supabase.rpc("reject_task", { p_task: id });
  await fail(error); refresh();
}

export async function approveAll() {
  const { supabase, orgId } = await admin();
  const pending = await supabase.from("automation_tasks").select("id").eq("org_id", orgId).eq("status", "pending");
  await fail(pending.error);
  for (const task of pending.data ?? []) {
    const { error } = await supabase.rpc("approve_task", { p_task: task.id });
    await fail(error);
  }
  refresh();
}

export async function setRuleEnabled(form: FormData) {
  const { supabase, orgId } = await admin(); const id = value(form, "id"); if (!isUuid(id)) await flashError("Het gekozen regel-id is ongeldig.");
  const enabled = value(form, "enabled"); if (enabled !== "true" && enabled !== "false") await flashError("Ongeldige regelinstelling.");
  const { error } = await supabase.from("automation_rules").update({ enabled: enabled === "true" }).eq("id", id).eq("org_id", orgId); await fail(error); refresh();
}
