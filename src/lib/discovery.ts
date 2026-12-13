import { isIPv4 } from "node:net";
import { m, type Msg, type T } from "@/lib/i18n";
import { z } from "zod";
import { HARDWARE_CATEGORIES, type HardwareCategory } from "@/lib/hardware";

/**
 * Netwerkdetectie en meten (Fase 7b en 7c, docs/adr/0015 en 0016): contract met de collector en hulpfuncties voor de pagina.
 * De databasefuncties controleren alles opnieuw; ze zijn publiek aanroepbaar met een apparaatsleutel.
 */
export const MAX_REPORT_BYTES = 300_000;
export const MAX_MEASURE_BYTES = 1_000_000;
export const MAX_HOSTS = 256;

const uuid = z.uuid().transform((value) => value.toLowerCase());
const subnets = z.array(z.string().max(20)).max(64).optional();
const text = (max: number) => z.string().max(max).nullish();

export const collectorConfigSchema = z.object({ agent_version: z.string().max(40).optional(), subnets, snmp_subnets: subnets });

export const collectorReportSchema = z.object({
  scan_id: uuid,
  scope_id: uuid,
  state: z.enum(["running", "completed", "failed", "aborted"]),
  hosts_probed: z.number().int().min(0).max(4096).optional(),
  error: text(300),
  hosts: z.array(z.object({
    ip: z.ipv4(),
    mac: z.string().regex(/^[0-9a-fA-F]{2}([:-][0-9a-fA-F]{2}){5}$/, "ongeldig MAC-adres").nullish(),
    hostname: text(255), vendor: text(120), model: text(120), serial: text(120), sys_name: text(255), sys_descr: text(500),
    category: z.enum(HARDWARE_CATEGORIES.map((item) => item.value) as [HardwareCategory, ...HardwareCategory[]]).nullish(),
    methods: z.array(z.enum(["ping", "arp", "snmp", "dns"])).max(4).optional(),
  })).max(MAX_HOSTS).optional(),
});

const mbps = z.number().min(0).max(1e7).nullish();
export const collectorMeasureSchema = z.object({
  targets: z.boolean().optional(),
  devices: z.array(z.object({
    id: uuid,
    reachable: z.boolean(),
    problem: z.enum(["no_reply", "other_device"]).nullish(),
    uptime_s: z.number().int().min(0).max(1e10).nullish(),
    ports: z.array(z.object({
      name: z.string().min(1).max(120), alias: text(120), status: z.enum(["up", "down", "disabled"]),
      speed_mbps: z.number().int().min(0).max(1e7).nullish(), in_mbps: mbps, out_mbps: mbps,
    })).max(128).nullish(),
    neighbours: z.array(z.object({
      port: z.string().min(1).max(120), protocol: z.enum(["lldp", "cdp"]), name: text(255),
      mac: z.string().regex(/^[0-9a-fA-F]{2}([:-][0-9a-fA-F]{2}){5}$/, "ongeldig MAC-adres").nullish(), remote_port: text(120),
    })).max(128).nullish(),
  })).max(100).optional(),
  metrics: z.array(z.object({
    id: uuid, name: z.enum(["latency_ms", "packet_loss_percent", "cpu_percent", "temperature_c"]), value: z.number().min(-1e6).max(1e6), at: z.iso.datetime(),
  })).max(1000).optional(),
});

// Subnetten --------------------------------------------------------------------------------------

const toNumber = (ip: string) => ip.split(".").reduce((sum, part) => sum * 256 + Number(part), 0);
const toAddress = (value: number) => [24, 16, 8, 0].map((shift) => Math.floor(value / 2 ** shift) % 256).join(".");
const PRIVATE: readonly (readonly [string, number])[] = [["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16]];

/** Zet "192.168.1.17/24" om naar "192.168.1.0/24". Geeft een foutmelding als de reeks niet gescand mag worden. */
export function parseSubnet(value: string): { cidr: string } | { error: Msg } {
  const match = value.trim().match(/^([0-9.]+)\/([0-9]{1,2})$/);
  if (!match || !isIPv4(match[1]) || Number(match[2]) > 32) return { error: m("Schrijf het subnet als 192.168.1.0/24.") };
  const prefix = Number(match[2]);
  const size = 2 ** (32 - prefix);
  const start = Math.floor(toNumber(match[1]) / size) * size;
  const isPrivate = PRIVATE.some(([address, bits]) => prefix >= bits && Math.floor(start / 2 ** (32 - bits)) === toNumber(address) / 2 ** (32 - bits));
  if (!isPrivate) return { error: m("Alleen privéadressen: 10.x.x.x, 172.16.x.x t/m 172.31.x.x of 192.168.x.x.") };
  if (prefix < 20) return { error: m("Het subnet is te groot. Kies /20 of kleiner, of maak meer subnetten aan.") };
  return { cidr: `${toAddress(start)}/${prefix}` };
}

/** Het aantal adressen dat een scan langsgaat. */
export function hostCount(cidr: string): number {
  const prefix = Number(cidr.split("/")[1]);
  return prefix >= 31 ? 2 ** (32 - prefix) : 2 ** (32 - prefix) - 2;
}

/** Valt het subnet binnen wat de collector lokaal toestaat? Null als de collector zich nog niet heeft gemeld. */
export function allowedLocally(cidr: string, local: readonly string[] | null): boolean | null {
  if (local === null) return null;
  const [address, prefix] = cidr.split("/");
  return local.some((item) => {
    const [base, bits] = item.split("/");
    const size = 2 ** (32 - Number(bits));
    return Number(prefix) >= Number(bits) && Math.floor(toNumber(address) / size) === Math.floor(toNumber(base) / size);
  });
}

/** De collector meldt zich elke minuut; na vijf minuten stilte is er iets mis. */
export const contactLost = (iso: string, now = Date.now()) => now - new Date(iso).getTime() > 5 * 60_000;

export const INTERVALS: readonly (readonly [number, Msg])[] = [
  [60, "Elk uur"], [360, "Elke 6 uur"], [720, "Elke 12 uur"], [1440, "Elke dag"], [10080, "Elke week"],
];
export const intervalText = (minutes: number, t: T) => { const known = INTERVALS.find(([value]) => value === minutes)?.[1]; return known ? t(known) : t("Elke {n} minuten", { n: minutes }); };

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, m("Vul een geldige tijd in."));
export const scopeSchema = z.object({
  name: z.string().trim().min(1, m("Geef het subnet een naam.")).max(80, m("De naam is te lang.")),
  interval_minutes: z.coerce.number().refine((value) => INTERVALS.some(([minutes]) => minutes === value), m("Kies hoe vaak er gescand wordt.")),
  rate_per_second: z.coerce.number().int().min(1, m("Kies 1 tot 100 adressen per seconde.")).max(100, m("Kies 1 tot 100 adressen per seconde.")),
  window_start: time.nullable(),
  window_end: time.nullable(),
  use_snmp: z.boolean(),
}).superRefine((value, ctx) => {
  if ((value.window_start === null) !== (value.window_end === null)) ctx.addIssue({ code: "custom", message: m("Vul beide tijden in, of laat ze allebei leeg.") });
  else if (value.window_start !== null && value.window_start === value.window_end) ctx.addIssue({ code: "custom", message: m("Begin en einde van het tijdvenster zijn gelijk.") });
});

// Teksten ----------------------------------------------------------------------------------------

export const METHODS: Record<string, string> = { ping: "ping", arp: "ARP", snmp: "SNMP", dns: "DNS" };
export const SCAN_STATUS: Record<string, { label: Msg; severity: "ok" | "info" | "warning" | "critical" }> = {
  running: { label: "Bezig", severity: "info" },
  completed: { label: "Afgerond", severity: "ok" },
  aborted: { label: "Afgebroken", severity: "warning" },
  failed: { label: "Mislukt", severity: "critical" },
};
export const MATCH_TEXT: Record<string, Msg> = {
  mac: "zelfde MAC-adres", serial: "zelfde serienummer", hostname: "zelfde naam", ip: "zelfde IP-adres",
};

export const CANDIDATE_FILTERS = [["nieuw", m("Nieuw")], ["bekend", m("Waarschijnlijk bekend")], ["toegevoegd", m("Toegevoegd")], ["genegeerd", m("Genegeerd")]] as const;
export type CandidateFilter = (typeof CANDIDATE_FILTERS)[number][0];
export const parseFilter = (value: string | string[] | undefined): CandidateFilter =>
  CANDIDATE_FILTERS.find(([key]) => key === value)?.[0] ?? "nieuw";

export const LINK_FILTERS = [["new", m("Voorstellen")], ["accepted", m("Bevestigd")], ["ignored", m("Genegeerd")]] as const;
export type LinkFilter = (typeof LINK_FILTERS)[number][0];
export const parseLinkFilter = (value: string | string[] | undefined): LinkFilter => LINK_FILTERS.find(([key]) => key === value)?.[0] ?? "new";

export const PORT_STATUS: Record<string, { label: Msg; severity: "ok" | "critical" | "unknown" }> = {
  up: { label: "Verbonden", severity: "ok" }, down: { label: "Geen verbinding", severity: "critical" }, disabled: { label: "Uitgezet", severity: "unknown" },
};
/** "12,3 / 4 Mbps", of null zolang er geen twee metingen zijn. */
export function trafficText(inMbps: number | null, outMbps: number | null, t: T): string | null {
  if (inMbps === null || outMbps === null) return null;
  const num = (value: number) => t.num(value, { maximumFractionDigits: value < 10 ? 2 : 0 });
  return t("{in} in, {out} uit", { in: num(inMbps), out: num(outMbps) });
}
export const speedText = (mbps: number | null, t: T) => !mbps ? null : mbps >= 1000 ? `${t.num(mbps / 1000)} Gbps` : `${mbps} Mbps`;

/** Is deze agentversie minstens `need`? Onbekend telt als nee. */
export function agentAtLeast(version: string | null | undefined, need: string): boolean {
  const parts = (value: string) => value.split(".").map((part) => Number.parseInt(part, 10) || 0);
  if (!version) return false;
  const have = parts(version), want = parts(need);
  for (let i = 0; i < want.length; i++) if ((have[i] ?? 0) !== want[i]) return (have[i] ?? 0) > want[i];
  return true;
}

type Named = { sys_name: string | null; hostname: string | null; vendor: string | null; model: string | null; ip: string };
/** Naamvoorstel voor een gevonden apparaat: de naam die het zelf opgeeft, anders fabrikant en model, anders het IP-adres. */
export function suggestName(found: Named): string {
  const own = (found.sys_name ?? found.hostname)?.split(".")[0].trim();
  const product = [found.vendor, found.model].filter(Boolean).join(" ");
  return (own || (product ? `${product} (${found.ip})` : found.ip)).slice(0, 120);
}
