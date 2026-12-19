import Link from "next/link";
import { redirect } from "next/navigation";
import Status from "@/components/Status";
import { RowAction } from "@/components/ActionForm";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { alertsQuery, orderAlerts } from "@/lib/list-queries";
import { canEdit } from "@/lib/types";
import { isUuid } from "@/lib/validate";
import { relativeTime } from "@/lib/monitoring-status";
import {
  ALERTS, ALERT_FILTERS, ALERT_PAGE_SIZE, ALERT_SEVERITY, RULE_TYPES, STATE_LABEL, SUPPRESSED_LABEL,
  alertFocusHref, alertSeverity, alertState, alertsHref, formatDateTime, isRuleType, parseAlertParams, type AlertFilter, type AlertParams,
} from "@/lib/alerts";
import type { T } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { acknowledgeFromList } from "./actions";
import AlertInvestigation, { loadInvestigation } from "./Investigation";

/**
 * Alerts als triageconsole (Redesign 3.0, ADR 0030): bovenaan de toestanden met aantallen, links de wachtrij
 * gegroepeerd op ernst (of op dag bij opgeloste alerts), rechts het onderzoek van de gekozen alert. Zonder keuze toont
 * het paneel waar de aandacht nu heen moet. Filters, paginering en de gekozen alert staan in de URL.
 */

type Row = {
  id: string; severity: string; title: string; detail: string | null; status: string; suppressed_reason: string | null;
  snoozed_until: string | null; opened_at: string; resolved_at: string | null; occurrences: number; component_id: string;
  components: { name: string } | null;
};
type Active = { id: string; title: string; severity: string; status: string; rule_type: string; opened_at: string; component_id: string; components: { name: string } | null };
type Triage = { oldest: Active | null; devices: { id: string; name: string; count: number; critical: number }[]; rules: { type: string; count: number }[]; capped: boolean };

const FILTER_ORDER = Object.keys(ALERT_FILTERS) as AlertFilter[];
const TZ = "Europe/Amsterdam";
const dayKey = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(new Date(iso));

function dayLabel(iso: string, t: T) {
  const key = dayKey(iso);
  if (key === dayKey(new Date().toISOString())) return t("Vandaag");
  if (key === dayKey(new Date(Date.now() - 86_400_000).toISOString())) return t("Gisteren");
  return t.date(iso, { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
}

export default async function Alerts({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const params = parseAlertParams(raw);
  const focus = typeof raw.alert === "string" && isUuid(raw.alert) ? raw.alert : "";
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  const editor = canEdit(role);

  const filtered = (filter: AlertFilter, head = false) => alertsQuery(supabase, orgId, params, filter, head);
  const from = (params.page - 1) * ALERT_PAGE_SIZE;
  const [result, counts, critical, warning, investigation] = await Promise.all([
    orderAlerts(filtered(params.filter), params.filter).range(from, from + ALERT_PAGE_SIZE - 1),
    Promise.all(FILTER_ORDER.map((filter) => filtered(filter, true))),
    alertsQuery(supabase, orgId, { ...params, severity: "critical" }, "actief", true),
    alertsQuery(supabase, orgId, { ...params, severity: "warning" }, "actief", true),
    focus ? loadInvestigation(supabase, orgId, focus, t) : Promise.resolve(null),
  ]);
  if (result.error?.code === "PGRST103" && params.page > 1) redirect(alertsHref(params, { page: 1 }));
  const countError = counts.find((item) => item.error)?.error ?? critical.error ?? warning.error;
  if (result.error || countError) {
    await logError("alerts.load_failed", result.error ?? countError);
    throw new Error(t("De alerts konden niet worden geladen."));
  }
  const rows = (result.data ?? []) as unknown as Row[];
  const count = result.count ?? 0;
  const pages = Math.max(1, Math.ceil(count / ALERT_PAGE_SIZE));
  const total = Object.fromEntries(FILTER_ORDER.map((filter, index) => [filter, counts[index].count ?? 0])) as Record<AlertFilter, number>;
  const split = { critical: critical.count ?? 0, warning: warning.count ?? 0 };
  const triage = focus ? null : await loadTriage();

  /** Zonder gekozen alert: waar moet de aandacht heen? Uit de actieve alerts (hoogstens 1000, nieuwste eerst). */
  async function loadTriage(): Promise<Triage> {
    const active = await supabase.from("alerts").select("id,title,severity,status,rule_type,opened_at,component_id,components!alerts_component_id_org_id_fkey(name)")
      .eq("org_id", orgId).neq("status", "resolved").is("suppressed_reason", null).order("opened_at", { ascending: false }).order("id").limit(1000);
    if (active.error) await logError("alerts.triage_failed", active.error);
    const list = (active.data ?? []) as unknown as Active[];
    const devices = new Map<string, { id: string; name: string; count: number; critical: number }>();
    const rules = new Map<string, number>();
    for (const alert of list) {
      const entry = devices.get(alert.component_id) ?? { id: alert.component_id, name: alert.components?.name ?? t("Onbekend apparaat"), count: 0, critical: 0 };
      entry.count += 1;
      if (alert.severity === "critical") entry.critical += 1;
      devices.set(alert.component_id, entry);
      rules.set(alert.rule_type, (rules.get(alert.rule_type) ?? 0) + 1);
    }
    return {
      oldest: list.filter((alert) => alert.status === "open").at(-1) ?? null,
      devices: [...devices.values()].sort((a, b) => b.critical - a.critical || b.count - a.count || a.name.localeCompare(b.name)).slice(0, 5),
      rules: [...rules.entries()].map(([type, n]) => ({ type, count: n })).sort((a, b) => b.count - a.count).slice(0, 5),
      capped: list.length === 1000,
    };
  }

  const resolvedView = params.filter === "opgelost";
  // Groepen in de wachtrij: per dag bij opgeloste alerts (de geschiedenis), anders per ernst.
  const groups: { key: string; label: string; rows: Row[] }[] = [];
  for (const row of rows) {
    const at = row.resolved_at ?? row.opened_at;
    const key = resolvedView ? dayKey(at) : row.severity;
    const last = groups.at(-1);
    if (last?.key === key) { last.rows.push(row); continue; }
    groups.push({ key, rows: [row], label: resolvedView ? dayLabel(at, t) : ALERT_SEVERITY[row.severity] ? t(ALERT_SEVERITY[row.severity]) : row.severity });
  }
  const reset: AlertParams = { filter: "actief", q: "", severity: "", page: 1 };
  const columns = editor ? 5 : 4;

  return <>
    {environment === "demo" && <p className="text-sm text-mu">{t("Demo-alerts komen uit de demodata. Er worden nooit meldingen verstuurd vanuit de demo.")}</p>}

    <nav className="triage" aria-label={t("Toestand van de alerts")}>
      {FILTER_ORDER.map((filter) => <Link key={filter} href={alertsHref(params, { filter, page: 1 })} aria-current={params.filter === filter ? "true" : undefined} prefetch={false}
        className={`triage-tab${filter === "actief" && split.critical ? " has-critical" : ""}`}>
        <span className="triage-label">{t(ALERT_FILTERS[filter])}</span>
        <span className="triage-count">{total[filter]}</span>
        {filter === "actief" && total.actief > 0 && <>
          <span className="triage-bar" aria-hidden="true">{split.critical > 0 && <i className="is-critical" style={{ flexGrow: split.critical }} />}{split.warning > 0 && <i className="is-warning" style={{ flexGrow: split.warning }} />}</span>
          <span className="triage-legend">{t("{critical} kritiek · {warning} waarschuwing", split)}</span>
        </>}
      </Link>)}
    </nav>

    <div className="queue-tools">
      <form className="queue-search" role="search" aria-label={t("Alerts filteren")}>
        {params.filter !== "actief" && <input type="hidden" name="status" value={params.filter} />}
        {params.severity && <input type="hidden" name="ernst" value={params.severity} />}
        <input name="q" defaultValue={params.q} maxLength={100} placeholder={t("Zoek op apparaatnaam…")} className="input" aria-label={t("Apparaat")} />
        <button className="btn">{t("Zoek")}</button>
      </form>
      <div className="segmented" role="group" aria-label={t("Ernst")}>
        {(["", "critical", "warning"] as const).map((severity) => <Link key={severity || "alle"} href={alertsHref(params, { severity, page: 1 })} aria-current={params.severity === severity ? "true" : undefined} prefetch={false}>
          {severity ? t(ALERT_SEVERITY[severity]) : t("Alle ernst")}
        </Link>)}
      </div>
      {(params.q || params.severity || params.filter !== "actief") && <Link href={alertsHref(reset)} className="btn" prefetch={false}>{t("Wissen")}</Link>}
      <a className="btn queue-export" href={alertsHref(params, { page: 1 }).replace(ALERTS, "/api/export/alerts")} download>{t("Exporteren (CSV)")}</a>
    </div>

    <div className={`split-view${focus ? " has-selection" : ""}`}>
      <section className="queue" aria-labelledby="wachtrij-kop">
        <div className="queue-head">
          <h2 id="wachtrij-kop">{resolvedView ? t("Geschiedenis") : t("Wachtrij")}</h2>
          <p className="queue-meta" role="status">{t.plural(count, "1 alert", "{n} alerts")}{pages > 1 ? t(" · pagina {page} van {pages}", { page: params.page, pages }) : ""}</p>
        </div>
        <div className="queue-scroll">
          <table className="data-table queue-table">
            <thead><tr>
              <th scope="col">{t("Probleem")}</th><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Toestand")}</th>
              <th scope="col">{resolvedView ? t("Opgelost") : t("Sinds")}</th>
              {editor && <th scope="col"><span className="sr-only">{t("Acties")}</span></th>}
            </tr></thead>
            {groups.map((group) => <tbody key={group.key}>
              <tr className="group-row"><th scope="colgroup" colSpan={columns}>
                {!resolvedView && <Status severity={alertSeverity(group.key)} label={null} />}{group.label}<span className="count">{group.rows.length}</span>
              </th></tr>
              {group.rows.map((row) => {
                const state = alertState(row);
                const at = resolvedView && row.resolved_at ? row.resolved_at : row.opened_at;
                const current = focus === row.id;
                return <tr key={row.id} data-sev={row.status === "resolved" ? undefined : alertSeverity(row.severity)} aria-current={current ? "true" : undefined} className={current ? "is-selected" : undefined}>
                  <td><Link href={current ? alertsHref(params) : alertFocusHref(params, row.id)} className="font-medium" prefetch={false}>{row.title}</Link>{row.detail && <span className="sub">{row.detail}</span>}</td>
                  <td className="mono">{row.components?.name ?? t("Onbekend apparaat")}</td>
                  <td><span className={`state-chip is-${state}`}>{t(STATE_LABEL[state])}</span>
                    {state === "suppressed" && row.suppressed_reason && <span className="sub">{SUPPRESSED_LABEL[row.suppressed_reason] ? t(SUPPRESSED_LABEL[row.suppressed_reason]) : row.suppressed_reason}</span>}
                    {state === "snoozed" && row.snoozed_until && <span className="sub">{t("tot {time}", { time: formatDateTime(row.snoozed_until, t) })}</span>}
                    {row.occurrences > 1 && <span className="sub">{t("{n}× opgetreden", { n: row.occurrences })}</span>}</td>
                  <td className="mono"><time dateTime={at} title={formatDateTime(at, t)}>{relativeTime(at, t)}</time></td>
                  {editor && <td className="num">{row.status === "open" && !row.suppressed_reason && !current
                    ? <RowAction action={acknowledgeFromList} id={row.id} label={t("Bevestigen§alert")} busyLabel={t("Bezig…")} />
                    : null}</td>}
                </tr>;
              })}
            </tbody>)}
            {!rows.length && <tbody><tr><td colSpan={columns} className="text-mu">
              {params.filter === "actief" && !params.q && !params.severity ? t("Geen actieve alerts. Zodra een regel een probleem meet, verschijnt het hier.") : t("Geen alerts gevonden met deze filters.")}
            </td></tr></tbody>}
          </table>
        </div>
        {pages > 1 && <nav className="queue-pages" aria-label={t("Paginering")}>
          <span>{t("{from}–{to} van {total}", { from: from + 1, to: Math.min(from + ALERT_PAGE_SIZE, count), total: count })}</span>
          <span className="flex gap-2">
            {params.page > 1 && <Link className="btn" href={alertsHref(params, { page: params.page - 1 })} rel="prev">{t("Vorige")}</Link>}
            {params.page < pages && <Link className="btn" href={alertsHref(params, { page: params.page + 1 })} rel="next">{t("Volgende")}</Link>}
          </span>
        </nav>}
      </section>

      <div className="split-pane">
        {investigation ? <AlertInvestigation data={investigation} editor={editor} t={t} mode="pane" close={alertsHref(params)} />
          : focus ? <div className="pane-empty">
            <h2>{t("Alert niet gevonden")}</h2>
            <p className="text-sm text-mu">{t("Deze alert bestaat niet (meer) in deze omgeving.")}</p>
            <Link href={alertsHref(params)} className="btn">{t("Sluiten")}</Link>
          </div>
          : triage && <TriagePanel triage={triage} params={params} t={t} />}
      </div>
    </div>
  </>;
}

function TriagePanel({ triage, params, t }: { triage: Triage; params: AlertParams; t: T }) {
  return <section className="triage-panel" aria-labelledby="aandacht-kop">
    <h2 id="aandacht-kop">{t("Waar de aandacht heen moet")}</h2>
    <p className="text-sm text-mu">{t("Kies een alert in de wachtrij om hem te onderzoeken en op te volgen.")}</p>

    <h3 className="inspector-section">{t("Langst open zonder reactie")}</h3>
    {triage.oldest ? <p className="triage-oldest" data-sev={alertSeverity(triage.oldest.severity)}>
      <Status severity={alertSeverity(triage.oldest.severity)} label={null} />
      <Link href={alertFocusHref(params, triage.oldest.id)} prefetch={false}>{triage.oldest.title}</Link>
      <span className="mono text-mu">{triage.oldest.components?.name ?? t("Onbekend apparaat")} · {relativeTime(triage.oldest.opened_at, t)}</span>
    </p> : <p className="text-sm text-mu">{t("Alle open alerts zijn bevestigd.")}</p>}

    <h3 className="inspector-section">{t("Meest getroffen apparaten")}</h3>
    {triage.devices.length ? <ol className="rank-list">{triage.devices.map((device) => <li key={device.id}>
      <Link href={alertsHref({ ...params, q: device.name, page: 1 })} className="mono" prefetch={false}>{device.name}</Link>
      <span className="rank-bar" aria-hidden="true"><i style={{ width: `${(device.count / triage.devices[0].count) * 100}%` }} className={device.critical ? "is-critical" : "is-warning"} /></span>
      <b>{device.count}</b>
    </li>)}</ol> : <p className="text-sm text-mu">{t("Geen actieve alerts.")}</p>}

    <h3 className="inspector-section">{t("Per regel")}</h3>
    {triage.rules.length ? <ol className="rank-list">{triage.rules.map((rule) => <li key={rule.type}>
      <span>{isRuleType(rule.type) ? t(RULE_TYPES[rule.type].label) : rule.type}</span>
      <span className="rank-bar" aria-hidden="true"><i style={{ width: `${(rule.count / triage.rules[0].count) * 100}%` }} /></span>
      <b>{rule.count}</b>
    </li>)}</ol> : <p className="text-sm text-mu">{t("Geen actieve alerts.")}</p>}
    {triage.capped && <p className="text-xs text-mu">{t("Berekend over de nieuwste 1000 actieve alerts.")}</p>}
    <p className="inspector-links"><Link href="/alerts/rules">{t("Regels")}</Link><Link href="/alerts/maintenance">{t("Onderhoud")}</Link></p>
  </section>;
}
