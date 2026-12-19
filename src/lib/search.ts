/** Globaal zoeken (ADR 0017): apparaten en software uit de database, pagina's en snelle acties uit deze lijst. */
import { ALERTS } from "@/lib/alerts";
import { INVENTORY, TOPOLOGY, deviceHref } from "@/lib/routes";
import { TYPES, type Role } from "@/lib/types";
import type { Msg, T } from "@/lib/i18n";

/** `group` is een vertaalsleutel; de titel en het detail zijn al in de taal van de gebruiker. */
export type SearchHit = { group: Extract<Msg, "Apparaten" | "Software" | "Acties" | "Pagina's">; title: string; detail: string; href: string };
export const MIN_QUERY = 2;

export function normaliseQuery(raw: string) {
  const q = raw.trim().slice(0, 100);
  return q.length >= MIN_QUERY ? q : "";
}

type Row = { kind: string; id: string | null; title: string; subtitle: string | null; hit: string | null };
export function toSearchHits(rows: Row[], t: T): SearchHit[] {
  return rows.flatMap((row): SearchHit[] => {
    if (row.kind === "device" && row.id) return [{
      group: "Apparaten", title: row.title, href: deviceHref(row.id),
      detail: [TYPES[row.subtitle ?? ""] ? t(TYPES[row.subtitle ?? ""]) : row.subtitle, row.hit !== "naam" && row.hit].filter(Boolean).join(" · "),
    }];
    if (row.kind === "software") return [{
      group: "Software", title: row.title, href: `/infrastructure/software?q=${encodeURIComponent(row.title)}`,
      detail: [row.subtitle, row.hit === "1" ? t("op 1 apparaat") : t("op {n} apparaten", { n: row.hit ?? "" })].filter(Boolean).join(" · "),
    }];
    return [];
  });
}

type Entry = { title: Msg; href: string; words: string; roles?: Role[]; action?: true };
const EDIT: Role[] = ["admin", "engineer"];
const ENTRIES: Entry[] = [
  { title: "Apparaat registreren", href: "/infrastructure/discovery#handmatig", words: "nieuw toevoegen hardware", roles: EDIT, action: true },
  { title: "Onderhoud plannen", href: "/alerts/maintenance", words: "onderhoudsvenster", roles: EDIT, action: true },
  { title: "Netwerk scannen", href: "/infrastructure/network-scan", words: "detectie collector zoeken", roles: ["admin"], action: true },
  { title: "API-sleutel maken", href: "/integrations", words: "token agent aansluiten", roles: ["admin"], action: true },
  { title: "Offline apparaten bekijken", href: `${INVENTORY}?status=offline`, words: "storing kapot uit", action: true },
  { title: "Overzicht", href: "/dashboard", words: "dashboard start" },
  { title: "Infrastructuur", href: "/infrastructure", words: "" },
  { title: "Inventaris", href: INVENTORY, words: "apparaten componenten servers" },
  { title: "Topologie", href: TOPOLOGY, words: "kaart netwerk" },
  { title: "Netwerk", href: "/infrastructure/network", words: "switches verbindingen vlan" },
  { title: "Netwerkdetectie", href: "/infrastructure/network-scan", words: "scan collector" },
  { title: "Monitoring", href: "/infrastructure/monitoring", words: "grafieken cpu geheugen beschikbaarheid" },
  { title: "Software", href: "/infrastructure/software", words: "programma's versies" },
  { title: "Geschiedenis", href: "/infrastructure/history", words: "wijzigingen gebeurtenissen tijdlijn" },
  { title: "Alerts", href: ALERTS, words: "meldingen storingen" },
  { title: "Alertregels", href: "/alerts/rules", words: "drempels" },
  { title: "Risico's", href: "/risks", words: "bevindingen" },
  { title: "Automatisering", href: "/automation", words: "taken goedkeuren" },
  { title: "Simulatie", href: "/simulation", words: "demo scenario storing nabootsen tempo terugzetten" },
  { title: "AI-assistent", href: "/assistant", words: "vraag" },
  { title: "Auditlog", href: "/audit", words: "wie wat wanneer" },
  { title: "Toegang", href: "/access", words: "gebruikers rollen leden" },
  { title: "Integraties", href: "/integrations", words: "api sleutels" },
  { title: "Instellingen", href: "/settings", words: "" },
];

/** Pagina's en acties die bij deze rol horen. Zonder zoekterm: alleen de snelle acties. */
export function localHits(query: string, role: Role, t: T): SearchHit[] {
  const q = query.trim().toLowerCase();
  return ENTRIES.filter((entry) => !entry.roles || entry.roles.includes(role))
    .filter((entry) => q ? `${entry.title} ${t(entry.title)} ${entry.words}`.toLowerCase().includes(q) : entry.action)
    .sort((a, b) => Number(!!b.action) - Number(!!a.action))
    .slice(0, 6)
    .map((entry): SearchHit => ({ group: entry.action ? "Acties" : "Pagina's", title: t(entry.title), detail: "", href: entry.href }));
}
