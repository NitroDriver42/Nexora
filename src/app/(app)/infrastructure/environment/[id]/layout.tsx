import Link from "next/link";
import { notFound } from "next/navigation";
import Status, { ComponentStatus } from "@/components/Status";
import { collectorNote, monitoringView, relativeTime } from "@/lib/monitoring-status";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { isUuid } from "@/lib/validate";
import { CRIT, TYPES } from "@/lib/types";
import { INVENTORY } from "@/lib/routes";
import DeviceTabs from "./DeviceTabs";

/** Eén detailpagina per apparaat (master prompt §7): kop en tabbladen gedeeld door Overzicht en Hardware. */
export default async function DeviceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { supabase, orgId } = await getContext();
  const [{ data, error }, monitoring, alerts] = await Promise.all([
    supabase.from("components")
      .select("id,name,type,status,ip_address,hostname,location,criticality,locations!components_location_id_org_id_fkey(name),hardware_inventory(source)")
      .eq("org_id", orgId).eq("id", id).maybeSingle(),
    supabase.from("monitoring_states").select("state,last_seen_at,interval_s,state_since,collector_checked_at,collector_problem").eq("org_id", orgId).eq("component_id", id).maybeSingle(),
    supabase.from("alerts").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("component_id", id).neq("status", "resolved").is("suppressed_reason", null),
  ]);
  if (error || monitoring.error) {
    await logError("device.load_failed", error ?? monitoring.error);
    throw new Error("Het apparaat kon niet worden geladen.");
  }
  if (!data) notFound();
  const device = data as unknown as { id: string; name: string; type: string; status: string; ip_address: string | null; hostname: string | null; location: string | null; criticality: string; locations: { name: string } | null; hardware_inventory: { source: string } | null };
  const location = device.locations?.name ?? device.location;
  const watch = monitoringView(device.status, monitoring.data);
  const reason = collectorNote(monitoring.data);
  return <div className="space-y-4">
    <div>
      <p className="mb-1 text-sm"><Link href={INVENTORY} className="text-ac hover:underline">← Inventaris</Link></p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1"><h2 className="text-xl font-semibold">{device.name}</h2><ComponentStatus status={device.status} /></div>
      <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-mu">
        <span>{TYPES[device.type] ?? device.type}</span>
        {device.ip_address && <span className="mono text-ink">{device.ip_address}</span>}
        {device.hostname && <span className="mono">{device.hostname}</span>}
        {location && <span>{location}</span>}
        <span>Belang: {CRIT[device.criticality] ?? device.criticality}</span>
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm">
        <span className="text-mu">Monitoring</span><Status severity={watch.severity} label={watch.label} />
        {watch.lastSeen ? <span className="text-mu">· laatst gezien <time dateTime={watch.lastSeen} title={new Date(watch.lastSeen).toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam" })}>{relativeTime(watch.lastSeen)}</time></span>
          : <span className="text-mu">· nog geen gegevens ontvangen</span>}
        {reason && <span className="text-mu">· {reason}</span>}
        {!!alerts.count && <Link href={`/alerts?q=${encodeURIComponent(device.name)}`} className="text-ac hover:underline">· {alerts.count} {alerts.count === 1 ? "actieve alert" : "actieve alerts"}</Link>}
      </p>
    </div>
    <DeviceTabs id={device.id} hasHardware={!!device.hardware_inventory} />
    {children}
  </div>;
}
