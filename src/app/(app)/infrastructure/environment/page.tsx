import Link from "next/link";
import { redirect } from "next/navigation";
import EmptyProduction from "@/components/EmptyProduction";
import Icon from "@/components/Icon";
import Status, { HealthStatus } from "@/components/Status";
import DeleteComponentButton from "@/components/DeleteComponentButton";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { HEALTH, toHealth } from "@/lib/health";
import { CRIT, TYPES, canEdit } from "@/lib/types";
import { PAGE_SIZE, SORTS, ilikeTerm, inventoryHref, looksLikeIp, parseInventoryParams, type SortKey } from "@/lib/inventory";
import { deviceHref } from "@/lib/routes";
import { addComponent, deleteComponent } from "../../actions";

type Row = {
  id: string; name: string; type: string; health: string | null; ip_address: string | null; hostname: string | null; location: string | null;
  criticality: string; owner_name: string | null; is_outdated: boolean;
  locations: { name: string } | null; hardware_inventory: { source: string } | null;
};
const HARDWARE_SOURCE: Record<string, string> = { agent: "Agent", manual: "Handmatig", demo: "Demodata" };

/**
 * De ene inventaris (master prompt §7): alle apparaten en systemen, met hardwaregegevens waar die er zijn.
 * Filteren, sorteren en pagineren gebeurt in de database; alle keuzes staan in de URL.
 */
export default async function Inventory({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseInventoryParams(await searchParams);
  const { supabase, orgId, role, environment } = await getContext();
  const editor = canEdit(role);

  // Zoeken: naam/hostname/locatie in de database; IP-adressen (type inet) en workloads via een id-lijst.
  const extraIds: string[] = [];
  if (params.q) {
    const term = params.q.toLowerCase();
    const [workloads, ips] = await Promise.all([
      supabase.from("component_workloads").select("component_id").eq("org_id", orgId).ilike("name", `%${params.q.replace(/[%_\\]/g, "")}%`).limit(200),
      looksLikeIp(params.q) ? supabase.from("components").select("id,ip_address").eq("org_id", orgId).not("ip_address", "is", null) : Promise.resolve({ data: [], error: null }),
    ]);
    for (const result of [workloads, ips]) if (result.error) await logError("inventory.search_failed", result.error);
    extraIds.push(...(workloads.data ?? []).map((row) => row.component_id));
    extraIds.push(...((ips.data ?? []) as { id: string; ip_address: string | null }[]).filter((row) => String(row.ip_address).toLowerCase().startsWith(term)).map((row) => row.id));
  }

  const embed = `locations!components_location_id_org_id_fkey(name),hardware_inventory${params.hardware ? "!inner" : ""}(source)`;
  let query = supabase.from("device_overview")
    .select(`id,name,type,health,ip_address,hostname,location,criticality,owner_name,is_outdated,${embed}`, { count: "exact" })
    .eq("org_id", orgId);
  if (params.type) query = query.eq("type", params.type);
  if (params.status) query = query.eq("health", params.status);
  if (params.location) query = query.eq("location_id", params.location);
  if (params.q) {
    const term = ilikeTerm(params.q);
    const ors = [`name.ilike.${term}`, `hostname.ilike.${term}`, `location.ilike.${term}`, `owner_name.ilike.${term}`];
    const ids = [...new Set(extraIds)].slice(0, 300);
    if (ids.length) ors.push(`id.in.(${ids.join(",")})`);
    query = query.or(ors.join(","));
  }
  const from = (params.page - 1) * PAGE_SIZE;
  query = query.order(params.sort === "status" ? "health_rank" : params.sort, { ascending: params.dir === "asc", nullsFirst: false });
  if (params.sort !== "name") query = query.order("name");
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
  const filtered = !!(params.q || params.type || params.status || params.location || params.hardware);

  const sortLink = (key: SortKey) => {
    const active = params.sort === key;
    const dir = active && params.dir === "asc" ? "desc" : "asc";
    return <Link href={inventoryHref(params, { sort: key, dir, page: 1 })} className="inline-flex items-center gap-1 hover:text-ink">
      {SORTS[key]}{active && <Icon name="chevronDown" className={`icon h-3 w-3 ${params.dir === "asc" ? "rotate-180" : ""}`} />}
    </Link>;
  };
  const ariaSort = (key: SortKey) => params.sort === key ? (params.dir === "asc" ? "ascending" : "descending") : undefined;

  return <>
    <div className="page-sub">
      <div><h2>Inventaris</h2><p className="text-sm">Alle apparaten en systemen van de organisatie. Een apparaat staat hier één keer; hardware, software en verbindingen horen erbij.</p></div>
      <div className="flex gap-2"><Link className="btn" href="/topology">Topologie</Link>{editor && <Link className="btn" href="/infrastructure/discovery#handmatig">Hardware registreren</Link>}</div>
    </div>
    {environment === "production" && !total && <EmptyProduction role={role} />}
    {editor && <details className="panel mb-3">
      <summary className="panel-head cursor-pointer"><span className="inline-flex items-center gap-2 font-semibold"><Icon name="plus" />Apparaat of systeem toevoegen</span></summary>
      <form action={addComponent} className="flex flex-wrap gap-2 p-3"><input name="name" required placeholder="Naam, bv. SRV-APP-03" className="input flex-1 basis-40" aria-label="Naam" /><select name="type" className="input w-auto" aria-label="Type">{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><input name="version" placeholder="Versie of OS" className="input flex-1 basis-32" aria-label="Versie" /><select name="criticality" className="input w-auto" aria-label="Belang">{Object.entries(CRIT).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><input name="owner" placeholder="Eigenaar" className="input flex-1 basis-32" aria-label="Eigenaar" /><button className="btn-primary">Toevoegen</button></form>
    </details>}

    <form className="filter-bar md:grid-cols-[minmax(12rem,1fr)_auto_auto_auto_auto_auto_auto]" role="search" aria-label="Inventaris filteren">
      <input name="q" defaultValue={params.q} maxLength={100} placeholder="Zoek naam, IP, hostname, eigenaar, service…" className="input" aria-label="Zoeken" />
      <select name="type" defaultValue={params.type} className="input w-auto" aria-label="Type"><option value="">Alle typen</option>{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      <select name="status" defaultValue={params.status} className="input w-auto" aria-label="Status"><option value="">Alle statussen</option>{Object.entries(HEALTH).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}</select>
      <select name="location" defaultValue={params.location} className="input w-auto" aria-label="Locatie"><option value="">Alle locaties</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
      <label className="flex items-center gap-2 whitespace-nowrap px-1 text-sm"><input type="checkbox" name="hardware" value="1" defaultChecked={params.hardware} />Met hardwaregegevens</label>
      {params.sort !== "name" && <input type="hidden" name="sort" value={params.sort} />}{params.dir !== "asc" && <input type="hidden" name="dir" value={params.dir} />}
      <button className="btn justify-center">Filter</button>
      {filtered && <Link href={inventoryHref({ ...params, q: "", type: "", status: "", location: "", hardware: false, page: 1 })} className="btn justify-center">Wissen</Link>}
    </form>

    <p className="list-meta" role="status">{filtered ? `${count} van ${total} apparaten` : `${total} apparaten`}{pages > 1 ? ` · pagina ${params.page} van ${pages}` : ""}</p>
    <div className="panel overflow-x-auto"><table className="data-table min-w-[900px]">
      <thead><tr>
        <th scope="col" aria-sort={ariaSort("name")}>{sortLink("name")}</th>
        <th scope="col" aria-sort={ariaSort("status")}>{sortLink("status")}</th>
        <th scope="col" aria-sort={ariaSort("ip_address")}>{sortLink("ip_address")}</th>
        <th scope="col">Locatie</th>
        <th scope="col">Hardware</th>
        <th scope="col">Belang</th>
        <th scope="col" aria-sort={ariaSort("owner_name")}>{sortLink("owner_name")}</th>
        {editor && <th scope="col"><span className="sr-only">Acties</span></th>}
      </tr></thead>
      <tbody>
        {rows.map((row) => { const health = toHealth(row.health); return <tr key={row.id} data-sev={health === "offline" ? "critical" : health === "unknown" ? "warning" : undefined}>
          <td><Link href={deviceHref(row.id)} className="font-medium" prefetch={false}>{row.name}</Link><span className="sub">{TYPES[row.type] ?? row.type}</span></td>
          <td><HealthStatus health={health} />{row.is_outdated && <span className="sub"><Status severity="warning" label="Verouderd" /></span>}</td>
          <td><span className="mono">{row.ip_address ?? "—"}</span>{row.hostname && <span className="sub mono">{row.hostname}</span>}</td>
          <td>{row.locations?.name ?? row.location ?? <span className="text-mu">—</span>}</td>
          <td>{row.hardware_inventory ? HARDWARE_SOURCE[row.hardware_inventory.source] ?? row.hardware_inventory.source : <span className="text-mu">—</span>}</td>
          <td className={row.criticality === "normal" ? "text-mu" : row.criticality === "critical" ? "font-semibold" : ""}>{CRIT[row.criticality] ?? row.criticality}</td>
          <td>{row.owner_name ?? <Status severity="warning" label="Ontbreekt" />}</td>
          {editor && <td className="text-right"><DeleteComponentButton id={row.id} name={row.name} deleteAction={deleteComponent} compact /></td>}
        </tr>; })}
        {!rows.length && <tr><td className="text-mu" colSpan={editor ? 8 : 7}>{filtered ? "Geen apparaten gevonden met deze filters." : "Er zijn nog geen apparaten geregistreerd."}</td></tr>}
      </tbody>
    </table></div>
    {pages > 1 && <nav className="mt-3 flex items-center justify-between text-sm" aria-label="Paginering">
      <span className="text-mu">{from + 1}–{Math.min(from + PAGE_SIZE, count)} van {count}</span>
      <div className="flex gap-2">
        {params.page > 1 && <Link className="btn" href={inventoryHref(params, { page: params.page - 1 })} rel="prev">Vorige</Link>}
        {params.page < pages && <Link className="btn" href={inventoryHref(params, { page: params.page + 1 })} rel="next">Volgende</Link>}
      </div>
    </nav>}
  </>;
}
