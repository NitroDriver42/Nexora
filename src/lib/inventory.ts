/**
 * Inventaris: filters, sortering en paginering staan in de URL (master prompt §7: deelbare links).
 * Alles wordt hier gevalideerd; onbekende waarden vallen terug op de standaard.
 */
import { m } from "@/lib/i18n";
import { ALLOWED } from "@/lib/validate";
import type { Database } from "@/lib/database.types";
import { parseHealth, type Health } from "@/lib/health";
import { INVENTORY } from "@/lib/routes";
import { WARRANTY_FILTERS, type WarrantyFilter } from "@/lib/warranty";

export const PAGE_SIZE = 50;
export const SORTS = { name: m("Naam"), type: m("Type"), status: m("Status"), ip_address: m("IP-adres"), owner_name: m("Eigenaar"), warranty_until: m("Garantie tot") } as const;
export type SortKey = keyof typeof SORTS;

export type InventoryParams = {
  q: string; type: Database["public"]["Enums"]["component_type"] | ""; status: Health | ""; location: string; hardware: boolean; garantie: WarrantyFilter | "";
  sort: SortKey; dir: "asc" | "desc"; page: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export function parseInventoryParams(raw: Record<string, string | string[] | undefined>): InventoryParams {
  const sort = one(raw.sort);
  const type = one(raw.type);
  const garantie = one(raw.garantie);
  const page = Number.parseInt(one(raw.page), 10);
  return {
    q: one(raw.q).trim().slice(0, 100),
    type: ALLOWED.componentType.has(type) ? type : "",
    status: parseHealth(one(raw.status)),
    location: UUID.test(one(raw.location)) ? one(raw.location).toLowerCase() : "",
    hardware: one(raw.hardware) === "1",
    garantie: Object.hasOwn(WARRANTY_FILTERS, garantie) ? garantie as WarrantyFilter : "",
    sort: Object.hasOwn(SORTS, sort) ? sort as SortKey : "name",
    dir: one(raw.dir) === "desc" ? "desc" : "asc",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
  };
}

/** Link naar de inventaris met deze parameters; standaardwaarden worden weggelaten. */
export function inventoryHref(params: InventoryParams, change: Partial<InventoryParams> = {}) {
  const next = { ...params, ...change };
  const search = new URLSearchParams();
  if (next.q) search.set("q", next.q);
  if (next.type) search.set("type", next.type);
  if (next.status) search.set("status", next.status);
  if (next.location) search.set("location", next.location);
  if (next.hardware) search.set("hardware", "1");
  if (next.garantie) search.set("garantie", next.garantie);
  if (next.sort !== "name") search.set("sort", next.sort);
  if (next.dir !== "asc") search.set("dir", next.dir);
  if (next.page > 1) search.set("page", String(next.page));
  const query = search.toString();
  return query ? `${INVENTORY}?${query}` : INVENTORY;
}

/** Ziet de zoekterm eruit als (een deel van) een IP-adres? Dan wordt ook op IP gezocht. */
export function looksLikeIp(q: string) {
  return /^[0-9a-f:.]+$/i.test(q) && /[.:]|^\d+$/.test(q);
}

/**
 * Maakt van een zoekterm een veilig `ilike`-patroon voor PostgREST `or(...)`. Tekens met een speciale
 * betekenis in LIKE of in de filtersyntaxis (% _ \ " , ( )) vervallen; zoeken blijft "bevat".
 */
export function ilikeTerm(q: string) {
  return `"%${q.replace(/[%_\\"(),]/g, "").trim()}%"`;
}
