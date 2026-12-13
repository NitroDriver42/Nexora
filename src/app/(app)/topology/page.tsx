import { getContext } from "@/lib/org";
import { defaultPositions } from "@/lib/graph";
import { parseHealth, toHealth } from "@/lib/health";
import { ALLOWED, isUuid } from "@/lib/validate";
import { parseGroupMode } from "@/lib/topology";
import { canEdit, type Component, type Dep, type TopologyConnection } from "@/lib/types";
import TopologyInventoryForm from "./TopologyInventoryForm";
import Topology, { type TopologyView } from "./Topology";
import EmptyProduction from "@/components/EmptyProduction";
import { getT } from "@/lib/i18n/server";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  const componentsResult = await supabase.from("device_overview").select("id,name,type,criticality,health,ip_address,location,pos_x,pos_y").eq("org_id", orgId).order("name");
  if (componentsResult.error) throw new Error(componentsResult.error.message);
  const comps = (componentsResult.data ?? []) as unknown as (Component & { health: string | null })[];
  const ids = comps.map((component) => component.id);
  const [dependenciesResult, connectionsResult] = await Promise.all([
    ids.length ? supabase.from("dependencies").select("id,component_id,depends_on_id").eq("org_id", orgId) : Promise.resolve({ data: [], error: null }),
    ids.length ? supabase.from("topology_connections").select("*").eq("org_id", orgId) : Promise.resolve({ data: [], error: null }),
  ]);
  if (dependenciesResult.error) throw new Error(dependenciesResult.error.message);
  if (connectionsResult.error) throw new Error(connectionsResult.error.message);
  const positions = defaultPositions(comps);
  const items = comps.map((component) => ({
    id: component.id, name: component.name, type: component.type, criticality: component.criticality, health: toHealth(component.health),
    ip_address: component.ip_address, location: component.location, ...positions[component.id],
  }));
  const type = one(raw.type), focus = one(raw.focus);
  const initial: TopologyView = {
    q: one(raw.q).slice(0, 100),
    type: ALLOWED.componentType.has(type) ? type : "all",
    status: parseHealth(one(raw.status)) || "all",
    group: parseGroupMode(one(raw.groep)),
    focus: isUuid(focus) ? focus : null,
  };
  const editable = canEdit(role);
  return <>
    <div className="page-heading"><div><p className="page-kicker">{t("Infrastructuur")}</p><h1>{t("Topologie")}</h1><p className="lead mb-0">{environment === "demo" ? t("Fictieve fysieke en logische infrastructuur.") : comps.length ? t("Werkelijke productie-infrastructuur.") : t("Werkelijke productie-infrastructuur, nog zonder aangesloten apparaten.")}</p></div></div>
    {environment === "production" && !comps.length && <EmptyProduction role={role} />}
    {editable && <TopologyInventoryForm devices={comps.map(({ id, name, type }) => ({ id, name, type }))} environment={environment} />}
    <Topology components={items} deps={(dependenciesResult.data ?? []) as Dep[]} connections={(connectionsResult.data ?? []) as TopologyConnection[]} editable={editable} initial={initial} />
  </>;
}
