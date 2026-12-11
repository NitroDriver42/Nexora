import Link from "next/link";
import { ConnectionStatus, HealthStatus } from "@/components/Status";
import { toHealth } from "@/lib/health";
import { TYPES } from "@/lib/types";
import { getContext } from "@/lib/org";

type NetworkDevice = {
  id: string;
  name: string;
  type: string;
  health: string | null;
  ip_address: string | null;
  mac_address: string | null;
  vendor: string | null;
  model: string | null;
  location: string | null;
};
type Connection = {
  id: string;
  source_component_id: string;
  target_component_id: string;
  kind: string;
  connection_type: string;
  source_interface: string | null;
  target_interface: string | null;
  label: string | null;
  vlan: string | null;
  subnet: string | null;
  status: string;
};
type Inventory = { component_id: string; inventory: unknown };

function networkRows(value: unknown): Record<string, unknown>[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  const rows = (value as Record<string, unknown>).network;
  return Array.isArray(rows)
    ? rows.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null && !Array.isArray(row))
    : [];
}

function label(value: unknown): string {
  return typeof value === "string" && value.trim() ? value : "Niet geregistreerd";
}

export default async function NetworkInfrastructure() {
  const { supabase, orgId } = await getContext();
  const [devicesResult, connectionsResult] = await Promise.all([
    supabase.from("device_overview").select("id, name, type, health, ip_address, mac_address, vendor, model, location")
      .eq("org_id", orgId).in("type", ["network", "router", "switch", "firewall", "access_point"]).order("name"),
    supabase.from("topology_connections").select("id, source_component_id, target_component_id, kind, connection_type, source_interface, target_interface, label, vlan, subnet, status")
      .eq("org_id", orgId).order("created_at", { ascending: false }).limit(1000),
  ]);
  if (devicesResult.error) throw new Error(devicesResult.error.message);
  if (connectionsResult.error) throw new Error(connectionsResult.error.message);
  const devices = (devicesResult.data ?? []) as NetworkDevice[];
  const deviceIds = new Set(devices.map((device) => device.id));
  const names = new Map(devices.map((device) => [device.id, device.name]));
  const connections = ((connectionsResult.data ?? []) as Connection[])
    .filter((connection) => deviceIds.has(connection.source_component_id) || deviceIds.has(connection.target_component_id));
  const inventoriesResult = devices.length
    ? await supabase.from("hardware_inventory").select("component_id, inventory").eq("org_id", orgId).in("component_id", devices.map((device) => device.id))
    : { data: [], error: null };
  if (inventoriesResult.error) throw new Error(inventoriesResult.error.message);
  const inventories = new Map(((inventoriesResult.data ?? []) as Inventory[]).map((item) => [item.component_id, item.inventory]));

  return (
    <div className="space-y-4">
      <div className="page-heading"><div><h2>Netwerk</h2><p className="text-sm text-mu">Netwerkcomponenten, interfaces en verbindingen uit de gedeelde infrastructuurinventaris.</p></div><Link href="/topology" className="btn">Open topologie</Link></div>
      <section className="card overflow-x-auto p-0">
        <table className="w-full min-w-[820px]"><thead><tr><th className="th">Apparaat</th><th className="th">Type / status</th><th className="th">IP / MAC</th><th className="th">Fabrikant / model</th><th className="th">Locatie</th></tr></thead>
          <tbody>{devices.map((device) => <tr key={device.id}>
            <td className="td"><Link className="font-bold text-ac hover:underline" href={`/infrastructure/environment/${device.id}`}>{device.name}</Link></td>
            <td className="td"><HealthStatus health={toHealth(device.health)} /><span className="block text-xs text-mu">{TYPES[device.type] ?? device.type}</span></td>
            <td className="td">{device.ip_address ?? "—"}<span className="block text-xs text-mu">{device.mac_address ?? "MAC niet geregistreerd"}</span></td>
            <td className="td">{[device.vendor, device.model].filter(Boolean).join(" · ") || "Niet geregistreerd"}</td>
            <td className="td">{device.location ?? "—"}</td>
          </tr>)}
          {!devices.length && <tr><td className="td text-mu" colSpan={5}>Geen productie-netwerkcomponenten geregistreerd.</td></tr>}</tbody>
        </table>
      </section>
      <section className="card">
        <p className="section-kicker">Interfaces</p><h2>Gedetecteerde netwerkadapters</h2>
        {devices.map((device) => {
          const interfaces = networkRows(inventories.get(device.id));
          if (!interfaces.length) return null;
          return <div key={device.id} className="border-t border-ln py-3 first:border-0">
            <Link className="font-bold text-ac hover:underline" href={`/infrastructure/environment/${device.id}`}>{device.name}</Link>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">{interfaces.map((adapter, index) => <div key={`${device.id}-${index}`} className="rounded-lg border border-ln bg-bg/50 p-3 text-sm">
              <strong>{label(adapter.name ?? adapter.description)}</strong>
              <p className="text-mu">MAC: {label(adapter.macAddress)}</p>
              <p className="text-mu">IP: {Array.isArray(adapter.ipAddresses) ? adapter.ipAddresses.filter((ip): ip is string => typeof ip === "string").join(", ") || "Niet geregistreerd" : "Niet geregistreerd"}</p>
              <p className="text-mu">Status: {typeof adapter.connected === "boolean" ? (adapter.connected ? "Verbonden tijdens scan" : "Niet verbonden tijdens scan") : "Onbekend"}</p>
            </div>)}</div>
          </div>;
        })}
        {!devices.some((device) => networkRows(inventories.get(device.id)).length > 0) && <p className="mt-2 text-sm text-mu">Er zijn geen gescande netwerkinterfaces beschikbaar. Een apparaatregistratie betekent niet dat een live netwerkstatus bekend is.</p>}
      </section>
      <section className="card">
        <p className="section-kicker">Netwerkrelaties</p><h2>Verbindingen</h2>
        <div className="overflow-x-auto"><table className="w-full min-w-[760px]"><thead><tr>
          <th className="th">Van / naar</th><th className="th">Type</th><th className="th">Interfaces</th><th className="th">VLAN / subnet</th><th className="th">Status</th>
        </tr></thead><tbody>
          {connections.map((connection) => <tr key={connection.id}>
            <td className="td">{names.get(connection.source_component_id) ?? "Component"} → {names.get(connection.target_component_id) ?? "Component"}<span className="block text-xs text-mu">{connection.label ?? ""}</span></td>
            <td className="td">{connection.kind} · {connection.connection_type}</td>
            <td className="td">{connection.source_interface ?? "?"} ↔ {connection.target_interface ?? "?"}</td>
            <td className="td">{connection.vlan ? `VLAN ${connection.vlan}` : "—"} · {connection.subnet ?? "—"}</td>
            <td className="td"><ConnectionStatus status={connection.status} /></td>
          </tr>)}
          {!connections.length && <tr><td className="td text-mu" colSpan={5}>Geen verbindingen met netwerkcomponenten geregistreerd.</td></tr>}
        </tbody></table></div>
      </section>
      <p className="text-sm text-mu">Nieuwe apparaten, netwerkvelden en links beheer je via de gedeelde <Link className="text-ac underline" href="/infrastructure/environment">apparaten</Link>- en <Link className="text-ac underline" href="/topology">topologie</Link>-functies.</p>
    </div>
  );
}
