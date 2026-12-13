import Link from "next/link";
import { ConnectionStatus, HealthStatus } from "@/components/Status";
import { toHealth } from "@/lib/health";
import { CONNECTION_TYPES, TYPES } from "@/lib/types";
import { getContext } from "@/lib/org";
import { getT } from "@/lib/i18n/server";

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

function label(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

export default async function NetworkInfrastructure() {
  const [{ supabase, orgId }, t] = await Promise.all([getContext(), getT()]);
  const [devicesResult, connectionsResult, namesResult] = await Promise.all([
    supabase.from("device_overview").select("id, name, type, health, ip_address, mac_address, vendor, model, location")
      .eq("org_id", orgId).in("type", ["network", "router", "switch", "firewall", "access_point"]).order("name"),
    supabase.from("topology_connections").select("id, source_component_id, target_component_id, kind, connection_type, source_interface, target_interface, label, vlan, subnet, status")
      .eq("org_id", orgId).order("created_at", { ascending: false }).limit(1000),
    // Namen van alle apparaten: een verbinding loopt vaak naar een werkplek of server.
    supabase.from("components").select("id,name").eq("org_id", orgId),
  ]);
  if (devicesResult.error) throw new Error(devicesResult.error.message);
  if (connectionsResult.error) throw new Error(connectionsResult.error.message);
  const devices = (devicesResult.data ?? []) as NetworkDevice[];
  const deviceIds = new Set(devices.map((device) => device.id));
  if (namesResult.error) throw new Error(namesResult.error.message);
  const names = new Map(((namesResult.data ?? []) as { id: string; name: string }[]).map((device) => [device.id, device.name]));
  const connections = ((connectionsResult.data ?? []) as Connection[])
    .filter((connection) => deviceIds.has(connection.source_component_id) || deviceIds.has(connection.target_component_id));
  const inventoriesResult = devices.length
    ? await supabase.from("hardware_inventory").select("component_id, inventory").eq("org_id", orgId).in("component_id", devices.map((device) => device.id))
    : { data: [], error: null };
  if (inventoriesResult.error) throw new Error(inventoriesResult.error.message);
  const inventories = new Map(((inventoriesResult.data ?? []) as Inventory[]).map((item) => [item.component_id, item.inventory]));

  const adapters = devices.flatMap((device) => networkRows(inventories.get(device.id)).map((adapter, index) => ({ device, adapter, key: `${device.id}-${index}` })));
  const deviceLink = (id: string) => names.has(id) ? <Link className="mono" href={`/infrastructure/environment/${id}`}>{names.get(id)}</Link> : <span className="text-mu">{t("Onbekend apparaat")}</span>;
  return (
    <div className="space-y-6">
      <div className="page-sub"><div><h2>{t("Netwerk")}</h2><p>{t("Netwerkcomponenten, interfaces en verbindingen uit de gedeelde infrastructuurinventaris.")}</p></div><Link href="/topology" className="btn">{t("Open topologie")}</Link></div>
      <section className="panel" aria-labelledby="netwerk-apparaten">
        <div className="panel-head"><h2 id="netwerk-apparaten">{t("Netwerkapparaten")}<span className="count">{devices.length}</span></h2></div>
        <div className="overflow-x-auto"><table className="data-table min-w-[820px]"><thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("IP-adres · MAC")}</th><th scope="col">{t("Fabrikant · model")}</th><th scope="col">{t("Locatie")}</th></tr></thead>
          <tbody>{devices.map((device) => { const health = toHealth(device.health); return <tr key={device.id} data-sev={health === "offline" ? "critical" : health === "unknown" ? "warning" : undefined}>
            <td><Link className="mono font-medium" href={`/infrastructure/environment/${device.id}`}>{device.name}</Link><span className="sub">{t.loose(TYPES[device.type] ?? device.type)}</span></td>
            <td><HealthStatus health={health} /></td>
            <td><span className="mono">{device.ip_address ?? "—"}</span><span className="sub mono">{device.mac_address ?? t("MAC niet geregistreerd")}</span></td>
            <td>{[device.vendor, device.model].filter(Boolean).join(" · ") || <span className="text-mu">{t("Niet geregistreerd")}</span>}</td>
            <td>{device.location ?? <span className="text-mu">—</span>}</td>
          </tr>; })}
          {!devices.length && <tr><td className="text-mu" colSpan={5}>{t("Geen productie-netwerkcomponenten geregistreerd.")}</td></tr>}</tbody>
        </table></div>
      </section>
      <section className="panel" aria-labelledby="netwerk-adapters">
        <div className="panel-head"><h2 id="netwerk-adapters">{t("Gedetecteerde netwerkadapters")}<span className="count">{adapters.length}</span></h2><span className="text-xs text-mu">{t("uit de laatste hardware-inventarisatie")}</span></div>
        {adapters.length ? <div className="overflow-x-auto"><table className="data-table min-w-[760px]"><thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Adapter")}</th><th scope="col">{t("MAC-adres")}</th><th scope="col">{t("IP-adressen")}</th><th scope="col">{t("Tijdens scan")}</th></tr></thead>
          <tbody>{adapters.map(({ device, adapter, key }) => { const ips = Array.isArray(adapter.ipAddresses) ? adapter.ipAddresses.filter((ip): ip is string => typeof ip === "string") : []; return <tr key={key}>
            <td>{deviceLink(device.id)}</td>
            <td>{label(adapter.name ?? adapter.description) ?? <span className="text-mu">{t("Niet geregistreerd")}</span>}</td>
            <td className="mono">{label(adapter.macAddress) ?? "—"}</td>
            <td className="mono">{ips.join(", ") || "—"}</td>
            <td>{typeof adapter.connected === "boolean" ? (adapter.connected ? t("Verbonden") : <span className="text-mu">{t("Niet verbonden")}</span>) : <span className="text-mu">{t("Onbekend")}</span>}</td>
          </tr>; })}</tbody>
        </table></div> : <p className="panel-body text-sm text-mu">{t("Er zijn geen gescande netwerkinterfaces beschikbaar. Een apparaatregistratie betekent niet dat een live netwerkstatus bekend is.")}</p>}
      </section>
      <section className="panel" aria-labelledby="netwerk-verbindingen">
        <div className="panel-head"><h2 id="netwerk-verbindingen">{t("Verbindingen")}<span className="count">{connections.length}</span></h2><Link href="/topology">{t("Op de kaart")}</Link></div>
        <div className="overflow-x-auto"><table className="data-table min-w-[760px]"><thead><tr>
          <th scope="col">{t("Van")}</th><th scope="col">{t("Naar")}</th><th scope="col">{t("Soort")}</th><th scope="col">{t("Poorten")}</th><th scope="col">{t("VLAN · subnet")}</th><th scope="col">{t("Stand")}</th>
        </tr></thead><tbody>
          {connections.map((connection) => <tr key={connection.id} data-sev={connection.status === "offline" ? "critical" : connection.status === "degraded" ? "warning" : undefined}>
            <td>{deviceLink(connection.source_component_id)}{connection.label && <span className="sub">{connection.label}</span>}</td>
            <td>{deviceLink(connection.target_component_id)}</td>
            <td>{connection.kind === "physical" ? t("Fysiek") : t("Logisch")}<span className="sub">{t.loose(CONNECTION_TYPES[connection.connection_type] ?? connection.connection_type)}</span></td>
            <td className="mono">{connection.source_interface ?? "?"} ↔ {connection.target_interface ?? "?"}</td>
            <td className="mono">{[connection.vlan ? `VLAN ${connection.vlan}` : "", connection.subnet ?? ""].filter(Boolean).join(" · ") || "—"}</td>
            <td><ConnectionStatus status={connection.status} /></td>
          </tr>)}
          {!connections.length && <tr><td className="text-mu" colSpan={6}>{t("Geen verbindingen met netwerkcomponenten geregistreerd.")}</td></tr>}
        </tbody></table></div>
      </section>
      <p className="text-xs text-mu">{t("Nieuwe apparaten, netwerkvelden en links beheer je via de gedeelde functies voor")} <Link className="text-ac underline" href="/infrastructure/environment">{t("apparaten")}</Link> {t("en")} <Link className="text-ac underline" href="/topology">{t("topologie")}</Link>.</p>
    </div>
  );
}
