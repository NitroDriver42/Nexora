import Link from "next/link";
import { notFound } from "next/navigation";
import { HealthStatus } from "@/components/Status";
import { toHealth } from "@/lib/health";
import { collectorNote, relativeTime } from "@/lib/monitoring-status";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { isUuid } from "@/lib/validate";
import { CRIT, TYPES } from "@/lib/types";
import { INVENTORY } from "@/lib/routes";
import DeviceTabs from "./DeviceTabs";
import { getT } from "@/lib/i18n/server";

/** Eén detailpagina per apparaat (master prompt §7): kop en tabbladen gedeeld door Overzicht en Hardware. */
export default async function DeviceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [{ supabase, orgId, environment }, t] = await Promise.all([getContext(), getT()]);
  const [{ data, error }, monitoring, alerts] = await Promise.all([
    supabase.from("device_overview")
      .select("id,name,type,health,ip_address,hostname,location,criticality,locations!components_location_id_org_id_fkey(name),hardware_inventory(source)")
      .eq("org_id", orgId).eq("id", id).maybeSingle(),
    supabase.from("monitoring_states").select("state,last_seen_at,interval_s,state_since,collector_checked_at,collector_problem").eq("org_id", orgId).eq("component_id", id).maybeSingle(),
    supabase.from("alerts").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("component_id", id).neq("status", "resolved").is("suppressed_reason", null),
  ]);
  if (error || monitoring.error) {
    await logError("device.load_failed", error ?? monitoring.error);
    throw new Error("Het apparaat kon niet worden geladen.");
  }
  if (!data) notFound();
  const device = data as unknown as { id: string; name: string; type: string; health: string | null; ip_address: string | null; hostname: string | null; location: string | null; criticality: string; locations: { name: string } | null; hardware_inventory: { source: string }[] | { source: string } | null };
  // PostgREST geeft hier een lijst (koppeling via component_id en org_id); een lege lijst betekent geen inventaris.
  const hasHardware = Array.isArray(device.hardware_inventory) ? device.hardware_inventory.length > 0 : !!device.hardware_inventory;
  const location = device.locations?.name ?? device.location;
  const lastSeen = monitoring.data?.last_seen_at;
  const reason = collectorNote(monitoring.data, t);
  const activeAlerts = alerts.count ?? 0;
  return <div className="space-y-4">
    <header className="device-head">
      <p className="text-xs"><Link href={INVENTORY} className="text-ac hover:underline">← {t("Inventaris")}</Link></p>
      <div className="device-title"><h2>{device.name}</h2><HealthStatus health={toHealth(device.health)} /></div>
      <p className="device-seen">
        <span>{lastSeen ? <>{t("Laatst gezien")} <time dateTime={lastSeen} title={t.dateTime(lastSeen, { timeZone: "Europe/Amsterdam" })}>{relativeTime(lastSeen, t)}</time></>
          : environment === "demo" ? t("Fictieve status uit de demodata") : t("Nooit gemeten: geen agent, API of collector meldt dit apparaat")}</span>
        {reason && <span>· {reason}</span>}
      </p>
      <dl className="facts">
        <div><dt>{t("Type")}</dt><dd>{t.loose(TYPES[device.type] ?? device.type)}</dd></div>
        <div><dt>{t("IP-adres")}</dt><dd className="mono">{device.ip_address ?? "—"}</dd></div>
        <div><dt>{t("Hostname")}</dt><dd className="mono" title={device.hostname ?? undefined}>{device.hostname ?? "—"}</dd></div>
        <div><dt>{t("Locatie")}</dt><dd title={location ?? undefined}>{location ?? "—"}</dd></div>
        <div><dt>{t("Belang")}</dt><dd>{t.loose(CRIT[device.criticality] ?? device.criticality)}</dd></div>
        <div><dt>{t("Alerts")}</dt><dd>{activeAlerts ? <Link href={`/alerts?q=${encodeURIComponent(device.name)}`} className="text-ac hover:underline">{t.plural(activeAlerts, "{n} actieve alert", "{n} actieve alerts")}</Link> : <span className="text-mu">{t("Geen actieve")}</span>}</dd></div>
      </dl>
    </header>
    <DeviceTabs id={device.id} hasHardware={hasHardware} />
    {children}
  </div>;
}
