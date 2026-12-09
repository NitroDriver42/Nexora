import { getContext } from "@/lib/org";
import { updateOrg } from "../actions";
import ThemeToggle from "@/components/ThemeToggle";
import Link from "next/link";
import { currentThemeMode } from "@/lib/theme-server";
import SubmitButton from "@/components/SubmitButton";


export default async function Settings() {
  const [{ org, role }, mode] = await Promise.all([getContext(), currentThemeMode()]);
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
    <>
      <h1>Instellingen</h1>
      <p className="lead">{admin ? "Beheer je organisatie, analyseregels en leden." : "Alleen beheerders kunnen instellingen wijzigen."}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <form action={updateOrg} className="card flex flex-col gap-2 text-sm">
          <h2>Organisatie en analyseregels</h2>
          <label htmlFor="name">Naam</label>
          <input id="name" name="name" defaultValue={org.name} disabled={dis} className="input mt-1" />
          <label className="flex items-center gap-2" htmlFor="r_old">
            <input id="r_old" type="checkbox" name="r_old" defaultChecked={asBool("rule_outdated")} disabled={dis} /> Waarschuw voor verouderde software
          </label>
          <label className="flex items-center gap-2" htmlFor="r_own">
            <input id="r_own" type="checkbox" name="r_own" defaultChecked={asBool("rule_no_owner")} disabled={dis} /> Waarschuw bij ontbrekende eigenaar
          </label>
          <label className="flex items-center gap-2" htmlFor="r_spof">
            <input id="r_spof" type="checkbox" name="r_spof" defaultChecked={asBool("rule_spof")} disabled={dis} /> Herken single points of failure
          </label>
          <label htmlFor="spof">SPOF-drempel (afhankelijke componenten)</label>
          <input id="spof" type="number" name="spof" min={2} defaultValue={asNum("spof_threshold", 4)} disabled={dis} className="input mt-1" />
          <label htmlFor="cert">Certificaatwaarschuwing (dagen)</label>
          <input id="cert" type="number" name="cert" min={1} defaultValue={asNum("cert_warn_days", 30)} disabled={dis} className="input mt-1" />
          {admin && <SubmitButton className="btn-primary self-start">Opslaan</SubmitButton>}
        </form>
        <section className="card text-sm"><h2>Weergave</h2><p className="mb-3 mt-1 text-mu">Systeem volgt de instelling van je computer. Je keuze wordt in je profiel bewaard en geldt op elk apparaat waarop je inlogt.</p><ThemeToggle initial={mode} /></section>
        <section className="card text-sm">
          <h2>Leden</h2>
          <p className="lead">Leden en toegangsrechten worden centraal beheerd.</p>
          <Link href="/access" className="btn">Naar Toegang</Link>
        </section>
      </div>
    </>
  );
}
