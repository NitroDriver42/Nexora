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

type Row = {
  id: string; severity: string; title: string; detail: string | null; status: string; suppressed_reason: string | null;
  snoozed_until: string | null; opened_at: string; resolved_at: string | null; occurrences: number; component_id: string;
  components: { name: string } | null;
};

export default async function Alerts({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseAlertParams(await searchParams);
  const { supabase, orgId, role, environment } = await getContext();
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
    throw new Error("De alerts konden niet worden geladen.");
  }
  const rows = (result.data ?? []) as unknown as Row[];
  const count = result.count ?? 0;
  const pages = Math.max(1, Math.ceil(count / ALERT_PAGE_SIZE));

  return <>
    {environment === "demo" && <p className="text-sm text-mu">Demo-alerts komen uit de demodata. Er worden nooit meldingen verstuurd vanuit de demo.</p>}
    <form className="filter-bar md:grid-cols-[minmax(12rem,1fr)_auto_auto_auto_auto]" role="search" aria-label="Alerts filteren">
      <input name="q" defaultValue={params.q} maxLength={100} placeholder="Zoek op apparaatnaam…" className="input" aria-label="Apparaat" />
      <select name="status" defaultValue={params.filter} className="input w-auto" aria-label="Status">
        {(Object.keys(ALERT_FILTERS) as AlertFilter[]).map((filter) => <option key={filter} value={filter}>{ALERT_FILTERS[filter]}</option>)}
      </select>
      <select name="ernst" defaultValue={params.severity} className="input w-auto" aria-label="Ernst">
        <option value="">Alle ernst</option><option value="critical">Kritiek</option><option value="warning">Waarschuwing</option>
      </select>
      <button className="btn justify-center">Filter</button>
      {(params.q || params.severity || params.filter !== "actief") && <Link href={alertsHref({ filter: "actief", q: "", severity: "", page: 1 })} className="btn justify-center">Wissen</Link>}
    </form>

    <p className="text-sm text-mu" role="status">
      {count} {count === 1 ? "alert" : "alerts"}{pages > 1 ? ` · pagina ${params.page} van ${pages}` : ""}
      {params.filter !== "actief" && <> · <Link href={alertsHref({ filter: "actief", q: "", severity: "", page: 1 })}>{active.count ?? 0} actief</Link></>}
      {params.filter !== "onderdrukt" && !!suppressed.count && <> · <Link href={alertsHref({ filter: "onderdrukt", q: "", severity: "", page: 1 })}>{suppressed.count} onderdrukt</Link></>}
    </p>
    <div className="panel overflow-x-auto"><table className="data-table min-w-[760px]">
      <thead><tr>
        <th scope="col">Ernst</th><th scope="col">Probleem</th><th scope="col">Apparaat</th><th scope="col">Toestand</th>
        <th scope="col">{params.filter === "opgelost" ? "Opgelost" : "Sinds"}</th>
        {editor && <th scope="col"><span className="sr-only">Acties</span></th>}
      </tr></thead>
      <tbody>
        {rows.map((row) => {
          const state = alertState(row);
          const at = params.filter === "opgelost" && row.resolved_at ? row.resolved_at : row.opened_at;
          return <tr key={row.id} data-sev={row.status === "resolved" ? undefined : alertSeverity(row.severity)}>
            <td><Status severity={alertSeverity(row.severity)} label={ALERT_SEVERITY[row.severity]} /></td>
            <td><Link href={alertHref(row.id)} className="font-medium">{row.title}</Link>{row.detail && <span className="sub">{row.detail}</span>}</td>
            <td><Link href={deviceHref(row.component_id)} prefetch={false}>{row.components?.name ?? "Onbekend apparaat"}</Link></td>
            <td>{STATE_LABEL[state]}
              {state === "suppressed" && row.suppressed_reason && <span className="sub">{SUPPRESSED_LABEL[row.suppressed_reason]}</span>}
              {state === "snoozed" && row.snoozed_until && <span className="sub">tot {formatDateTime(row.snoozed_until)}</span>}
              {row.occurrences > 1 && <span className="sub">{row.occurrences}× opgetreden</span>}</td>
            <td><time dateTime={at} title={formatDateTime(at)}>{relativeTime(at)}</time></td>
            {editor && <td>{row.status === "open" && !row.suppressed_reason
              ? <RowAction action={acknowledgeFromList} id={row.id} label="Bevestigen" busyLabel="Bezig…" />
              : null}</td>}
          </tr>;
        })}
        {!rows.length && <tr><td colSpan={editor ? 6 : 5} className="text-mu">
          {params.filter === "actief" && !params.q && !params.severity ? "Geen actieve alerts. Zodra een regel een probleem meet, verschijnt het hier." : "Geen alerts gevonden met deze filters."}
        </td></tr>}
      </tbody>
    </table></div>
    {pages > 1 && <nav className="flex items-center justify-between text-sm" aria-label="Paginering">
      <span className="text-mu">{from + 1}–{Math.min(from + ALERT_PAGE_SIZE, count)} van {count}</span>
      <div className="flex gap-2">
        {params.page > 1 && <Link className="btn" href={alertsHref(params, { page: params.page - 1 })} rel="prev">Vorige</Link>}
        {params.page < pages && <Link className="btn" href={alertsHref(params, { page: params.page + 1 })} rel="next">Volgende</Link>}
      </div>
    </nav>}
  </>;
}
