import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import MetricChart from "@/components/MetricChart";
import { seriesFor } from "@/lib/monitoring";
import { getContext, getEnvironment } from "@/lib/org";
import { CONNECTION_TYPES, CRIT, RISK_STATUS, STATUS, TYPES, WORKLOAD_TYPES, canEdit, tone, type Component, type Dep, type Finding, type MetricSample, type MonitoringEvent, type Risk, type TopologyConnection, type Workload } from "@/lib/types";
import { addDependencyForm, addTopologyConnection, addWorkload, deleteComponent, deleteWorkload, removeDependencyForm, removeTopologyConnectionForm, updateComponent, updateTopologyConnection } from "../../actions";
import DeleteComponentButton from "@/components/DeleteComponentButton";
import { sourceLabel } from "@/lib/types";

export default async function Detail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ env?: string }> }) {
  const { id } = await params;
  const { env } = await searchParams;
  const environment = await getEnvironment(env);
  const { supabase, orgId, role } = await getContext();
  const [componentResult, allResult, depsResult, impactResult, risksResult, findingsResult, connectionsResult, workloadsResult, metricsResult, eventsResult] = await Promise.all([
    supabase.from("components").select("*").eq("id", id).eq("org_id", orgId).maybeSingle(),
    supabase.from("components").select("id,name,type").eq("org_id", orgId).eq("is_demo", environment === "test").order("name"),
    supabase.from("dependencies").select("id,component_id,depends_on_id").eq("org_id", orgId),
    supabase.rpc("impact_of", { p_component: id }),
    supabase.from("risks").select("*").eq("component_id", id),
    supabase.from("risk_findings").select("*").eq("component_id", id),
    supabase.from("topology_connections").select("*").eq("org_id", orgId).or(`source_component_id.eq.${id},target_component_id.eq.${id}`),
    supabase.from("component_workloads").select("*").eq("component_id", id).order("kind").order("name"),
    supabase.from("metric_samples").select("*").eq("component_id", id).order("recorded_at", { ascending: false }).limit(160),
    supabase.from("infrastructure_events").select("*").eq("component_id", id).order("created_at", { ascending: false }).limit(8),
  ]);
  const comp = componentResult.data as Component | null;
  if (!comp) notFound();
  if ((environment === "test") !== comp.is_demo) redirect(`/components/${id}?env=${comp.is_demo ? "test" : "production"}`);
  const all = (allResult.data ?? []) as { id: string; name: string; type: string }[];
  const names = Object.fromEntries(all.map((item) => [item.id, item.name]));
  const links = (depsResult.data ?? []) as Dep[];
  const dependsOn = links.filter((item) => item.component_id === id);
  const usedBy = links.filter((item) => item.depends_on_id === id);
  const impacted = ((impactResult.data ?? []) as { component_id: string }[]).map((item) => item.component_id);
  const free = all.filter((item) => item.id !== id && !dependsOn.some((dep) => dep.depends_on_id === item.id));
  const connections = (connectionsResult.data ?? []) as TopologyConnection[];
  const workloads = (workloadsResult.data ?? []) as Workload[];
  const metrics = (metricsResult.data ?? []) as MetricSample[];
  const events = (eventsResult.data ?? []) as MonitoringEvent[];
  const edit = canEdit(role);
  const charts = seriesFor(metrics, [{ key: "cpu_percent", label: "CPU", color: "#0f6b6b" }, { key: "memory_percent", label: "RAM", color: "#b45309" }, { key: "storage_used_percent", label: "Opslag", color: "#b42318" }]);
  return <>
    <p className="mb-2 text-sm"><Link href="/infrastructure/environment" className="text-ac hover:underline">← IT Environment</Link></p>
    <div className="page-heading"><div><p className="eyebrow">Apparaatdetails</p><h1>{comp.name}</h1><p className="lead mb-0">{TYPES[comp.type]} · {comp.hostname ?? comp.os_or_version ?? "versie onbekend"} · {STATUS[comp.status] ?? comp.status}</p></div><span className={`tag ${tone(comp.criticality)}`}>{CRIT[comp.criticality]}</span></div>
    <div className="mt-4 grid gap-3 xl:grid-cols-2">
      <section className="card"><p className="section-kicker">Inventaris</p><h2>Algemene gegevens</h2>
        <form action={updateComponent} className="form-grid text-sm"><input type="hidden" name="id" value={id} />
          <label>Hostname<input name="hostname" defaultValue={comp.hostname ?? ""} disabled={!edit} className="input mt-1" /></label>
          <label>IP-adres<input name="ip" defaultValue={comp.ip_address ?? ""} disabled={!edit} className="input mt-1" /></label>
          <label>MAC-adres<input name="mac" defaultValue={comp.mac_address ?? ""} disabled={!edit} className="input mt-1" /></label>
          <label>Locatie<input name="location" defaultValue={comp.location ?? ""} disabled={!edit} className="input mt-1" /></label>
          <label>Leverancier<input name="vendor" defaultValue={comp.vendor ?? ""} disabled={!edit} className="input mt-1" /></label>
          <label>Model<input name="model" defaultValue={comp.model ?? ""} disabled={!edit} className="input mt-1" /></label>
          <label>Eigenaar<input name="owner" defaultValue={comp.owner_name ?? ""} disabled={!edit} className="input mt-1" /></label>
          <label>Versie / OS<input name="version" defaultValue={comp.os_or_version ?? ""} disabled={!edit} className="input mt-1" /></label>
          <label>Kritiek<select name="criticality" defaultValue={comp.criticality} disabled={!edit} className="input mt-1">{Object.entries(CRIT).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
          <label>Status<select name="status" defaultValue={comp.status} disabled={!edit} className="input mt-1">{Object.entries(STATUS).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
          <label>Certificaat verloopt op<input type="date" name="cert" defaultValue={comp.cert_expires_on ?? ""} disabled={!edit} className="input mt-1" /></label>
          <label className="flex items-center gap-2 self-end pb-2"><input type="checkbox" name="outdated" defaultChecked={comp.is_outdated} disabled={!edit} /> Verouderde software</label>
          <label className="md:col-span-2">Omschrijving<textarea name="description" defaultValue={comp.description ?? ""} disabled={!edit} className="input mt-1 min-h-20" /></label>
          {edit && <button className="btn-primary self-start">Gegevens opslaan</button>}
        </form>
        {edit && <div className="mt-3"><DeleteComponentButton id={id} name={comp.name} deleteAction={deleteComponent} /></div>}
      </section>
      <section className="card"><p className="section-kicker">Relaties</p><h2>Software-afhankelijkheden</h2>
        <p className="mb-1 text-xs text-mu">Hangt af van</p><ul className="mb-3 text-sm">{dependsOn.map((dep) => <li key={dep.id} className="flex items-center justify-between py-1"><Link href={`/infrastructure/environment/${dep.depends_on_id}`} className="text-ac hover:underline">{names[dep.depends_on_id]}</Link>{edit && <form action={removeDependencyForm}><input type="hidden" name="dep" value={dep.id} /><button className="btn">Ontkoppel</button></form>}</li>)}{!dependsOn.length && <li className="text-mu">Niet geregistreerd.</li>}</ul>
        {edit && free.length > 0 && <form action={addDependencyForm} className="mb-3 flex gap-2"><input type="hidden" name="id" value={id} /><select name="target" className="input" aria-label="Hangt af van">{free.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button className="btn">Koppel</button></form>}
        <p className="mb-1 text-xs text-mu">Wordt gebruikt door</p><p className="mb-3 text-sm">{usedBy.length ? usedBy.map((dep) => <Link key={dep.id} href={`/infrastructure/environment/${dep.component_id}`} className="mr-2 text-ac hover:underline">{names[dep.component_id]}</Link>) : "Niet geregistreerd."}</p>
        <p className="mb-1 text-xs text-mu">Impact bij uitval</p><p className="text-sm">{impacted.length ? impacted.map((item) => <Link key={item} href={`/infrastructure/environment/${item}`} className="mr-2 text-ac hover:underline">{names[item]}</Link>) : "Geen afhankelijke componenten."}</p>
      </section>
      <section className="card xl:col-span-2"><div className="flex items-center justify-between"><div><p className="section-kicker">Netwerk</p><h2>Fysieke en logische verbindingen</h2></div><Link href="/infrastructure/topology" className="text-sm text-ac hover:underline">Open kaart</Link></div>
        {edit && <form action={addTopologyConnection} className="connection-edit mt-3"><input type="hidden" name="source" value={id} /><select name="target" className="input" aria-label="Verbonden apparaat">{all.filter((item) => item.id !== id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><select name="kind" className="input"><option value="physical">Fysiek</option><option value="logical">Logisch</option></select><select name="connection_type" className="input">{Object.entries(CONNECTION_TYPES).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select><input name="label" className="input" placeholder="Naam verbinding" /><input name="source_interface" className="input" placeholder="Eigen poort" /><input name="target_interface" className="input" placeholder="Poort doel" /><input name="vlan" className="input" placeholder="VLAN" /><input name="subnet" className="input" placeholder="Subnet" /><button className="btn">Verbinding toevoegen</button></form>}
        <div className="space-y-2">{connections.map((connection) => { const other = connection.source_component_id === id ? connection.target_component_id : connection.source_component_id; return <div key={connection.id} className="connection-detail"><div><span className="tag mr-2">{connection.kind === "physical" ? "Fysiek" : "Logisch"}</span><Link href={`/infrastructure/environment/${other}`} className="font-bold text-ac hover:underline">{names[other]}</Link><p className="mt-1 text-xs text-mu">{CONNECTION_TYPES[connection.connection_type] ?? connection.connection_type}{connection.source_interface || connection.target_interface ? ` · ${connection.source_interface ?? "?"} ↔ ${connection.target_interface ?? "?"}` : ""}{connection.vlan ? ` · VLAN ${connection.vlan}` : ""}{connection.subnet ? ` · ${connection.subnet}` : ""}</p></div>
          {edit && <form action={updateTopologyConnection} className="connection-edit"><input type="hidden" name="id" value={connection.id} /><input type="hidden" name="kind" value={connection.kind} /><select name="connection_type" defaultValue={connection.connection_type} className="input">{Object.entries(CONNECTION_TYPES).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select><input name="label" defaultValue={connection.label ?? ""} className="input" placeholder="Label" /><input name="source_interface" defaultValue={connection.source_interface ?? ""} className="input" placeholder="Bronpoort" /><input name="target_interface" defaultValue={connection.target_interface ?? ""} className="input" placeholder="Doelpoort" /><input name="vlan" defaultValue={connection.vlan ?? ""} className="input" placeholder="VLAN" /><input name="subnet" defaultValue={connection.subnet ?? ""} className="input" placeholder="Subnet" /><button className="btn">Opslaan</button></form>}
          {edit && <form action={removeTopologyConnectionForm}><input type="hidden" name="id" value={connection.id} /><button className="btn text-da">Verwijder</button></form>}</div>; })}</div>
        {!connections.length && <p className="text-sm text-mu">Geen fysieke of logische verbindingen geregistreerd. Voeg ze toe via de topologie.</p>}
      </section>
      <section className="card"><p className="section-kicker">Software</p><h2>Applicaties, services &amp; workloads</h2>            <div className="space-y-2">{workloads.map((workload) => <div key={workload.id} className="workload-row"><div><b>{workload.name}</b><span>{WORKLOAD_TYPES[workload.kind] ?? workload.kind}{workload.version ? ` · ${workload.version}` : ""}{workload.description ? ` · ${workload.description}` : ""}</span></div><div className="flex items-center gap-2"><span className="tag">{workload.status}</span><span className="source-label">{sourceLabel(workload.source)}</span>{edit && <form action={deleteWorkload}><input type="hidden" name="id" value={workload.id} /><input type="hidden" name="component" value={id} /><button className="text-xs text-da">Verwijder</button></form>}</div></div>)}</div>
        {!workloads.length && <p className="text-sm text-mu">Geen software of workload geregistreerd.</p>}
        {edit && <form action={addWorkload} className="mt-3 grid gap-2 sm:grid-cols-2"><input type="hidden" name="component" value={id} /><select name="kind" className="input">{Object.entries(WORKLOAD_TYPES).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select><input name="name" required className="input" placeholder="Naam" /><input name="version" className="input" placeholder="Versie" /><select name="status" className="input"><option value="running">Actief</option><option value="stopped">Gestopt</option><option value="degraded">Gedegradeerd</option><option value="registered">Geregistreerd</option><option value="unknown">Onbekend</option></select><input name="description" className="input sm:col-span-2" placeholder="Omschrijving" /><button className="btn self-start">Workload registreren</button></form>}
      </section>
      <MetricChart title="Historische capaciteit" unit="%" series={charts} componentNames={names} />
      <section className="card xl:col-span-2"><p className="section-kicker">Signalen</p><h2>Risico&apos;s en recente activiteiten</h2>{((findingsResult.data ?? []) as Finding[]).map((finding) => <p key={finding.rule_key} className="my-2 text-sm"><span className="tag tag-wa mr-2">regel</span>{finding.title}: {finding.recommendation}</p>)}{((risksResult.data ?? []) as Risk[]).map((risk) => <p key={risk.id} className="my-2 text-sm"><span className="tag mr-2">{RISK_STATUS[risk.status]}</span>{risk.title}</p>)}{events.map((event) => <p key={event.id} className="my-2 text-sm"><span className={`status-dot mr-2 inline-block ${event.severity === "critical" ? "is-critical" : event.severity === "warning" ? "is-warning" : ""}`} />{event.message} <span className="text-mu">· {new Date(event.created_at).toLocaleString("nl-NL")}</span></p>)}{!(findingsResult.data?.length || risksResult.data?.length || events.length) && <p className="text-sm text-mu">Geen risico&apos;s of gebeurtenissen geregistreerd.</p>}</section>
    </div>
  </>;
}
