/**
 * CSV voor export en import (ADR 0029). Puur en zonder afhankelijkheden, zodat het in tests en op de server hetzelfde werkt.
 *
 * Export: UTF-8 met BOM en CRLF, zodat Excel accenten goed toont. Scheidingsteken volgt de taal: Nederlands `;`
 * (Excel met Nederlandse instellingen verwacht dat), Engels `,`. Cellen die met = + - @ (of tab/CR) beginnen
 * krijgen een `'` ervoor: anders voert een spreadsheet ze uit als formule (CSV-injectie, OWASP).
 *
 * Import: herkent zelf `;`, `,` en tab, aanhalingstekens volgens RFC 4180, regeleinden binnen aanhalingstekens en
 * een BOM. Een `'` die de export zelf ervoor zette, verdwijnt weer (`unescapeCell`).
 */
import type { Locale, Msg } from "@/lib/i18n";

export type CsvValue = string | number | boolean | null | undefined;
export type CsvSeparator = ";" | "," | "\t";

export const CSV_MIME = "text/csv; charset=utf-8";
const BOM = "\uFEFF";
const FORMULA = /^[=+\-@\t\r]/;

export const csvSeparator = (locale: Locale): CsvSeparator => (locale === "en" ? "," : ";");

/** Eén cel: formules onschadelijk, aanhalingstekens waar nodig. Getallen en ja/nee blijven gewone waarden. */
export function csvCell(value: CsvValue, separator: CsvSeparator): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "string" ? value : String(value);
  if (typeof value === "string" && FORMULA.test(text)) text = `'${text}`;
  const quote = text.includes(separator) || /["\r\n]/.test(text) || /^\s|\s$/.test(text);
  return quote ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Hele bestand: BOM, kopregel en rijen, CRLF na elke regel. */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[], separator: CsvSeparator): string {
  const line = (cells: readonly CsvValue[]) => cells.map((cell) => csvCell(cell, separator)).join(separator);
  return BOM + [line(header), ...rows.map(line)].map((text) => `${text}\r\n`).join("");
}

/** Haalt de `'` weg die `csvCell` voor een formuleteken zette, zodat een geëxporteerd bestand ongewijzigd terugkomt. */
export function unescapeCell(value: string): string {
  return value.length > 1 && value[0] === "'" && FORMULA.test(value.slice(1)) ? value.slice(1) : value;
}

/** Tijdstip als `2026-12-19 14:03` in Nederlandse tijd: Excel herkent dat als datum, ongeacht de taal. */
export function csvDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  return at.toLocaleString("sv-SE", { timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Bestandsnaam met omgeving en datum, zodat een demo-export nooit voor een productie-export kan doorgaan. */
export function csvFileName(kind: string, environment: "production" | "demo", now = new Date()): string {
  const day = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  return `nexora-${environment === "demo" ? "demo-" : ""}${kind}-${day}.csv`;
}

export const CSV_MAX_BYTES = 512 * 1024;

export type ParsedCsv = { ok: true; separator: CsvSeparator; rows: string[][] } | { ok: false; error: Msg };

/** Kiest het scheidingsteken dat in de kopregel (buiten aanhalingstekens) het vaakst voorkomt. */
function detectSeparator(text: string): CsvSeparator {
  const counts: Record<CsvSeparator, number> = { ";": 0, ",": 0, "\t": 0 };
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === "\n" || char === "\r")) break;
    else if (!quoted && char in counts) counts[char as CsvSeparator] += 1;
  }
  return (Object.keys(counts) as CsvSeparator[]).reduce((best, key) => (counts[key] > counts[best] ? key : best), ";");
}

/**
 * Leest CSV-tekst in rijen van cellen. Lege regels vallen weg; spaties rond een cel ook.
 * Fouten (te groot, niet-afgesloten aanhalingsteken) komen terug als tekstsleutel.
 */
export function parseCsv(input: string, maxBytes = CSV_MAX_BYTES): ParsedCsv {
  if (new TextEncoder().encode(input).length > maxBytes) return { ok: false, error: "Het bestand is te groot." };
  const text = input.startsWith(BOM) ? input.slice(1) : input;
  if (text.includes("\u0000")) return { ok: false, error: "Dit is geen tekstbestand." };
  const separator = detectSeparator(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let wasQuoted = false;
  const endCell = () => { row.push(wasQuoted ? cell : cell.trim()); cell = ""; wasQuoted = false; };
  const endRow = () => { endCell(); if (row.some((value) => value !== "")) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.trim() === "") { quoted = true; wasQuoted = true; cell = ""; }
    else if (char === separator) endCell();
    else if (char === "\r" || char === "\n") { if (char === "\r" && text[i + 1] === "\n") i += 1; endRow(); }
    else cell += char;
  }
  if (quoted) return { ok: false, error: "Een aanhalingsteken in het bestand wordt niet afgesloten." };
  if (cell !== "" || row.length) endRow();
  return { ok: true, separator, rows };
}
