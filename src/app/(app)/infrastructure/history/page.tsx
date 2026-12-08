import Link from "next/link";
import { getContext } from "@/lib/org";
import { canEdit, type AuditRow, type MonitoringEvent } from "@/lib/types";

type Scan = { id: string; component_id: string; source: string; software_count: number; scanned_at: string };

function auditLabel(row: AuditRow): string {
  const data = row.new_data ?? row.old_data ?? {};
  const action = row.action === "INSERT" ? "Toegevoegd" : row.action === "UPDATE" ? "Gewijzigd" : "Verwijderd";
  return `${action}: ${String(data.name ?? data.title ?? row.table_name)}`;
}

export default async function InfrastructureHistory() {
  const { supabase, orgId, role } = await getContext();
  const [componentsResult, globalEventsResult] = await Promise.all([
    supabase.from("components").select("id,name").eq("org_id", orgId).eq("is_demo", false).order("name"),
    supabase.from("infrastructure_events").select("id,component_id,event_type,severity,message,source,created_at")
      .eq("org_id", orgId).is("component_id", null).order("created_at", { ascending: false }).limit(20),
  ]);
  if (componentsResult.error) throw new Error(componentsResult.error.message);
  if (globalEventsResult.error) throw new Error(globalEventsResult.error.message);
  const components = (componentsResult.data ?? []) as { id: string; name: string }[];
  const ids = components.map((component) => component.id);
  const [eventsResult, scansResult, auditsResult] = await Promise.all([
    ids.length ? supabase.from("infrastructure_events").select("id,component_id,event_type,severity,message,source,created_at")
      .eq("org_id", orgId).in("component_id", ids).order("created_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [], error: null }),
    ids.length ? supabase.from("inventory_scans").select("id,component_id,source,software_count,scanned_at")
      .eq("org_id", orgId).in("component_id", ids).order("scanned_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [], error: null }),
    canEdit(role) && ids.length
      ? supabase.from("audit_log").select("id,user_id,action,table_name,record_id,created_at,new_data,old_data")
          .eq("org_id", orgId).in("record_id", ids).order("created_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (eventsResult.error) throw new Error(eventsResult.error.message);
  if (scansResult.error) throw new Error(scansResult.error.message);
  if (auditsResult.error) throw new Error(auditsResult.error.message);
  const names = new Map(components.map((component) => [component.id, component.name]));
  const events = [...(globalEventsResult.data ?? []), ...(eventsResult.data ?? [])] as MonitoringEvent[];
  const scans = (scansResult.data ?? []) as Scan[];
  const audits = (auditsResult.data ?? []) as AuditRow[];

  return (
    <div className="space-y-4">
      <div className="page-heading"><div><p className="eyebrow">Change log</p><h2>Infrastructure History</h2><p className="text-sm text-mu">Inventarisaties, infrastructuurgebeurtenissen en database-auditregels uit bestaande bronnen.</p></div></div>
      <section className="card">
        <p className="section-kicker">Inventarisaties</p><h2>Scanhistorie</h2>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px]"><thead><tr><th className="th">Datum</th><th className="th">Apparaat</th><th className="th">Bron</th><th className="th">Software-items</th></tr></thead><tbody>
          {scans.map((scan) => <tr key={scan.id}><td className="td">{new Date(scan.scanned_at).toLocaleString("nl-NL")}</td><td className="td"><Link className="text-ac hover:underline" href={`/infrastructure/hardware/${scan.component_id}`}>{names.get(scan.component_id) ?? "Apparaat"}</Link></td><td className="td">{scan.source === "agent" ? "Lokale agent" : "Handmatig"}</td><td className="td">{scan.software_count}</td></tr>)}
          {!scans.length && <tr><td className="td text-mu" colSpan={4}>Geen inventarisaties geregistreerd.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="card">
        <p className="section-kicker">Infrastructure events</p><h2>Gebeurtenissen</h2>
        <div className="activity-list">{events.map((event) => <div className="activity-row" key={`event-${event.id}`}>
          <span className={`status-dot ${event.severity === "critical" ? "is-critical" : event.severity === "warning" ? "is-warning" : ""}`} />
          <span><b>{event.message}</b><small>{event.component_id ? names.get(event.component_id) ?? "Apparaat" : "Infrastructuur"} · {event.event_type} · {new Date(event.created_at).toLocaleString("nl-NL")}</small></span>
        </div>)}
          {!events.length && <p className="text-sm text-mu">Geen infrastructuurgebeurtenissen geregistreerd.</p>}
        </div>
      </section>
      <section className="card">
        <p className="section-kicker">Audit trail</p><h2>Wijzigingen</h2>
        {canEdit(role)
          ? <div className="overflow-x-auto"><table className="w-full min-w-[640px]"><thead><tr><th className="th">Datum</th><th className="th">Actie</th><th className="th">Gebruiker</th></tr></thead><tbody>
            {audits.map((row) => <tr key={row.id}><td className="td">{new Date(row.created_at).toLocaleString("nl-NL")}</td><td className="td">{auditLabel(row)}</td><td className="td text-mu">{row.user_id?.slice(0, 8) ?? "systeem"}</td></tr>)}
            {!audits.length && <tr><td className="td text-mu" colSpan={3}>Geen auditregels voor de productie-inventaris.</td></tr>}
          </tbody></table></div>
          : <p className="mt-2 text-sm text-mu">Auditdetails zijn alleen zichtbaar voor beheerders en engineers.</p>}
      </section>
    </div>
  );
}
