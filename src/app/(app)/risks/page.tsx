import { getContext, getEnvironment } from "@/lib/org";
import { CRIT, PRIO_ORDER, RISK_STATUS, canEdit, tone, type Finding, type Risk } from "@/lib/types";
import { addRisk, setRiskStatus } from "../actions";

export default async function Risks({ searchParams }: { searchParams: Promise<{ env?: string }> }) {
  const { env } = await searchParams;
  const environment = await getEnvironment(env);
  const { supabase, orgId, role } = await getContext();
  const [c, f, r] = await Promise.all([
    supabase.from("components").select("id,name").eq("org_id", orgId).eq("is_demo", environment === "test").order("name"),
    supabase.from("risk_findings").select("*").eq("org_id", orgId),
    supabase.from("risks").select("*").eq("org_id", orgId).order("created_at", { ascending: false }),
  ]);
  const comps = (c.data ?? []) as { id: string; name: string }[];
  const visibleIds = new Set(comps.map((component) => component.id));
  const name = (id: string | null) => comps.find((x) => x.id === id)?.name ?? "Algemeen";
  const findings = ((f.data ?? []) as Finding[])
    .filter((finding) => visibleIds.has(finding.component_id))
    .sort((a, b) => PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority]);
  const risks = ((r.data ?? []) as Risk[])
    .filter((risk) => risk.component_id === null || visibleIds.has(risk.component_id));
  return (
    <>
      <h1>Risk &amp; Insights</h1>
      <p className="lead">Regelrisico’s verdwijnen vanzelf zodra je de gegevens aanpast. Handmatige risico’s volg je zelf op.</p>
      {canEdit(role) && (
        <form action={addRisk} className="card mb-4 flex flex-wrap gap-2">
          <select name="component" className="input w-auto" aria-label="Component"><option value="">Algemeen</option>{comps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <input name="title" required placeholder="Risico, bv. Back-up niet getest" className="input flex-1 basis-48" aria-label="Titel" />
          <select name="priority" className="input w-auto" aria-label="Prioriteit">{Object.entries(CRIT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input name="recommendation" placeholder="Aanbeveling" className="input flex-1 basis-40" aria-label="Aanbeveling" />
          <button className="btn-primary">Risico toevoegen</button>
        </form>
      )}
      <section className="card mb-4">
        <h2>Gevonden door regels ({findings.length})</h2>
        {findings.map((x) => (
          <div key={x.component_id + x.rule_key} className="border-t border-ln py-3 first:border-0">
            <p className="text-sm"><span className={`tag mr-2 ${tone(x.priority)}`}>{CRIT[x.priority]}</span><b>{x.title} – {name(x.component_id)}</b></p>
            <p className="text-sm text-mu">{x.description}</p>
            <p className="text-sm"><span className="tag mr-2">Aanbeveling</span>{x.recommendation}</p>
          </div>
        ))}
        {findings.length === 0 && <p className="text-sm text-mu">Geen bevindingen.</p>}
      </section>
      <section className="card">
        <h2>Handmatig geregistreerd ({risks.length})</h2>
        {risks.map((x) => (
          <div key={x.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-ln py-3 first:border-0">
            <div className="text-sm"><span className={`tag mr-2 ${tone(x.priority)}`}>{CRIT[x.priority]}</span><b>{x.title} – {name(x.component_id)}</b>
              {x.recommendation && <p className="text-mu">{x.recommendation}</p>}</div>
            {canEdit(role) ? (
              <form action={setRiskStatus} className="flex gap-2"><input type="hidden" name="id" value={x.id} />
                <select name="status" defaultValue={x.status} className="input w-auto" aria-label="Status">{Object.entries(RISK_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <button className="btn">Opslaan</button></form>
            ) : <span className="tag">{RISK_STATUS[x.status]}</span>}
          </div>
        ))}
        {risks.length === 0 && <p className="text-sm text-mu">Nog geen handmatige risico’s.</p>}
      </section>
    </>
  );
}
