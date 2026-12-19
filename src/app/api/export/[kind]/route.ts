import { NextResponse, type NextRequest } from "next/server";
import { getContextOrNull } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import type { Msg, T } from "@/lib/i18n";
import { logError } from "@/lib/log";
import { allPages } from "@/lib/paged";
import { CSV_MIME, csvDateTime, csvFileName, csvSeparator, toCsv, type CsvValue } from "@/lib/csv";
import { importTemplateHeader } from "@/lib/device-import";
import { parseInventoryParams } from "@/lib/inventory";
import { ALERT_SEVERITY, STATE_LABEL, SUPPRESSED_LABEL, alertState, parseAlertParams } from "@/lib/alerts";
import { alertsQuery, inventoryQuery, orderAlerts } from "@/lib/list-queries";
import { HEALTH, toHealth } from "@/lib/health";
import { CRIT, PRIO_ORDER, RISK_STATUS, TYPES, canEdit, type AuditRow, type Finding, type Risk } from "@/lib/types";
import type { AppSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Hoeveel rijen een export hoogstens bevat; meer hoort niet in één spreadsheet. */
const EXPORT_LIMIT = 20_000;
const KINDS = ["inventaris", "inventaris-sjabloon", "alerts", "risicos", "auditlog"] as const;
type Kind = (typeof KINDS)[number];
type Ctx = { supabase: AppSupabaseClient; orgId: string; t: T; search: Record<string, string> };
type Table = { header: string[]; rows: CsvValue[][] };

const json = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
const label = (t: T, choices: Record<string, Msg>, value: string | null | undefined) => (value ? (choices[value] ? t(choices[value]) : value) : "");
const headers = (t: T, keys: Msg[]) => keys.map((key) => t(key));

/**
 * CSV-export (ADR 0029) van de inventaris, alerts, risico's en auditlog. Met de sessie van de gebruiker en altijd
 * voor de actieve organisatie: een export uit de demo bevat alleen demogegevens en heet ook zo. Dezelfde filters
 * als de lijst (uit de URL); zonder paginering, tot `EXPORT_LIMIT` rijen.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!(KINDS as readonly string[]).includes(kind)) return json("Niet gevonden.", 404);
  const ctx = await getContextOrNull().catch(() => null);
  if (!ctx?.org || !ctx.orgId || !ctx.role) return json("Niet ingelogd", 401);
  // De auditlog en het importsjabloon zijn er alleen voor beheerders en engineers, net als de pagina's.
  if ((kind === "auditlog" || kind === "inventaris-sjabloon") && !canEdit(ctx.role)) return json("Geen toegang.", 403);

  const t = await getT();
  try {
    const table = await build(kind as Kind, { supabase: ctx.supabase, orgId: ctx.orgId, t, search: Object.fromEntries(request.nextUrl.searchParams) });
    const body = toCsv(table.header, table.rows, csvSeparator(t.locale));
    const name = csvFileName(kind === "inventaris-sjabloon" ? "importsjabloon" : kind, ctx.environment);
    return new NextResponse(body, {
      headers: {
        "Content-Type": CSV_MIME,
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    await logError("export.failed", error, { kind });
    return json("De export is nu niet beschikbaar.", 503);
  }
}

async function build(kind: Kind, ctx: Ctx): Promise<Table> {
  switch (kind) {
    case "inventaris": return inventory(ctx);
    case "inventaris-sjabloon": return { header: importTemplateHeader(ctx.t), rows: [] };
    case "alerts": return alerts(ctx);
    case "risicos": return risks(ctx);
    case "auditlog": return audit(ctx);
  }
}

function rowsOf<R>(result: { data: R[]; error: unknown }): R[] {
  if (result.error) throw result.error;
  return result.data;
}

type InventoryRow = {
  name: string; type: string; health: string | null; ip_address: string | null; hostname: string | null; mac_address: string | null;
  location: string | null; os_or_version: string | null; vendor: string | null; model: string | null; criticality: string;
  owner_name: string | null; is_outdated: boolean; description: string | null; locations: { name: string } | null;
  hardware_inventory: { source: string }[] | { source: string } | null;
};
const HARDWARE_SOURCE: Record<string, Msg> = { agent: "Agent", manual: "Handmatig", demo: "Demodata" };

async function inventory({ supabase, orgId, t, search }: Ctx): Promise<Table> {
  const params = parseInventoryParams(search);
  const { query } = await inventoryQuery(supabase, orgId, params, "id,name,type,health,ip_address,hostname,mac_address,location,os_or_version,vendor,model,criticality,owner_name,is_outdated,description");
  const rows = rowsOf(await allPages((from, to) => query.range(from, to), EXPORT_LIMIT)) as unknown as InventoryRow[];
  // De kolommen die de import kent, staan vooraan en heten hetzelfde: een export kan zo terug als import.
  return {
    header: headers(t, ["Naam", "Type", "IP-adres", "Hostname", "MAC-adres", "Locatie", "Versie", "Leverancier", "Model", "Belang", "Eigenaar", "Omschrijving", "Status", "Verouderd", "Hardware"]),
    rows: rows.map((row) => {
      const hardware = Array.isArray(row.hardware_inventory) ? row.hardware_inventory[0] : row.hardware_inventory;
      return [
        row.name, label(t, TYPES, row.type), row.ip_address, row.hostname, row.mac_address, row.locations?.name ?? row.location,
        row.os_or_version, row.vendor, row.model, label(t, CRIT, row.criticality), row.owner_name, row.description,
        t(HEALTH[toHealth(row.health)].label), row.is_outdated ? t("Ja") : t("Nee"), label(t, HARDWARE_SOURCE, hardware?.source),
      ];
    }),
  };
}

type AlertRow = {
  severity: string; title: string; detail: string | null; status: string; suppressed_reason: string | null; snoozed_until: string | null;
  opened_at: string; resolved_at: string | null; occurrences: number; components: { name: string } | null;
};

async function alerts({ supabase, orgId, t, search }: Ctx): Promise<Table> {
  const params = parseAlertParams(search);
  const rows = rowsOf(await allPages((from, to) => orderAlerts(alertsQuery(supabase, orgId, params, params.filter), params.filter).range(from, to), EXPORT_LIMIT)) as unknown as AlertRow[];
  const now = Date.now();
  return {
    header: headers(t, ["Ernst", "Status", "Titel", "Omschrijving", "Apparaat", "Geopend", "Opgelost", "Aantal keer"]),
    rows: rows.map((row) => {
      const state = alertState(row, now);
      const reason = state === "suppressed" && row.suppressed_reason ? ` (${label(t, SUPPRESSED_LABEL, row.suppressed_reason)})` : "";
      return [label(t, ALERT_SEVERITY, row.severity), t(STATE_LABEL[state]) + reason, row.title, row.detail, row.components?.name, csvDateTime(row.opened_at), csvDateTime(row.resolved_at), row.occurrences];
    }),
  };
}

async function risks({ supabase, orgId, t }: Ctx): Promise<Table> {
  const [components, findings, manual] = await Promise.all([
    allPages((from, to) => supabase.from("components").select("id,name").eq("org_id", orgId).order("id").range(from, to), 100_000),
    allPages((from, to) => supabase.from("risk_findings").select("*").eq("org_id", orgId).order("component_id").order("rule_key").range(from, to), EXPORT_LIMIT),
    allPages((from, to) => supabase.from("risks").select("*").eq("org_id", orgId).order("created_at", { ascending: false }).order("id").range(from, to), EXPORT_LIMIT),
  ]);
  // Zoals op de pagina: alleen risico's bij apparaten die de gebruiker ziet, of zonder apparaat.
  const names = new Map(rowsOf(components).map((row) => [row.id, row.name]));
  const device = (id: string | null) => (id ? names.get(id) ?? "" : t("Algemeen"));
  const found = (rowsOf(findings) as Finding[]).filter((row) => names.has(row.component_id)).sort((a, b) => PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority]);
  const own = (rowsOf(manual) as Risk[]).filter((row) => row.component_id === null || names.has(row.component_id));
  return {
    header: headers(t, ["Bron", "Prioriteit", "Risico", "Omschrijving", "Apparaat", "Aanbeveling", "Status"]),
    rows: [
      ...found.map((row) => [t("Regel"), label(t, CRIT, row.priority), row.title, row.description, device(row.component_id), row.recommendation, ""]),
      ...own.map((row) => [t("Handmatig"), label(t, CRIT, row.priority), row.title, row.description, device(row.component_id), row.recommendation, label(t, RISK_STATUS, row.status)]),
    ],
  };
}

async function audit({ supabase, orgId, t }: Ctx): Promise<Table> {
  const rows = rowsOf(await allPages((from, to) => supabase.from("audit_log").select("*").eq("org_id", orgId).eq("table_name", "components")
    .order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to), EXPORT_LIMIT)) as AuditRow[];
  return {
    header: headers(t, ["Tijd", "Actie", "Apparaat", "Gebruiker"]),
    rows: rows.map((row) => {
      const data = (row.new_data ?? row.old_data ?? {}) as Record<string, unknown>;
      return [csvDateTime(row.created_at), row.action, typeof data.name === "string" ? data.name : "", row.user_id ?? t("systeem")];
    }),
  };
}
