import Link from "next/link";
import Status, { HealthStatus } from "@/components/Status";
import ActionForm, { ActionButton } from "@/components/ActionForm";
import { eventSeverity } from "@/lib/severity";
import { toHealth } from "@/lib/health";
import { logError } from "@/lib/log";
import { TYPES, type MonitoringEvent } from "@/lib/types";
import { deviceHref } from "@/lib/routes";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { relativeTime } from "@/lib/monitoring-status";
import {
  ACTIVITY_LABEL, ALERT_SEVERITY, RULE_TYPES, SNOOZE_OPTIONS, STATE_LABEL, SUPPRESSED_LABEL,
  alertHref, alertSeverity, alertState, formatDateTime, isRuleType,
} from "@/lib/alerts";
import type { T } from "@/lib/i18n";
import { acknowledgeAlert, resolveAlert, snoozeAlert } from "./actions";

/**
 * Onderzoek van één alert (Redesign 3.0, ADR 0030): wat er gemeten is, wat ermee gebeurd is, welk apparaat het raakt
 * en wat daar verder speelt. Dezelfde weergave staat als paneel naast de lijst (/alerts?alert=…) en als eigen pagina
 * (/alerts/[id]), zodat een gedeelde link altijd werkt.
 */

type Alert = {
  id: string; rule_id: string | null; rule_type: string; severity: string; title: string; detail: string | null; status: string;
  suppressed_reason: string | null; suppressed_by: string | null; snoozed_until: string | null; occurrences: number;
  opened_at: string; updated_at: string; acknowledged_at: string | null; resolved_at: string | null; resolution: string | null; component_id: string;
  acknowledger: { full_name: string | null } | null;
};
type Activity = { id: number; action: string; note: string | null; created_at: string; actor_id: string | null; profiles: { full_name: string | null } | null };
type Device = { id: string; name: string; type: string; health: string | null; ip_address: unknown; location: string | null };
type Related = { id: string; title: string; severity: string; opened_at: string };

export type Investigation = {
  alert: Alert; activity: Activity[]; device: Device | null; parent: { id: string; name: string } | null; related: Related[]; events: MonitoringEvent[];
};

/** Laadt alles voor het onderzoek. null als de alert niet bestaat in deze organisatie. */
export async function loadInvestigation(supabase: AppSupabaseClient, orgId: string, id: string, t: T): Promise<Investigation | null> {
  const [alertResult, activityResult] = await Promise.all([
    supabase.from("alerts")
      .select("id,rule_id,rule_type,severity,title,detail,status,suppressed_reason,suppressed_by,snoozed_until,occurrences,opened_at,updated_at,acknowledged_at,resolved_at,resolution,component_id,acknowledger:profiles!alerts_acknowledged_by_fkey(full_name)")
      .eq("org_id", orgId).eq("id", id).maybeSingle(),
    supabase.from("alert_activity").select("id,action,note,created_at,actor_id,profiles!alert_activity_actor_id_fkey(full_name)")
      .eq("org_id", orgId).eq("alert_id", id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(100),
  ]);
  if (alertResult.error || activityResult.error) {
    await logError("alert.load_failed", alertResult.error ?? activityResult.error);
    throw new Error(t("De alert kon niet worden geladen."));
  }
  if (!alertResult.data) return null;
  const alert = alertResult.data as unknown as Alert;
  const [device, related, events, parent] = await Promise.all([
    supabase.from("device_overview").select("id,name,type,health,ip_address,location").eq("org_id", orgId).eq("id", alert.component_id).maybeSingle(),
    supabase.from("alerts").select("id,title,severity,opened_at").eq("org_id", orgId).eq("component_id", alert.component_id).neq("id", alert.id)
      .neq("status", "resolved").order("severity").order("opened_at", { ascending: false }).limit(5),
    supabase.from("infrastructure_events").select("id,component_id,event_type,severity,message,source,created_at").eq("org_id", orgId)
      .eq("component_id", alert.component_id).order("created_at", { ascending: false }).limit(5),
    alert.suppressed_by ? supabase.from("components").select("id,name").eq("org_id", orgId).eq("id", alert.suppressed_by).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  // De context is aanvullend: een fout daar verbergt de alert niet.
  for (const result of [device, related, events, parent]) if (result.error) await logError("alert.context_failed", result.error);
  return {
    alert, activity: (activityResult.data ?? []) as unknown as Activity[],
    device: (device.data ?? null) as unknown as Device | null, parent: (parent.data ?? null) as { id: string; name: string } | null,
    related: (related.data ?? []) as Related[], events: (events.data ?? []) as MonitoringEvent[],
  };
}

export default function AlertInvestigation({ data, editor, t, mode, close }: { data: Investigation; editor: boolean; t: T; mode: "pane" | "page"; close: string }) {
  const { alert, activity, device, parent, related, events } = data;
  const state = alertState(alert);
  const open = alert.status !== "resolved";
  const actor = (row: Activity) => row.actor_id ? row.profiles?.full_name || t("Een gebruiker") : "NEXORA";
  const severity = alertSeverity(alert.severity);
  const deviceName = device?.name ?? t("Onbekend apparaat");

  return <article className={`investigation is-${mode}`} data-sev={open ? severity : undefined} aria-labelledby="alert-kop">
    <header className="investigation-head">
      <div className="investigation-nav">
        {mode === "pane"
          ? <><Link href={close} className="investigation-back">{t("← Terug naar de lijst")}</Link><Link href={alertHref(alert.id)}>{t("Open als pagina")}</Link></>
          : <Link href={close} className="investigation-back">{t("← Alerts")}</Link>}
      </div>
      <p className="investigation-kicker">{isRuleType(alert.rule_type) ? t(RULE_TYPES[alert.rule_type].label) : alert.rule_type}</p>
      <h2 id="alert-kop">{alert.title}</h2>
      <div className="investigation-state">
        <Status severity={severity} label={ALERT_SEVERITY[alert.severity] ? t(ALERT_SEVERITY[alert.severity]) : alert.severity} />
        <span className={`state-chip is-${state}`}>{t(STATE_LABEL[state])}</span>
        {alert.occurrences > 1 && <span className="state-chip">{t("{n}× opgetreden", { n: alert.occurrences })}</span>}
      </div>
      {alert.detail && <p className="investigation-detail">{alert.detail}</p>}
    </header>

    <dl className="facts investigation-facts">
      <div><dt>{t("Apparaat")}</dt><dd><Link href={deviceHref(alert.component_id)}>{deviceName}</Link></dd></div>
      <div><dt>{t("Geopend")}</dt><dd className="font-mono"><time dateTime={alert.opened_at} title={formatDateTime(alert.opened_at, t)}>{relativeTime(alert.opened_at, t)}</time></dd></div>
      <div><dt>{t("Laatste wijziging")}</dt><dd className="font-mono"><time dateTime={alert.updated_at} title={formatDateTime(alert.updated_at, t)}>{relativeTime(alert.updated_at, t)}</time></dd></div>
      <div><dt>{t("Opgepakt door")}</dt><dd>{alert.acknowledged_at ? alert.acknowledger?.full_name || t("Een gebruiker") : <span className="text-mu">{t("nog niemand")}</span>}</dd></div>
    </dl>

    <div className="investigation-grid">
      <div className="investigation-main">
        <section className="panel" aria-labelledby="toestand">
          <div className="panel-head"><h3 id="toestand">{t("Toestand: {state}", { state: t(STATE_LABEL[state]) })}</h3></div>
          <dl className="kv">
            <div><dt>{t("Regel")}</dt><dd>{!alert.rule_id ? t("De regel is verwijderd.") : isRuleType(alert.rule_type) ? t(RULE_TYPES[alert.rule_type].label) : alert.rule_type}</dd></div>
            {alert.detail && <div><dt>{t("Gemeten")}</dt><dd>{alert.detail}</dd></div>}
            {alert.suppressed_reason && <div><dt>{t("Onderdrukt")}</dt><dd>
              {SUPPRESSED_LABEL[alert.suppressed_reason] ? t(SUPPRESSED_LABEL[alert.suppressed_reason]) : alert.suppressed_reason}
              {parent && <> (<Link href={deviceHref(parent.id)}>{parent.name}</Link>)</>}{t(". Er gaat geen melding uit zolang dit duurt.")}
            </dd></div>}
            {state === "snoozed" && alert.snoozed_until && <div><dt>{t("Gesnoozed tot")}</dt><dd>{formatDateTime(alert.snoozed_until, t)}</dd></div>}
            <div><dt>{t("Geopend")}</dt><dd className="font-mono">{formatDateTime(alert.opened_at, t)}</dd></div>
            {alert.acknowledged_at && open && <div><dt>{t("Bevestigd")}</dt><dd>{formatDateTime(alert.acknowledged_at, t)}</dd></div>}
            {alert.resolved_at && <div><dt>{t("Opgelost")}</dt><dd>{formatDateTime(alert.resolved_at, t)} · {alert.resolution === "auto" ? t("automatisch, het probleem werd niet meer gemeten") : t("handmatig")}</dd></div>}
          </dl>
        </section>

        {editor && open && <section className="panel" aria-labelledby="acties">
          <div className="panel-head"><h3 id="acties">{t("Opvolgen")}</h3></div>
          <div className="followup">
            {alert.status === "open" && <ActionForm action={acknowledgeAlert} className="followup-step">
              <input type="hidden" name="id" value={alert.id} />
              <label htmlFor="ack-note">{t("Bevestigen, met een notitie (optioneel)")}</label>
              <div className="followup-row">
                <input id="ack-note" name="note" maxLength={500} className="input" placeholder={t("Bijvoorbeeld: ik ga erheen")} />
                <ActionButton className="btn btn-primary">{t("Bevestigen§alert")}</ActionButton>
              </div>
            </ActionForm>}
            <ActionForm action={snoozeAlert} className="followup-step">
              <input type="hidden" name="id" value={alert.id} />
              <label htmlFor="snooze">{t("Snoozen: geen melding gedurende")}</label>
              <div className="followup-row">
                <select id="snooze" name="minutes" className="input" defaultValue="60">
                  {SNOOZE_OPTIONS.map(([minutes, label]) => <option key={minutes} value={minutes}>{t(label)}</option>)}
                  {state === "snoozed" && <option value="0">{t("Snooze opheffen")}</option>}
                </select>
                <ActionButton className="btn">{t("Opslaan")}</ActionButton>
              </div>
            </ActionForm>
            <ActionForm action={resolveAlert} className="followup-step">
              <input type="hidden" name="id" value={alert.id} />
              <label htmlFor="resolve-note">{t("Oplossen, met wat je hebt gedaan")}</label>
              <div className="followup-row">
                <input id="resolve-note" name="note" maxLength={500} className="input" placeholder={t("Bijvoorbeeld: voeding vervangen")} />
                <ActionButton className="btn">{t("Oplossen")}</ActionButton>
              </div>
              <p className="followup-note">{t("Meet NEXORA het probleem daarna nog steeds, dan gaat deze alert binnen een minuut weer open.")}</p>
            </ActionForm>
          </div>
        </section>}

        <section className="panel" aria-labelledby="geschiedenis">
          <div className="panel-head"><h3 id="geschiedenis">{t("Geschiedenis")}<span className="count">{activity.length}</span></h3></div>
          {activity.length ? <ul className="feed">{activity.map((row) => <li key={row.id}>
            <time dateTime={row.created_at}>{formatDateTime(row.created_at, t)}</time>
            <span><b>{ACTIVITY_LABEL[row.action] ? t(ACTIVITY_LABEL[row.action]) : row.action}</b> {t("door {actor}", { actor: actor(row) })}{row.note && <small>{row.note}</small>}</span>
          </li>)}</ul> : <p className="panel-body text-sm text-mu">{t("Nog geen geschiedenis.")}</p>}
        </section>
      </div>

      <aside className="investigation-context" aria-label={t("Context van het apparaat")}>
        <section className="context-block" aria-labelledby="ctx-apparaat">
          <h3 id="ctx-apparaat">{t("Getroffen apparaat")}</h3>
          {device ? <>
            <p className="context-device"><Link href={deviceHref(device.id)}>{device.name}</Link><HealthStatus health={toHealth(device.health)} /></p>
            <dl className="kv is-tight">
              <div><dt>{t("Soort")}</dt><dd>{TYPES[device.type] ? t(TYPES[device.type]) : device.type}</dd></div>
              {!!device.ip_address && <div><dt>{t("IP-adres")}</dt><dd className="mono">{String(device.ip_address)}</dd></div>}
              {device.location && <div><dt>{t("Locatie")}</dt><dd>{device.location}</dd></div>}
            </dl>
            <p className="context-links"><Link href={`/infrastructure?asset=${device.id}`}>{t("In de verkenner")}</Link><Link href={`/topology?focus=${device.id}`}>{t("Op de kaart")}</Link></p>
          </> : <p className="text-sm text-mu">{t("Het apparaat bestaat niet meer.")}</p>}
        </section>
        <section className="context-block" aria-labelledby="ctx-gerelateerd">
          <h3 id="ctx-gerelateerd">{t("Ook open op dit apparaat")}<span className="count">{related.length}</span></h3>
          {related.length ? <ul className="inspector-alerts">{related.map((row) => <li key={row.id} data-sev={alertSeverity(row.severity)}>
            <Status severity={alertSeverity(row.severity)} label={null} />
            <Link href={`/alerts?alert=${row.id}`}>{row.title}</Link>
            <time dateTime={row.opened_at}>{relativeTime(row.opened_at, t)}</time>
          </li>)}</ul> : <p className="text-sm text-mu">{t("Geen andere open alerts.")}</p>}
        </section>
        <section className="context-block" aria-labelledby="ctx-gebeurtenissen">
          <h3 id="ctx-gebeurtenissen">{t("Gebeurtenissen van het apparaat")}</h3>
          {events.length ? <ul className="feed is-compact">{events.map((event) => <li key={event.id}>
            <time dateTime={event.created_at}>{relativeTime(event.created_at, t)}</time>
            <span className="node"><Status severity={eventSeverity(event.severity)} label={null} /></span>
            <span>{event.message}</span>
          </li>)}</ul> : <p className="text-sm text-mu">{t("Nog geen gebeurtenissen voor dit apparaat.")}</p>}
        </section>
      </aside>
    </div>
  </article>;
}
