"use server";

// Acties voor netwerkdetectie. Client-acties met een ActionResult; de formulieren laden na succes de pagina
// opnieuw (docs/adr/0013). Rollen worden in de database opnieuw gecontroleerd (RLS en RPC's).
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { canEdit } from "@/lib/types";
import { friendlyDbError, isUuid } from "@/lib/validate";
import { HARDWARE_CATEGORIES } from "@/lib/hardware";
import { parseSubnet, scopeSchema } from "@/lib/discovery";
import type { ActionResult } from "@/app/(app)/actions";
import { m } from "@/lib/i18n";

type Context = Awaited<ReturnType<typeof getContext>>;
type DbResult = { error: { message?: string; code?: string } | null };

const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const fail = (error: string): ActionResult => ({ ok: false, error });

/** Controleert rol en omgeving, voert de wijziging uit en vertaalt een databasefout. */
async function run(need: "editor" | "admin", ids: string[], change: (ctx: Context) => PromiseLike<DbResult>): Promise<ActionResult> {
  let ctx: Context;
  try {
    ctx = await getContext();
  } catch {
    return fail(m("De actie kon niet worden uitgevoerd."));
  }
  if (need === "admin" && ctx.role !== "admin") return fail(m("Alleen beheerders bepalen wat er gescand wordt."));
  if (!canEdit(ctx.role)) return fail(m("Je hebt alleen leesrechten."));
  if (ctx.environment !== "production") return fail(m("Netwerkdetectie werkt alleen in de productieomgeving."));
  if (!ids.every(isUuid)) return fail(m("Het gekozen id is ongeldig."));
  const { error } = await change(ctx);
  if (!error) return { ok: true };
  void logError("discovery.action_failed", error);
  return fail(error.code === "23505" ? m("Dit staat er al.") : friendlyDbError(error));
}

// Collectors en subnetten ------------------------------------------------------------------------

export async function addCollector(form: FormData): Promise<ActionResult> {
  const id = value(form, "component_id");
  if (!id) return fail(m("Kies een apparaat met de agent."));
  return run("admin", [id], ({ supabase, orgId }) => supabase.from("collectors").insert({ org_id: orgId, component_id: id }));
}

export async function enableCollector(id: string): Promise<ActionResult> {
  return run("admin", [id], ({ supabase, orgId }) => supabase.from("collectors").update({ enabled: true }).eq("id", id).eq("org_id", orgId));
}

export async function disableCollector(id: string): Promise<ActionResult> {
  return run("admin", [id], ({ supabase, orgId }) => supabase.from("collectors").update({ enabled: false }).eq("id", id).eq("org_id", orgId));
}

export async function removeCollector(id: string): Promise<ActionResult> {
  return run("admin", [id], ({ supabase, orgId }) => supabase.from("collectors").delete().eq("id", id).eq("org_id", orgId));
}

function parseScope(form: FormData) {
  return scopeSchema.safeParse({
    name: value(form, "name"), interval_minutes: value(form, "interval"), rate_per_second: value(form, "rate"),
    window_start: value(form, "window_start") || null, window_end: value(form, "window_end") || null, use_snmp: form.get("use_snmp") === "on",
  });
}

export async function addScope(form: FormData): Promise<ActionResult> {
  const collector = value(form, "collector_id");
  const subnet = parseSubnet(value(form, "cidr"));
  if ("error" in subnet) return fail(subnet.error);
  const parsed = parseScope(form);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? m("Ongeldige invoer."));
  return run("admin", [collector], ({ supabase, orgId }) =>
    supabase.from("discovery_scopes").insert({ org_id: orgId, collector_id: collector, cidr: subnet.cidr, ...parsed.data }));
}

export async function updateScope(form: FormData): Promise<ActionResult> {
  const id = value(form, "id");
  const parsed = parseScope(form);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? m("Ongeldige invoer."));
  return run("admin", [id], ({ supabase, orgId }) =>
    supabase.from("discovery_scopes").update({ ...parsed.data, enabled: form.get("enabled") === "on" }).eq("id", id).eq("org_id", orgId));
}

export async function removeScope(id: string): Promise<ActionResult> {
  return run("admin", [id], ({ supabase, orgId }) => supabase.from("discovery_scopes").delete().eq("id", id).eq("org_id", orgId));
}

/** Vraagt een scan aan; de collector begint binnen een minuut, of zodra het tijdvenster opent. */
export async function requestScan(id: string): Promise<ActionResult> {
  return run("admin", [id], ({ supabase, orgId }) =>
    supabase.from("discovery_scopes").update({ scan_requested_at: new Date().toISOString() }).eq("id", id).eq("org_id", orgId));
}

// Gevonden apparaten -----------------------------------------------------------------------------

export async function acceptCandidate(form: FormData): Promise<ActionResult> {
  const id = value(form, "id"), name = value(form, "name"), category = value(form, "category");
  if (!name || name.length > 120) return fail(m("Geef het apparaat een naam (hoogstens 120 tekens)."));
  if (!HARDWARE_CATEGORIES.some((item) => item.value === category)) return fail(m("Kies wat voor apparaat het is."));
  return run("editor", [id], ({ supabase, orgId }) => supabase.rpc("accept_candidate", { p_org: orgId, p_candidate: id, p_name: name, p_category: category }));
}

export async function linkCandidate(form: FormData): Promise<ActionResult> {
  const id = value(form, "id"), component = value(form, "component_id");
  if (!component) return fail(m("Kies een apparaat uit de inventaris."));
  return run("editor", [id, component], ({ supabase, orgId }) => supabase.rpc("link_candidate", { p_org: orgId, p_candidate: id, p_component: component }));
}

export async function ignoreCandidate(id: string): Promise<ActionResult> {
  return run("editor", [id], ({ supabase, orgId }) => supabase.rpc("set_candidate_status", { p_org: orgId, p_candidate: id, p_status: "ignored" }));
}

export async function restoreCandidate(id: string): Promise<ActionResult> {
  return run("editor", [id], ({ supabase, orgId }) => supabase.rpc("set_candidate_status", { p_org: orgId, p_candidate: id, p_status: "new" }));
}

// Verbindingen en meten --------------------------------------------------------------------------

export async function confirmLink(form: FormData): Promise<ActionResult> {
  const id = value(form, "id"), component = value(form, "component_id");
  if (!component) return fail(m("Kies een apparaat uit de inventaris."));
  return run("editor", [id, component], ({ supabase, orgId }) => supabase.rpc("accept_neighbour", { p_org: orgId, p_neighbour: id, p_component: component }));
}

export async function ignoreLink(id: string): Promise<ActionResult> {
  return run("editor", [id], ({ supabase, orgId }) => supabase.rpc("set_neighbour_status", { p_org: orgId, p_neighbour: id, p_status: "ignored" }));
}

export async function restoreLink(id: string): Promise<ActionResult> {
  return run("editor", [id], ({ supabase, orgId }) => supabase.rpc("set_neighbour_status", { p_org: orgId, p_neighbour: id, p_status: "new" }));
}

/** Het id is dat van het apparaat in de inventaris. */
export async function startMonitoring(id: string): Promise<ActionResult> {
  return run("editor", [id], ({ supabase, orgId }) => supabase.from("components").update({ collector_monitoring: true }).eq("id", id).eq("org_id", orgId));
}

export async function stopMonitoring(id: string): Promise<ActionResult> {
  return run("editor", [id], ({ supabase, orgId }) => supabase.from("components").update({ collector_monitoring: false }).eq("id", id).eq("org_id", orgId));
}
