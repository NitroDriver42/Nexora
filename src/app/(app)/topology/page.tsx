import { getContext } from "@/lib/org";
import { defaultPositions } from "@/lib/graph";
import { canEdit, type Component, type Dep, type TopologyConnection } from "@/lib/types";
import TopologyInventoryForm from "./TopologyInventoryForm";
import Topology from "./Topology";
import EmptyProduction from "@/components/EmptyProduction";

export default async function Page() {
  const { supabase, orgId, role, environment } = await getContext();
  const componentsResult = await supabase.from("components").select("id,name,type,criticality,status,ip_address,location,pos_x,pos_y").eq("org_id", orgId).order("name");
  if (componentsResult.error) throw new Error(componentsResult.error.message);
  const comps = (componentsResult.data ?? []) as Component[];
  const ids = comps.map((component) => component.id);
  const [dependenciesResult, connectionsResult] = await Promise.all([
    ids.length ? supabase.from("dependencies").select("id,component_id,depends_on_id").eq("org_id", orgId).in("component_id", ids).in("depends_on_id", ids) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("topology_connections").select("*").eq("org_id", orgId).in("source_component_id", ids).in("target_component_id", ids) : Promise.resolve({ data: [] }),
  ]);
  const positions = defaultPositions(comps);
  const items = comps.map((component) => ({
    id: component.id, name: component.name, type: component.type, criticality: component.criticality, status: component.status,
    ip_address: component.ip_address, location: component.location, ...positions[component.id],
  }));
  const editable = canEdit(role);
  return <>
    <div className="page-heading"><div><p className="eyebrow">Infrastructure map · {environment === "demo" ? "Demo-omgeving" : "Productieomgeving"}</p><h1>Topologie</h1><p className="lead mb-0">{environment === "demo" ? "Fictieve fysieke en logische infrastructuur." : comps.length ? "Werkelijke productie-infrastructuur." : "Werkelijke productie-infrastructuur, nog zonder aangesloten apparaten."}</p></div></div>
    {environment === "production" && !comps.length && <EmptyProduction role={role} />}
    {editable && <TopologyInventoryForm devices={comps.map(({ id, name, type }) => ({ id, name, type }))} />}
    <Topology components={items} deps={(dependenciesResult.data ?? []) as Dep[]} connections={(connectionsResult.data ?? []) as TopologyConnection[]} editable={editable} />
  </>;
}
