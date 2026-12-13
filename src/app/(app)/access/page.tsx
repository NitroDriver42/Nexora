import { getContext } from "@/lib/org";
import type { Role } from "@/lib/types";
import { logError } from "@/lib/log";
import { updateMemberRole } from "../actions";
import RemoveMemberButton from "./RemoveMemberButton";
import { InviteForm, NewLinkButton } from "./InviteForm";
import { memberAccounts, memberStatus } from "@/lib/invite";
import { getT } from "@/lib/i18n/server";
import { m, type Msg } from "@/lib/i18n";

type MemberRow = {
  user_id: string;
  role: Role;
  created_at: string;
  profiles: { full_name: string | null } | { full_name: string | null }[] | null;
};
/** Eén lid zoals de pagina het toont. email en invited alleen voor beheerders (org_member_accounts, ADR 0023). */
type Member = { user_id: string; role: Role; created_at: string; name: string | null; email?: string; invited?: boolean };

const ROLE_LABEL: Record<Role, Msg> = {
  admin: m("Beheerder"),
  engineer: m("Engineer"),
  viewer: m("Alleen lezen"),
};

const PERMISSIONS: { area: Msg; admin: Msg; engineer: Msg; viewer: Msg }[] = [
  { area: "Inventaris, topologie en risico's", admin: "Bekijken en wijzigen", engineer: "Bekijken en wijzigen", viewer: "Alleen bekijken" },
  { area: "Auditlog", admin: "Bekijken", engineer: "Bekijken", viewer: "Geen toegang" },
  { area: "Automatiseringsregels en voorstellen", admin: "Bekijken, uitvoeren en beoordelen", engineer: "Bekijken", viewer: "Bekijken" },
  { area: "Organisatie-instellingen en leden", admin: "Beheren", engineer: "Bekijken", viewer: "Bekijken" },
  { area: "AI-assistent", admin: "Gebruiken", engineer: "Gebruiken", viewer: "Gebruiken" },
];

const VALID_ROLES = new Set<Role>(["admin", "engineer", "viewer"]);

export default async function Access({ searchParams }: { searchParams: Promise<{ q?: string; role?: string }> }) {
  const filters = await searchParams;
  const query = (filters.q ?? "").trim().slice(0, 100).toLowerCase();
  const selectedRole = VALID_ROLES.has(filters.role as Role) ? filters.role as Role : "all";
  // Leden horen bij de productie-organisatie; de demo-omgeving volgt die rechten (ADR 0001).
  const [{ supabase, productionOrg, environment, role, user }, t] = await Promise.all([getContext(), getT()]);
  // Beheerders zien e-mailadres en inlogstand; de anderen naam en account-ID (profiles bevat geen e-mailadres).
  let members: Member[];
  if (role === "admin") {
    const { data, error } = await supabase.rpc("org_member_accounts", { p_org: productionOrg.id });
    if (error) { await logError("access.members_load_failed", error); throw new Error(t("De ledenlijst kon niet worden geladen.")); }
    members = memberAccounts(data).map((row) => ({ user_id: row.user_id, role: row.role as Role, created_at: row.member_since, name: row.full_name, email: row.email, invited: memberStatus(row) === "invited" }));
  } else {
    const { data, error } = await supabase.from("memberships")
      .select("user_id,role,created_at,profiles(full_name)")
      .eq("org_id", productionOrg.id)
      .order("created_at");
    if (error) { await logError("access.members_load_failed", error); throw new Error(t("De ledenlijst kon niet worden geladen.")); }
    members = ((data ?? []) as unknown as MemberRow[]).map((row) => {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return { user_id: row.user_id, role: row.role, created_at: row.created_at, name: profile?.full_name ?? null };
    });
  }
  const invitedCount = members.filter((member) => member.invited).length;
  const admins = members.filter((member) => member.role === "admin").length;
  const engineers = members.filter((member) => member.role === "engineer").length;
  const viewers = members.filter((member) => member.role === "viewer").length;
  const visibleMembers = members.filter((member) => (selectedRole === "all" || member.role === selectedRole)
    && (!query || `${member.name ?? ""} ${member.email ?? ""} ${member.user_id}`.toLowerCase().includes(query)));

  return <>
    <div className="page-heading">
      <div>
        <p className="page-kicker">{t("Beheer")}</p>
        <h1>{t("Toegang en rechten")}</h1>
        <p className="lead mb-0">{t("Accounts, rollen en de rechten die binnen deze organisatie gelden.")}{environment === "demo" && t(" Dezelfde leden en rollen gelden in de demo-omgeving.")}</p>
      </div>
    </div>

    <div className="stat-grid mt-4">
      <div className="stat-card"><div className="stat-label">{t("Accounts")}</div><div className="stat-value">{members.length}</div><div className="stat-note">{t("leden van deze organisatie")}</div></div>
      <div className="stat-card"><div className="stat-label">{t("Beheerders")}</div><div className="stat-value">{admins}</div><div className="stat-note">{t("organisatie en toegang beheren")}</div></div>
      <div className="stat-card"><div className="stat-label">{t("Engineers")}</div><div className="stat-value">{engineers}</div><div className="stat-note">{t("infrastructuur bewerken")}</div></div>
      <div className="stat-card"><div className="stat-label">{t("Alleen lezen")}</div><div className="stat-value">{viewers}</div><div className="stat-note">{t("gegevens bekijken")}</div></div>
    </div>

    <section className="card mt-4">
      <div className="page-heading mb-3">
        <div><p className="section-kicker">{t("Accounts")}</p><h2>{t("Leden van de organisatie")}</h2></div>
        <span className="tag">{role === "admin" ? t("Rollen beheren") : t("Alleen beheerders kunnen rollen wijzigen")}</span>
      </div>
      {role === "admin" && <div className="invite-block">
        <h3>{t("Iemand uitnodigen")}</h3>
        <p className="text-sm text-mu">{t("Heeft de persoon nog geen account, dan maakt NEXORA er een aan en krijg je een uitnodigingslink om door te geven. Bestaat het account al, dan wordt het meteen lid.")}</p>
        <InviteForm />
      </div>}
      <form method="get" className="mb-3 grid gap-2 sm:grid-cols-[minmax(12rem,1fr)_auto_auto]">
        <input name="q" defaultValue={filters.q} maxLength={100} placeholder={role === "admin" ? t("Zoek op naam, e-mailadres of account-ID") : t("Zoek op naam of account-ID")} className="input" aria-label={t("Zoek account")} />
        <select name="role" defaultValue={selectedRole} className="input w-auto" aria-label={t("Filter op rol")}>
          <option value="all">{t("Alle rollen")}</option>
          {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </select>
        <button className="btn">{t("Filter accounts")}</button>
      </form>
      <p className="mb-2 text-xs text-mu">{t("{shown} van {total} accounts", { shown: visibleMembers.length, total: members.length })}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead><tr><th className="th">{t("Account")}</th>{role === "admin" ? <th className="th">{t("Status")}</th> : <th className="th">{t("Account-ID")}</th>}<th className="th">{t("Rol")}</th><th className="th">{t("Lid sinds")}</th>{role === "admin" && <th className="th">{t("Beheer")}</th>}</tr></thead>
          <tbody>
            {visibleMembers.map((member) => {
              const label = member.name || member.email || member.user_id;
              const isLastAdmin = member.role === "admin" && admins === 1;
              const isCurrentUser = member.user_id === user.id;
              return <tr key={member.user_id}>
                <td className="td"><span className="font-medium">{member.name || t("Naam niet ingesteld")}</span>{member.email && <span className="block font-mono text-xs text-mu">{member.email}</span>}</td>
                {role === "admin"
                  ? <td className="td">{member.invited ? <span className="tag tag-wa">{t("Uitgenodigd")}</span> : <span className="tag tag-ok">{t("Actief")}</span>}</td>
                  : <td className="td font-mono text-xs text-mu">{member.user_id}</td>}
                <td className="td"><span className="tag">{t(ROLE_LABEL[member.role])}</span></td>
                <td className="td whitespace-nowrap">{t.date(member.created_at)}</td>
                {role === "admin" && <td className="td">
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={updateMemberRole} className="flex items-center gap-2">
                      <input type="hidden" name="user_id" value={member.user_id} />
                      <select name="role" defaultValue={member.role} disabled={isLastAdmin} className="input w-auto" aria-label={t("Rol voor {name}", { name: label })} title={isLastAdmin ? t("De organisatie moet minstens één beheerder houden.") : undefined}>
                        {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
                      </select>
                      <button className="btn" disabled={isLastAdmin}>{t("Opslaan")}</button>
                    </form>
                    {member.invited && <NewLinkButton userId={member.user_id} />}
                    <RemoveMemberButton userId={member.user_id} name={label} disabled={isCurrentUser || isLastAdmin} invited={member.invited} />
                  </div>
                </td>}
              </tr>;
            })}
            {!visibleMembers.length && <tr><td className="td text-mu" colSpan={role === "admin" ? 5 : 4}>{members.length ? t("Geen accounts gevonden voor deze filters.") : t("Geen organisatieleden gevonden.")}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-mu">{role === "admin"
        ? (invitedCount ? t.plural(invitedCount, "1 uitnodiging staat nog open: die persoon heeft nog niet ingelogd.", "{n} uitnodigingen staan nog open: die personen hebben nog niet ingelogd.") + " " : "") + t("Alleen beheerders zien e-mailadressen. Je kunt je eigen toegang niet intrekken, en de database beschermt de laatste beheerder tegen verwijderen of demotie.")
        : t("Alleen beheerders zien e-mailadressen; accounts worden met naam en ID getoond.")}</p>
    </section>

    <section className="card mt-4">
      <p className="section-kicker">{t("Rechtenmatrix")}</p>
      <h2 className="mb-3">{t("Wat kan iedere rol?")}</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead><tr><th className="th">{t("Onderdeel")}</th><th className="th">{t("Beheerder")}</th><th className="th">{t("Engineer")}</th><th className="th">{t("Alleen lezen")}</th></tr></thead>
          <tbody>{PERMISSIONS.map((permission) => <tr key={permission.area}>
            <td className="td font-medium">{t(permission.area)}</td>
            <td className="td">{t(permission.admin)}</td>
            <td className="td">{t(permission.engineer)}</td>
            <td className="td">{t(permission.viewer)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-mu">{t("Toegang wordt op databaseniveau gecontroleerd: leden zien alleen gegevens van hun eigen organisatie. Automatisering uitvoeren en voorstellen goedkeuren is alleen toegestaan voor beheerders.")}</p>
    </section>

    <section className="mt-4">
      <p className="section-kicker">{t("Beveiligingsbeleid")}</p>
      <h2 className="mb-3">{t("Hoe toegang wordt afgeschermd")}</h2>
      <div className="grid gap-3 md:grid-cols-2">
        <article className="card">
          <h3 className="text-sm font-bold">{t("Scheiding per organisatie")}</h3>
          <p className="mt-1 text-sm text-mu">{t("Row Level Security controleert bij databaseverzoeken of een account lid is van de betreffende organisatie. Een lidmaatschap geeft geen toegang tot gegevens van andere organisaties.")}</p>
        </article>
        <article className="card">
          <h3 className="text-sm font-bold">{t("Wijzigingen op basis van rol")}</h3>
          <p className="mt-1 text-sm text-mu">{t("Beheerders en engineers mogen infrastructuurgegevens wijzigen. Alleen beheerders mogen leden en rollen beheren, organisatie-instellingen wijzigen en automatisering uitvoeren of voorstellen beoordelen.")}</p>
        </article>
        <article className="card">
          <h3 className="text-sm font-bold">{t("Audit en verantwoording")}</h3>
          <p className="mt-1 text-sm text-mu">{t("Beheerders en engineers kunnen de auditlog lezen. Wijzigingen aan leden en infrastructuur worden door database-triggers vastgelegd; de auditlog is niet rechtstreeks schrijfbaar via de app.")}</p>
        </article>
        <article className="card">
          <h3 className="text-sm font-bold">{t("Accountbeheer")}</h3>
          <p className="mt-1 text-sm text-mu">{t("Er is geen openbare registratie: een beheerder nodigt nieuwe accounts uit met een link die 24 uur geldig is. Toegang intrekken haalt het lidmaatschap weg; een uitnodiging die nooit is gebruikt, verdwijnt met account en al.")}</p>
        </article>
      </div>
    </section>
  </>;
}
