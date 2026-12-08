import { getContext } from "@/lib/org";
import type { Role } from "@/lib/types";
import { logError } from "@/lib/log";
import { addMember, updateMemberRole } from "../actions";
import RemoveMemberButton from "./RemoveMemberButton";

type Member = {
  user_id: string;
  role: Role;
  created_at: string;
  profiles: { full_name: string | null } | { full_name: string | null }[] | null;
};

const ROLE_LABEL: Record<Role, string> = {
  admin: "Beheerder",
  engineer: "Engineer",
  viewer: "Alleen lezen",
};

const PERMISSIONS: { area: string; admin: string; engineer: string; viewer: string }[] = [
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
  const { supabase, productionOrg, environment, role, user } = await getContext();
  const { data, error } = await supabase.from("memberships")
    .select("user_id,role,created_at,profiles(full_name)")
    .eq("org_id", productionOrg.id)
    .order("created_at");
  if (error) { await logError("access.members_load_failed", error); throw new Error("De ledenlijst kon niet worden geladen."); }
  const members = (data ?? []) as unknown as Member[];
  const admins = members.filter((member) => member.role === "admin").length;
  const engineers = members.filter((member) => member.role === "engineer").length;
  const viewers = members.filter((member) => member.role === "viewer").length;
  const visibleMembers = members.filter((member) => {
    const profile = Array.isArray(member.profiles) ? member.profiles[0] : member.profiles;
    const name = profile?.full_name ?? "";
    return (selectedRole === "all" || member.role === selectedRole)
      && (!query || `${name} ${member.user_id}`.toLowerCase().includes(query));
  });

  return <>
    <div className="page-heading">
      <div>
        <p className="eyebrow">Organisatiebeheer</p>
        <h1>Toegang en rechten</h1>
        <p className="lead mb-0">Accounts, rollen en de rechten die binnen deze organisatie gelden.{environment === "demo" && " Dezelfde leden en rollen gelden in de demo-omgeving."}</p>
      </div>
    </div>

    <div className="stat-grid mt-4">
      <div className="stat-card"><div className="stat-label">Accounts</div><div className="stat-value">{members.length}</div><div className="stat-note">leden van deze organisatie</div></div>
      <div className="stat-card"><div className="stat-label">Beheerders</div><div className="stat-value">{admins}</div><div className="stat-note">organisatie en toegang beheren</div></div>
      <div className="stat-card"><div className="stat-label">Engineers</div><div className="stat-value">{engineers}</div><div className="stat-note">infrastructuur bewerken</div></div>
      <div className="stat-card"><div className="stat-label">Alleen lezen</div><div className="stat-value">{viewers}</div><div className="stat-note">gegevens bekijken</div></div>
    </div>

    <section className="card mt-4">
      <div className="page-heading mb-3">
        <div><p className="section-kicker">Accounts</p><h2>Leden van de organisatie</h2></div>
        <span className="tag">{role === "admin" ? "Rollen beheren" : "Alleen beheerders kunnen rollen wijzigen"}</span>
      </div>
      {role === "admin" && <form action={addMember} className="mb-4 flex flex-wrap gap-2">
        <input name="email" type="email" required placeholder="E-mailadres van bestaand account" className="input flex-1 basis-64" aria-label="E-mailadres van bestaand account" />
        <select name="role" className="input w-auto" aria-label="Rol voor nieuw lid">
          <option value="viewer">Alleen lezen</option>
          <option value="engineer">Engineer</option>
          <option value="admin">Beheerder</option>
        </select>
        <button className="btn-primary">Account toevoegen</button>
      </form>}
      <form method="get" className="mb-3 grid gap-2 sm:grid-cols-[minmax(12rem,1fr)_auto_auto]">
        <input name="q" defaultValue={filters.q} maxLength={100} placeholder="Zoek op naam of account-ID" className="input" aria-label="Zoek account" />
        <select name="role" defaultValue={selectedRole} className="input w-auto" aria-label="Filter op rol">
          <option value="all">Alle rollen</option>
          {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button className="btn">Filter accounts</button>
      </form>
      <p className="mb-2 text-xs text-mu">{visibleMembers.length} van {members.length} accounts</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead><tr><th className="th">Account</th><th className="th">Account-ID</th><th className="th">Rol</th><th className="th">Lid sinds</th>{role === "admin" && <th className="th">Beheer</th>}</tr></thead>
          <tbody>
            {visibleMembers.map((member) => {
              const profile = Array.isArray(member.profiles) ? member.profiles[0] : member.profiles;
              const isLastAdmin = member.role === "admin" && admins === 1;
              const isCurrentUser = member.user_id === user.id;
              return <tr key={member.user_id}>
                <td className="td font-medium">{profile?.full_name || "Naam niet ingesteld"}</td>
                <td className="td font-mono text-xs text-mu">{member.user_id}</td>
                <td className="td"><span className="tag">{ROLE_LABEL[member.role]}</span></td>
                <td className="td whitespace-nowrap">{new Date(member.created_at).toLocaleDateString("nl-NL")}</td>
                {role === "admin" && <td className="td">
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={updateMemberRole} className="flex items-center gap-2">
                      <input type="hidden" name="user_id" value={member.user_id} />
                      <select name="role" defaultValue={member.role} disabled={isLastAdmin} className="input w-auto" aria-label={`Rol voor ${profile?.full_name || member.user_id}`} title={isLastAdmin ? "De organisatie moet minstens één beheerder houden." : undefined}>
                        {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                      <button className="btn" disabled={isLastAdmin}>Opslaan</button>
                    </form>
                    <RemoveMemberButton userId={member.user_id} name={profile?.full_name || member.user_id} disabled={isCurrentUser || isLastAdmin} />
                  </div>
                </td>}
              </tr>;
            })}
            {!visibleMembers.length && <tr><td className="td text-mu" colSpan={role === "admin" ? 5 : 4}>{members.length ? "Geen accounts gevonden voor deze filters." : "Geen organisatieleden gevonden."}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-mu">E-mailadressen zijn niet beschikbaar in de profielgegevens; accounts worden met naam en ID getoond. Je kunt je eigen toegang niet intrekken. De database beschermt ook de laatste beheerder tegen verwijderen of demotie.</p>
    </section>

    <section className="card mt-4">
      <p className="section-kicker">Rechtenmatrix</p>
      <h2 className="mb-3">Wat kan iedere rol?</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead><tr><th className="th">Onderdeel</th><th className="th">Beheerder</th><th className="th">Engineer</th><th className="th">Alleen lezen</th></tr></thead>
          <tbody>{PERMISSIONS.map((permission) => <tr key={permission.area}>
            <td className="td font-medium">{permission.area}</td>
            <td className="td">{permission.admin}</td>
            <td className="td">{permission.engineer}</td>
            <td className="td">{permission.viewer}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-mu">Toegang wordt op databaseniveau gecontroleerd: leden zien alleen gegevens van hun eigen organisatie. Automatisering uitvoeren en voorstellen goedkeuren is alleen toegestaan voor beheerders.</p>
    </section>

    <section className="mt-4">
      <p className="section-kicker">Beveiligingsbeleid</p>
      <h2 className="mb-3">Hoe toegang wordt afgeschermd</h2>
      <div className="grid gap-3 md:grid-cols-2">
        <article className="card">
          <h3 className="text-sm font-bold">Scheiding per organisatie</h3>
          <p className="mt-1 text-sm text-mu">Row Level Security controleert bij databaseverzoeken of een account lid is van de betreffende organisatie. Een lidmaatschap geeft geen toegang tot gegevens van andere organisaties.</p>
        </article>
        <article className="card">
          <h3 className="text-sm font-bold">Wijzigingen op basis van rol</h3>
          <p className="mt-1 text-sm text-mu">Beheerders en engineers mogen infrastructuurgegevens wijzigen. Alleen beheerders mogen leden en rollen beheren, organisatie-instellingen wijzigen en automatisering uitvoeren of voorstellen beoordelen.</p>
        </article>
        <article className="card">
          <h3 className="text-sm font-bold">Audit en verantwoording</h3>
          <p className="mt-1 text-sm text-mu">Beheerders en engineers kunnen de auditlog lezen. Wijzigingen aan leden en infrastructuur worden door database-triggers vastgelegd; de auditlog is niet rechtstreeks schrijfbaar via de app.</p>
        </article>
        <article className="card">
          <h3 className="text-sm font-bold">Accountbeheer</h3>
          <p className="mt-1 text-sm text-mu">Toevoegen werkt voor accounts die al geregistreerd zijn. Verwijderen trekt alleen het lidmaatschap van deze organisatie in; het account zelf blijft bestaan en kan lid zijn van andere organisaties.</p>
        </article>
      </div>
    </section>
  </>;
}
