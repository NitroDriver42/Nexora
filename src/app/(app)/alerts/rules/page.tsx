import Icon from "@/components/Icon";
import Status from "@/components/Status";
import ActionForm, { ActionButton, RowAction } from "@/components/ActionForm";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { TYPES } from "@/lib/types";
import { ALERT_SEVERITY, RULE_TYPES, alertSeverity, formatMinutes, isRuleType, type RuleType } from "@/lib/alerts";
import { createRule, deleteRule, updateRule } from "../actions";
import { getT } from "@/lib/i18n/server";

type Rule = {
  id: string; rule_type: string; name: string; severity: string; threshold: number | null; duration_minutes: number;
  scope_type: string; scope_component_type: string | null; scope_location_id: string | null; enabled: boolean; default_key: string | null;
};

const scopeValue = (rule: Pick<Rule, "scope_type" | "scope_component_type" | "scope_location_id">) =>
  rule.scope_type === "component_type" ? `type:${rule.scope_component_type}` : rule.scope_type === "location" ? `location:${rule.scope_location_id}` : "all";

async function ScopeSelect({ id, value, locations }: { id: string; value: string; locations: { id: string; name: string }[] }) {
  const t = await getT();
  return <select id={id} name="scope" defaultValue={value} className="input">
    <option value="all">{t("Alle apparaten")}</option>
    <optgroup label={t("Type")}>{Object.entries(TYPES).map(([key, label]) => <option key={key} value={`type:${key}`}>{t(label)}</option>)}</optgroup>
    {locations.length > 0 && <optgroup label={t("Locatie")}>{locations.map((l) => <option key={l.id} value={`location:${l.id}`}>{l.name}</option>)}</optgroup>}
  </select>;
}

/** Velden die bij elk regeltype horen; drempel en duur alleen als het type ze gebruikt. */
async function RuleFields({ type, rule, prefix, locations }: { type: RuleType; rule?: Rule; prefix: string; locations: { id: string; name: string }[] }) {
  const t = await getT();
  const spec = RULE_TYPES[type];
  return <div className="grid gap-3 sm:grid-cols-2">
    <div><label htmlFor={`${prefix}-name`}>{t("Naam")}</label><input id={`${prefix}-name`} name="name" required maxLength={120} defaultValue={rule?.name ?? t(spec.label)} className="input mt-1" /></div>
    <div><label htmlFor={`${prefix}-severity`}>{t("Ernst")}</label>
      <select id={`${prefix}-severity`} name="severity" defaultValue={rule?.severity ?? "warning"} className="input mt-1">
        <option value="warning">{t("Waarschuwing")}</option><option value="critical">{t("Kritiek")}</option>
      </select></div>
    {spec.threshold && <div><label htmlFor={`${prefix}-threshold`}>{t(spec.threshold.label)}</label>
      <input id={`${prefix}-threshold`} name="threshold" type="number" required min={spec.threshold.min} max={spec.threshold.max} step={type === "cert_expiring" ? 1 : 0.1}
        defaultValue={rule?.threshold ?? (type === "cert_expiring" ? 30 : 90)} className="input mt-1" /></div>}
    {spec.duration && <div><label htmlFor={`${prefix}-duration`}>{t("Minimale duur (minuten)")}</label>
      <input id={`${prefix}-duration`} name="duration" type="number" min={0} max={1440} defaultValue={rule?.duration_minutes ?? 15} className="input mt-1" aria-describedby={`${prefix}-duration-help`} />
      <p id={`${prefix}-duration-help`} className="mt-1 text-xs text-mu">{t("Zo lang moet het probleem duren voordat er een alert komt.")}</p></div>}
    <div className={spec.threshold && spec.duration ? "sm:col-span-2" : ""}><label htmlFor={`${prefix}-scope`}>{t("Geldt voor")}</label><div className="mt-1"><ScopeSelect id={`${prefix}-scope`} value={rule ? scopeValue(rule) : "all"} locations={locations} /></div></div>
  </div>;
}

export default async function AlertRules({ searchParams }: { searchParams: Promise<{ nieuw?: string }> }) {
  const { nieuw } = await searchParams;
  const [{ supabase, orgId, role }, t] = await Promise.all([getContext(), getT()]);
  const admin = role === "admin";
  const [rulesResult, locationsResult] = await Promise.all([
    supabase.from("alert_rules").select("id,rule_type,name,severity,threshold,duration_minutes,scope_type,scope_component_type,scope_location_id,enabled,default_key").eq("org_id", orgId).order("created_at").order("name"),
    supabase.from("locations").select("id,name").eq("org_id", orgId).order("name"),
  ]);
  if (rulesResult.error) {
    await logError("alert_rules.load_failed", rulesResult.error);
    throw new Error(t("De alertregels konden niet worden geladen."));
  }
  const rules = (rulesResult.data ?? []) as Rule[];
  const locations = (locationsResult.data ?? []) as { id: string; name: string }[];
  const locationName = Object.fromEntries(locations.map((l) => [l.id, l.name]));
  const newType: RuleType = nieuw && isRuleType(nieuw) ? nieuw : "cpu_high";
  const scopeLabel = (rule: Rule) => rule.scope_type === "component_type" ? t("Type: {type}", { type: TYPES[rule.scope_component_type ?? ""] ? t(TYPES[rule.scope_component_type ?? ""]) : rule.scope_component_type ?? "" })
    : rule.scope_type === "location" ? t("Locatie: {location}", { location: locationName[rule.scope_location_id ?? ""] ?? t("onbekend") }) : t("Alle apparaten");
  const condition = (rule: Rule) => {
    if (!isRuleType(rule.rule_type)) return rule.rule_type;
    const spec = RULE_TYPES[rule.rule_type];
    const parts = [spec.threshold ? t("{label}: {value} {unit}", { label: t(spec.threshold.label).replace(/ \(.*\)$/, ""), value: rule.threshold == null ? "" : t.num(rule.threshold), unit: spec.threshold.unit === "%" ? "%" : t("dagen") }) : t(spec.label)];
    if (spec.duration && rule.duration_minutes > 0) parts.push(t("minstens {duration}", { duration: formatMinutes(rule.duration_minutes, t) }));
    return parts.join(" · ");
  };

  return <>
    <p className="text-sm text-mu">{t("Elke regel geldt per apparaat. Per regel en apparaat is er hoogstens één open alert; komt een probleem binnen een uur terug, dan gaat dezelfde alert weer open.")}
      {!admin && t(" Alleen beheerders kunnen regels wijzigen.")}</p>

    {admin && <details className="panel" open={!!nieuw}>
      <summary className="panel-head cursor-pointer"><span className="inline-flex items-center gap-2 font-semibold"><Icon name="plus" />{t("Regel toevoegen")}</span></summary>
      <div className="space-y-3 p-3 text-sm">
        <form className="flex flex-wrap items-end gap-2" aria-label={t("Regeltype kiezen")}>
          <div><label htmlFor="nieuw-type">{t("Type")}</label>
            <select id="nieuw-type" name="nieuw" defaultValue={newType} className="input mt-1 w-auto">
              {(Object.keys(RULE_TYPES) as RuleType[]).map((type) => <option key={type} value={type}>{t(RULE_TYPES[type].label)}</option>)}
            </select></div>
          <button className="btn">{t("Kies type")}</button>
        </form>
        <p className="text-xs text-mu">{t(RULE_TYPES[newType].help)}</p>
        <ActionForm action={createRule} className="space-y-3">
          <input type="hidden" name="rule_type" value={newType} />
          <RuleFields type={newType} prefix="nieuw" locations={locations} />
          <ActionButton className="btn-primary">{t("Regel toevoegen")}</ActionButton>
        </ActionForm>
      </div>
    </details>}

    <div className="panel overflow-x-auto"><table className="data-table min-w-[720px]">
      <thead><tr><th scope="col">{t("Regel")}</th><th scope="col">{t("Voorwaarde")}</th><th scope="col">{t("Ernst")}</th><th scope="col">{t("Geldt voor")}</th><th scope="col">{t("Aan")}</th></tr></thead>
      <tbody>{rules.map((rule) => <tr key={rule.id} className={rule.enabled ? "" : "text-mu"}>
        <td>
          <span className="font-medium">{rule.name}</span>{rule.default_key && <span className="sub">{t("Standaardregel")}</span>}
          {admin && isRuleType(rule.rule_type) && <details className="mt-2">
            <summary className="cursor-pointer text-sm text-ac">{t("Wijzigen")}</summary>
            <ActionForm action={updateRule} className="mt-2 space-y-3 text-sm">
              <input type="hidden" name="id" value={rule.id} />
              <RuleFields type={rule.rule_type} rule={rule} prefix={`r-${rule.id}`} locations={locations} />
              <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={rule.enabled} />{t("Regel staat aan")}</label>
              <ActionButton className="btn-primary">{t("Opslaan")}</ActionButton>
            </ActionForm>
            <div className="mt-2"><RowAction action={deleteRule} id={rule.id} label={t("Regel verwijderen")} busyLabel={t("Bezig…")} className="text-xs text-da hover:underline"
              confirm={t("Weet je zeker dat je \"{name}\" wilt verwijderen? Openstaande alerts van deze regel worden gesloten.", { name: rule.name })} /></div>
          </details>}
        </td>
        <td>{condition(rule)}</td>
        <td><Status severity={alertSeverity(rule.severity)} label={ALERT_SEVERITY[rule.severity] ? t(ALERT_SEVERITY[rule.severity]) : rule.severity} /></td>
        <td>{scopeLabel(rule)}</td>
        <td>{rule.enabled ? t("Aan") : t("Uit")}</td>
      </tr>)}
      {!rules.length && <tr><td colSpan={5} className="text-mu">{t("Er zijn geen alertregels.")} {admin ? t("Voeg hierboven een regel toe.") : ""}</td></tr>}
      </tbody>
    </table></div>
  </>;
}
