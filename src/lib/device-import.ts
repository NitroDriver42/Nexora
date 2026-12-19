/**
 * Apparaten importeren uit CSV (ADR 0029). Alles hier is puur: de server-actie leest de bestaande apparaten en
 * locaties en laat `planDeviceImport` uitrekenen wat er zou gebeuren. Zo is het voorbeeld precies wat het
 * opslaan daarna doet, en is de logica zonder database te testen.
 *
 * Regels: een apparaat wordt herkend aan zijn naam (hoofdletters tellen niet); een lege cel verandert niets;
 * er wordt nooit iets verwijderd. Kolommen worden herkend aan de Nederlandse of Engelse kop, aan de
 * databasenaam of aan een gangbare variant (`ip`, `mac`, `os`). Onbekende kolommen worden genoemd en genegeerd.
 */
import { m, translator, type Msg, type T } from "@/lib/i18n";
import { CRIT, TYPES } from "@/lib/types";
import { parseCsv, unescapeCell } from "@/lib/csv";
import { validIp, validMac } from "@/lib/validate";

export const IMPORT_MAX_ROWS = 1000;

type FieldSpec = { header: Msg; max: number; aliases: string[] };
export const IMPORT_FIELDS = {
  name: { header: m("Naam"), max: 120, aliases: ["apparaat", "device", "devicename"] },
  type: { header: m("Type"), max: 40, aliases: ["soort", "devicetype"] },
  ip_address: { header: m("IP-adres"), max: 64, aliases: ["ip", "ipadres", "ipaddress"] },
  hostname: { header: m("Hostname"), max: 253, aliases: ["hostnaam", "host"] },
  mac_address: { header: m("MAC-adres"), max: 32, aliases: ["mac", "macadres", "macaddress"] },
  location: { header: m("Locatie"), max: 200, aliases: ["site"] },
  os_or_version: { header: m("Versie"), max: 200, aliases: ["os", "versieofos", "besturingssysteem", "osversion"] },
  vendor: { header: m("Leverancier"), max: 200, aliases: ["fabrikant", "manufacturer", "merk", "brand"] },
  model: { header: m("Model"), max: 200, aliases: [] },
  criticality: { header: m("Belang"), max: 40, aliases: ["kritiekniveau", "criticality"] },
  owner_name: { header: m("Eigenaar"), max: 120, aliases: ["owner", "ownername"] },
  description: { header: m("Omschrijving"), max: 2000, aliases: ["beschrijving", "description", "notes", "notities"] },
} as const satisfies Record<string, FieldSpec>;
export type ImportField = keyof typeof IMPORT_FIELDS;
export const IMPORT_FIELD_KEYS = Object.keys(IMPORT_FIELDS) as ImportField[];

export type ExistingDevice = {
  id: string; name: string; type: string; ip_address: string | null; hostname: string | null; mac_address: string | null;
  location: string | null; location_id: string | null; os_or_version: string | null; vendor: string | null; model: string | null;
  criticality: string; owner_name: string | null; description: string | null;
};
export type ImportLocation = { id: string; name: string };

/** Wat er per kolom in de database komt; `null` alleen om een locatiekoppeling los te maken. */
export type ImportPatch = Partial<Record<Exclude<ImportField, "name"> | "location_id", string | null>>;
export type PlanAction = "create" | "update" | "unchanged" | "error";
export type PlanRow = { row: number; name: string; action: PlanAction; changes: ImportField[]; errors: string[]; id?: string; patch: ImportPatch };
export type ImportPlan =
  | { ok: true; rows: PlanRow[]; ignored: string[]; counts: Record<PlanAction, number> }
  | { ok: false; error: string };

/** Kleine letters, zonder accenten, spaties en leestekens: "IP-adres" en "ip adres" worden "ipadres". */
export const normalizeKey = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

const english = translator("en");
const HEADER_LOOKUP = new Map<string, ImportField>();
for (const field of IMPORT_FIELD_KEYS) {
  const spec: FieldSpec = IMPORT_FIELDS[field];
  for (const name of [field, spec.header, english(spec.header), ...spec.aliases]) HEADER_LOOKUP.set(normalizeKey(name), field);
}

/** Code, Nederlandse of Engelse naam van een keuzelijst (bv. "server", "Virtuele machine", "Virtual machine"). */
function choiceLookup(choices: Record<string, Msg>) {
  const lookup = new Map<string, string>();
  for (const [code, label] of Object.entries(choices)) for (const name of [code, label, english(label)]) lookup.set(normalizeKey(name), code);
  return (value: string) => lookup.get(normalizeKey(value));
}
const toType = choiceLookup(TYPES);
const toCriticality = choiceLookup(CRIT);

/** MAC-adressen vergelijken en opslaan in één vorm: kleine letters met dubbele punten. */
const canonicalMac = (value: string) => value.trim().toLowerCase().replace(/-/g, ":");
/** PostgREST geeft een inet met netmasker alleen als dat geen /32 of /128 is; vergelijk zonder. */
const canonicalIp = (value: string) => value.trim().toLowerCase().replace(/\/(32|128)$/, "");

export function planDeviceImport(text: string, existing: readonly ExistingDevice[], locations: readonly ImportLocation[], t: T): ImportPlan {
  const parsed = parseCsv(text);
  if (!parsed.ok) return { ok: false, error: t(parsed.error) };
  const [header, ...body] = parsed.rows;
  if (!header) return { ok: false, error: t("Het bestand is leeg.") };
  if (!body.length) return { ok: false, error: t("Het bestand bevat alleen een kopregel.") };
  if (body.length > IMPORT_MAX_ROWS) return { ok: false, error: t("Het bestand heeft meer dan {n} rijen. Splits het op.", { n: t.num(IMPORT_MAX_ROWS) }) };

  const columns: (ImportField | null)[] = [];
  const ignored: string[] = [];
  for (const title of header) {
    const field = HEADER_LOOKUP.get(normalizeKey(title)) ?? null;
    if (field && columns.includes(field)) return { ok: false, error: t("De kolom {kolom} staat er twee keer in.", { kolom: title }) };
    columns.push(field);
    if (!field && title) ignored.push(title);
  }
  if (!columns.includes("name")) return { ok: false, error: t("Het bestand mist de kolom Naam.") };

  const byName = new Map<string, ExistingDevice[]>();
  for (const device of existing) byName.set(device.name.toLowerCase(), [...(byName.get(device.name.toLowerCase()) ?? []), device]);
  const locationByName = new Map(locations.map((location) => [location.name.trim().toLowerCase(), location]));
  const locationName = new Map(locations.map((location) => [location.id, location.name]));
  const seen = new Map<string, number>();

  const rows = body.map((cells, index): PlanRow => {
    const row = index + 2; // rij 1 is de kopregel, zoals in een spreadsheet
    const values: Partial<Record<ImportField, string>> = {};
    columns.forEach((field, at) => { if (field) values[field] = unescapeCell(cells[at] ?? "").trim(); });
    const name = values.name ?? "";
    const errors: string[] = [];
    const patch: ImportPatch = {};

    if (!name) errors.push(t("Naam ontbreekt."));
    const earlier = seen.get(name.toLowerCase());
    if (name && earlier) errors.push(t("Deze naam staat ook al op rij {rij}.", { rij: earlier }));
    if (name && !earlier) seen.set(name.toLowerCase(), row);
    const matches = byName.get(name.toLowerCase()) ?? [];
    if (matches.length > 1) errors.push(t("Er zijn meerdere apparaten met deze naam in andere hoofdletters."));
    const current = matches.length === 1 ? matches[0] : undefined;

    for (const field of IMPORT_FIELD_KEYS) {
      const value = values[field];
      if (!value) continue; // een lege cel verandert niets
      const spec: FieldSpec = IMPORT_FIELDS[field];
      if (value.length > spec.max) { errors.push(t("{kolom} is te lang (hoogstens {n} tekens).", { kolom: t(spec.header), n: spec.max })); continue; }
      if (field === "name") continue;
      if (field === "type") { const code = toType(value); if (code) patch.type = code; else errors.push(t("Onbekend type: {waarde}.", { waarde: value })); continue; }
      if (field === "criticality") { const code = toCriticality(value); if (code) patch.criticality = code; else errors.push(t("Onbekend belang: {waarde}.", { waarde: value })); continue; }
      if (field === "ip_address") { if (validIp(value)) patch.ip_address = value; else errors.push(t("Het IP-adres {waarde} is ongeldig.", { waarde: value })); continue; }
      if (field === "mac_address") { if (validMac(value)) patch.mac_address = canonicalMac(value); else errors.push(t("Het MAC-adres {waarde} is ongeldig.", { waarde: value })); continue; }
      if (field === "location") {
        // Een bekende locatie wordt gekoppeld; anders komt de tekst in het vrije veld.
        const known = locationByName.get(value.toLowerCase());
        if (known) patch.location_id = known.id;
        else { patch.location = value; patch.location_id = null; }
        continue;
      }
      patch[field] = value;
    }

    if (errors.length) return { row, name, action: "error", changes: [], errors, patch: {} };
    if (!current) return { row, name, action: "create", changes: IMPORT_FIELD_KEYS.filter((field) => field === "name" || values[field]), errors, patch: dropNull(patch) };

    // Alleen wat echt anders is, gaat mee naar de database.
    const changes: ImportField[] = [];
    const diff: ImportPatch = {};
    for (const [key, value] of Object.entries(patch) as [keyof ImportPatch, string | null][]) {
      if (key === "location" || key === "location_id") continue;
      const before = current[key];
      const same = key === "mac_address" ? canonicalMac(before ?? "") === value
        : key === "ip_address" ? canonicalIp(before ?? "") === canonicalIp(value ?? "")
        : (before ?? "") === value;
      if (!same) { diff[key] = value; changes.push(key); }
    }
    if ("location_id" in patch) {
      const shown = (current.location_id && locationName.get(current.location_id)) || current.location || "";
      const wanted = patch.location_id ? locationName.get(patch.location_id) ?? "" : patch.location ?? "";
      const linkSame = patch.location_id ? current.location_id === patch.location_id : !current.location_id && current.location === patch.location;
      if (!linkSame || shown !== wanted) {
        diff.location_id = patch.location_id ?? null;
        if (!patch.location_id) diff.location = patch.location ?? null;
        changes.push("location");
      }
    }
    return changes.length
      ? { row, name: current.name, action: "update", changes, errors, id: current.id, patch: diff }
      : { row, name: current.name, action: "unchanged", changes, errors, id: current.id, patch: {} };
  });

  const counts: Record<PlanAction, number> = { create: 0, update: 0, unchanged: 0, error: 0 };
  for (const row of rows) counts[row.action] += 1;
  return { ok: true, rows, ignored, counts };
}

/** Bij nieuwe apparaten is "geen locatiekoppeling" al de standaard. */
function dropNull(patch: ImportPatch): ImportPatch {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== null)) as ImportPatch;
}

/** Wat naar de database gaat: per rij een id (bijwerken) of een naam (nieuw), met alleen de gewijzigde kolommen. */
export type ImportPayloadRow = { name: string; patch: ImportPatch } | { id: string; patch: ImportPatch };
export function importPayload(plan: Extract<ImportPlan, { ok: true }>): ImportPayloadRow[] {
  return plan.rows.flatMap((row): ImportPayloadRow[] => row.action === "create" ? [{ name: row.name, patch: row.patch }]
    : row.action === "update" && row.id ? [{ id: row.id, patch: row.patch }] : []);
}

/** De kopregel van het voorbeeldbestand, in de taal van de gebruiker. */
export const importTemplateHeader = (t: T) => IMPORT_FIELD_KEYS.map((field) => t(IMPORT_FIELDS[field].header));
