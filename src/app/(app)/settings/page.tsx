import PageHeader from "@/components/PageHeader";
import { getContext } from "@/lib/org";
import { updateOrg } from "../actions";
import ThemeToggle from "@/components/ThemeToggle";
import Link from "next/link";
import { currentThemeMode } from "@/lib/theme-server";
import SubmitButton from "@/components/SubmitButton";
import { savePolicy, savePreferences } from "../alerts/actions";
import ActionForm, { ActionButton } from "@/components/ActionForm";
import LanguageChoice from "@/components/LanguageChoice";
import PopupChoice from "@/components/PopupChoice";
import { currentLocale, getT } from "@/lib/i18n/server";

export default async function Settings() {
  const [{ org, role, supabase, user, productionOrg }, mode, locale, t] = await Promise.all([getContext(), currentThemeMode(), currentLocale(), getT()]);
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
      <PageHeader section={t("Beheer")} title={t("Instellingen")} description={admin ? t("Beheer je organisatie, analyseregels en leden.") : t("Alleen beheerders kunnen instellingen wijzigen.")} />
      <div className="settings">
        <section className="settings-row" aria-labelledby="org-kop">
          <div className="settings-intro"><h2 id="org-kop">{t("Organisatie en analyseregels")}</h2><p>{t("De naam van de organisatie en welke regels risico’s vinden in de inventaris.")}</p></div>
          <form action={updateOrg} className="settings-body flex flex-col gap-2 text-sm">
            <label htmlFor="name">{t("Naam")}</label>
            <input id="name" name="name" defaultValue={org.name} disabled={dis} className="input mt-1" />
            <label className="mt-1 flex items-center gap-2" htmlFor="r_old">
              <input id="r_old" type="checkbox" name="r_old" defaultChecked={asBool("rule_outdated")} disabled={dis} /> {t("Waarschuw voor verouderde software")}
            </label>
            <label className="flex items-center gap-2" htmlFor="r_own">
              <input id="r_own" type="checkbox" name="r_own" defaultChecked={asBool("rule_no_owner")} disabled={dis} /> {t("Waarschuw bij ontbrekende eigenaar")}
            </label>
            <label className="flex items-center gap-2" htmlFor="r_spof">
              <input id="r_spof" type="checkbox" name="r_spof" defaultChecked={asBool("rule_spof")} disabled={dis} /> {t("Herken single points of failure")}
            </label>
            <div className="mt-1 grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="spof">{t("SPOF-drempel (afhankelijke componenten)")}</label>
                <input id="spof" type="number" name="spof" min={2} defaultValue={asNum("spof_threshold", 4)} disabled={dis} className="input mt-1" /></div>
              <div><label htmlFor="cert">{t("Certificaatwaarschuwing (dagen)")}</label>
                <input id="cert" type="number" name="cert" min={1} defaultValue={asNum("cert_warn_days", 30)} disabled={dis} className="input mt-1" /></div>
            </div>
            {admin && <SubmitButton className="btn-primary mt-1 self-start">{t("Opslaan")}</SubmitButton>}
          </form>
        </section>
        <section className="settings-row" aria-labelledby="weergave-kop">
          <div className="settings-intro"><h2 id="weergave-kop">{t("Weergave")}</h2><p>{t("Systeem volgt de instelling van je computer. Je keuze wordt in je profiel bewaard en geldt op elk apparaat waarop je inlogt.")}</p></div>
          <div className="settings-body text-sm"><ThemeToggle initial={mode} /></div>
        </section>
        <section className="settings-row" aria-labelledby="taal-kop">
          <div className="settings-intro"><h2 id="taal-kop">{t("Taal")}</h2><p>{t("De taal van menu’s, knoppen en meldingen. Namen en teksten die in de inventaris zijn opgeslagen, blijven zoals ze zijn ingevoerd. Je keuze geldt op elk apparaat waarop je inlogt.")}</p></div>
          <div className="settings-body text-sm"><LanguageChoice initial={locale} /></div>
        </section>
        <section className="settings-row" aria-labelledby="popup-kop">
          <div className="settings-intro"><h2 id="popup-kop">{t("Meldingen in NEXORA")}</h2><p>{t("Een pop-up rechtsonder als er een alert opengaat terwijl je NEXORA open hebt. Er gaat niets naar buiten. Deze keuze geldt voor deze browser.")}</p></div>
          <div className="settings-body text-sm"><PopupChoice /></div>
        </section>
        <section className="settings-row">
          <div className="settings-intro"><h2 id="meldingen-kop">{t("Mijn meldingen")}</h2><p>{t("Per e-mail, voor alerts in {org}. Verzenden is nog niet ingericht: meldingen worden klaargezet en pas verstuurd zodra e-mail is gekoppeld. Vanuit de demo gaat nooit iets weg.", { org: productionOrg.name })}</p></div>
          <ActionForm action={savePreferences} className="settings-body flex flex-col gap-2 text-sm" aria-labelledby="meldingen-kop">
            <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={pref.enabled} />{t("E-mail bij nieuwe en opgeloste alerts")}</label>
            <label htmlFor="pref-severity">{t("Vanaf ernst")}</label>
            <select id="pref-severity" name="min_severity" defaultValue={pref.min_severity} className="input">
              <option value="critical">{t("Alleen kritiek")}</option><option value="warning">{t("Waarschuwing en kritiek")}</option>
            </select>
            <label className="mt-1 flex items-center gap-2"><input type="checkbox" name="quiet" defaultChecked={!!pref.quiet_start} />{t("Stille uren")}</label>
            <div className="grid grid-cols-2 gap-2">
              <div><label htmlFor="quiet-start">{t("Van")}</label><input id="quiet-start" name="quiet_start" type="time" defaultValue={pref.quiet_start?.slice(0, 5) ?? "22:00"} className="input mt-1" /></div>
              <div><label htmlFor="quiet-end">{t("Tot")}</label><input id="quiet-end" name="quiet_end" type="time" defaultValue={pref.quiet_end?.slice(0, 5) ?? "07:00"} className="input mt-1" /></div>
            </div>
            <p className="text-xs text-mu">{t("Waarschuwingen tijdens stille uren komen daarna; kritieke alerts gaan altijd door. Hoogstens 20 meldingen per uur.")}</p>
            <ActionButton className="btn-primary self-start">{t("Opslaan")}</ActionButton>
          </ActionForm>
        </section>
        <section className="settings-row">
          <div className="settings-intro"><h2 id="beleid-kop">{t("Meldingen voor de organisatie")}</h2><p>{admin ? t("Geldt voor iedereen, boven op de eigen keuze.") : t("Alleen beheerders kunnen dit wijzigen.")}</p></div>
          <ActionForm action={savePolicy} className="settings-body flex flex-col gap-2 text-sm" aria-labelledby="beleid-kop">
            <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={policy.enabled} disabled={dis} />{t("Meldingen aan")}</label>
            <label htmlFor="policy-severity">{t("Minimale ernst")}</label>
            <select id="policy-severity" name="min_severity" defaultValue={policy.min_severity} disabled={dis} className="input">
              <option value="warning">{t("Waarschuwing en kritiek")}</option><option value="critical">{t("Alleen kritiek")}</option>
            </select>
            {admin && <ActionButton className="btn-primary self-start">{t("Opslaan")}</ActionButton>}
          </ActionForm>
        </section>
        <section className="settings-row" aria-labelledby="leden-kop">
          <div className="settings-intro"><h2 id="leden-kop">{t("Leden")}</h2><p>{t("Leden en toegangsrechten worden centraal beheerd.")}</p></div>
          <div className="settings-body text-sm"><Link href="/access" className="btn">{t("Naar Toegang")}</Link></div>
        </section>
      </div>
    </div>
  );
}
