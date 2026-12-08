import Link from "next/link";
import { getContext, getEnvironment } from "@/lib/org";
import { CRIT, STATUS, TYPES, canEdit, tone, type Component, type Workload } from "@/lib/types";
import { addComponent, deleteComponent } from "../actions";
import DeleteComponentButton from "@/components/DeleteComponentButton";

type Filters = { q?: string; type?: string; status?: string; location?: string };

export default async function Components({ searchParams }: { searchParams: Promise<Filters & { env?: string }> }) {
  const filters = await searchParams;
  const environment = await getEnvironment(filters.env);
  const { supabase, orgId, role } = await getContext();
  const [componentsResult, workloadsResult] = await Promise.all([
    supabase.from("components").select("*").eq("org_id", orgId).eq("is_demo", environment === "test").order("name"),
    supabase.from("component_workloads").select("*").eq("org_id", orgId),
  ]);
  const query = (filters.q ?? "").trim().toLowerCase();
  const all = (componentsResult.data ?? []) as Component[];
  const visibleIds = new Set(all.map((component) => component.id));
  const matchingWorkloads = new Set(((workloadsResult.data ?? []) as Workload[])
    .filter((workload) => visibleIds.has(workload.component_id))
    .filter((workload) => `${workload.name} ${workload.kind} ${workload.description ?? ""}`.toLowerCase().includes(query))
    .map((workload) => workload.component_id));
  const comps = all.filter((component) => (!query || matchingWorkloads.has(component.id) || `${component.name} ${component.hostname ?? ""} ${component.ip_address ?? ""} ${component.location ?? ""}`.toLowerCase().includes(query)) &&
    (!filters.type || component.type === filters.type) && (!filters.status || component.status === filters.status) && (!filters.location || component.location === filters.location));
  const locations = [...new Set(all.map((component) => component.location).filter((value): value is string => !!value))].sort();
  const componentRows = comps.map((component) => {
    const statusClass = component.status === "offline" ? "is-critical" : component.status === "maintenance" ? "is-warning" : "";
    return (
      <tr key={component.id}>
        <td className="td">
          <Link href={"/infrastructure/environment/" + component.id} className="font-bold text-ac hover:underline">{component.name}</Link>
          {component.is_demo && <span className="tag ml-2">demo</span>}
        </td>
        <td className="td">{TYPES[component.type] ?? component.type}</td>
        <td className="td"><span className={"status-dot mr-2 inline-block " + statusClass} />{STATUS[component.status] ?? component.status}</td>
        <td className="td">{component.ip_address ?? "—"}<span className="block text-xs text-mu">{component.hostname ?? ""}</span></td>
        <td className="td">{component.location ?? "—"}</td>
        <td className="td"><span className={"tag " + tone(component.criticality)}>{CRIT[component.criticality]}</span></td>
        <td className="td">{component.owner_name ?? <span className="tag tag-da">Ontbreekt</span>}</td>
        {canEdit(role) && <td className="td"><DeleteComponentButton id={component.id} name={component.name} deleteAction={deleteComponent} compact /></td>}
      </tr>
    );
  });
  return <>
    <div className="page-heading"><div><p className="eyebrow">Infrastructure inventory</p><h2>IT Environment</h2><p className="lead mb-0">Zoek door apparaten, IP-adressen, hostnames, locaties en geregistreerde workloads.</p></div><Link className="btn" href="/infrastructure/topology">Topologie</Link></div>
    {canEdit(role) && <form action={addComponent} className="card mt-4 flex flex-wrap gap-2"><input name="name" required placeholder="Naam, bv. SRV-APP-03" className="input flex-1 basis-40" aria-label="Naam" /><select name="type" className="input w-auto" aria-label="Type">{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><input name="version" placeholder="Versie of OS" className="input flex-1 basis-32" aria-label="Versie" /><select name="criticality" className="input w-auto" aria-label="Kritiek">{Object.entries(CRIT).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><input name="owner" placeholder="Eigenaar" className="input flex-1 basis-32" aria-label="Eigenaar" /><button className="btn-primary">Toevoegen</button></form>}
    <form className="mt-3 grid gap-2 rounded-md border border-ln bg-sf p-3 md:grid-cols-[minmax(12rem,1fr)_auto_auto_auto_auto_auto]"><input name="q" defaultValue={filters.q} placeholder="Zoek apparaat, IP, hostname, service…" className="input" aria-label="Zoeken" /><select name="type" defaultValue={filters.type} className="input w-auto" aria-label="Type"><option value="">Alle typen</option>{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><select name="status" defaultValue={filters.status} className="input w-auto" aria-label="Status"><option value="">Alle statussen</option>{Object.entries(STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><select name="location" defaultValue={filters.location} className="input w-auto" aria-label="Locatie"><option value="">Alle locaties</option>{locations.map((location) => <option key={location} value={location}>{location}</option>)}</select><button className="btn">Filter</button><Link href="/infrastructure/environment" className="btn justify-center">Reset</Link></form>
    <div className="card mt-3 overflow-x-auto p-0"><table className="w-full min-w-[820px]"><thead><tr><th className="th">Naam</th><th className="th">Type</th><th className="th">Status</th><th className="th">IP / hostname</th><th className="th">Locatie</th><th className="th">Kritiek</th><th className="th">Eigenaar</th>{canEdit(role) && <th className="th">Actie</th>}</tr></thead><tbody>
      {componentRows}
      {!comps.length && <tr><td className="td text-mu" colSpan={canEdit(role) ? 8 : 7}>Geen apparaten of workloads gevonden.</td></tr>}
    </tbody></table></div>
  </>;
}
