import Link from "next/link";
import { notFound } from "next/navigation";
import { ComponentStatus } from "@/components/Status";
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
  const { data, error } = await supabase.from("components")
    .select("id,name,type,status,ip_address,hostname,location,criticality,locations!components_location_id_org_id_fkey(name),hardware_inventory(source)")
    .eq("org_id", orgId).eq("id", id).maybeSingle();
  if (error) {
    await logError("device.load_failed", error);
    throw new Error("Het apparaat kon niet worden geladen.");
  }
  if (!data) notFound();
  const device = data as unknown as { id: string; name: string; type: string; status: string; ip_address: string | null; hostname: string | null; location: string | null; criticality: string; locations: { name: string } | null; hardware_inventory: { source: string } | null };
  const location = device.locations?.name ?? device.location;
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
    </div>
    <DeviceTabs id={device.id} hasHardware={!!device.hardware_inventory} />
    {children}
  </div>;
}
