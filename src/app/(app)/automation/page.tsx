import Link from "next/link";
import PageHeader from "@/components/PageHeader";
import Status from "@/components/Status";
import { getContext } from "@/lib/org";
import { deviceHref } from "@/lib/routes";
import { AUTOMATION_ACTIONS, AUTOMATION_STATUS, AUTOMATION_TRIGGERS, type AutomationRule, type AutomationTask } from "@/lib/types";
import { approveAll, approveTask, rejectTask, runAutomations, setRuleEnabled, simulateDiscovery } from "./actions";
import { getT } from "@/lib/i18n/server";

type ComponentName = { id: string; name: string };

export default async function Automation() {
  const [{ supabase, orgId, role }, t] = await Promise.all([getContext(), getT()]);
  const visibleComponents = await supabase.from("components").select("id,name").eq("org_id", orgId);
  const visible = (visibleComponents.data ?? []) as ComponentName[];
  const visibleIds = visible.map((component) => component.id);
  const [rulesResult, tasksResult, componentsResult] = await Promise.all([
    supabase.from("automation_rules").select("*").eq("org_id", orgId).order("name"),
    visibleIds.length ? supabase.from("automation_tasks").select("*").eq("org_id", orgId).order("created_at", { ascending: false }).limit(50) : Promise.resolve({ data: [] }),
    Promise.resolve({ data: visible }),
  ]);
  const rules = (rulesResult.data ?? []) as AutomationRule[];
  const tasks = (tasksResult.data ?? []) as AutomationTask[];
  const names = Object.fromEntries(((componentsResult.data ?? []) as ComponentName[]).map((component) => [component.id, component.name]));
  const pending = tasks.filter((task) => task.status === "pending");
  const applied = tasks.filter((task) => task.status === "applied");
  const rejected = tasks.filter((task) => task.status === "rejected");
  const admin = role === "admin";
  const device = (id: string) => names[id] ? <Link href={deviceHref(id)}>{names[id]}</Link> : <span className="text-mu">{t("Verwijderd apparaat")}</span>;
  const stamp = (at: string) => t.dateTime(at);

  return <div className="space-y-5">
    <PageHeader section={t("Opvolging")} title={t("Automatisering")} description={t("Veilige interne voorstellen op basis van de gegevens in NEXORA. Er worden nooit externe systemen aangepast.")}
      actions={admin && <>
        <form action={runAutomations}><button className="btn">{t("Regels nu uitvoeren")}</button></form>
        <form action={simulateDiscovery}><button className="btn">{t("Netwerkscan starten (gesimuleerd)")}</button></form>
        {pending.length > 0 && <form action={approveAll}><button className="btn-primary">{t("Alles goedkeuren")}</button></form>}
      </>} />
    <div>
      <dl className="facts is-count">
        <div><dt>{t("Wacht op goedkeuring")}</dt><dd className={`font-mono ${pending.length ? "text-wa" : ""}`}>{pending.length}</dd></div>
        <div><dt>{t("Uitgevoerd")}</dt><dd className="font-mono">{applied.length}</dd></div>
        <div><dt>{t("Afgewezen")}</dt><dd className="font-mono">{rejected.length}</dd></div>
        <div><dt>{t("Actieve regels")}</dt><dd className="font-mono">{t("{active} van {total}", { active: rules.filter((rule) => rule.enabled).length, total: rules.length })}</dd></div>
      </dl>
      <p className="mt-1.5 text-xs text-mu">{t("Tellingen over de laatste {n} voorstellen.", { n: tasks.length })}</p>
    </div>
    {!admin && <p className="text-sm text-mu">{t("Alleen beheerders kunnen regels uitvoeren, simulaties starten en voorstellen beoordelen.")}</p>}

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
      <section className="panel min-w-0 self-start" aria-labelledby="auto-pending">
        <div className="panel-head"><h2 id="auto-pending">{t("Wachtende voorstellen")}<span className="count">{pending.length}</span></h2></div>
        {pending.length ? <div className="overflow-x-auto"><table className="data-table min-w-[640px]">
          <thead><tr><th scope="col">{t("Voorstel")}</th><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Aangemaakt")}</th>{admin && <th scope="col"><span className="sr-only">{t("Besluit")}</span></th>}</tr></thead>
          <tbody>{pending.map((task) => <tr key={task.id} data-sev="warning">
            <td><span className="font-medium">{task.title}</span>{task.detail && <span className="sub">{task.detail}</span>}</td>
            <td className="whitespace-nowrap">{device(task.component_id)}</td>
            <td className="whitespace-nowrap font-mono text-xs">{stamp(task.created_at)}</td>
            {admin && <td><div className="flex justify-end gap-2">
              <form action={approveTask}><input type="hidden" name="id" value={task.id} /><button className="btn-primary">{t("Goedkeuren")}</button></form>
              <form action={rejectTask}><input type="hidden" name="id" value={task.id} /><button className="btn">{t("Afwijzen")}</button></form>
            </div></td>}
          </tr>)}</tbody>
        </table></div> : <p className="panel-body text-sm text-mu">{t("Geen wachtende voorstellen.")}</p>}
      </section>

      <section className="panel min-w-0 self-start" aria-labelledby="auto-rules">
        <div className="panel-head"><h2 id="auto-rules">{t("Regels")}<span className="count">{rules.length}</span></h2></div>
        {rules.length ? <ul className="flow-list">{rules.map((rule) => <li key={rule.id}>
          <span className="font-medium">{rule.name}</span>
          <small>{AUTOMATION_TRIGGERS[rule.trigger_key] ? t(AUTOMATION_TRIGGERS[rule.trigger_key]) : rule.trigger_key} → {AUTOMATION_ACTIONS[rule.action_key] ? t(AUTOMATION_ACTIONS[rule.action_key]) : rule.action_key} · {rule.requires_approval ? t("eerst goedkeuren") : t("automatisch, intern")}</small>
          {admin ? <form action={setRuleEnabled} className="col-start-2 row-span-2 row-start-1 self-center"><input type="hidden" name="id" value={rule.id} /><input type="hidden" name="enabled" value={String(!rule.enabled)} /><button className="btn">{rule.enabled ? t("Pauzeren") : t("Activeren")}</button></form>
            : <span className={`tag ${rule.enabled ? "tag-ok" : ""}`}>{rule.enabled ? t("Actief") : t("Gepauzeerd")}</span>}
        </li>)}</ul> : <p className="panel-body text-sm text-mu">{t("Geen regels beschikbaar. Voer de automatiseringsmigratie uit.")}</p>}
      </section>
    </div>

    <section className="panel" aria-labelledby="auto-done">
      <div className="panel-head"><h2 id="auto-done">{t("Recent afgehandeld")}</h2><Link href="/audit">{t("Auditlog")}</Link></div>
      {applied.length || rejected.length ? <ul className="feed">{[...applied, ...rejected].slice(0, 20).map((task) => {
        const at = task.decided_at ?? task.created_at;
        return <li key={task.id}>
          <time dateTime={at}>{stamp(at)}</time>
          <span className="node"><Status severity={task.status === "rejected" ? "critical" : "ok"} label={null} /></span>
          <span>{task.title}<small>{t(AUTOMATION_STATUS[task.status])} · {names[task.component_id] ?? t("Verwijderd apparaat")}</small></span>
        </li>;
      })}</ul> : <p className="panel-body text-sm text-mu">{t("Nog geen afgehandelde voorstellen.")}</p>}
    </section>
    <p className="text-sm"><Link href="/audit" className="text-ac underline">{t("Bekijk de auditlog")}</Link> {t("voor alle vastgelegde wijzigingen.")}</p>
  </div>;
}
