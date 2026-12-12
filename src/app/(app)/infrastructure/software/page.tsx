import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/org";

type Filters = { q?: string; publisher?: string; category?: string; component?: string; version?: string; page?: string };
type Program = {
  id: string;
  component_id: string;
  name: string;
  publisher: string | null;
  version: string | null;
  install_date: string | null;
  category: string | null;
  inventoried_at: string;
};
type Device = { id: string; name: string };
const PAGE_SIZE = 50;

export default async function SoftwareInventory({ searchParams }: { searchParams: Promise<Filters> }) {
  const filters = await searchParams;
  const { supabase, orgId } = await getContext();
  const q = (filters.q ?? "").trim().slice(0, 100);
  const publisher = (filters.publisher ?? "").trim().slice(0, 100);
  const category = (filters.category ?? "").trim().slice(0, 100);
  const component = (filters.component ?? "").trim();
  const version = (filters.version ?? "").trim().slice(0, 100);
  const parsedPage = Number.parseInt(filters.page ?? "1", 10);
  const currentPage = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, 10_000) : 1;
  const makeUrl = (page: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ q, publisher, category, component, version })) if (value) params.set(key, value);
    params.set("page", String(page));
    return `/infrastructure/software?${params}`;
  };
  let query = supabase.from("software_inventory")
    .select("id, component_id, name, publisher, version, install_date, category, inventoried_at", { count: "exact" })
    .eq("org_id", orgId).order("name").range((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE - 1);
  if (q) query = query.or(["name", "publisher", "version"].map((field) => `${field}.ilike."%${q.replace(/([\\"])/g, "\\$1")}%"`).join(","));
  if (publisher) query = query.ilike("publisher", `%${publisher}%`);
  if (category) query = query.ilike("category", `%${category}%`);
  if (component) query = query.eq("component_id", component);
  if (version) query = query.ilike("version", `%${version}%`);
  const result = await query;
  if (result.error) throw new Error(result.error.message);
  const programs = (result.data ?? []) as Program[];
  const count = result.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  if (currentPage > totalPages) redirect(makeUrl(totalPages));
  const componentIds = [...new Set(programs.map((program) => program.component_id))];
  const [devicesResult, filterDevicesResult] = await Promise.all([
    componentIds.length ? supabase.from("components").select("id,name").eq("org_id", orgId).in("id", componentIds) : Promise.resolve({ data: [], error: null }),
    supabase.from("components").select("id,name").eq("org_id", orgId).order("name").limit(1000),
  ]);
  if (devicesResult.error) throw new Error(devicesResult.error.message);
  if (filterDevicesResult.error) throw new Error(filterDevicesResult.error.message);
  const names = new Map(((devicesResult.data ?? []) as Device[]).map((device) => [device.id, device.name]));
  const devices = (filterDevicesResult.data ?? []) as Device[];

  return (
    <div className="space-y-4">
      <div className="page-sub"><div><h2>Software-inventaris</h2><p>Software die daadwerkelijk via de agent is geïnventariseerd; handmatige workloads staan bij Apparaten.</p></div><span className="text-sm text-mu"><span className="mono text-ink">{count}</span> installaties</span></div>
      <form className="filter-bar sm:grid-cols-2 xl:grid-cols-[minmax(12rem,2fr)_repeat(4,minmax(0,1fr))_auto]" role="search" aria-label="Software filteren">
        <input name="q" defaultValue={q} maxLength={100} className="input" placeholder="Zoek naam, fabrikant, versie…" aria-label="Zoek software" />
        <input name="publisher" defaultValue={publisher} maxLength={100} className="input" placeholder="Fabrikant" aria-label="Filter fabrikant" />
        <input name="category" defaultValue={category} maxLength={100} className="input" placeholder="Categorie" aria-label="Filter categorie" />
        <input name="version" defaultValue={version} maxLength={100} className="input" placeholder="Versie" aria-label="Filter versie" />
        <select name="component" defaultValue={component} className="input" aria-label="Filter apparaat">
          <option value="">Alle apparaten</option>{devices.map((device) => <option value={device.id} key={device.id}>{device.name}</option>)}
        </select>
        <button className="btn justify-center">Filter</button>
      </form>
      <section className="panel overflow-x-auto">
        <table className="data-table min-w-[820px]"><thead><tr>
          <th scope="col">Software</th><th scope="col">Fabrikant</th><th scope="col">Versie</th><th scope="col">Categorie</th><th scope="col">Apparaat</th><th scope="col" className="num">Laatst gezien</th>
        </tr></thead><tbody>
          {programs.map((program) => <tr key={program.id}>
            <td><Link href={`/infrastructure/software/${program.id}`} className="font-medium">{program.name}</Link></td>
            <td>{program.publisher ?? <span className="text-mu">—</span>}</td><td className="mono">{program.version ?? "—"}</td><td>{program.category ?? <span className="text-mu">Niet geclassificeerd</span>}</td>
            <td><Link href={`/infrastructure/environment/${program.component_id}`} className="mono">{names.get(program.component_id) ?? "Onbekend apparaat"}</Link></td>
            <td className="num"><time className="mono text-mu" dateTime={program.inventoried_at}>{new Date(program.inventoried_at).toLocaleString("nl-NL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" })}</time></td>
          </tr>)}
          {!programs.length && <tr><td className="text-mu" colSpan={6}>Geen software gevonden voor deze filters.</td></tr>}
        </tbody></table>
      </section>
      {totalPages > 1 && <nav className="flex items-center justify-between text-sm" aria-label="Softwarepagina's">
        <span className="text-mu">Pagina {currentPage} van {totalPages}</span>
        <div className="flex gap-2">{currentPage > 1 && <Link className="btn" href={makeUrl(currentPage - 1)}>Vorige</Link>}{currentPage < totalPages && <Link className="btn" href={makeUrl(currentPage + 1)}>Volgende</Link>}</div>
      </nav>}
    </div>
  );
}
