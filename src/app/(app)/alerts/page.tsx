import Link from "next/link";
import { redirect } from "next/navigation";
import Status from "@/components/Status";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { canEdit } from "@/lib/types";
import { deviceHref } from "@/lib/routes";
import { relativeTime } from "@/lib/monitoring-status";
import {
  ALERT_FILTERS, ALERT_PAGE_SIZE, ALERT_SEVERITY, STATE_LABEL, SUPPRESSED_LABEL,
  alertHref, alertSeverity, alertState, alertsHref, formatDateTime, parseAlertParams, type AlertFilter,
} from "@/lib/alerts";
import { acknowledgeFromList } from "./actions";
import { RowAction } from "@/components/ActionForm";
import { getT } from "@/lib/i18n/server";

type Row = {
  id: string; severity: string; title: string; detail: string | null; status: string; suppressed_reason: string | null;
  snoozed_until: string | null; opened_at: string; resolved_at: string | null; occurrences: number; component_id: string;
  components: { name: string } | null;
};

export default async function Alerts({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseAlertParams(await searchParams);
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  const editor = canEdit(role);

  const filtered = (filter: AlertFilter, head = false) => {
    let query = supabase.from("alerts")
      .select(`id,severity,title,detail,status,suppressed_reason,snoozed_until,opened_at,resolved_at,occurrences,component_id,components!alerts_component_id_org_id_fkey${params.q ? "!inner" : ""}(name)`, { count: "exact", head })
      .eq("org_id", orgId);
    if (filter === "actief") query = query.neq("status", "resolved").is("suppressed_reason", null);
    if (filter === "open") query = query.eq("status", "open").is("suppressed_reason", null);
    if (filter === "bevestigd") query = query.eq("status", "acknowledged").is("suppressed_reason", null);
    if (filter === "onderdrukt") query = query.neq("status", "resolved").not("suppressed_reason", "is", null);
    if (filter === "opgelost") query = query.eq("status", "resolved");
    if (params.severity) query = query.eq("severity", params.severity);
    if (params.q) query = query.ilike("components.name", `%${params.q.replace(/[%_\\]/g, "")}%`);
    return query;
  };

  const from = (params.page - 1) * ALERT_PAGE_SIZE;
  let list = filtered(params.filter);
  list = params.filter === "opgelost"
    ? list.order("resolved_at", { ascending: false })
    : list.order("severity", { ascending: true }).order("opened_at", { ascending: false });
  const [result, active, suppressed] = await Promise.all([
    list.order("id").range(from, from + ALERT_PAGE_SIZE - 1),
    filtered("actief", true),
    filtered("onderdrukt", true),
  ]);
  if (result.error?.code === "PGRST103" && params.page > 1) redirect(alertsHref(params, { page: 1 }));
  if (result.error) {
    await logError("alerts.load_failed", result.error);
    throw new Error(t("De alerts konden niet worden geladen."));
  }
  const rows = (result.data ?? []) as unknown as Row[];
  const count = result.count ?? 0;
  const pages = Math.max(1, Math.ceil(count / ALERT_PAGE_SIZE));

  return <>
    {environment === "demo" && <p className="text-sm text-mu">{t("Demo-alerts komen uit de demodata. Er worden nooit meldingen verstuurd vanuit de demo.")}</p>}
    <form className="filter-bar md:grid-cols-[minmax(12rem,1fr)_auto_auto_auto_auto]" role="search" aria-label={t("Alerts filteren")}>
      <input name="q" defaultValue={params.q} maxLength={100} placeholder={t("Zoek op apparaatnaam…")} className="input" aria-label={t("Apparaat")} />
      <select name="status" defaultValue={params.filter} className="input w-auto" aria-label={t("Status")}>
        {(Object.keys(ALERT_FILTERS) as AlertFilter[]).map((filter) => <option key={filter} value={filter}>{t(ALERT_FILTERS[filter])}</option>)}
      </select>
      <select name="ernst" defaultValue={params.severity} className="input w-auto" aria-label={t("Ernst")}>
        <option value="">{t("Alle ernst")}</option><option value="critical">{t("Kritiek")}</option><option value="warning">{t("Waarschuwing")}</option>
      </select>
      <button className="btn justify-center">{t("Filter")}</button>
      {(params.q || params.severity || params.filter !== "actief") && <Link href={alertsHref({ filter: "actief", q: "", severity: "", page: 1 })} className="btn justify-center">{t("Wissen")}</Link>}
    </form>

    <p className="text-sm text-mu" role="status">
      {t.plural(count, "1 alert", "{n} alerts")}{pages > 1 ? t(" · pagina {page} van {pages}", { page: params.page, pages }) : ""}
      {params.filter !== "actief" && <> · <Link href={alertsHref({ filter: "actief", q: "", severity: "", page: 1 })}>{t("{n} actief", { n: active.count ?? 0 })}</Link></>}
      {params.filter !== "onderdrukt" && !!suppressed.count && <> · <Link href={alertsHref({ filter: "onderdrukt", q: "", severity: "", page: 1 })}>{t("{n} onderdrukt", { n: suppressed.count })}</Link></>}
    </p>
    <div className="panel overflow-x-auto"><table className="data-table min-w-[760px]">
      <thead><tr>
        <th scope="col">{t("Ernst")}</th><th scope="col">{t("Probleem")}</th><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Toestand")}</th>
        <th scope="col">{params.filter === "opgelost" ? t("Opgelost") : t("Sinds")}</th>
        {editor && <th scope="col"><span className="sr-only">{t("Acties")}</span></th>}
      </tr></thead>
      <tbody>
        {rows.map((row) => {
          const state = alertState(row);
          const at = params.filter === "opgelost" && row.resolved_at ? row.resolved_at : row.opened_at;
          return <tr key={row.id} data-sev={row.status === "resolved" ? undefined : alertSeverity(row.severity)}>
            <td><Status severity={alertSeverity(row.severity)} label={ALERT_SEVERITY[row.severity] ? t(ALERT_SEVERITY[row.severity]) : row.severity} /></td>
            <td><Link href={alertHref(row.id)} className="font-medium">{row.title}</Link>{row.detail && <span className="sub">{row.detail}</span>}</td>
            <td><Link href={deviceHref(row.component_id)} prefetch={false}>{row.components?.name ?? t("Onbekend apparaat")}</Link></td>
            <td>{t(STATE_LABEL[state])}
              {state === "suppressed" && row.suppressed_reason && <span className="sub">{SUPPRESSED_LABEL[row.suppressed_reason] ? t(SUPPRESSED_LABEL[row.suppressed_reason]) : row.suppressed_reason}</span>}
              {state === "snoozed" && row.snoozed_until && <span className="sub">{t("tot {time}", { time: formatDateTime(row.snoozed_until, t) })}</span>}
              {row.occurrences > 1 && <span className="sub">{t("{n}× opgetreden", { n: row.occurrences })}</span>}</td>
            <td><time dateTime={at} title={formatDateTime(at, t)}>{relativeTime(at, t)}</time></td>
            {editor && <td>{row.status === "open" && !row.suppressed_reason
              ? <RowAction action={acknowledgeFromList} id={row.id} label={t("Bevestigen§alert")} busyLabel={t("Bezig…")} />
              : null}</td>}
          </tr>;
        })}
        {!rows.length && <tr><td colSpan={editor ? 6 : 5} className="text-mu">
          {params.filter === "actief" && !params.q && !params.severity ? t("Geen actieve alerts. Zodra een regel een probleem meet, verschijnt het hier.") : t("Geen alerts gevonden met deze filters.")}
        </td></tr>}
      </tbody>
    </table></div>
    {pages > 1 && <nav className="flex items-center justify-between text-sm" aria-label={t("Paginering")}>
      <span className="text-mu">{t("{from}–{to} van {total}", { from: from + 1, to: Math.min(from + ALERT_PAGE_SIZE, count), total: count })}</span>
      <div className="flex gap-2">
        {params.page > 1 && <Link className="btn" href={alertsHref(params, { page: params.page - 1 })} rel="prev">{t("Vorige")}</Link>}
        {params.page < pages && <Link className="btn" href={alertsHref(params, { page: params.page + 1 })} rel="next">{t("Volgende")}</Link>}
      </div>
    </nav>}
  </>;
}
