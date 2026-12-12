import Link from "next/link";
import PageHeader from "@/components/PageHeader";
import { getContext } from "@/lib/org";
import { deviceHref } from "@/lib/routes";
import { CRIT, PRIO_ORDER, RISK_STATUS, canEdit, tone, type Finding, type Risk } from "@/lib/types";
import { addRisk, setRiskStatus } from "../actions";

const rail = (priority: string) => (priority === "critical" ? "critical" : priority === "high" ? "warning" : undefined);

export default async function Risks() {
  const { supabase, orgId, role } = await getContext();
  const [c, f, r] = await Promise.all([
    supabase.from("components").select("id,name").eq("org_id", orgId).order("name"),
    supabase.from("risk_findings").select("*").eq("org_id", orgId),
    supabase.from("risks").select("*").eq("org_id", orgId).order("created_at", { ascending: false }),
  ]);
  const comps = (c.data ?? []) as { id: string; name: string }[];
  const visibleIds = new Set(comps.map((component) => component.id));
  const name = (id: string | null) => comps.find((x) => x.id === id)?.name ?? "Algemeen";
  const device = (id: string | null) => id && visibleIds.has(id) ? <Link href={deviceHref(id)}>{name(id)}</Link> : <span className="text-mu">{name(id)}</span>;
  const findings = ((f.data ?? []) as Finding[])
    .filter((finding) => visibleIds.has(finding.component_id))
    .sort((a, b) => PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority]);
  const risks = ((r.data ?? []) as Risk[])
    .filter((risk) => risk.component_id === null || visibleIds.has(risk.component_id));
  const editor = canEdit(role);
  const byPriority = (priority: string) => findings.filter((finding) => finding.priority === priority).length;
  const openRisks = risks.filter((risk) => risk.status === "open" || risk.status === "in_progress").length;

  return (
    <div className="space-y-5">
      <PageHeader section="Opvolging" title="Risico's" description="Regelrisico’s verdwijnen vanzelf zodra je de gegevens aanpast. Handmatige risico’s volg je zelf op." />
      <dl className="facts is-count">
        <div><dt>Kritiek, door regels</dt><dd className="font-mono">{byPriority("critical")}</dd></div>
        <div><dt>Hoog, door regels</dt><dd className="font-mono">{byPriority("high")}</dd></div>
        <div><dt>Normaal, door regels</dt><dd className="font-mono">{byPriority("normal")}</dd></div>
        <div><dt>Handmatig, nog open</dt><dd className="font-mono">{openRisks} van {risks.length}</dd></div>
      </dl>

      {editor && (
        <form action={addRisk} className="filter-bar md:grid-cols-[minmax(9rem,12rem)_minmax(12rem,1fr)_auto_minmax(10rem,1fr)_auto]" aria-label="Risico toevoegen">
          <select name="component" className="input" aria-label="Component"><option value="">Algemeen</option>{comps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <input name="title" required placeholder="Risico, bv. Back-up niet getest" className="input" aria-label="Titel" />
          <select name="priority" className="input w-auto" aria-label="Prioriteit">{Object.entries(CRIT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input name="recommendation" placeholder="Aanbeveling" className="input" aria-label="Aanbeveling" />
          <button className="btn-primary justify-center">Risico toevoegen</button>
        </form>
      )}

      <section className="panel" aria-labelledby="risk-findings">
        <div className="panel-head"><h2 id="risk-findings">Gevonden door regels<span className="count">{findings.length}</span></h2><span className="text-xs text-mu">Afgeleid uit de inventaris</span></div>
        {findings.length ? <div className="overflow-x-auto"><table className="data-table min-w-[760px]">
          <thead><tr><th scope="col">Prioriteit</th><th scope="col">Risico</th><th scope="col">Apparaat</th><th scope="col">Aanbeveling</th></tr></thead>
          <tbody>{findings.map((x) => <tr key={x.component_id + x.rule_key} data-sev={rail(x.priority)}>
            <td><span className={`tag ${tone(x.priority)}`}>{CRIT[x.priority]}</span></td>
            <td><span className="font-medium">{x.title}</span><span className="sub">{x.description}</span></td>
            <td className="whitespace-nowrap">{device(x.component_id)}</td>
            <td>{x.recommendation}</td>
          </tr>)}</tbody>
        </table></div> : <p className="panel-body text-sm text-mu">Geen bevindingen.</p>}
      </section>

      <section className="panel" aria-labelledby="risk-manual">
        <div className="panel-head"><h2 id="risk-manual">Handmatig geregistreerd<span className="count">{risks.length}</span></h2></div>
        {risks.length ? <div className="overflow-x-auto"><table className="data-table min-w-[760px]">
          <thead><tr><th scope="col">Prioriteit</th><th scope="col">Risico</th><th scope="col">Apparaat</th><th scope="col">Status</th></tr></thead>
          <tbody>{risks.map((x) => <tr key={x.id} data-sev={x.status === "open" || x.status === "in_progress" ? rail(x.priority) : undefined}>
            <td><span className={`tag ${tone(x.priority)}`}>{CRIT[x.priority]}</span></td>
            <td><span className="font-medium">{x.title}</span>{x.recommendation && <span className="sub">{x.recommendation}</span>}</td>
            <td className="whitespace-nowrap">{device(x.component_id)}</td>
            <td>{editor ? (
              <form action={setRiskStatus} className="flex gap-2"><input type="hidden" name="id" value={x.id} />
                <select name="status" defaultValue={x.status} className="input w-auto" aria-label={`Status van ${x.title}`}>{Object.entries(RISK_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <button className="btn">Opslaan</button></form>
            ) : <span className="tag">{RISK_STATUS[x.status]}</span>}</td>
          </tr>)}</tbody>
        </table></div> : <p className="panel-body text-sm text-mu">Nog geen handmatige risico’s.</p>}
      </section>
    </div>
  );
}
