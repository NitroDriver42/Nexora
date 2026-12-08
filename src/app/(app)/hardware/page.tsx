import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext, getEnvironment } from "@/lib/org";
import { canEdit } from "@/lib/types";
import { HARDWARE_CATEGORIES } from "@/lib/hardware";
import { createManualHardware, saveDetectedHardware } from "./actions";
import HardwareCreateForm from "./HardwareCreateForm";
import HardwareScanner from "./HardwareScanner";

type SearchParams = { q?: string; category?: string; page?: string };
const PAGE_SIZE = 50;

function displayDate(value: string | null): string {
  if (!value) return "Nog niet geïnventariseerd";
  return new Date(value).toLocaleString("nl-NL");
}

export default async function HardwarePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = await searchParams;
  const { supabase, orgId, role } = await getContext();
  const environment = await getEnvironment();
  const query = (filters.q ?? "").trim().slice(0, 100);
  const categoryFilter = HARDWARE_CATEGORIES.some((category) => category.value === filters.category) ? filters.category : "";
  const parsedPage = Number.parseInt(filters.page ?? "1", 10);
  const currentPage = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, 10_000) : 1;
  const from = (currentPage - 1) * PAGE_SIZE;
  const pageUrl = (pageNumber: number) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (categoryFilter) params.set("category", categoryFilter);
    params.set("page", String(pageNumber));
    return `/infrastructure/hardware?${params.toString()}`;
  };
  let hardwareQuery = supabase
    .from("hardware_inventory")
    .select("id, component_id, category, source, last_scanned_at, updated_at, components!hardware_inventory_component_id_org_id_fkey!inner(id, name, hostname, vendor, model), hardware_agents!hardware_inventory_agent_id_org_id_fkey(enabled, last_seen_at)", { count: "exact" })
    .eq("org_id", orgId)
    // Alleen apparaten uit de gekozen omgeving (demo of productie); zie ADR 0001.
    .eq("components.is_demo", environment === "test")
    .order("updated_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  if (categoryFilter) hardwareQuery = hardwareQuery.eq("category", categoryFilter);
  if (query) {
    const escaped = query.replace(/([\\"])/g, "\\$1");
    const filters = ["name", "hostname", "vendor", "model"]
      .map((field) => `${field}.ilike."%${escaped}%"`)
      .join(",");
    hardwareQuery = hardwareQuery.or(filters, { referencedTable: "components" });
  }
  const { data: rows, error: hardwareError, count } = await hardwareQuery;
  if (hardwareError?.code === "PGRST205") {
    return (
      <section className="card mt-4" role="alert">
        <p className="eyebrow">Database-update vereist</p>
        <h1>Hardwarebeheer is nog niet beschikbaar</h1>
        <p className="mt-2 text-mu">
          De hardwaretabellen ontbreken in de gekoppelde Supabase-database. Voer vanuit de projectmap
          <code className="mx-1 rounded bg-bg px-1">supabase migration up --local</code>
          uit en laad deze pagina opnieuw. Voor een gekoppelde cloud-database gebruik je
          <code className="mx-1 rounded bg-bg px-1">supabase db push</code>.
        </p>
      </section>
    );
  }
  if (hardwareError) throw new Error(hardwareError.message);
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  if (currentPage > totalPages) redirect(pageUrl(totalPages));
  const page = currentPage;
  const editors = canEdit(role);

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Inventarisbeheer</p>
          <h2>Hardware Inventory</h2>
          <p className="lead mb-0">Beheer fysieke en virtuele apparaten in je organisatie.</p>
        </div>
        <span className="tag">{count ?? 0} apparaten</span>
      </div>

      {editors && (
        <div className="mt-4 grid items-start gap-4 xl:grid-cols-2">
          <HardwareScanner onSave={saveDetectedHardware} />
          <HardwareCreateForm action={createManualHardware} />
        </div>
      )}

      <form className="mt-4 grid gap-2 rounded-xl border border-ln bg-sf p-3 sm:grid-cols-[minmax(12rem,1fr)_auto_auto]">
        <input name="q" defaultValue={query} maxLength={100} className="input" placeholder="Zoek naam, hostname, fabrikant…" aria-label="Hardware zoeken" />
        <select name="category" defaultValue={categoryFilter} className="input w-auto" aria-label="Categorie filter">
          <option value="">Alle categorieën</option>
          {HARDWARE_CATEGORIES.map((category) => <option value={category.value} key={category.value}>{category.label}</option>)}
        </select>
        <button className="btn">Filter</button>
      </form>

      <section className="card mt-3 overflow-x-auto p-0">
        <table className="w-full min-w-[760px]">
          <thead><tr>
            <th className="th">Hardware</th><th className="th">Categorie</th><th className="th">Fabrikant / model</th>
            <th className="th">Bron</th><th className="th">Laatst bijgewerkt</th>
          </tr></thead>
          <tbody>
            {(rows ?? []).map((item) => {
              const component = item.components;
              if (!component) return null;
              const agent = item.hardware_agents;
              return <tr key={item.id}>
                <td className="td">
                  <Link href={`/infrastructure/hardware/${item.component_id}`} className="font-bold text-ac hover:underline">{component.name}</Link>
                  {component.hostname && component.hostname !== component.name && <span className="block text-xs text-mu">{component.hostname}</span>}
                </td>
                <td className="td">{HARDWARE_CATEGORIES.find((category) => category.value === item.category)?.label ?? item.category}</td>
                <td className="td">{[component.vendor, component.model].filter(Boolean).join(" · ") || "Niet geregistreerd"}</td>
                <td className="td">
                  {item.source === "agent" ? (agent?.enabled ? "Lokale agent" : "Agent uitgeschakeld") : "Handmatig"}
                </td>
                <td className="td">{displayDate(item.last_scanned_at ?? item.updated_at)}</td>
              </tr>;
            })}
            {!rows?.length && <tr><td className="td text-mu" colSpan={5}>Geen hardware gevonden.</td></tr>}
          </tbody>
        </table>
      </section>
      {totalPages > 1 && <nav className="mt-3 flex items-center justify-between text-sm" aria-label="Hardwarepagina's">
        <span className="text-mu">Pagina {page} van {totalPages}</span>
        <div className="flex gap-2">
          {page > 1 && <Link className="btn" href={pageUrl(page - 1)}>Vorige</Link>}
          {page < totalPages && <Link className="btn" href={pageUrl(page + 1)}>Volgende</Link>}
        </div>
      </nav>}
      {!editors && <p className="mt-3 text-sm text-mu">Je hebt alleen leesrechten. Een beheerder of engineer kan hardware registreren.</p>}
    </>
  );
}
