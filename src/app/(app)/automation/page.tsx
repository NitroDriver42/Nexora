import Link from "next/link";
import { getContext, getEnvironment } from "@/lib/org";
import { AUTOMATION_ACTIONS, AUTOMATION_STATUS, type AutomationRule, type AutomationTask } from "@/lib/types";
import { approveAll, approveTask, rejectTask, runAutomations, setRuleEnabled, simulateDiscovery } from "./actions";

type ComponentName = { id: string; name: string };

export default async function Automation({ searchParams }: { searchParams: Promise<{ env?: string }> }) {
  const { env } = await searchParams;
  const environment = await getEnvironment(env);
  const { supabase, orgId, role } = await getContext();
  const visibleComponents = await supabase.from("components").select("id,name").eq("org_id", orgId).eq("is_demo", environment === "test");
  const visible = (visibleComponents.data ?? []) as ComponentName[];
  const visibleIds = visible.map((component) => component.id);
  const [rulesResult, tasksResult, componentsResult] = await Promise.all([
    supabase.from("automation_rules").select("*").eq("org_id", orgId).order("name"),
    visibleIds.length ? supabase.from("automation_tasks").select("*").eq("org_id", orgId).in("component_id", visibleIds).order("created_at", { ascending: false }).limit(50) : Promise.resolve({ data: [] }),
    Promise.resolve({ data: visible }),
  ]);
  const rules = (rulesResult.data ?? []) as AutomationRule[];
  const tasks = (tasksResult.data ?? []) as AutomationTask[];
  const names = Object.fromEntries(((componentsResult.data ?? []) as ComponentName[]).map((component) => [component.id, component.name]));
  const pending = tasks.filter((task) => task.status === "pending");
  const applied = tasks.filter((task) => task.status === "applied");
  const rejected = tasks.filter((task) => task.status === "rejected");
  const admin = role === "admin";
  return <>
    <h1>Automatisering</h1>
    <p className="lead">Veilige interne voorstellen op basis van de gegevens in NEXORA. Er worden nooit externe systemen aangepast.</p>
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      <div className="card"><div className="text-2xl font-bold">{pending.length}</div><div className="text-xs text-mu">Wacht op goedkeuring</div></div>
      <div className="card"><div className="text-2xl font-bold">{applied.length}</div><div className="text-xs text-mu">Uitgevoerd</div></div>
      <div className="card"><div className="text-2xl font-bold">{rejected.length}</div><div className="text-xs text-mu">Afgewezen</div></div>
      <div className="card"><div className="text-2xl font-bold">{rules.filter((rule) => rule.enabled).length}</div><div className="text-xs text-mu">Actieve regels</div></div>
    </div>
    {admin && <div className="card mb-4 flex flex-wrap gap-2"><form action={runAutomations}><button className="btn">Regels nu uitvoeren</button></form><form action={simulateDiscovery}><button className="btn">Netwerkscan starten (gesimuleerd)</button></form>{pending.length > 0 && <form action={approveAll}><button className="btn-primary">Alles goedkeuren</button></form>}</div>}
    {!admin && <p className="card mb-4 text-sm text-mu">Alleen beheerders kunnen regels uitvoeren, simulaties starten en voorstellen beoordelen.</p>}
    <section className="card mb-4"><h2>Wachtende voorstellen ({pending.length})</h2>
      {pending.map((task) => <div key={task.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-ln py-3 first:border-0"><div><p className="text-sm font-bold">{task.title}</p><p className="text-sm text-mu">{task.detail}</p><p className="mt-1 text-xs text-mu">{names[task.component_id] ?? "Verwijderd apparaat"} · {new Date(task.created_at).toLocaleString("nl-NL")}</p></div>{admin && <div className="flex gap-2"><form action={approveTask}><input type="hidden" name="id" value={task.id} /><button className="btn-primary">Goedkeuren</button></form><form action={rejectTask}><input type="hidden" name="id" value={task.id} /><button className="btn">Afwijzen</button></form></div>}</div>)}
      {!pending.length && <p className="text-sm text-mu">Geen wachtende voorstellen.</p>}
    </section>
    <section className="card mb-4"><h2>Regels</h2><div className="space-y-2">{rules.map((rule) => <div key={rule.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-ln py-3 first:border-0"><div><p className="text-sm font-bold">{rule.name}</p><p className="text-xs text-mu">{AUTOMATION_ACTIONS[rule.action_key] ?? rule.action_key} · {rule.requires_approval ? "eerst goedkeuren" : "automatisch, intern"}</p></div>{admin ? <form action={setRuleEnabled}><input type="hidden" name="id" value={rule.id} /><input type="hidden" name="enabled" value={String(!rule.enabled)} /><button className="btn">{rule.enabled ? "Pauzeren" : "Activeren"}</button></form> : <span className="tag">{rule.enabled ? "Actief" : "Gepauzeerd"}</span>}</div>)}</div>
      {!rules.length && <p className="text-sm text-mu">Geen regels beschikbaar. Voer de automatiseringsmigratie uit.</p>}
    </section>
    <section className="card"><h2>Recent afgehandeld</h2><div className="space-y-2">{[...applied, ...rejected].slice(0, 20).map((task) => <div key={task.id} className="border-t border-ln py-3 first:border-0"><p className="text-sm"><span className={`tag mr-2 ${task.status === "rejected" ? "tag-da" : ""}`}>{AUTOMATION_STATUS[task.status]}</span><b>{task.title}</b></p><p className="mt-1 text-xs text-mu">{names[task.component_id] ?? "Verwijderd apparaat"} · {task.decided_at ? new Date(task.decided_at).toLocaleString("nl-NL") : new Date(task.created_at).toLocaleString("nl-NL")}</p></div>)}</div>
      {!applied.length && !rejected.length && <p className="text-sm text-mu">Nog geen afgehandelde voorstellen.</p>}
    </section>
    <p className="mt-3 text-sm"><Link href="/audit" className="text-ac underline">Bekijk de auditlog</Link> voor alle vastgelegde wijzigingen.</p>
  </>;
}
