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
    supabase.from("components").select("id,name").eq("org_id", orgId).eq("is_demo", false).order("name").limit(1000),
  ]);
  if (devicesResult.error) throw new Error(devicesResult.error.message);
  if (filterDevicesResult.error) throw new Error(filterDevicesResult.error.message);
  const names = new Map(((devicesResult.data ?? []) as Device[]).map((device) => [device.id, device.name]));
  const devices = (filterDevicesResult.data ?? []) as Device[];

  return (
    <div className="space-y-4">
      <div className="page-heading"><div><p className="eyebrow">Software inventory</p><h2>Software-inventaris</h2><p className="text-sm text-mu">Software die daadwerkelijk via de agent is geïnventariseerd; handmatige workloads blijven bij IT Environment.</p></div><span className="tag">{count} installaties</span></div>
      <form className="grid gap-2 rounded-xl border border-ln bg-sf p-3 sm:grid-cols-2 xl:grid-cols-6">
        <input name="q" defaultValue={q} maxLength={100} className="input xl:col-span-2" placeholder="Zoek naam, fabrikant, versie…" aria-label="Zoek software" />
        <input name="publisher" defaultValue={publisher} maxLength={100} className="input" placeholder="Fabrikant" aria-label="Filter fabrikant" />
        <input name="category" defaultValue={category} maxLength={100} className="input" placeholder="Categorie" aria-label="Filter categorie" />
        <input name="version" defaultValue={version} maxLength={100} className="input" placeholder="Versie" aria-label="Filter versie" />
        <select name="component" defaultValue={component} className="input" aria-label="Filter apparaat">
          <option value="">Alle apparaten</option>{devices.map((device) => <option value={device.id} key={device.id}>{device.name}</option>)}
        </select>
        <button className="btn-primary sm:col-span-2 xl:col-span-6">Filter</button>
      </form>
      <section className="card overflow-x-auto p-0">
        <table className="w-full min-w-[820px]"><thead><tr>
          <th className="th">Software</th><th className="th">Fabrikant</th><th className="th">Versie</th><th className="th">Categorie</th><th className="th">Apparaat</th><th className="th">Laatst gedetecteerd</th>
        </tr></thead><tbody>
          {programs.map((program) => <tr key={program.id}>
            <td className="td"><Link href={`/infrastructure/software/${program.id}`} className="font-bold text-ac hover:underline">{program.name}</Link></td>
            <td className="td">{program.publisher ?? "—"}</td><td className="td">{program.version ?? "—"}</td><td className="td">{program.category ?? "Niet geclassificeerd"}</td>
            <td className="td"><Link href={`/infrastructure/hardware/${program.component_id}`} className="text-ac hover:underline">{names.get(program.component_id) ?? "Onbekend apparaat"}</Link></td>
            <td className="td">{new Date(program.inventoried_at).toLocaleString("nl-NL")}</td>
          </tr>)}
          {!programs.length && <tr><td className="td text-mu" colSpan={6}>Geen software gevonden voor deze filters.</td></tr>}
        </tbody></table>
      </section>
      {totalPages > 1 && <nav className="flex items-center justify-between text-sm" aria-label="Softwarepagina's">
        <span className="text-mu">Pagina {currentPage} van {totalPages}</span>
        <div className="flex gap-2">{currentPage > 1 && <Link className="btn" href={makeUrl(currentPage - 1)}>Vorige</Link>}{currentPage < totalPages && <Link className="btn" href={makeUrl(currentPage + 1)}>Volgende</Link>}</div>
      </nav>}
    </div>
  );
}
