import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Status, { ConnectionStatus, eventSeverity, prioritySeverity } from "@/components/Status";
import Icon from "@/components/Icon";
import MetricChart from "@/components/MetricChart";
import { seriesFromRollup } from "@/lib/monitoring";
import { loadRollup } from "@/lib/metrics-server";
import { statusField } from "@/lib/health";
import { getContext } from "@/lib/org";
import { CONNECTION_TYPES, CRIT, RISK_STATUS, TYPES, WORKLOAD_TYPES, canEdit, type Component, type Dep, type Finding, type MonitoringEvent, type Risk, type TopologyConnection, type Workload } from "@/lib/types";
import { addDependencyForm, addTopologyConnection, addWorkload, deleteComponent, deleteWorkload, removeDependencyForm, removeTopologyConnectionForm, updateComponent, updateTopologyConnection } from "@/app/(app)/actions";
import NetworkMonitoring from "./NetworkMonitoring";
import DeleteComponentButton from "@/components/DeleteComponentButton";
import { sourceLabel } from "@/lib/types";

export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, orgId, role, environment } = await getContext();
  const [componentResult, allResult, depsResult, impactResult, risksResult, findingsResult, connectionsResult, workloadsResult, metricsResult, eventsResult] = await Promise.all([
    supabase.from("components").select("*").eq("id", id).eq("org_id", orgId).maybeSingle(),
    supabase.from("components").select("id,name,type").eq("org_id", orgId).order("name"),
    supabase.from("dependencies").select("id,component_id,depends_on_id").eq("org_id", orgId),
    supabase.rpc("impact_of", { p_component: id }),
    supabase.from("risks").select("*").eq("org_id", orgId).eq("component_id", id),
    supabase.from("risk_findings").select("*").eq("org_id", orgId).eq("component_id", id),
    supabase.from("topology_connections").select("*").eq("org_id", orgId).or(`source_component_id.eq.${id},target_component_id.eq.${id}`),
    supabase.from("component_workloads").select("*").eq("org_id", orgId).eq("component_id", id).order("kind").order("name"),
    loadRollup(supabase, orgId, ["cpu_percent", "memory_percent", "storage_used_percent"], "24h", id),
    supabase.from("infrastructure_events").select("*").eq("org_id", orgId).eq("component_id", id).order("created_at", { ascending: false }).limit(8),
  ]);
  const comp = componentResult.data as Component | null;
  if (!comp) notFound();
  const all = (allResult.data ?? []) as { id: string; name: string; type: string }[];
  const names = Object.fromEntries(all.map((item) => [item.id, item.name]));
  const links = (depsResult.data ?? []) as Dep[];
  const dependsOn = links.filter((item) => item.component_id === id);
  const usedBy = links.filter((item) => item.depends_on_id === id);
  const impacted = ((impactResult.data ?? []) as { component_id: string }[]).map((item) => item.component_id);
  const free = all.filter((item) => item.id !== id && !dependsOn.some((dep) => dep.depends_on_id === item.id));
  const connections = (connectionsResult.data ?? []) as TopologyConnection[];
  const workloads = (workloadsResult.data ?? []) as Workload[];
  const metrics = metricsResult ?? [];
  const events = (eventsResult.data ?? []) as MonitoringEvent[];
  const edit = canEdit(role);
  const usage = statusField(environment, comp.status);
  const charts = seriesFromRollup(metrics, [{ key: "cpu_percent", label: "CPU", color: "", field: "avg_value" }, { key: "memory_percent", label: "Geheugen", color: "", field: "avg_value" }, { key: "storage_used_percent", label: "Opslag", color: "var(--wa)", field: "avg_value" }]);
  const findings = (findingsResult.data ?? []) as Finding[];
  const risks = (risksResult.data ?? []) as Risk[];
  const stamp = (at: string) => new Date(at).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
  const value = (text: string | null | undefined, mono = false) => text ? <span className={mono ? "mono" : undefined}>{text}</span> : <span className="text-mu">—</span>;
  const relation = (ids: string[], empty: string) => ids.length
    ? <div className="link-list">{ids.map((item, index) => <Link key={`${item}-${index}`} href={`/infrastructure/environment/${item}`}>{names[item]}</Link>)}</div>
    : <p className="text-sm text-mu">{empty}</p>;
  return <div className="space-y-5">
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <MetricChart title="Belasting, laatste 24 uur" unit="%" series={charts} componentNames={names} note={metricsResult === null ? "metingen niet beschikbaar" : undefined} />
      <section className="panel" aria-labelledby="signalen-kop">
        <div className="panel-head"><h2 id="signalen-kop">Signalen<span className="count">{findings.length + risks.length + events.length}</span></h2><Link href="/risks">Risico&apos;s</Link></div>
        {findings.length || risks.length || events.length ? <ul className="feed">
          {findings.map((finding) => <li key={finding.rule_key}><time className="text-mu">regel</time><span className="node"><Status severity={prioritySeverity(finding.priority)} label={null} /></span><span>{finding.title}<small>{finding.recommendation}</small></span></li>)}
          {risks.map((risk) => <li key={risk.id}><time className="text-mu">risico</time><span className="node"><Status severity={prioritySeverity(risk.priority)} label={null} /></span><span>{risk.title}<small>{RISK_STATUS[risk.status]}</small></span></li>)}
          {events.map((event) => <li key={event.id}><time dateTime={event.created_at}>{stamp(event.created_at)}</time><span className="node"><Status severity={eventSeverity(event.severity)} label={null} /></span><span>{event.message}<small>{sourceLabel(event.source)}</small></span></li>)}
        </ul> : <p className="panel-body text-sm text-mu">Geen risico&apos;s of gebeurtenissen geregistreerd.</p>}
      </section>
    </div>

    <NetworkMonitoring supabase={supabase} orgId={orgId} id={id} enabled={comp.collector_monitoring !== false} editor={edit} />

    <div className="grid items-start gap-5 xl:grid-cols-2">
      <section className="panel" aria-labelledby="gegevens-kop">
        <div className="panel-head"><h2 id="gegevens-kop">Gegevens</h2><span className="text-xs text-mu">{edit ? "vastgelegd in de inventaris" : "alleen lezen"}</span></div>
        <dl className="kv">
          <div><dt>Hostname</dt><dd>{value(comp.hostname, true)}</dd></div>
          <div><dt>IP-adres</dt><dd>{value(comp.ip_address, true)}</dd></div>
          <div><dt>MAC-adres</dt><dd>{value(comp.mac_address, true)}</dd></div>
          <div><dt>Locatie</dt><dd>{value(comp.location)}</dd></div>
          <div><dt>Leverancier en model</dt><dd>{value([comp.vendor, comp.model].filter(Boolean).join(" · "))}</dd></div>
          <div><dt>Versie / OS</dt><dd>{value(comp.os_or_version)}</dd></div>
          <div><dt>Eigenaar</dt><dd>{comp.owner_name ? comp.owner_name : <Status severity="warning" label="Ontbreekt" />}</dd></div>
          <div><dt>Belang</dt><dd>{CRIT[comp.criticality] ?? comp.criticality}</dd></div>
          <div><dt>{usage.label}</dt><dd>{usage.options[usage.value as keyof typeof usage.options] ?? usage.value}</dd></div>
          <div><dt>Certificaat verloopt</dt><dd>{comp.cert_expires_on ? <span className="mono">{new Date(comp.cert_expires_on).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" })}</span> : <span className="text-mu">—</span>}</dd></div>
          <div><dt>Software</dt><dd>{comp.is_outdated ? <Status severity="warning" label="Verouderd" /> : "Niet als verouderd gemarkeerd"}</dd></div>
          {comp.description && <div><dt>Omschrijving</dt><dd>{comp.description}</dd></div>}
        </dl>
        {edit && <details className="disclosure panel-foot">
          <summary className="btn"><Icon name="chevronRight" />Gegevens bewerken</summary>
          <form action={updateComponent} className="form-grid mt-3 text-sm"><input type="hidden" name="id" value={id} />
            <label>Hostname<input name="hostname" defaultValue={comp.hostname ?? ""} className="input mt-1" /></label>
            <label>IP-adres<input name="ip" defaultValue={comp.ip_address ?? ""} className="input mt-1" /></label>
            <label>MAC-adres<input name="mac" defaultValue={comp.mac_address ?? ""} className="input mt-1" /></label>
            <label>Locatie<input name="location" defaultValue={comp.location ?? ""} className="input mt-1" /></label>
            <label>Leverancier<input name="vendor" defaultValue={comp.vendor ?? ""} className="input mt-1" /></label>
            <label>Model<input name="model" defaultValue={comp.model ?? ""} className="input mt-1" /></label>
            <label>Eigenaar<input name="owner" defaultValue={comp.owner_name ?? ""} className="input mt-1" /></label>
            <label>Versie / OS<input name="version" defaultValue={comp.os_or_version ?? ""} className="input mt-1" /></label>
            <label>Kritiek<select name="criticality" defaultValue={comp.criticality} className="input mt-1">{Object.entries(CRIT).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label>{usage.label}<select name="status" defaultValue={usage.value} className="input mt-1">{Object.entries(usage.options).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label>Certificaat verloopt op<input type="date" name="cert" defaultValue={comp.cert_expires_on ?? ""} className="input mt-1" /></label>
            <label className="flex items-center gap-2 self-end pb-2"><input type="checkbox" name="outdated" defaultChecked={comp.is_outdated} /> Verouderde software</label>
            <label className="md:col-span-2">Omschrijving<textarea name="description" defaultValue={comp.description ?? ""} className="input mt-1 min-h-20" /></label>
            <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-2"><button className="btn-primary">Gegevens opslaan</button></div>
          </form>
          <div className="mt-3 border-t border-ln pt-3"><DeleteComponentButton id={id} name={comp.name} deleteAction={deleteComponent} /></div>
        </details>}
      </section>

      <div className="space-y-5">
        <section className="panel" aria-labelledby="relaties-kop">
          <div className="panel-head"><h2 id="relaties-kop">Afhankelijkheden</h2><Link href={`/topology?focus=${id}`}>Bekijk op de kaart</Link></div>
          <div className="relation-group"><h3>Hangt af van</h3>
            {dependsOn.length ? <ul className="text-sm">{dependsOn.map((dep) => <li key={dep.id} className="flex items-center justify-between gap-2 py-0.5"><Link href={`/infrastructure/environment/${dep.depends_on_id}`} className="mono text-ac hover:underline">{names[dep.depends_on_id]}</Link>{edit && <form action={removeDependencyForm}><input type="hidden" name="dep" value={dep.id} /><button className="text-xs text-mu hover:text-da hover:underline">Ontkoppel</button></form>}</li>)}</ul> : <p className="text-sm text-mu">Niet geregistreerd.</p>}
            {edit && free.length > 0 && <form action={addDependencyForm} className="mt-2 flex gap-2"><input type="hidden" name="id" value={id} /><select name="target" className="input" aria-label="Hangt af van">{free.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button className="btn">Koppel</button></form>}
          </div>
          <div className="relation-group"><h3>Wordt gebruikt door</h3>{relation(usedBy.map((dep) => dep.component_id), "Niet geregistreerd.")}</div>
          <div className="relation-group"><h3>Impact bij uitval</h3>{relation(impacted, "Geen afhankelijke componenten.")}</div>
        </section>

        <section className="panel" aria-labelledby="software-kop">
          <div className="panel-head"><h2 id="software-kop">Applicaties, services en workloads<span className="count">{workloads.length}</span></h2></div>
          {workloads.length ? <div className="px-4">{workloads.map((workload) => <div key={workload.id} className="workload-row"><div><b>{workload.name}</b><span>{WORKLOAD_TYPES[workload.kind] ?? workload.kind}{workload.version ? ` · ${workload.version}` : ""}{workload.description ? ` · ${workload.description}` : ""}</span></div><div className="flex items-center gap-2"><span className="tag">{workload.status}</span><span className="source-label">{sourceLabel(workload.source)}</span>{edit && <form action={deleteWorkload}><input type="hidden" name="id" value={workload.id} /><input type="hidden" name="component" value={id} /><button className="text-xs text-mu hover:text-da hover:underline">Verwijder</button></form>}</div></div>)}</div>
            : <p className="panel-body text-sm text-mu">Geen software of workload geregistreerd.</p>}
          {edit && <details className="disclosure panel-foot">
            <summary className="btn"><Icon name="chevronRight" />Workload toevoegen</summary>
            <form action={addWorkload} className="mt-3 grid gap-2 sm:grid-cols-2"><input type="hidden" name="component" value={id} /><select name="kind" className="input" aria-label="Soort workload">{Object.entries(WORKLOAD_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><input name="name" required className="input" placeholder="Naam" /><input name="version" className="input" placeholder="Versie" /><select name="status" className="input" aria-label="Status workload"><option value="running">Actief</option><option value="stopped">Gestopt</option><option value="degraded">Gedegradeerd</option><option value="registered">Geregistreerd</option><option value="unknown">Onbekend</option></select><input name="description" className="input sm:col-span-2" placeholder="Omschrijving" /><button className="btn-primary self-start">Workload registreren</button></form>
          </details>}
        </section>
      </div>
    </div>

    <section className="panel" aria-labelledby="verbindingen-kop">
      <div className="panel-head"><h2 id="verbindingen-kop">Fysieke en logische verbindingen<span className="count">{connections.length}</span></h2><Link href="/topology">Open kaart</Link></div>
      {connections.length ? <div className="overflow-x-auto"><table className="data-table min-w-[640px]">
        <thead><tr><th scope="col">Verbonden met</th><th scope="col">Soort</th><th scope="col">Poorten</th><th scope="col">VLAN · subnet</th><th scope="col">Stand</th>{edit && <th scope="col"><span className="sr-only">Bewerken</span></th>}</tr></thead>
        <tbody>{connections.map((connection) => { const other = connection.source_component_id === id ? connection.target_component_id : connection.source_component_id; return <tr key={connection.id} data-sev={connection.status === "offline" ? "critical" : connection.status === "degraded" ? "warning" : undefined}>
          <td><Link href={`/infrastructure/environment/${other}`} className="mono">{names[other]}</Link>{connection.label && <span className="sub">{connection.label}</span>}</td>
          <td>{connection.kind === "physical" ? "Fysiek" : "Logisch"}<span className="sub">{CONNECTION_TYPES[connection.connection_type] ?? connection.connection_type}</span></td>
          <td className="mono">{connection.source_interface || connection.target_interface ? `${connection.source_interface ?? "?"} ↔ ${connection.target_interface ?? "?"}` : "—"}</td>
          <td className="mono">{[connection.vlan ? `VLAN ${connection.vlan}` : "", connection.subnet ?? ""].filter(Boolean).join(" · ") || "—"}</td>
          <td><ConnectionStatus status={connection.status} /></td>
          {edit && <td className="text-right"><details className="disclosure inline-block text-left"><summary className="text-xs text-ac hover:underline">Bewerken</summary>
            <div className="mt-2 flex flex-col gap-2"><form action={updateTopologyConnection} className="connection-edit"><input type="hidden" name="id" value={connection.id} /><input type="hidden" name="kind" value={connection.kind} /><select name="connection_type" defaultValue={connection.connection_type} className="input" aria-label="Type verbinding">{Object.entries(CONNECTION_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><input name="label" defaultValue={connection.label ?? ""} className="input" placeholder="Label" /><input name="source_interface" defaultValue={connection.source_interface ?? ""} className="input" placeholder="Bronpoort" /><input name="target_interface" defaultValue={connection.target_interface ?? ""} className="input" placeholder="Doelpoort" /><input name="vlan" defaultValue={connection.vlan ?? ""} className="input" placeholder="VLAN" /><input name="subnet" defaultValue={connection.subnet ?? ""} className="input" placeholder="Subnet" /><button className="btn">Opslaan</button></form>
              <form action={removeTopologyConnectionForm}><input type="hidden" name="id" value={connection.id} /><button className="btn text-da">Verwijder</button></form></div>
          </details></td>}
        </tr>; })}</tbody>
      </table></div> : <p className="panel-body text-sm text-mu">Geen fysieke of logische verbindingen geregistreerd.</p>}
      {edit && <details className="disclosure panel-foot">
        <summary className="btn"><Icon name="chevronRight" />Verbinding toevoegen</summary>
        <form action={addTopologyConnection} className="connection-edit mt-3"><input type="hidden" name="source" value={id} /><select name="target" className="input" aria-label="Verbonden apparaat">{all.filter((item) => item.id !== id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><select name="kind" className="input" aria-label="Soort verbinding"><option value="physical">Fysiek</option><option value="logical">Logisch</option></select><select name="connection_type" className="input" aria-label="Type verbinding">{Object.entries(CONNECTION_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><input name="label" className="input" placeholder="Naam verbinding" /><input name="source_interface" className="input" placeholder="Eigen poort" /><input name="target_interface" className="input" placeholder="Poort doel" /><input name="vlan" className="input" placeholder="VLAN" /><input name="subnet" className="input" placeholder="Subnet" /><button className="btn-primary">Verbinding toevoegen</button></form>
      </details>}
    </section>
  </div>;
}
