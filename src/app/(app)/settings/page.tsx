import PageHeader from "@/components/PageHeader";
import { getContext } from "@/lib/org";
import { updateOrg } from "../actions";
import ThemeToggle from "@/components/ThemeToggle";
import Link from "next/link";
import { currentThemeMode } from "@/lib/theme-server";
import SubmitButton from "@/components/SubmitButton";
import { savePolicy, savePreferences } from "../alerts/actions";
import ActionForm, { ActionButton } from "@/components/ActionForm";


export default async function Settings() {
  const [{ org, role, supabase, user, productionOrg }, mode] = await Promise.all([getContext(), currentThemeMode()]);
  const [prefResult, policyResult] = await Promise.all([
    supabase.from("notification_preferences").select("enabled,min_severity,quiet_start,quiet_end").eq("user_id", user.id).eq("org_id", productionOrg.id).eq("channel", "email").maybeSingle(),
    supabase.from("notification_policies").select("enabled,min_severity").eq("org_id", productionOrg.id).maybeSingle(),
  ]);
  // Zonder eigen keuze: beheerders en engineers krijgen kritieke alerts, viewers niets (ADR 0013).
  const pref = prefResult.data ?? { enabled: role !== "viewer", min_severity: "critical", quiet_start: null, quiet_end: null };
  const policy = policyResult.data ?? { enabled: true, min_severity: "warning" };
  const admin = role === "admin";
  const s = (org.settings as Record<string, unknown> | null) ?? {};
  const dis = !admin;

  const asBool = (key: string, def = false): boolean => {
    const v = s[key];
    return typeof v === "boolean" ? v : def;
  };
  const asNum = (key: string, def: number): number => {
    const v = s[key];
    return typeof v === "number" && Number.isFinite(v) ? v : def;
  };

  return (
    <div className="space-y-5">
      <PageHeader section="Beheer" title="Instellingen" description={admin ? "Beheer je organisatie, analyseregels en leden." : "Alleen beheerders kunnen instellingen wijzigen."} />
      <div className="settings">
        <section className="settings-row" aria-labelledby="org-kop">
          <div className="settings-intro"><h2 id="org-kop">Organisatie en analyseregels</h2><p>De naam van de organisatie en welke regels risico’s vinden in de inventaris.</p></div>
          <form action={updateOrg} className="settings-body flex flex-col gap-2 text-sm">
            <label htmlFor="name">Naam</label>
            <input id="name" name="name" defaultValue={org.name} disabled={dis} className="input mt-1" />
            <label className="mt-1 flex items-center gap-2" htmlFor="r_old">
              <input id="r_old" type="checkbox" name="r_old" defaultChecked={asBool("rule_outdated")} disabled={dis} /> Waarschuw voor verouderde software
            </label>
            <label className="flex items-center gap-2" htmlFor="r_own">
              <input id="r_own" type="checkbox" name="r_own" defaultChecked={asBool("rule_no_owner")} disabled={dis} /> Waarschuw bij ontbrekende eigenaar
            </label>
            <label className="flex items-center gap-2" htmlFor="r_spof">
              <input id="r_spof" type="checkbox" name="r_spof" defaultChecked={asBool("rule_spof")} disabled={dis} /> Herken single points of failure
            </label>
            <div className="mt-1 grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="spof">SPOF-drempel (afhankelijke componenten)</label>
                <input id="spof" type="number" name="spof" min={2} defaultValue={asNum("spof_threshold", 4)} disabled={dis} className="input mt-1" /></div>
              <div><label htmlFor="cert">Certificaatwaarschuwing (dagen)</label>
                <input id="cert" type="number" name="cert" min={1} defaultValue={asNum("cert_warn_days", 30)} disabled={dis} className="input mt-1" /></div>
            </div>
            {admin && <SubmitButton className="btn-primary mt-1 self-start">Opslaan</SubmitButton>}
          </form>
        </section>
        <section className="settings-row" aria-labelledby="weergave-kop">
          <div className="settings-intro"><h2 id="weergave-kop">Weergave</h2><p>Systeem volgt de instelling van je computer. Je keuze wordt in je profiel bewaard en geldt op elk apparaat waarop je inlogt.</p></div>
          <div className="settings-body text-sm"><ThemeToggle initial={mode} /></div>
        </section>
        <section className="settings-row">
          <div className="settings-intro"><h2 id="meldingen-kop">Mijn meldingen</h2><p>Per e-mail, voor alerts in {productionOrg.name}. Verzenden is nog niet ingericht: meldingen worden klaargezet en pas verstuurd zodra e-mail is gekoppeld. Vanuit de demo gaat nooit iets weg.</p></div>
          <ActionForm action={savePreferences} className="settings-body flex flex-col gap-2 text-sm" aria-labelledby="meldingen-kop">
            <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={pref.enabled} />E-mail bij nieuwe en opgeloste alerts</label>
            <label htmlFor="pref-severity">Vanaf ernst</label>
            <select id="pref-severity" name="min_severity" defaultValue={pref.min_severity} className="input">
              <option value="critical">Alleen kritiek</option><option value="warning">Waarschuwing en kritiek</option>
            </select>
            <label className="mt-1 flex items-center gap-2"><input type="checkbox" name="quiet" defaultChecked={!!pref.quiet_start} />Stille uren</label>
            <div className="grid grid-cols-2 gap-2">
              <div><label htmlFor="quiet-start">Van</label><input id="quiet-start" name="quiet_start" type="time" defaultValue={pref.quiet_start?.slice(0, 5) ?? "22:00"} className="input mt-1" /></div>
              <div><label htmlFor="quiet-end">Tot</label><input id="quiet-end" name="quiet_end" type="time" defaultValue={pref.quiet_end?.slice(0, 5) ?? "07:00"} className="input mt-1" /></div>
            </div>
            <p className="text-xs text-mu">Waarschuwingen tijdens stille uren komen daarna; kritieke alerts gaan altijd door. Hoogstens 20 meldingen per uur.</p>
            <ActionButton className="btn-primary self-start">Opslaan</ActionButton>
          </ActionForm>
        </section>
        <section className="settings-row">
          <div className="settings-intro"><h2 id="beleid-kop">Meldingen voor de organisatie</h2><p>{admin ? "Geldt voor iedereen, boven op de eigen keuze." : "Alleen beheerders kunnen dit wijzigen."}</p></div>
          <ActionForm action={savePolicy} className="settings-body flex flex-col gap-2 text-sm" aria-labelledby="beleid-kop">
            <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={policy.enabled} disabled={dis} />Meldingen aan</label>
            <label htmlFor="policy-severity">Minimale ernst</label>
            <select id="policy-severity" name="min_severity" defaultValue={policy.min_severity} disabled={dis} className="input">
              <option value="warning">Waarschuwing en kritiek</option><option value="critical">Alleen kritiek</option>
            </select>
            {admin && <ActionButton className="btn-primary self-start">Opslaan</ActionButton>}
          </ActionForm>
        </section>
        <section className="settings-row" aria-labelledby="leden-kop">
          <div className="settings-intro"><h2 id="leden-kop">Leden</h2><p>Leden en toegangsrechten worden centraal beheerd.</p></div>
          <div className="settings-body text-sm"><Link href="/access" className="btn">Naar Toegang</Link></div>
        </section>
      </div>
    </div>
  );
}
