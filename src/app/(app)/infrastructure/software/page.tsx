import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/org";
import { getT } from "@/lib/i18n/server";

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
  const [{ supabase, orgId }, t] = await Promise.all([getContext(), getT()]);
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
      <div className="page-sub"><div><h2>{t("Software-inventaris")}</h2><p>{t("Software die daadwerkelijk via de agent is geïnventariseerd; handmatige workloads staan bij Apparaten.")}</p></div><span className="text-sm text-mu"><span className="mono text-ink">{count}</span> {t("installaties")}</span></div>
      <form className="filter-bar sm:grid-cols-2 xl:grid-cols-[minmax(12rem,2fr)_repeat(4,minmax(0,1fr))_auto]" role="search" aria-label={t("Software filteren")}>
        <input name="q" defaultValue={q} maxLength={100} className="input" placeholder={t("Zoek naam, fabrikant, versie…")} aria-label={t("Zoek software")} />
        <input name="publisher" defaultValue={publisher} maxLength={100} className="input" placeholder={t("Fabrikant")} aria-label={t("Filter fabrikant")} />
        <input name="category" defaultValue={category} maxLength={100} className="input" placeholder={t("Categorie")} aria-label={t("Filter categorie")} />
        <input name="version" defaultValue={version} maxLength={100} className="input" placeholder={t("Versie")} aria-label={t("Filter versie")} />
        <select name="component" defaultValue={component} className="input" aria-label={t("Filter apparaat")}>
          <option value="">{t("Alle apparaten")}</option>{devices.map((device) => <option value={device.id} key={device.id}>{device.name}</option>)}
        </select>
        <button className="btn justify-center">{t("Filter")}</button>
      </form>
      <section className="panel overflow-x-auto">
        <table className="data-table min-w-[820px]"><thead><tr>
          <th scope="col">{t("Software")}</th><th scope="col">{t("Fabrikant")}</th><th scope="col">{t("Versie")}</th><th scope="col">{t("Categorie")}</th><th scope="col">{t("Apparaat")}</th><th scope="col" className="num">{t("Laatst gezien")}</th>
        </tr></thead><tbody>
          {programs.map((program) => <tr key={program.id}>
            <td><Link href={`/infrastructure/software/${program.id}`} className="font-medium">{program.name}</Link></td>
            <td>{program.publisher ?? <span className="text-mu">—</span>}</td><td className="mono">{program.version ?? "—"}</td><td>{program.category ?? <span className="text-mu">{t("Niet geclassificeerd")}</span>}</td>
            <td><Link href={`/infrastructure/environment/${program.component_id}`} className="mono">{names.get(program.component_id) ?? t("Onbekend apparaat")}</Link></td>
            <td className="num"><time className="mono text-mu" dateTime={program.inventoried_at}>{t.dateTime(program.inventoried_at, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" })}</time></td>
          </tr>)}
          {!programs.length && <tr><td className="text-mu" colSpan={6}>{t("Geen software gevonden voor deze filters.")}</td></tr>}
        </tbody></table>
      </section>
      {totalPages > 1 && <nav className="flex items-center justify-between text-sm" aria-label={t("Softwarepagina's")}>
        <span className="text-mu">{t("Pagina {p} van {n}", { p: currentPage, n: totalPages })}</span>
        <div className="flex gap-2">{currentPage > 1 && <Link className="btn" href={makeUrl(currentPage - 1)}>{t("Vorige")}</Link>}{currentPage < totalPages && <Link className="btn" href={makeUrl(currentPage + 1)}>{t("Volgende")}</Link>}</div>
      </nav>}
    </div>
  );
}
