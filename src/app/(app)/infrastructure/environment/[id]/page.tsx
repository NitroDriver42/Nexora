import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Status, { ConnectionStatus } from "@/components/Status";
import { eventSeverity, prioritySeverity } from "@/lib/severity";
import Icon from "@/components/Icon";
import MetricChart from "@/components/MetricChart";
import { seriesFromRollup } from "@/lib/monitoring";
import { loadRollup, loadStorageForecast } from "@/lib/metrics-server";
import { statusField } from "@/lib/health";
import { getContext } from "@/lib/org";
import { CONNECTION_TYPES, CRIT, RISK_STATUS, TYPES, WORKLOAD_TYPES, canEdit, type Component, type Dep, type Finding, type MonitoringEvent, type Risk, type TopologyConnection, type Workload } from "@/lib/types";
import { addDependencyForm, addTopologyConnection, addWorkload, deleteComponent, deleteWorkload, removeDependencyForm, removeTopologyConnectionForm, updateComponent, updateTopologyConnection } from "@/app/(app)/actions";
import WarrantyDate from "@/components/WarrantyDate";
import NetworkMonitoring from "./NetworkMonitoring";
import DeleteComponentButton from "@/components/DeleteComponentButton";
import { sourceLabel } from "@/lib/types";
import { getT } from "@/lib/i18n/server";
import { isUuid } from "@/lib/validate";

export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Eerst controleren: het id gaat ook in een PostgREST-filter (.or) en hoort daar alleen als UUID in.
  if (!isUuid(id)) notFound();
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  const [componentResult, allResult, depsResult, impactResult, risksResult, findingsResult, connectionsResult, workloadsResult, metricsResult, eventsResult, forecastResult] = await Promise.all([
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
    loadStorageForecast(supabase, orgId, id),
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
  const charts = seriesFromRollup(metrics, [{ key: "cpu_percent", label: "CPU", color: "", field: "avg_value" }, { key: "memory_percent", label: t("Geheugen"), color: "", field: "avg_value" }, { key: "storage_used_percent", label: t("Opslag"), color: "var(--wa)", field: "avg_value" }]);
  const forecast = forecastResult?.[0] ?? null;
  const findings = (findingsResult.data ?? []) as Finding[];
  const risks = (risksResult.data ?? []) as Risk[];
  const stamp = (at: string) => t.dateTime(at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
  const value = (text: string | null | undefined, mono = false) => text ? <span className={mono ? "mono" : undefined}>{text}</span> : <span className="text-mu">—</span>;
  const relation = (ids: string[], empty: string) => ids.length
    ? <div className="link-list">{ids.map((item, index) => <Link key={`${item}-${index}`} href={`/infrastructure/environment/${item}`}>{names[item]}</Link>)}</div>
    : <p className="text-sm text-mu">{empty}</p>;
  return <div className="space-y-5">
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <MetricChart title={t("Belasting, laatste 24 uur")} unit="%" series={charts} componentNames={names} note={metricsResult === null ? t("metingen niet beschikbaar") : undefined} />
      <section className="panel" aria-labelledby="signalen-kop">
        <div className="panel-head"><h2 id="signalen-kop">{t("Signalen")}<span className="count">{findings.length + risks.length + events.length + (forecast ? 1 : 0)}</span></h2><Link href="/risks">{t("Risico's")}</Link></div>
        {forecast || findings.length || risks.length || events.length ? <ul className="feed">
          {forecast && <li><time className="text-mu">{t("trend")}</time><span className="node"><Status severity="warning" label={null} /></span><span>{t.plural(forecast.daysLeft, "Opslag vol over ongeveer 1 dag", "Opslag vol over ongeveer {n} dagen")}<small>{t("Nu {p}%, groeit {g}% per dag", { p: t.num(forecast.current, { maximumFractionDigits: 0 }), g: t.num(forecast.perDay, { maximumFractionDigits: 1 }) })}</small></span></li>}
          {findings.map((finding) => <li key={finding.rule_key}><time className="text-mu">{t("regel")}</time><span className="node"><Status severity={prioritySeverity(finding.priority)} label={null} /></span><span>{finding.title}<small>{finding.recommendation}</small></span></li>)}
          {risks.map((risk) => <li key={risk.id}><time className="text-mu">{t("risico")}</time><span className="node"><Status severity={prioritySeverity(risk.priority)} label={null} /></span><span>{risk.title}<small>{t.loose(RISK_STATUS[risk.status] ?? risk.status)}</small></span></li>)}
          {events.map((event) => <li key={event.id}><time dateTime={event.created_at}>{stamp(event.created_at)}</time><span className="node"><Status severity={eventSeverity(event.severity)} label={null} /></span><span>{event.message}<small>{t(sourceLabel(event.source))}</small></span></li>)}
        </ul> : <p className="panel-body text-sm text-mu">{t("Geen risico's of gebeurtenissen geregistreerd.")}</p>}
      </section>
    </div>

    <NetworkMonitoring supabase={supabase} orgId={orgId} id={id} enabled={comp.collector_monitoring !== false} editor={edit} />

    <div className="grid items-start gap-5 xl:grid-cols-2">
      <section className="panel" aria-labelledby="gegevens-kop">
        <div className="panel-head"><h2 id="gegevens-kop">{t("Gegevens")}</h2><span className="text-xs text-mu">{edit ? t("vastgelegd in de inventaris") : t("alleen lezen")}</span></div>
        <dl className="kv">
          <div><dt>{t("Hostname")}</dt><dd>{value(comp.hostname, true)}</dd></div>
          <div><dt>{t("IP-adres")}</dt><dd>{value(comp.ip_address, true)}</dd></div>
          <div><dt>{t("MAC-adres")}</dt><dd>{value(comp.mac_address, true)}</dd></div>
          <div><dt>{t("Locatie")}</dt><dd>{value(comp.location)}</dd></div>
          <div><dt>{t("Leverancier en model")}</dt><dd>{value([comp.vendor, comp.model].filter(Boolean).join(" · "))}</dd></div>
          <div><dt>{t("Versie / OS")}</dt><dd>{value(comp.os_or_version)}</dd></div>
          <div><dt>{t("Eigenaar")}</dt><dd>{comp.owner_name ? comp.owner_name : <Status severity="warning" label={t("Ontbreekt")} />}</dd></div>
          <div><dt>{t("Belang")}</dt><dd>{t.loose(CRIT[comp.criticality] ?? comp.criticality)}</dd></div>
          <div><dt>{t(usage.label)}</dt><dd>{t.loose(usage.options[usage.value] ?? usage.value)}</dd></div>
          <div><dt>{t("Aangeschaft op")}</dt><dd>{comp.purchased_on ? <span className="mono">{t.date(comp.purchased_on, { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" })}</span> : <span className="text-mu">—</span>}</dd></div>
          <div><dt>{t("Garantie tot")}</dt><dd><WarrantyDate until={comp.warranty_until} retired={comp.status === "retired"} t={t} /></dd></div>
          <div><dt>{t("Certificaat verloopt")}</dt><dd>{comp.cert_expires_on ? <span className="mono">{t.date(comp.cert_expires_on, { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" })}</span> : <span className="text-mu">—</span>}</dd></div>
          <div><dt>{t("Software")}</dt><dd>{comp.is_outdated ? <Status severity="warning" label={t("Verouderd")} /> : t("Niet als verouderd gemarkeerd")}</dd></div>
          {comp.description && <div><dt>{t("Omschrijving")}</dt><dd>{comp.description}</dd></div>}
        </dl>
        {edit && <details className="disclosure panel-foot">
          <summary className="btn"><Icon name="chevronRight" />{t("Gegevens bewerken")}</summary>
          <form action={updateComponent} className="form-grid mt-3 text-sm"><input type="hidden" name="id" value={id} />
            <label>{t("Hostname")}<input name="hostname" defaultValue={comp.hostname ?? ""} className="input mt-1" /></label>
            <label>{t("IP-adres")}<input name="ip" defaultValue={comp.ip_address ?? ""} className="input mt-1" /></label>
            <label>{t("MAC-adres")}<input name="mac" defaultValue={comp.mac_address ?? ""} className="input mt-1" /></label>
            <label>{t("Locatie")}<input name="location" defaultValue={comp.location ?? ""} className="input mt-1" /></label>
            <label>{t("Leverancier")}<input name="vendor" defaultValue={comp.vendor ?? ""} className="input mt-1" /></label>
            <label>{t("Model")}<input name="model" defaultValue={comp.model ?? ""} className="input mt-1" /></label>
            <label>{t("Eigenaar")}<input name="owner" defaultValue={comp.owner_name ?? ""} className="input mt-1" /></label>
            <label>{t("Versie / OS")}<input name="version" defaultValue={comp.os_or_version ?? ""} className="input mt-1" /></label>
            <label>{t("Kritiek")}<select name="criticality" defaultValue={comp.criticality} className="input mt-1">{Object.entries(CRIT).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
            <label>{t(usage.label)}<select name="status" defaultValue={usage.value} className="input mt-1">{Object.entries(usage.options).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
            <label>{t("Aangeschaft op")}<input type="date" name="purchased" defaultValue={comp.purchased_on ?? ""} className="input mt-1" /></label>
            <label>{t("Garantie tot")}<input type="date" name="warranty" defaultValue={comp.warranty_until ?? ""} className="input mt-1" /></label>
            <label>{t("Certificaat verloopt op")}<input type="date" name="cert" defaultValue={comp.cert_expires_on ?? ""} className="input mt-1" /></label>
            <label className="flex items-center gap-2 self-end pb-2"><input type="checkbox" name="outdated" defaultChecked={comp.is_outdated} /> {t("Verouderde software")}</label>
            <label className="md:col-span-2">{t("Omschrijving")}<textarea name="description" defaultValue={comp.description ?? ""} className="input mt-1 min-h-20" /></label>
            <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-2"><button className="btn-primary">{t("Gegevens opslaan")}</button></div>
          </form>
          <div className="mt-3 border-t border-ln pt-3"><DeleteComponentButton id={id} name={comp.name} deleteAction={deleteComponent} /></div>
        </details>}
      </section>

      <div className="space-y-5">
        <section className="panel" aria-labelledby="relaties-kop">
          <div className="panel-head"><h2 id="relaties-kop">{t("Afhankelijkheden")}</h2><Link href={`/topology?focus=${id}`}>{t("Bekijk op de kaart")}</Link></div>
          <div className="relation-group"><h3>{t("Hangt af van")}</h3>
            {dependsOn.length ? <ul className="text-sm">{dependsOn.map((dep) => <li key={dep.id} className="flex items-center justify-between gap-2 py-0.5"><Link href={`/infrastructure/environment/${dep.depends_on_id}`} className="mono text-ac hover:underline">{names[dep.depends_on_id]}</Link>{edit && <form action={removeDependencyForm}><input type="hidden" name="dep" value={dep.id} /><button className="text-xs text-mu hover:text-da hover:underline">{t("Ontkoppel")}</button></form>}</li>)}</ul> : <p className="text-sm text-mu">{t("Niet geregistreerd.")}</p>}
            {edit && free.length > 0 && <form action={addDependencyForm} className="mt-2 flex gap-2"><input type="hidden" name="id" value={id} /><select name="target" className="input" aria-label={t("Hangt af van")}>{free.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button className="btn">{t("Koppel")}</button></form>}
          </div>
          <div className="relation-group"><h3>{t("Wordt gebruikt door")}</h3>{relation(usedBy.map((dep) => dep.component_id), t("Niet geregistreerd."))}</div>
          <div className="relation-group"><h3>{t("Impact bij uitval")}</h3>{relation(impacted, t("Geen afhankelijke componenten."))}</div>
        </section>

        <section className="panel" aria-labelledby="software-kop">
          <div className="panel-head"><h2 id="software-kop">{t("Applicaties, services en workloads")}<span className="count">{workloads.length}</span></h2></div>
          {workloads.length ? <div className="px-4">{workloads.map((workload) => <div key={workload.id} className="workload-row"><div><b>{workload.name}</b><span>{t.loose(WORKLOAD_TYPES[workload.kind] ?? workload.kind)}{workload.version ? ` · ${workload.version}` : ""}{workload.description ? ` · ${workload.description}` : ""}</span></div><div className="flex items-center gap-2"><span className="tag">{workload.status}</span><span className="source-label">{t(sourceLabel(workload.source))}</span>{edit && <form action={deleteWorkload}><input type="hidden" name="id" value={workload.id} /><input type="hidden" name="component" value={id} /><button className="text-xs text-mu hover:text-da hover:underline">{t("Verwijder")}</button></form>}</div></div>)}</div>
            : <p className="panel-body text-sm text-mu">{t("Geen software of workload geregistreerd.")}</p>}
          {edit && <details className="disclosure panel-foot">
            <summary className="btn"><Icon name="chevronRight" />{t("Workload toevoegen")}</summary>
            <form action={addWorkload} className="mt-3 grid gap-2 sm:grid-cols-2"><input type="hidden" name="component" value={id} /><select name="kind" className="input" aria-label={t("Soort workload")}>{Object.entries(WORKLOAD_TYPES).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select><input name="name" required className="input" placeholder={t("Naam")} /><input name="version" className="input" placeholder={t("Versie")} /><select name="status" className="input" aria-label={t("Status workload")}><option value="running">{t("Actief")}</option><option value="stopped">{t("Gestopt")}</option><option value="degraded">{t("Gedegradeerd")}</option><option value="registered">{t("Geregistreerd")}</option><option value="unknown">{t("Onbekend")}</option></select><input name="description" className="input sm:col-span-2" placeholder={t("Omschrijving")} /><button className="btn-primary self-start">{t("Workload registreren")}</button></form>
          </details>}
        </section>
      </div>
    </div>

    <section className="panel" aria-labelledby="verbindingen-kop">
      <div className="panel-head"><h2 id="verbindingen-kop">{t("Fysieke en logische verbindingen")}<span className="count">{connections.length}</span></h2><Link href="/topology">{t("Open kaart")}</Link></div>
      {connections.length ? <div className="overflow-x-auto"><table className="data-table min-w-[640px]">
        <thead><tr><th scope="col">{t("Verbonden met")}</th><th scope="col">{t("Soort")}</th><th scope="col">{t("Poorten")}</th><th scope="col">{t("VLAN · subnet")}</th><th scope="col">{t("Stand")}</th>{edit && <th scope="col"><span className="sr-only">{t("Bewerken")}</span></th>}</tr></thead>
        <tbody>{connections.map((connection) => { const other = connection.source_component_id === id ? connection.target_component_id : connection.source_component_id; return <tr key={connection.id} data-sev={connection.status === "offline" ? "critical" : connection.status === "degraded" ? "warning" : undefined}>
          <td><Link href={`/infrastructure/environment/${other}`} className="mono">{names[other]}</Link>{connection.label && <span className="sub">{connection.label}</span>}</td>
          <td>{connection.kind === "physical" ? t("Fysiek") : t("Logisch")}<span className="sub">{t.loose(CONNECTION_TYPES[connection.connection_type] ?? connection.connection_type)}</span></td>
          <td className="mono">{connection.source_interface || connection.target_interface ? `${connection.source_interface ?? "?"} ↔ ${connection.target_interface ?? "?"}` : "—"}</td>
          <td className="mono">{[connection.vlan ? `VLAN ${connection.vlan}` : "", connection.subnet ?? ""].filter(Boolean).join(" · ") || "—"}</td>
          <td><ConnectionStatus status={connection.status} /></td>
          {edit && <td className="text-right"><details className="disclosure inline-block text-left"><summary className="text-xs text-ac hover:underline">{t("Bewerken")}</summary>
            <div className="mt-2 flex flex-col gap-2"><form action={updateTopologyConnection} className="connection-edit"><input type="hidden" name="id" value={connection.id} /><input type="hidden" name="kind" value={connection.kind} /><select name="connection_type" defaultValue={connection.connection_type} className="input" aria-label={t("Type verbinding")}>{Object.entries(CONNECTION_TYPES).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select><input name="label" defaultValue={connection.label ?? ""} className="input" placeholder={t("Label")} /><input name="source_interface" defaultValue={connection.source_interface ?? ""} className="input" placeholder={t("Bronpoort")} /><input name="target_interface" defaultValue={connection.target_interface ?? ""} className="input" placeholder={t("Doelpoort")} /><input name="vlan" defaultValue={connection.vlan ?? ""} className="input" placeholder={t("VLAN")} /><input name="subnet" defaultValue={connection.subnet ?? ""} className="input" placeholder={t("Subnet")} /><button className="btn">{t("Opslaan")}</button></form>
              <form action={removeTopologyConnectionForm}><input type="hidden" name="id" value={connection.id} /><button className="btn text-da">{t("Verwijder")}</button></form></div>
          </details></td>}
        </tr>; })}</tbody>
      </table></div> : <p className="panel-body text-sm text-mu">{t("Geen fysieke of logische verbindingen geregistreerd.")}</p>}
      {edit && <details className="disclosure panel-foot">
        <summary className="btn"><Icon name="chevronRight" />{t("Verbinding toevoegen")}</summary>
        <form action={addTopologyConnection} className="connection-edit mt-3"><input type="hidden" name="source" value={id} /><select name="target" className="input" aria-label={t("Verbonden apparaat")}>{all.filter((item) => item.id !== id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><select name="kind" className="input" aria-label={t("Soort verbinding")}><option value="physical">{t("Fysiek")}</option><option value="logical">{t("Logisch")}</option></select><select name="connection_type" className="input" aria-label={t("Type verbinding")}>{Object.entries(CONNECTION_TYPES).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select><input name="label" className="input" placeholder={t("Naam verbinding")} /><input name="source_interface" className="input" placeholder={t("Eigen poort")} /><input name="target_interface" className="input" placeholder={t("Poort doel")} /><input name="vlan" className="input" placeholder={t("VLAN")} /><input name="subnet" className="input" placeholder={t("Subnet")} /><button className="btn-primary">{t("Verbinding toevoegen")}</button></form>
      </details>}
    </section>
  </div>;
}
