import Link from "next/link";
import EmptyProduction from "@/components/EmptyProduction";
import { getContext } from "@/lib/org";
import { CRIT, STATUS, TYPES, canEdit, type Component, type Workload } from "@/lib/types";
import Status, { ComponentStatus } from "@/components/Status";
import { addComponent, deleteComponent } from "../actions";
import DeleteComponentButton from "@/components/DeleteComponentButton";

type Filters = { q?: string; type?: string; status?: string; location?: string };

export default async function Components({ searchParams }: { searchParams: Promise<Filters> }) {
  const filters = await searchParams;
  const { supabase, orgId, role, environment } = await getContext();
  const [componentsResult, workloadsResult] = await Promise.all([
    supabase.from("components").select("*").eq("org_id", orgId).order("name"),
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
  const componentRows = comps.map((component) => (
    <tr key={component.id}>
      <td><Link href={"/infrastructure/environment/" + component.id} className="font-medium">{component.name}</Link><span className="sub">{TYPES[component.type] ?? component.type}</span></td>
      <td><ComponentStatus status={component.status} />{component.is_outdated && <span className="sub"><Status severity="warning" label="Verouderd" /></span>}</td>
      <td><span className="mono">{component.ip_address ?? "—"}</span>{component.hostname && <span className="sub mono">{component.hostname}</span>}</td>
      <td>{component.location ?? "—"}</td>
      <td className={component.criticality === "normal" ? "text-mu" : component.criticality === "critical" ? "font-semibold" : ""}>{CRIT[component.criticality]}</td>
      <td>{component.owner_name ?? <Status severity="warning" label="Ontbreekt" />}</td>
      {canEdit(role) && <td><DeleteComponentButton id={component.id} name={component.name} deleteAction={deleteComponent} compact /></td>}
    </tr>
  ));
  return <>
    <div className="page-heading"><div><h2>Apparaten</h2><p className="lead mb-0">Zoek door apparaten, IP-adressen, hostnames, locaties en geregistreerde workloads.</p></div><Link className="btn" href="/infrastructure/topology">Topologie</Link></div>
    {environment === "production" && !all.length && <EmptyProduction role={role} />}
    {canEdit(role) && <form action={addComponent} className="card mt-4 flex flex-wrap gap-2"><input name="name" required placeholder="Naam, bv. SRV-APP-03" className="input flex-1 basis-40" aria-label="Naam" /><select name="type" className="input w-auto" aria-label="Type">{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><input name="version" placeholder="Versie of OS" className="input flex-1 basis-32" aria-label="Versie" /><select name="criticality" className="input w-auto" aria-label="Kritiek">{Object.entries(CRIT).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><input name="owner" placeholder="Eigenaar" className="input flex-1 basis-32" aria-label="Eigenaar" /><button className="btn-primary">Toevoegen</button></form>}
    <form className="panel mt-3 grid gap-2 p-3 md:grid-cols-[minmax(12rem,1fr)_auto_auto_auto_auto_auto]"><input name="q" defaultValue={filters.q} placeholder="Zoek apparaat, IP, hostname, service…" className="input" aria-label="Zoeken" /><select name="type" defaultValue={filters.type} className="input w-auto" aria-label="Type"><option value="">Alle typen</option>{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><select name="status" defaultValue={filters.status} className="input w-auto" aria-label="Status"><option value="">Alle statussen</option>{Object.entries(STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><select name="location" defaultValue={filters.location} className="input w-auto" aria-label="Locatie"><option value="">Alle locaties</option>{locations.map((location) => <option key={location} value={location}>{location}</option>)}</select><button className="btn">Filter</button><Link href="/infrastructure/environment" className="btn justify-center">Reset</Link></form>
    <p className="mt-3 text-sm text-mu" role="status">{comps.length === all.length ? `${all.length} apparaten` : `${comps.length} van ${all.length} apparaten`}</p>
    <div className="panel mt-2 overflow-x-auto"><table className="data-table min-w-[820px]"><thead><tr><th scope="col">Apparaat</th><th scope="col">Status</th><th scope="col">IP-adres</th><th scope="col">Locatie</th><th scope="col">Belang</th><th scope="col">Eigenaar</th>{canEdit(role) && <th scope="col"><span className="sr-only">Acties</span></th>}</tr></thead><tbody>
      {componentRows}
      {!comps.length && <tr><td className="text-mu" colSpan={canEdit(role) ? 7 : 6}>Geen apparaten of workloads gevonden.</td></tr>}
    </tbody></table></div>
  </>;
}
