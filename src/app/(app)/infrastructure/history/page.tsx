import Link from "next/link";
import Status from "@/components/Status";
import { eventSeverity } from "@/lib/severity";
import { inventorySource } from "@/lib/hardware";
import { HISTORY, HISTORY_PAGE, KINDS, dayStart, describeChange, fieldLabel, formatValue, historyHref, parseHistoryParams, referencedIds, toChanges } from "@/lib/history";
import { logError } from "@/lib/log";
import { getContext } from "@/lib/org";
import { deviceHref } from "@/lib/routes";
import { canEdit, sourceLabel } from "@/lib/types";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n";

const dayLabel = (at: string, t: T) => t.date(at, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });
const timeLabel = (at: string, t: T) => t.time(at, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });

/** Wat is er gebeurd en wat is er gewijzigd? Eén tijdlijn; filters en bladeren staan in de URL. */
export default async function InfrastructureHistory({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseHistoryParams(await searchParams);
  const [{ supabase, orgId, role }, t] = await Promise.all([getContext(), getT()]);
  const editor = canEdit(role);
  const [historyResult, devicesResult] = await Promise.all([
    supabase.rpc("infrastructure_history", {
      p_org: orgId, p_kind: params.kind || undefined, p_component: params.device || undefined, p_q: params.q || undefined,
      p_from: dayStart(params.from), p_to: dayStart(params.to, true), p_before: params.before || undefined, p_before_key: params.key || undefined,
      p_limit: HISTORY_PAGE + 1,
    }),
    supabase.from("components").select("id,name").eq("org_id", orgId).order("name"),
  ]);
  if (historyResult.error || devicesResult.error) {
    await logError("history.load_failed", historyResult.error ?? devicesResult.error);
    throw new Error(t("De geschiedenis kon niet worden geladen."));
  }
  const devices = devicesResult.data ?? [];
  const rows = (historyResult.data ?? []).slice(0, HISTORY_PAGE);
  const more = (historyResult.data ?? []).length > HISTORY_PAGE;

  // Verwijzingen in wijzigingen tonen als naam, niet als id.
  const names = new Map(devices.map((device) => [device.id, device.name]));
  const unknown = referencedIds(rows.flatMap((row) => toChanges(row.changes))).filter((id) => !names.has(id));
  if (unknown.length) {
    const [locations, networks, people] = await Promise.all([
      supabase.from("locations").select("id,name").eq("org_id", orgId).in("id", unknown),
      supabase.from("networks").select("id,name").eq("org_id", orgId).in("id", unknown),
      supabase.from("profiles").select("id,full_name").in("id", unknown),
    ]);
    for (const result of [locations, networks, people]) if (result.error) await logError("history.names_failed", result.error);
    for (const row of [...(locations.data ?? []), ...(networks.data ?? [])]) names.set(row.id, row.name);
    for (const row of people.data ?? []) names.set(row.id, row.full_name || t("een gebruiker"));
  }

  const days = rows.reduce<{ label: string; rows: typeof rows }[]>((all, row) => {
    const label = dayLabel(row.at, t);
    if (all.at(-1)?.label === label) all.at(-1)!.rows.push(row); else all.push({ label, rows: [row] });
    return all;
  }, []);
  const filtered = !!(params.kind || params.device || params.q || params.from || params.to);
  const last = rows.at(-1);

  return <div className="space-y-3">
    <div className="page-sub"><div><h2>{t("Geschiedenis")}</h2><p className="text-sm text-mu">{editor ? t("Wat er gebeurde, wat er is geïnventariseerd en wie wat wijzigde.") : t("Wat er gebeurde, wat er is geïnventariseerd.")}</p></div></div>
    <form className="filter-bar md:grid-cols-2 xl:grid-cols-[minmax(10rem,1fr)_auto_minmax(10rem,14rem)_auto_auto_auto_auto]" role="search" aria-label={t("Geschiedenis filteren")}>
      <input name="q" defaultValue={params.q} maxLength={100} placeholder={t("Zoek in meldingen en namen")} className="input" aria-label={t("Zoeken")} />
      <select name="soort" defaultValue={params.kind} className="input xl:w-auto" aria-label={t("Soort")}><option value="">{t("Alles")}</option>{Object.entries(KINDS).filter(([key]) => editor || key !== "change").map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select>
      <select name="apparaat" defaultValue={params.device} className="input" aria-label={t("Apparaat")}><option value="">{t("Alle apparaten")}</option>{devices.map((device) => <option key={device.id} value={device.id}>{device.name}</option>)}</select>
      <label className="flex items-center gap-2 text-sm text-mu">{t("Van")}<input type="date" name="van" defaultValue={params.from} className="input" /></label>
      <label className="flex items-center gap-2 text-sm text-mu">{t("t/m")}<input type="date" name="tot" defaultValue={params.to} className="input" /></label>
      <button className="btn justify-center">{t("Filter")}</button>
      {filtered && <Link href={HISTORY} className="btn justify-center">{t("Wissen")}</Link>}
    </form>
    {!editor && <p className="text-sm text-mu">{t("Wijzigingen in de inventaris zijn alleen zichtbaar voor beheerders en engineers.")}</p>}

    {days.map((group) => <section key={group.label} className="panel" aria-label={group.label}>
      <div className="panel-head"><h3 className="text-sm font-semibold first-letter:uppercase">{group.label}</h3></div>
      <ul className="feed history">{group.rows.map((row) => {
        const device = row.component_id && row.component_name ? <Link href={deviceHref(row.component_id)} prefetch={false}>{row.component_name}</Link> : null;
        const changes = toChanges(row.changes);
        const own = row.title === row.component_name;
        return <li key={row.key}>
          <time dateTime={row.at}>{timeLabel(row.at, t)}</time>
          {row.kind === "event" ? <div><Status severity={eventSeverity(row.severity)} label={null} />{row.title}<small>{device}{device && " · "}{t(sourceLabel(row.source as "manual" | "integration" | "demo"))}</small></div>
            : row.kind === "scan" ? <div>{device} {t("geïnventariseerd")}<small>{t("{n} softwareonderdelen · {source}", { n: row.title ?? "", source: t(inventorySource(row.source)) })}</small></div>
              : <div>{describeChange(row.subject, row.action, t)}{own ? <>: {row.action === "DELETE" || !device ? row.title : device}</> : row.title ? <>: {row.title}</> : null}
                <small>{!own && device}{!own && device && " · "}{t("door {actor}", { actor: row.actor_id ? row.actor || t("een gebruiker") : "NEXORA" })}</small>
                {changes.length > 0 && <dl className="history-changes">{changes.slice(0, 8).map((change) => <div key={change.field}><dt>{fieldLabel(change.field, t)}</dt>
                  <dd><del>{formatValue(row.subject, change.field, change.old, names, t)}</del><span aria-hidden="true"> → </span><span className="sr-only"> {t("wordt")} </span><ins>{formatValue(row.subject, change.field, change.new, names, t)}</ins></dd></div>)}
                  {changes.length > 8 && <div><dt>{t("Verder")}</dt><dd>{t("{n} andere velden", { n: changes.length - 8 })}</dd></div>}</dl>}
              </div>}
        </li>;
      })}</ul>
    </section>)}
    {!rows.length && <p className="panel panel-body text-sm text-mu">{filtered || params.before ? t("Niets gevonden met deze filters.") : t("Er is nog niets gebeurd in deze omgeving.")}</p>}

    {(more || params.before) && <nav className="flex justify-between text-sm" aria-label={t("Bladeren")}>
      {params.before ? <Link className="btn" href={historyHref(params)}>{t("Naar het nieuwste")}</Link> : <span />}
      {more && last && <Link className="btn" href={historyHref(params, { before: last.at, key: last.key })} rel="next">{t("Ouder")}</Link>}
    </nav>}
  </div>;
}
