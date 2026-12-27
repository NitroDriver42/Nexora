"use server";

// Formulieracties geven fouten via flashError. Client-acties geven ActionResult terug en gooien niet.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/org";
import type { Environment } from "@/lib/environment";
import { flashError } from "@/lib/flash";
import { m } from "@/lib/i18n";
import { logError } from "@/lib/log";
import { canSetStatus } from "@/lib/health";
import { validDate } from "@/lib/warranty";
import { ALLOWED, friendlyDbError, isUuid, validIp, validMac, validCidr } from "@/lib/validate";
import { canEdit, TYPES, type Role } from "@/lib/types";
import { z } from "zod";
import { removeUnusedAccount } from "@/lib/accounts";

export type ActionResult = { ok: boolean; error?: string; id?: string };
const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const clean = (text: string | undefined) => text?.trim() || null;

async function editor() {
  const ctx = await getContext();
  if (!canEdit(ctx.role)) return await flashError(m("Je hebt alleen leesrechten."));
  return ctx;
}
async function admin() {
  const ctx = await getContext();
  if (ctx.role !== "admin") return await flashError(m("Alleen beheerders mogen deze actie uitvoeren."));
  return ctx;
}
function dbMessage(error: { message?: string; code?: string }) {
  void logError("db.action_failed", error);
  return friendlyDbError(error);
}
async function check(error: { message?: string; code?: string } | null) {
  if (error) await flashError(dbMessage(error));
}
async function tryEditor(): Promise<{ supabase: Awaited<ReturnType<typeof getContext>>["supabase"]; orgId: string; role: Role; environment: Environment } | ActionResult> {
  try { const ctx = await getContext(); if (!canEdit(ctx.role)) return { ok: false, error: m("Je hebt alleen leesrechten.") }; return ctx; }
  catch (error) { return { ok: false, error: m("De actie kon niet worden uitgevoerd.") }; }
}
function refresh() {
  for (const path of ["/dashboard", "/infrastructure/environment", "/topology", "/risks", "/automation"]) revalidatePath(path);
  revalidatePath("/", "layout");
}
const OFFLINE_IS_MEASURED = m("Offline volgt uit metingen en kun je niet met de hand kiezen.");
function nameValid(name: string, max = 120) { return name.length >= 1 && name.length <= max; }

export type TopologyDevicePayload = {
  name: string; type: string; ipAddress?: string; hostname?: string; macAddress?: string; location?: string;
  description?: string; status?: string; criticality?: string; vendor?: string; model?: string; version?: string; owner?: string;
  connections: { targetId: string; kind: "physical" | "logical"; connectionType: string; sourceInterface?: string; targetInterface?: string; label?: string; vlan?: string; subnet?: string }[];
  workloads: { kind: string; name: string; version?: string; status: string; description?: string }[];
};

const topologyDeviceSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.string().refine((value) => Boolean(TYPES[value]), m("Kies een geldig apparaattype.")),
  ipAddress: z.string().optional().refine((value) => !value || validIp(value), m("Een IP-adres is ongeldig.")),
  hostname: z.string().max(253).optional(),
  macAddress: z.string().optional().refine((value) => !value || validMac(value), m("Een MAC-adres is ongeldig.")),
  location: z.string().max(200).optional(),
  description: z.string().max(2000).optional(),
  status: z.string().default("active").refine((value) => ALLOWED.status.has(value), m("Status is ongeldig.")),
  criticality: z.string().default("normal").refine((value) => ALLOWED.criticality.has(value), m("Kritiekniveau is ongeldig.")),
  vendor: z.string().max(200).optional(),
  model: z.string().max(200).optional(),
  version: z.string().max(200).optional(),
  owner: z.string().max(120).optional(),
  connections: z.array(z.object({
    targetId: z.string().uuid(),
    kind: z.enum(["physical", "logical"]),
    connectionType: z.string().refine((value) => ALLOWED.connectionType.has(value)),
    sourceInterface: z.string().max(100).optional(),
    targetInterface: z.string().max(100).optional(),
    label: z.string().max(200).optional(),
    vlan: z.string().max(100).optional(),
    subnet: z.string().optional().refine((value) => !value || validCidr(value), m("Een subnet is ongeldig.")),
  })).max(100),
  workloads: z.array(z.object({
    kind: z.string().refine((value) => ALLOWED.workloadKind.has(value)),
    name: z.string().trim().min(1).max(120),
    version: z.string().max(200).optional(),
    status: z.string().refine((value) => ALLOWED.workloadStatus.has(value)),
    description: z.string().max(2000).optional(),
  })).max(100),
});

export async function addComponent(form: FormData) {
  const ctx = await editor(); const name = value(form, "name"); const type = value(form, "type") || "other";
  if (!nameValid(name)) await flashError(m("Geef een naam van maximaal 120 tekens op."));
  if (!ALLOWED.componentType.has(type)) return flashError(m("Kies een geldig apparaattype."));
  const criticality = value(form, "criticality") || "normal";
  if (!ALLOWED.criticality.has(criticality)) return flashError(m("Kritiekniveau is ongeldig."));
  // Demo of productie volgt uit de actieve organisatie (ADR 0001); de database leidt is_demo af.
  const { error } = await ctx.supabase.from("components").insert({ org_id: ctx.orgId, name, type, os_or_version: value(form, "version") || null, criticality, owner_name: value(form, "owner") || null });
  await check(error); refresh();
}

export async function createTopologyComponent(payload: TopologyDevicePayload): Promise<ActionResult & { id?: string }> {
  const ctx = await tryEditor();
  if (!("orgId" in ctx)) return ctx;
  const parsed = topologyDeviceSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? m("De apparaatgegevens zijn ongeldig.") };
  if (!canSetStatus(ctx.environment, parsed.data.status)) return { ok: false, error: OFFLINE_IS_MEASURED };
  const result = await ctx.supabase.rpc("create_topology_component", {
    p_payload: { ...parsed.data, orgId: ctx.orgId },
  });
  if (result.error) return { ok: false, error: dbMessage(result.error) };
  const id = result.data as string | null;
  if (!id) return { ok: false, error: m("Het apparaat kon niet worden aangemaakt.") };
  refresh(); revalidatePath(`/infrastructure/environment/${id}`, "layout"); return { ok: true, id };
}

export async function updateComponent(form: FormData) {
  const ctx = await editor(); const id = value(form, "id"); const ip = value(form, "ip") || null; const mac = value(form, "mac") || null;
  if (!isUuid(id)) await flashError(m("Het gekozen id is ongeldig."));
  if (!validIp(ip)) await flashError(m("Het IP-adres is ongeldig."));
  if (!validMac(mac)) await flashError(m("Het MAC-adres is ongeldig."));
  const status = value(form, "status"), criticality = value(form, "criticality");
  if (!ALLOWED.status.has(status) || !ALLOWED.criticality.has(criticality)) return flashError(m("Status of kritiekniveau is ongeldig."));
  if (!canSetStatus(ctx.environment, status)) return flashError(OFFLINE_IS_MEASURED);
  const purchased = value(form, "purchased") || null, warranty = value(form, "warranty") || null;
  if (!validDate(purchased) || !validDate(warranty)) return flashError(m("De aanschaf- of garantiedatum is ongeldig."));
  if (purchased && warranty && warranty < purchased) return flashError(m("De garantie kan niet eindigen vóór de aanschafdatum."));
  // Een pagina die nog van vóór deze velden openstaat, stuurt ze niet mee: dan blijven de datums staan.
  const dates = form.has("purchased") && form.has("warranty") ? { purchased_on: purchased, warranty_until: warranty } : {};
  const { error } = await ctx.supabase.from("components").update({ ...dates, owner_name: value(form, "owner") || null, os_or_version: value(form, "version") || null, criticality, status, is_outdated: form.get("outdated") === "on", cert_expires_on: value(form, "cert") || null, hostname: value(form, "hostname") || null, ip_address: ip, mac_address: mac, location: value(form, "location") || null, description: value(form, "description") || null, vendor: value(form, "vendor") || null, model: value(form, "model") || null }).eq("id", id).eq("org_id", ctx.orgId);
  await check(error); refresh(); revalidatePath(`/infrastructure/environment/${id}`, "layout");
}

export async function deleteComponent(form: FormData) {
  const ctx = await editor(); const id = value(form, "id"); if (!isUuid(id)) await flashError(m("Selecteer een geldig apparaat."));
  const { data, error } = await ctx.supabase.from("components").delete().eq("id", id).eq("org_id", ctx.orgId).select("id").maybeSingle(); await check(error);
  if (!data) await flashError(m("Het apparaat bestaat niet of kan niet worden verwijderd.")); refresh(); redirect("/infrastructure/environment");
}

export async function addDependency(componentId: string, dependsOnId: string): Promise<ActionResult> {
  const ctx = await tryEditor(); if (!("orgId" in ctx)) return ctx;
  if (!isUuid(componentId) || !isUuid(dependsOnId) || componentId === dependsOnId) return { ok: false, error: m("Kies twee verschillende apparaten.") };
  const targets = await ctx.supabase.from("components").select("id").eq("org_id", ctx.orgId).in("id", [componentId, dependsOnId]);
  if (targets.error) return { ok: false, error: dbMessage(targets.error) }; if ((targets.data ?? []).length !== 2) return { ok: false, error: m("Een geselecteerd apparaat bestaat niet binnen deze organisatie.") };
  const result = await ctx.supabase.from("dependencies").insert({ org_id: ctx.orgId, component_id: componentId, depends_on_id: dependsOnId }).select("id").single();
  if (result.error) return { ok: false, error: dbMessage(result.error) }; refresh(); return { ok: true, id: result.data?.id };
}
export async function addDependencyForm(form: FormData) { const r = await addDependency(value(form, "id"), value(form, "target")); if (!r.ok) await flashError(r.error ?? m("Opslaan is niet gelukt.")); }
export async function removeDependency(id: string): Promise<ActionResult> {
  const ctx = await tryEditor(); if (!("orgId" in ctx)) return ctx; if (!isUuid(id)) return { ok: false, error: m("Het gekozen id is ongeldig.") };
  const r = await ctx.supabase.from("dependencies").delete().eq("id", id).eq("org_id", ctx.orgId); if (r.error) return { ok: false, error: dbMessage(r.error) }; refresh(); return { ok: true };
}
export async function removeDependencyForm(form: FormData) { const r = await removeDependency(value(form, "dep")); if (!r.ok) await flashError(r.error ?? m("Verwijderen is niet gelukt.")); }
export async function removeTopologyConnection(id: string): Promise<ActionResult> {
  const ctx = await tryEditor(); if (!("orgId" in ctx)) return ctx; if (!isUuid(id)) return { ok: false, error: m("Het gekozen id is ongeldig.") };
  const r = await ctx.supabase.from("topology_connections").delete().eq("id", id).eq("org_id", ctx.orgId); if (r.error) return { ok: false, error: dbMessage(r.error) }; refresh(); return { ok: true };
}
export async function removeTopologyConnectionForm(form: FormData) { const r = await removeTopologyConnection(value(form, "id")); if (!r.ok) await flashError(r.error ?? m("Verwijderen is niet gelukt.")); }

export async function addTopologyConnection(form: FormData) {
  const ctx = await editor(); const source = value(form, "source"), target = value(form, "target"), kind = value(form, "kind"), connectionType = value(form, "connection_type");
  if (!isUuid(source) || !isUuid(target) || source === target) await flashError(m("Kies twee verschillende apparaten."));
  if (!ALLOWED.connectionKind.has(kind) || !ALLOWED.connectionType.has(connectionType)) await flashError(m("Verbindingstype is ongeldig."));
  const subnet = value(form, "subnet") || null; if (!validCidr(subnet)) await flashError(m("Het subnet is ongeldig."));
  const targets = await ctx.supabase.from("components").select("id").eq("org_id", ctx.orgId).in("id", [source, target]); await check(targets.error);
  if ((targets.data ?? []).length !== 2) await flashError(m("Een geselecteerd apparaat bestaat niet binnen deze organisatie."));
  const { error } = await ctx.supabase.from("topology_connections").insert({ org_id: ctx.orgId, source_component_id: source, target_component_id: target, kind, connection_type: connectionType, source_interface: value(form, "source_interface") || null, target_interface: value(form, "target_interface") || null, label: value(form, "label") || null, vlan: value(form, "vlan") || null, subnet });
  await check(error); refresh();
}
export async function updateTopologyConnection(form: FormData) {
  const ctx = await editor(); const id = value(form, "id"), kind = value(form, "kind"), connectionType = value(form, "connection_type"), subnet = value(form, "subnet") || null;
  if (!isUuid(id)) await flashError(m("Het gekozen id is ongeldig.")); if (!ALLOWED.connectionKind.has(kind) || !ALLOWED.connectionType.has(connectionType)) await flashError(m("Verbindingstype is ongeldig.")); if (!validCidr(subnet)) await flashError(m("Het subnet is ongeldig."));
  const { error } = await ctx.supabase.from("topology_connections").update({ kind, connection_type: connectionType, source_interface: value(form, "source_interface") || null, target_interface: value(form, "target_interface") || null, label: value(form, "label") || null, vlan: value(form, "vlan") || null, subnet }).eq("id", id).eq("org_id", ctx.orgId); await check(error); refresh();
}
export async function addWorkload(form: FormData) {
  const ctx = await editor(); const componentId = value(form, "component"), name = value(form, "name"), kind = value(form, "kind") || "other", status = value(form, "status") || "registered";
  if (!isUuid(componentId)) await flashError(m("Het gekozen apparaat is ongeldig.")); if (!nameValid(name)) await flashError(m("Geef een geldige naam voor de workload op.")); if (!ALLOWED.workloadKind.has(kind) || !ALLOWED.workloadStatus.has(status)) await flashError(m("Workloadtype of status is ongeldig."));
  const component = await ctx.supabase.from("components").select("id").eq("id", componentId).eq("org_id", ctx.orgId).maybeSingle(); await check(component.error); if (!component.data) await flashError(m("Het apparaat bestaat niet in deze organisatie."));
  const { error } = await ctx.supabase.from("component_workloads").insert({ org_id: ctx.orgId, component_id: componentId, kind, name, version: value(form, "version") || null, status, description: value(form, "description") || null, source: "manual" }); await check(error); refresh();
}
export async function deleteWorkload(form: FormData) {
  const ctx = await editor(); const id = value(form, "id"), component = value(form, "component"); if (!isUuid(id)) await flashError(m("Het gekozen id is ongeldig."));
  const { error } = await ctx.supabase.from("component_workloads").delete().eq("id", id).eq("org_id", ctx.orgId); await check(error); refresh(); if (isUuid(component)) revalidatePath(`/infrastructure/environment/${component}`, "layout");
}
export async function updatePosition(id: string, x: number, y: number): Promise<ActionResult> {
  const ctx = await tryEditor(); if (!("orgId" in ctx)) return ctx; if (!isUuid(id) || !Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, error: m("Positie of apparaat is ongeldig.") };
  const r = await ctx.supabase.from("components").update({ pos_x: Math.round(x), pos_y: Math.round(y) }).eq("id", id).eq("org_id", ctx.orgId); if (r.error) return { ok: false, error: dbMessage(r.error) }; return { ok: true };
}
export async function addRisk(form: FormData) {
  const ctx = await editor(); const title = value(form, "title"), priority = value(form, "priority") || "normal";
  if (!nameValid(title, 200)) await flashError(m("Geef een titel van maximaal 200 tekens op.")); if (!ALLOWED.riskPriority.has(priority)) return flashError(m("De prioriteit is ongeldig."));
  const component = value(form, "component"); if (component && !isUuid(component)) await flashError(m("Het gekozen apparaat is ongeldig."));
  const { error } = await ctx.supabase.from("risks").insert({ org_id: ctx.orgId, component_id: component || null, title, priority, recommendation: value(form, "recommendation") || null }); await check(error); refresh();
}
export async function setRiskStatus(form: FormData) {
  const ctx = await editor(); const id = value(form, "id"), status = value(form, "status"); if (!isUuid(id)) await flashError(m("Het gekozen id is ongeldig.")); if (!ALLOWED.riskStatus.has(status)) return flashError(m("De risicostatus is ongeldig."));
  const { error } = await ctx.supabase.from("risks").update({ status }).eq("id", id).eq("org_id", ctx.orgId); await check(error); refresh();
}
export async function updateOrg(form: FormData) {
  const ctx = await admin(); const name = value(form, "name"); if (name.length < 2 || name.length > 100) await flashError(m("De organisatienaam moet 2 tot 100 tekens bevatten."));
  const settings = { spof_threshold: Math.max(2, Number(value(form, "spof")) || 4), cert_warn_days: Math.max(1, Number(value(form, "cert")) || 30), rule_outdated: form.get("r_old") === "on", rule_no_owner: form.get("r_own") === "on", rule_spof: form.get("r_spof") === "on" };
  const { error } = await ctx.supabase.from("organizations").update({ name, settings }).eq("id", ctx.orgId); await check(error); revalidatePath("/", "layout");
}
export async function updateMemberRole(form: FormData) {
  const ctx = await admin(); const userId = value(form, "user_id"), role = value(form, "role"); if (!isUuid(userId) || !ALLOWED.memberRole.has(role)) return flashError(m("Account of rol is ongeldig."));
  const { data, error } = await ctx.supabase.from("memberships").update({ role }).eq("org_id", ctx.productionOrg.id).eq("user_id", userId).select("user_id").maybeSingle(); await check(error); if (!data) await flashError(m("Lid niet gevonden of je hebt geen rechten om de rol te wijzigen.")); revalidatePath("/access");
}
export async function removeMember(form: FormData) {
  const ctx = await admin(); const userId = value(form, "user_id"); if (!isUuid(userId)) await flashError(m("Het gekozen account is ongeldig.")); if (userId === ctx.user.id) await flashError(m("Je kunt je eigen account niet verwijderen."));
  const { data, error } = await ctx.supabase.from("memberships").delete().eq("org_id", ctx.productionOrg.id).eq("user_id", userId).select("user_id").maybeSingle(); await check(error); if (!data) await flashError(m("Lid niet gevonden of toegang kan niet worden ingetrokken."));
  // Een ingetrokken uitnodiging laat geen los account achter (ADR 0023).
  await removeUnusedAccount(userId); revalidatePath("/access");
}
export async function saveFeedback(question: string, answer: string, rating: 1 | -1): Promise<ActionResult> {
  const ctx = await tryEditor(); if (!("orgId" in ctx)) return ctx; if (rating !== 1 && rating !== -1) return { ok: false, error: m("Ongeldige beoordeling.") };
  const r = await ctx.supabase.from("ai_feedback").insert({ org_id: ctx.orgId, question: question.slice(0, 500), answer: answer.slice(0, 240), rating }); if (r.error) return { ok: false, error: dbMessage(r.error) }; return { ok: true };
}
export async function refreshDemoTelemetry(): Promise<void> {
  const ctx = await admin(); const r = await ctx.supabase.rpc("seed_demo_telemetry", { p_org: ctx.orgId }); await check(r.error); refresh();
}
