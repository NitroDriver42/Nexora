import Link from "next/link";
import { redirect } from "next/navigation";
import EmptyProduction from "@/components/EmptyProduction";
import Icon from "@/components/Icon";
import Status, { HealthStatus } from "@/components/Status";
import DeleteComponentButton from "@/components/DeleteComponentButton";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { inventoryQuery } from "@/lib/list-queries";
import { HEALTH, toHealth } from "@/lib/health";
import { CRIT, TYPES, canEdit } from "@/lib/types";
import { PAGE_SIZE, SORTS, inventoryHref, parseInventoryParams, type SortKey } from "@/lib/inventory";
import { WARRANTY_FILTERS } from "@/lib/warranty";
import WarrantyDate from "@/components/WarrantyDate";
import { INVENTORY, deviceHref } from "@/lib/routes";
import { addComponent, deleteComponent } from "../../actions";
import type { Msg } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

type Row = {
  id: string; name: string; type: string; health: string | null; ip_address: string | null; hostname: string | null; location: string | null;
  criticality: string; owner_name: string | null; is_outdated: boolean; warranty_until: string | null;
  locations: { name: string } | null;
  /** PostgREST geeft een lijst: de koppeling loopt via (component_id, org_id), die samen niet uniek zijn. Hoogstens één rij. */
  hardware_inventory: { source: string }[] | { source: string } | null;
};
const HARDWARE_SOURCE: Record<string, Msg> = { agent: "Agent", manual: "Handmatig", demo: "Demodata" };

/**
 * De ene inventaris (master prompt §7): alle apparaten en systemen, met hardwaregegevens waar die er zijn.
 * Filteren, sorteren en pagineren gebeurt in de database; alle keuzes staan in de URL.
 */
export default async function Inventory({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseInventoryParams(await searchParams);
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  const editor = canEdit(role);

  const { query } = await inventoryQuery(supabase, orgId, params, "id,name,type,health,ip_address,hostname,location,criticality,owner_name,is_outdated,warranty_until", true);
  const from = (params.page - 1) * PAGE_SIZE;
  const [result, locationsResult, totalResult] = await Promise.all([
    query.range(from, from + PAGE_SIZE - 1),
    supabase.from("locations").select("id,name").eq("org_id", orgId).order("name"),
    supabase.from("components").select("id", { count: "exact", head: true }).eq("org_id", orgId),
  ]);
  // Een pagina voorbij het einde geeft bij PostgREST een fout (PGRST103): dan naar de laatste pagina.
  if (result.error?.code === "PGRST103" && params.page > 1) redirect(inventoryHref(params, { page: Math.max(1, Math.ceil((totalResult.count ?? 0) / PAGE_SIZE)) }));
  if (result.error) {
    await logError("inventory.load_failed", result.error);
    throw new Error("De inventaris kon niet worden geladen.");
  }
  const rows = (result.data ?? []) as unknown as Row[];
  const count = result.count ?? 0;
  const total = totalResult.count ?? 0;
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  if (params.page > pages) redirect(inventoryHref(params, { page: pages }));
  const locations = (locationsResult.data ?? []) as { id: string; name: string }[];
  const filtered = !!(params.q || params.type || params.status || params.location || params.hardware || params.garantie);
  // De kolom staat er alleen als hij ertoe doet; anders wordt de tabel te breed.
  const showWarranty = !!params.garantie || params.sort === "warranty_until";

  const sortLink = (key: SortKey) => {
    const active = params.sort === key;
    const dir = active && params.dir === "asc" ? "desc" : "asc";
    return <Link href={inventoryHref(params, { sort: key, dir, page: 1 })} className="inline-flex items-center gap-1 hover:text-ink">
      {t(SORTS[key])}{active && <Icon name="chevronDown" className={`icon h-3 w-3 ${params.dir === "asc" ? "rotate-180" : ""}`} />}
    </Link>;
  };
  const ariaSort = (key: SortKey) => params.sort === key ? (params.dir === "asc" ? "ascending" : "descending") : undefined;

  return <>
    <div className="page-sub">
      <div><h2>{t("Inventaris")}</h2><p className="text-sm">{t("Alle apparaten en systemen van de organisatie. Een apparaat staat hier één keer; hardware, software en verbindingen horen erbij.")}</p></div>
      <div className="flex flex-wrap gap-2"><Link className="btn" href="/topology">{t("Topologie")}</Link><a className="btn" href={inventoryHref({ ...params, page: 1 }).replace(INVENTORY, "/api/export/inventaris")} download>{t("Exporteren (CSV)")}</a>{editor && <Link className="btn" href={`${INVENTORY}/import`}>{t("Importeren (CSV)")}</Link>}{editor && <Link className="btn" href="/infrastructure/discovery#handmatig">{t("Hardware registreren")}</Link>}</div>
    </div>
    {environment === "production" && !total && <EmptyProduction role={role} />}
    {editor && <details className="panel mb-3">
      <summary className="panel-head cursor-pointer"><span className="inline-flex items-center gap-2 font-semibold"><Icon name="plus" />{t("Apparaat of systeem toevoegen")}</span></summary>
      <form action={addComponent} className="flex flex-wrap gap-2 p-3"><input name="name" required placeholder={t("Naam, bv. SRV-APP-03")} className="input flex-1 basis-40" aria-label={t("Naam")} /><select name="type" className="input w-auto" aria-label={t("Type")}>{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select><input name="version" placeholder={t("Versie of OS")} className="input flex-1 basis-32" aria-label={t("Versie")} /><select name="criticality" className="input w-auto" aria-label={t("Belang")}>{Object.entries(CRIT).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select><input name="owner" placeholder={t("Eigenaar")} className="input flex-1 basis-32" aria-label={t("Eigenaar")} /><button className="btn-primary">{t("Toevoegen")}</button></form>
    </details>}

    <form className="filter-bar md:grid-cols-[minmax(12rem,1fr)_auto_auto_auto_auto_auto_auto_auto]" role="search" aria-label={t("Inventaris filteren")}>
      <input name="q" defaultValue={params.q} maxLength={100} placeholder={t("Zoek naam, IP, hostname, eigenaar, service…")} className="input" aria-label={t("Zoeken")} />
      <select name="type" defaultValue={params.type} className="input w-auto" aria-label={t("Type")}><option value="">{t("Alle typen")}</option>{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select>
      <select name="status" defaultValue={params.status} className="input w-auto" aria-label={t("Status")}><option value="">{t("Alle statussen")}</option>{Object.entries(HEALTH).map(([key, { label }]) => <option key={key} value={key}>{t(label)}</option>)}</select>
      <select name="location" defaultValue={params.location} className="input w-auto" aria-label={t("Locatie")}><option value="">{t("Alle locaties")}</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
      <select name="garantie" defaultValue={params.garantie} className="input w-auto" aria-label={t("Garantie")}><option value="">{t("Alle garanties")}</option>{Object.entries(WARRANTY_FILTERS).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select>
      <label className="flex items-center gap-2 whitespace-nowrap px-1 text-sm"><input type="checkbox" name="hardware" value="1" defaultChecked={params.hardware} />{t("Met hardwaregegevens")}</label>
      {params.sort !== "name" && <input type="hidden" name="sort" value={params.sort} />}{params.dir !== "asc" && <input type="hidden" name="dir" value={params.dir} />}
      <button className="btn justify-center">{t("Filter")}</button>
      {filtered && <Link href={inventoryHref({ ...params, q: "", type: "", status: "", location: "", hardware: false, garantie: "", page: 1 })} className="btn justify-center">{t("Wissen")}</Link>}
    </form>

    <p className="list-meta" role="status">{filtered ? t("{c} van {total} apparaten", { c: count, total }) : t("{n} apparaten", { n: total })}{pages > 1 ? t(" · pagina {p} van {n}", { p: params.page, n: pages }) : ""}</p>
    <div className="panel overflow-x-auto"><table className="data-table min-w-[900px]">
      <thead><tr>
        <th scope="col" aria-sort={ariaSort("name")}>{sortLink("name")}</th>
        <th scope="col" aria-sort={ariaSort("status")}>{sortLink("status")}</th>
        <th scope="col" aria-sort={ariaSort("ip_address")}>{sortLink("ip_address")}</th>
        <th scope="col">{t("Locatie")}</th>
        <th scope="col">{t("Hardware")}</th>
        {showWarranty && <th scope="col" aria-sort={ariaSort("warranty_until")}>{sortLink("warranty_until")}</th>}
        <th scope="col">{t("Belang")}</th>
        <th scope="col" aria-sort={ariaSort("owner_name")}>{sortLink("owner_name")}</th>
        {editor && <th scope="col"><span className="sr-only">{t("Acties")}</span></th>}
      </tr></thead>
      <tbody>
        {rows.map((row) => { const health = toHealth(row.health); const hardware = Array.isArray(row.hardware_inventory) ? row.hardware_inventory[0] : row.hardware_inventory; return <tr key={row.id} data-sev={health === "offline" ? "critical" : health === "unknown" ? "warning" : undefined}>
          <td><Link href={deviceHref(row.id)} className="font-medium" prefetch={false}>{row.name}</Link><span className="sub">{t.loose(TYPES[row.type] ?? row.type)}</span></td>
          <td><HealthStatus health={health} />{row.is_outdated && <span className="sub"><Status severity="warning" label={t("Verouderd")} /></span>}</td>
          <td><span className="mono">{row.ip_address ?? "—"}</span>{row.hostname && <span className="sub mono">{row.hostname}</span>}</td>
          <td>{row.locations?.name ?? row.location ?? <span className="text-mu">—</span>}</td>
          <td>{hardware?.source ? t.loose(HARDWARE_SOURCE[hardware.source] ?? hardware.source) : <span className="text-mu">—</span>}</td>
          {showWarranty && <td><WarrantyDate until={row.warranty_until} retired={health === "retired"} t={t} /></td>}
          <td className={row.criticality === "normal" ? "text-mu" : row.criticality === "critical" ? "font-semibold" : ""}>{t.loose(CRIT[row.criticality] ?? row.criticality)}</td>
          <td>{row.owner_name ?? <Status severity="warning" label={t("Ontbreekt")} />}</td>
          {editor && <td className="text-right"><DeleteComponentButton id={row.id} name={row.name} deleteAction={deleteComponent} compact /></td>}
        </tr>; })}
        {!rows.length && <tr><td className="text-mu" colSpan={(editor ? 8 : 7) + (showWarranty ? 1 : 0)}>{filtered ? t("Geen apparaten gevonden met deze filters.") : t("Er zijn nog geen apparaten geregistreerd.")}</td></tr>}
      </tbody>
    </table></div>
    {pages > 1 && <nav className="mt-3 flex items-center justify-between text-sm" aria-label={t("Paginering")}>
      <span className="text-mu">{t("{from}–{to} van {n}", { from: from + 1, to: Math.min(from + PAGE_SIZE, count), n: count })}</span>
      <div className="flex gap-2">
        {params.page > 1 && <Link className="btn" href={inventoryHref(params, { page: params.page - 1 })} rel="prev">{t("Vorige")}</Link>}
        {params.page < pages && <Link className="btn" href={inventoryHref(params, { page: params.page + 1 })} rel="next">{t("Volgende")}</Link>}
      </div>
    </nav>}
  </>;
}
