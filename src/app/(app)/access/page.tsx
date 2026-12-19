import Link from "next/link";
import { getContext } from "@/lib/org";
import type { Role } from "@/lib/types";
import { logError } from "@/lib/log";
import { isUuid } from "@/lib/validate";
import { relativeTime } from "@/lib/monitoring-status";
import { INVITE_VALID_HOURS, memberAccounts, memberStatus } from "@/lib/invite";
import { ACCESS_ROLES, PERMISSIONS, ROLE_LABEL, ROLE_PLURAL, ROLE_SUMMARY, accessHref, describeMembershipChange, inviteHoursLeft, initials, parseAccessParams, type AccessParams, type MembershipAudit } from "@/lib/access";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n";
import { updateMemberRole } from "../actions";
import RemoveMemberButton from "./RemoveMemberButton";
import { InviteForm, NewLinkButton } from "./InviteForm";

/**
 * Toegang als werkruimte (Redesign 3.0, ADR 0030): bovenaan de samenstelling per rol, links de leden per rol,
 * rechts de kaart van het gekozen lid (of, voor beheerders, uitnodigen en open uitnodigingen). Daaronder wat elke rol
 * mag en de laatste wijzigingen in toegang uit de auditlog. Rechten worden nog steeds in de database gecontroleerd;
 * deze pagina toont ze alleen.
 */

type MemberRow = { user_id: string; role: Role; created_at: string; profiles: { full_name: string | null } | { full_name: string | null }[] | null };
/** Eén lid zoals de pagina het toont. E-mailadres en inlogstand alleen voor beheerders (org_member_accounts, ADR 0023). */
type Member = { user_id: string; role: Role; created_at: string; name: string | null; email?: string; invited?: boolean; invited_at?: string | null; last_sign_in_at?: string | null };

export default async function Access({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseAccessParams(await searchParams);
  // Leden horen bij de productie-organisatie; de demo-omgeving volgt die rechten (ADR 0001).
  const [{ supabase, productionOrg, environment, role, user }, t] = await Promise.all([getContext(), getT()]);
  const admin = role === "admin";

  let members: Member[];
  if (admin) {
    const { data, error } = await supabase.rpc("org_member_accounts", { p_org: productionOrg.id });
    if (error) { await logError("access.members_load_failed", error); throw new Error(t("De ledenlijst kon niet worden geladen.")); }
    members = memberAccounts(data).map((row) => ({
      user_id: row.user_id, role: row.role as Role, created_at: row.member_since, name: row.full_name, email: row.email,
      invited: memberStatus(row) === "invited", invited_at: row.invited_at, last_sign_in_at: row.last_sign_in_at,
    }));
  } else {
    const { data, error } = await supabase.from("memberships").select("user_id,role,created_at,profiles(full_name)").eq("org_id", productionOrg.id).order("created_at");
    if (error) { await logError("access.members_load_failed", error); throw new Error(t("De ledenlijst kon niet worden geladen.")); }
    members = ((data ?? []) as unknown as MemberRow[]).map((row) => {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return { user_id: row.user_id, role: row.role, created_at: row.created_at, name: profile?.full_name ?? null };
    });
  }
  // Wijzigingen in lidmaatschappen: de auditlog is alleen leesbaar voor beheerders en engineers (RLS).
  let activity: MembershipAudit[] = [];
  if (role !== "viewer") {
    const { data, error } = await supabase.from("audit_log").select("id,action,created_at,user_id,old_data,new_data")
      .eq("org_id", productionOrg.id).eq("table_name", "memberships").order("created_at", { ascending: false }).limit(12);
    if (error) await logError("access.activity_failed", error);
    activity = (data ?? []) as MembershipAudit[];
  }

  const byRole = Object.fromEntries(ACCESS_ROLES.map((key) => [key, members.filter((member) => member.role === key)])) as Record<Role, Member[]>;
  const admins = byRole.admin.length;
  const invitations = members.filter((member) => member.invited);
  const needle = params.q.toLowerCase();
  const visible = members.filter((member) => (!params.role || member.role === params.role)
    && (!needle || `${member.name ?? ""} ${member.email ?? ""} ${member.user_id}`.toLowerCase().includes(needle)));
  const selected = params.lid ? members.find((member) => member.user_id === params.lid) ?? null : null;
  const self = members.find((member) => member.user_id === user.id) ?? null;
  const label = (member: Member) => member.name || member.email || member.user_id;
  const names = new Map(members.map((member) => [member.user_id, label(member)]));
  const href = (change: Partial<AccessParams>) => accessHref(params, change);
  const focusRole = selected?.role ?? self?.role ?? role;

  return <>
    <div className="page-heading">
      <div>
        <p className="page-kicker">{t("Beheer")}</p>
        <h1>{t("Toegang en rechten")}</h1>
        <p className="lead mb-0">{t("Wie toegang heeft tot deze organisatie, met welke rol, en wat elke rol mag.")}{environment === "demo" && t(" Dezelfde leden en rollen gelden in de demo-omgeving.")}</p>
      </div>
    </div>

    <section className="roster" aria-labelledby="samenstelling-kop">
      <h2 id="samenstelling-kop" className="sr-only">{t("Samenstelling")}</h2>
      <div className="roster-bar" role="img" aria-label={ACCESS_ROLES.map((key) => `${byRole[key].length} ${t(ROLE_PLURAL[key]).toLowerCase()}`).join(", ")}>
        {ACCESS_ROLES.map((key) => byRole[key].length ? <i key={key} className={`role-${key}`} style={{ flexGrow: byRole[key].length }} /> : null)}
      </div>
      <ul className="roster-legend">
        {ACCESS_ROLES.map((key) => <li key={key}>
          <Link href={href({ role: params.role === key ? "" : key, lid: "" })} aria-current={params.role === key ? "true" : undefined} prefetch={false}>
            <span className={`legend-key role-${key}`} aria-hidden="true" />{t(ROLE_PLURAL[key])} <b>{byRole[key].length}</b>
          </Link>
        </li>)}
      </ul>
      <dl className="roster-readings">
        <div><dt>{t("Accounts")}</dt><dd>{members.length}</dd></div>
        {admin && <div><dt>{t("Open uitnodigingen")}</dt><dd className={invitations.length ? "is-warning" : undefined}>{invitations.length}</dd></div>}
        <div><dt>{t("Jouw rol")}</dt><dd>{t(ROLE_LABEL[role])}</dd></div>
      </dl>
    </section>

    <div className={`split-view access-split${params.lid ? " has-selection" : ""}`}>
      <section className="directory" aria-labelledby="leden-kop">
        <div className="queue-head">
          <h2 id="leden-kop">{t("Leden van de organisatie")}<span className="count">{t("{shown} van {total}", { shown: visible.length, total: members.length })}</span></h2>
          <form method="get" action="/access" className="queue-search" role="search" aria-label={t("Zoek account")}>
            {params.role && <input type="hidden" name="role" value={params.role} />}
            <input name="q" defaultValue={params.q} maxLength={100} placeholder={admin ? t("Naam, e-mailadres of account-ID") : t("Naam of account-ID")} className="input" aria-label={t("Zoek account")} />
            <button className="btn">{t("Zoek")}</button>
            {(params.q || params.role) && <Link href={accessHref({ q: "", role: "", lid: "" })} className="btn" prefetch={false}>{t("Wissen")}</Link>}
          </form>
        </div>
        <div className="queue-scroll">
          <table className="data-table directory-table">
            <thead><tr>
              <th scope="col">{t("Account")}</th>{admin && <th scope="col">{t("Status")}</th>}<th scope="col" className="num hide-sm">{t("Lid sinds")}</th>
            </tr></thead>
            {ACCESS_ROLES.map((key) => {
              const rows = visible.filter((member) => member.role === key);
              if (!rows.length) return null;
              return <tbody key={key}>
                <tr className="group-row"><th scope="colgroup" colSpan={admin ? 3 : 2}><span className={`legend-key role-${key}`} aria-hidden="true" />{t(ROLE_PLURAL[key])}<span className="count">{rows.length}</span></th></tr>
                {rows.map((member) => {
                  const current = params.lid === member.user_id;
                  return <tr key={member.user_id} aria-current={current ? "true" : undefined} className={current ? "is-selected" : undefined} data-sev={member.invited ? "warning" : undefined}>
                    <td><span className="identity">
                      <span className={`monogram role-${member.role}`} aria-hidden="true">{initials(label(member))}</span>
                      <span className="identity-text">
                        <Link href={href({ lid: current ? "" : member.user_id })} prefetch={false} className="font-medium">{member.name || t("Naam niet ingesteld")}</Link>
                        {member.user_id === user.id && <span className="tag">{t("Jij")}</span>}
                        <span className="sub mono">{member.email ?? member.user_id}</span>
                      </span>
                    </span></td>
                    {admin && <td>{member.invited ? <span className="state-chip is-invited">{t("Uitgenodigd")}</span> : <span className="state-chip is-active">{t("Actief")}</span>}
                      <span className="sub">{member.invited
                        ? member.invited_at ? t("link gemaakt {when}", { when: relativeTime(member.invited_at, t) }) : null
                        : member.last_sign_in_at ? t("ingelogd {when}", { when: relativeTime(member.last_sign_in_at, t) }) : null}</span></td>}
                    <td className="num mono hide-sm">{t.date(member.created_at, { day: "numeric", month: "short", year: "numeric" })}</td>
                  </tr>;
                })}
              </tbody>;
            })}
            {!visible.length && <tbody><tr><td colSpan={admin ? 3 : 2} className="text-mu">{members.length ? t("Geen accounts gevonden voor deze filters.") : t("Geen organisatieleden gevonden.")}</td></tr></tbody>}
          </table>
        </div>
        <p className="directory-foot">{admin
          ? (invitations.length ? t.plural(invitations.length, "1 uitnodiging staat nog open: die persoon heeft nog niet ingelogd.", "{n} uitnodigingen staan nog open: die personen hebben nog niet ingelogd.") + " " : "") + t("Alleen beheerders zien e-mailadressen.")
          : t("Alleen beheerders zien e-mailadressen; accounts worden met naam en ID getoond.")}</p>
      </section>

      <div className="split-pane">
        {params.lid
          ? selected ? <IdentitySheet member={selected} admin={admin} self={selected.user_id === user.id} lastAdmin={selected.role === "admin" && admins === 1} close={href({ lid: "" })} t={t} />
            : <div className="pane-empty"><h2>{t("Lid niet gevonden")}</h2><p className="text-sm text-mu">{t("Dit account is geen lid (meer) van deze organisatie.")}</p><Link href={href({ lid: "" })} className="btn">{t("Sluiten")}</Link></div>
          : admin ? <section className="invite-pane" aria-labelledby="uitnodigen-kop">
            <h2 id="uitnodigen-kop">{t("Iemand uitnodigen")}</h2>
            <p className="text-sm text-mu">{t("Heeft de persoon nog geen account, dan maakt NEXORA er een aan en krijg je een uitnodigingslink om door te geven. Bestaat het account al, dan wordt het meteen lid.")}</p>
            <InviteForm />
            <h3 className="inspector-section">{t("Open uitnodigingen")}<span className="count">{invitations.length}</span></h3>
            {invitations.length ? <ul className="invitation-list">{invitations.map((member) => {
              const hours = inviteHoursLeft(member.invited_at, INVITE_VALID_HOURS);
              return <li key={member.user_id}>
                <Link href={href({ lid: member.user_id })} prefetch={false} className="mono">{member.email}</Link>
                <span className={hours !== null && hours <= 0 ? "invitation-age is-expired" : "invitation-age"}>{hours === null ? t("onbekend") : hours > 0 ? t("link nog {n} uur geldig", { n: hours }) : t("link verlopen")}</span>
              </li>;
            })}</ul> : <p className="text-sm text-mu">{t("Er staan geen uitnodigingen open.")}</p>}
          </section>
          : self ? <IdentitySheet member={self} admin={false} self lastAdmin={false} close="" t={t} />
            : null}
      </div>
    </div>

    <div className="access-lower">
      <section className="panel" aria-labelledby="rechten-kop">
        <div className="panel-head"><h2 id="rechten-kop">{t("Wat kan iedere rol?")}</h2><span className="panel-meta">{t("gemarkeerd: {role}", { role: t(ROLE_LABEL[focusRole]) })}</span></div>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("Rechtentabel")}>
          <table className="data-table capability-table">
            <thead><tr><th scope="col">{t("Onderdeel")}</th>{ACCESS_ROLES.map((key) => <th scope="col" key={key} className={key === focusRole ? "is-focus" : undefined}>{t(ROLE_LABEL[key])}</th>)}</tr></thead>
            <tbody>{PERMISSIONS.map((permission) => <tr key={permission.area}>
              <th scope="row">{t(permission.area)}</th>
              {ACCESS_ROLES.map((key) => <td key={key} className={key === focusRole ? "is-focus" : undefined}>
                <span className={`capability is-${permission[key].level}`}><span className="capability-glyph" aria-hidden="true" />{t(permission[key].text)}</span>
              </td>)}
            </tr>)}</tbody>
          </table>
        </div>
        <p className="panel-foot text-xs text-mu">{t("Toegang wordt op databaseniveau gecontroleerd: leden zien alleen gegevens van hun eigen organisatie. Automatisering uitvoeren en voorstellen goedkeuren is alleen toegestaan voor beheerders.")}</p>
      </section>

      <section className="panel" aria-labelledby="wijzigingen-kop">
        <div className="panel-head"><h2 id="wijzigingen-kop">{t("Wijzigingen in toegang")}</h2>{role !== "viewer" && <Link href="/audit">{t("Auditlog")}</Link>}</div>
        {role === "viewer" ? <p className="panel-body text-sm text-mu">{t("Alleen beheerders en engineers kunnen de auditlog lezen.")}</p>
          : activity.length ? <ul className="feed">{activity.map((row) => {
            const change = describeMembershipChange(row, names, t);
            return <li key={row.id}>
              <time dateTime={row.created_at} title={t.dateTime(row.created_at)}>{relativeTime(row.created_at, t)}</time>
              <span className="node"><span className={`change-dot is-${row.action.toLowerCase()}`} aria-hidden="true" /></span>
              <span>{change.text}<small>{row.user_id ? t("door {actor}", { actor: names.get(row.user_id) ?? t("een voormalig lid") }) : t("door NEXORA")}</small></span>
            </li>;
          })}</ul> : <p className="panel-body text-sm text-mu">{t("Nog geen wijzigingen vastgelegd.")}</p>}
      </section>
    </div>

    <section className="boundaries" aria-labelledby="grenzen-kop">
      <h2 id="grenzen-kop">{t("Hoe toegang wordt afgeschermd")}</h2>
      <dl>
        <div><dt>{t("Per organisatie")}</dt><dd>{t("Row Level Security controleert bij databaseverzoeken of een account lid is van de betreffende organisatie. Een lidmaatschap geeft geen toegang tot gegevens van andere organisaties.")}</dd></div>
        <div><dt>{t("Per rol")}</dt><dd>{t("Beheerders en engineers mogen infrastructuurgegevens wijzigen. Alleen beheerders mogen leden en rollen beheren, organisatie-instellingen wijzigen en automatisering uitvoeren of voorstellen beoordelen.")}</dd></div>
        <div><dt>{t("Audit")}</dt><dd>{t("Beheerders en engineers kunnen de auditlog lezen. Wijzigingen aan leden en infrastructuur worden door database-triggers vastgelegd; de auditlog is niet rechtstreeks schrijfbaar via de app.")}</dd></div>
        <div><dt>{t("Accounts")}</dt><dd>{t("Er is geen openbare registratie: een beheerder nodigt nieuwe accounts uit met een link die 24 uur geldig is. Toegang intrekken haalt het lidmaatschap weg; een uitnodiging die nooit is gebruikt, verdwijnt met account en al.")}</dd></div>
      </dl>
    </section>
  </>;
}

/** De kaart van één lid: wie het is, de rol (te wijzigen door beheerders) en wat je met de toegang kunt doen. */
function IdentitySheet({ member, admin, self, lastAdmin, close, t }: { member: Member; admin: boolean; self: boolean; lastAdmin: boolean; close: string; t: T }) {
  const label = member.name || member.email || member.user_id;
  return <section className="identity-sheet" aria-labelledby="lid-kop">
    <div className="sheet-head">
      <span className={`monogram is-large role-${member.role}`} aria-hidden="true">{initials(label)}</span>
      <div className="min-w-0">
        <p className="inspector-kicker">{self && !admin ? t("Jouw toegang") : t("Account")}</p>
        <h2 id="lid-kop">{member.name || t("Naam niet ingesteld")}</h2>
        {member.email && <p className="sub mono">{member.email}</p>}
      </div>
      {close && <Link href={close} className="inspector-close" prefetch={false} aria-label={t("Kaart sluiten")}>×</Link>}
    </div>
    <dl className="kv is-tight">
      {admin && <div><dt>{t("Status")}</dt><dd>{member.invited ? <span className="state-chip is-invited">{t("Uitgenodigd")}</span> : <span className="state-chip is-active">{t("Actief")}</span>}{self && <span className="tag ml-2">{t("Jij")}</span>}</dd></div>}
      <div><dt>{t("Account-ID")}</dt><dd className="mono break-all">{member.user_id}</dd></div>
      <div><dt>{t("Lid sinds")}</dt><dd>{t.date(member.created_at, { day: "numeric", month: "long", year: "numeric" })}</dd></div>
      {admin && member.last_sign_in_at && <div><dt>{t("Laatst ingelogd")}</dt><dd>{relativeTime(member.last_sign_in_at, t)}</dd></div>}
      {admin && member.invited && member.invited_at && <div><dt>{t("Uitgenodigd")}</dt><dd>{relativeTime(member.invited_at, t)}</dd></div>}
    </dl>

    <h3 className="inspector-section">{t("Rol")}</h3>
    {admin ? <form action={updateMemberRole} className="role-picker">
      <input type="hidden" name="user_id" value={member.user_id} />
      <fieldset disabled={lastAdmin}>
        <legend className="sr-only">{t("Rol voor {name}", { name: label })}</legend>
        {ACCESS_ROLES.map((key) => <label key={key} className={`role-option${member.role === key ? " is-current" : ""}`}>
          <input type="radio" name="role" value={key} defaultChecked={member.role === key} />
          <span><b>{t(ROLE_LABEL[key])}</b><small>{t(ROLE_SUMMARY[key])}</small></span>
        </label>)}
      </fieldset>
      {lastAdmin ? <p className="text-xs text-mu">{t("De organisatie moet minstens één beheerder houden.")}</p> : <button className="btn btn-primary">{t("Rol opslaan")}</button>}
    </form> : <div className="role-option is-current is-static"><span><b>{t(ROLE_LABEL[member.role])}</b><small>{t(ROLE_SUMMARY[member.role])}</small></span></div>}

    {admin && <>
      <h3 className="inspector-section">{t("Toegang")}</h3>
      <div className="sheet-actions">
        {member.invited && <NewLinkButton userId={member.user_id} />}
        <RemoveMemberButton userId={member.user_id} name={label} disabled={self || lastAdmin} invited={member.invited} />
      </div>
      <p className="text-xs text-mu">{self ? t("Je kunt je eigen toegang niet intrekken.") : lastAdmin ? t("De database beschermt de laatste beheerder tegen verwijderen of demotie.") : member.invited ? t("Intrekken verwijdert ook het account, omdat het nooit is gebruikt.") : t("Intrekken haalt het lidmaatschap weg; het account zelf blijft bestaan.")}</p>
    </>}
  </section>;
}
