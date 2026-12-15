import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { allPages } from "@/lib/paged";
import { canEdit } from "@/lib/types";
import { type AgentRow, type ConnectionRow, type DeviceRow, type TopologyInput } from "@/lib/topology-model";
import { parseWorkspace } from "@/lib/topology-url";
import PageHeader from "@/components/PageHeader";
import EmptyProduction from "@/components/EmptyProduction";
import { getT } from "@/lib/i18n/server";
import TopologyInventoryForm from "./TopologyInventoryForm";
import TopologyWorkspace from "./TopologyWorkspace";

const DEVICE_COLUMNS = "id,name,type,criticality,status,health,ip_address,hostname,location,location_id,network_id,os_or_version,owner_name,department,vendor,model,monitoring_source,last_seen_at,heartbeat_at,pos_x,pos_y";

/**
 * Topologie 2.0 (ADR 0025). De structuur (apparaten, relaties, poorten, alerts, workloads) komt hier van de server; de
 * meetwaarden haalt de werkruimte apart op bij /api/topology, zodat een andere periode de kaart niet opnieuw opbouwt.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  // Alles in blokken van 1000 (PostgREST-grens, RISKS R3), met een vaste volgorde; anders verdwijnen rijen zonder melding.
  const devices = await allPages((from, to) => supabase.from("device_overview").select(DEVICE_COLUMNS).eq("org_id", orgId).order("name").order("id").range(from, to));
  if (devices.error) throw new Error((devices.error as { message: string }).message);
  const rows = (devices.data ?? []) as unknown as DeviceRow[];
  const any = rows.length > 0;
  const none = { data: [], error: null, capped: false };
  const [dependencies, connections, neighbours, ports, alerts, workloads, locations, networks, agents, collectors] = await Promise.all([
    any ? allPages((a, b) => supabase.from("dependencies").select("id,component_id,depends_on_id").eq("org_id", orgId).order("id").range(a, b)) : none,
    any ? allPages((a, b) => supabase.from("topology_connections").select("id,source_component_id,target_component_id,kind,connection_type,source_interface,target_interface,label,vlan,subnet,status,updated_at").eq("org_id", orgId).order("id").range(a, b)) : none,
    any ? allPages((a, b) => supabase.from("network_neighbours").select("connection_id,protocol,last_seen_at").eq("org_id", orgId).eq("status", "accepted").not("connection_id", "is", null).order("id").range(a, b)) : none,
    any ? allPages((a, b) => supabase.from("network_ports").select("component_id,name,alias,in_mbps,out_mbps,speed_mbps,status,measured_at").eq("org_id", orgId).order("component_id").order("name").range(a, b)) : none,
    any ? allPages((a, b) => supabase.from("alerts").select("id,component_id,severity,title,opened_at,status,rule_type").eq("org_id", orgId).neq("status", "resolved").is("suppressed_reason", null).order("id").range(a, b)) : none,
    any ? allPages((a, b) => supabase.from("component_workloads").select("id,component_id,kind,name,version,status,source,last_verified_at").eq("org_id", orgId).order("id").range(a, b)) : none,
    allPages((a, b) => supabase.from("locations").select("id,name,city").eq("org_id", orgId).order("name").order("id").range(a, b)),
    allPages((a, b) => supabase.from("networks").select("id,name,vlan_id,cidr,location_id").eq("org_id", orgId).order("name").order("id").range(a, b)),
    any ? allPages((a, b) => supabase.rpc("agent_overview", { p_org: orgId }).order("component_id").range(a, b)) : none,
    any ? allPages((a, b) => supabase.from("collectors").select("id,component_id,enabled,last_contact_at").eq("org_id", orgId).order("id").range(a, b)) : none,
  ]);
  // Structuur is verplicht; aanvullende bronnen (poorten, agents) mogen ontbreken: dan staat er "niet gemeten".
  for (const result of [dependencies, connections, alerts]) if (result.error) throw new Error((result.error as { message: string }).message);
  // Boven 20.000 rijen per bron toont de pagina een melding in plaats van stil af te kappen.
  const capped = [devices, dependencies, connections, neighbours, ports, alerts, workloads, locations, networks, agents, collectors].some((r) => r.capped);
  for (const [name, result] of Object.entries({ neighbours, ports, workloads, locations, networks, agents, collectors })) if (result.error) await logError("topology.source_failed", result.error, { source: name });

  const input: TopologyInput = {
    devices: rows,
    dependencies: dependencies.data ?? [],
    connections: (connections.data ?? []) as ConnectionRow[],
    neighbours: neighbours.error ? [] : neighbours.data ?? [],
    ports: ports.error ? [] : (ports.data ?? []) as TopologyInput["ports"],
    alerts: alerts.data ?? [],
    workloads: workloads.error ? [] : workloads.data ?? [],
    locations: locations.error ? [] : locations.data ?? [],
    networks: networks.error ? [] : (networks.data ?? []) as TopologyInput["networks"],
    agents: agents.error ? [] : (agents.data ?? []) as AgentRow[],
    collectors: collectors.error ? [] : collectors.data ?? [],
  };
  const editable = canEdit(role);
  const usedLocations = (input.locations.length ? input.locations : [...new Set(rows.map((r) => r.location).filter((l): l is string => !!l))].map((name) => ({ id: name, name })));
  return <>
    <PageHeader section={t("Infrastructuur")} title={t("Topologie")}
      description={environment === "demo" ? t("Fictieve fysieke en logische infrastructuur.") : any ? t("Werkelijke productie-infrastructuur.") : t("Werkelijke productie-infrastructuur, nog zonder aangesloten apparaten.")}
      meta={environment === "demo" ? <span className="tag tag-wa">{t("Demo: alle gegevens en metingen zijn fictief")}</span> : undefined} />
    {environment === "production" && !any && <EmptyProduction role={role} />}
    {editable && <TopologyInventoryForm devices={rows.map(({ id, name, type }) => ({ id, name, type }))} environment={environment} />}
    <TopologyWorkspace input={input} environment={environment === "demo" ? "demo" : "production"} initial={parseWorkspace(raw)} editable={editable} loadedAt={new Date().toISOString()} capped={capped}
      locations={usedLocations} networks={input.networks.map((n) => ({ id: n.id, name: n.vlan_id != null ? `${n.name} · VLAN ${n.vlan_id}` : n.name }))} />
  </>;
}
