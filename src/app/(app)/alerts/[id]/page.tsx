import Link from "next/link";
import { notFound } from "next/navigation";
import Status from "@/components/Status";
import ActionForm, { ActionButton } from "@/components/ActionForm";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { canEdit } from "@/lib/types";
import { isUuid } from "@/lib/validate";
import { deviceHref } from "@/lib/routes";
import {
  ACTIVITY_LABEL, ALERTS, ALERT_SEVERITY, RULE_TYPES, SNOOZE_OPTIONS, STATE_LABEL, SUPPRESSED_LABEL,
  alertSeverity, alertState, formatDateTime, isRuleType,
} from "@/lib/alerts";
import { acknowledgeAlert, resolveAlert, snoozeAlert } from "../actions";

type Alert = {
  id: string; rule_id: string | null; rule_type: string; severity: string; title: string; detail: string | null; status: string;
  suppressed_reason: string | null; suppressed_by: string | null; snoozed_until: string | null; occurrences: number;
  opened_at: string; acknowledged_at: string | null; resolved_at: string | null; resolution: string | null; component_id: string;
  components: { name: string } | null;
};
type Activity = { id: number; action: string; note: string | null; created_at: string; actor_id: string | null; profiles: { full_name: string | null } | null };

export default async function AlertDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { supabase, orgId, role } = await getContext();
  const [alertResult, activityResult] = await Promise.all([
    supabase.from("alerts")
      .select("id,rule_id,rule_type,severity,title,detail,status,suppressed_reason,suppressed_by,snoozed_until,occurrences,opened_at,acknowledged_at,resolved_at,resolution,component_id,components!alerts_component_id_org_id_fkey(name)")
      .eq("org_id", orgId).eq("id", id).maybeSingle(),
    supabase.from("alert_activity").select("id,action,note,created_at,actor_id,profiles!alert_activity_actor_id_fkey(full_name)")
      .eq("org_id", orgId).eq("alert_id", id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(100),
  ]);
  if (alertResult.error || activityResult.error) {
    await logError("alert.load_failed", alertResult.error ?? activityResult.error);
    throw new Error("De alert kon niet worden geladen.");
  }
  if (!alertResult.data) notFound();
  const alert = alertResult.data as unknown as Alert;
  const activity = (activityResult.data ?? []) as unknown as Activity[];
  const parent = alert.suppressed_by
    ? (await supabase.from("components").select("id,name").eq("org_id", orgId).eq("id", alert.suppressed_by).maybeSingle()).data
    : null;
  const state = alertState(alert);
  const editor = canEdit(role);
  const open = alert.status !== "resolved";
  const actor = (row: Activity) => row.actor_id ? row.profiles?.full_name || "Een gebruiker" : "NEXORA";

  return <div className="space-y-4">
    <div>
      <p className="mb-1 text-sm"><Link href={ALERTS} className="text-ac hover:underline">← Alerts</Link></p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="text-xl font-semibold">{alert.title}</h2>
        <Status severity={alertSeverity(alert.severity)} label={ALERT_SEVERITY[alert.severity]} />
      </div>
      <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-mu">
        <Link href={deviceHref(alert.component_id)} className="text-ink">{alert.components?.name ?? "Onbekend apparaat"}</Link>
        <span>{isRuleType(alert.rule_type) ? RULE_TYPES[alert.rule_type].label : alert.rule_type}</span>
        <span>Geopend {formatDateTime(alert.opened_at)}</span>
        {alert.occurrences > 1 && <span>{alert.occurrences}× opgetreden</span>}
      </p>
    </div>

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="panel" aria-labelledby="toestand">
        <div className="panel-head"><h3 id="toestand">Toestand: {STATE_LABEL[state]}</h3></div>
        <dl className="panel-body grid grid-cols-[10rem_1fr] gap-x-3 gap-y-2 text-sm">
          {alert.detail && <><dt className="text-mu">Gemeten</dt><dd>{alert.detail}</dd></>}
          {alert.suppressed_reason && <><dt className="text-mu">Onderdrukt</dt><dd>
            {SUPPRESSED_LABEL[alert.suppressed_reason]}
            {parent && <> (<Link href={deviceHref(parent.id)}>{parent.name}</Link>)</>}. Er gaat geen melding uit zolang dit duurt.
          </dd></>}
          {state === "snoozed" && alert.snoozed_until && <><dt className="text-mu">Gesnoozed tot</dt><dd>{formatDateTime(alert.snoozed_until)}</dd></>}
          {alert.acknowledged_at && open && <><dt className="text-mu">Bevestigd</dt><dd>{formatDateTime(alert.acknowledged_at)}</dd></>}
          {alert.resolved_at && <><dt className="text-mu">Opgelost</dt><dd>{formatDateTime(alert.resolved_at)} · {alert.resolution === "auto" ? "automatisch, het probleem werd niet meer gemeten" : "handmatig"}</dd></>}
          {!alert.rule_id && <><dt className="text-mu">Regel</dt><dd>De regel is verwijderd.</dd></>}
        </dl>
      </section>

      {editor && open && <section className="panel" aria-labelledby="acties">
        <div className="panel-head"><h3 id="acties">Opvolgen</h3></div>
        <div className="panel-body space-y-4 text-sm">
          {alert.status === "open" && <ActionForm action={acknowledgeAlert} className="space-y-2">
            <input type="hidden" name="id" value={alert.id} />
            <label htmlFor="ack-note" className="block">Bevestigen, met een notitie (optioneel)</label>
            <input id="ack-note" name="note" maxLength={500} className="input" placeholder="Bijvoorbeeld: ik ga erheen" />
            <ActionButton className="btn-primary">Bevestigen</ActionButton>
          </ActionForm>}
          <ActionForm action={snoozeAlert} className="space-y-2">
            <input type="hidden" name="id" value={alert.id} />
            <label htmlFor="snooze" className="block">Snoozen: geen melding gedurende</label>
            <div className="flex gap-2">
              <select id="snooze" name="minutes" className="input w-auto" defaultValue="60">
                {SNOOZE_OPTIONS.map(([minutes, label]) => <option key={minutes} value={minutes}>{label}</option>)}
                {state === "snoozed" && <option value="0">Snooze opheffen</option>}
              </select>
              <ActionButton className="btn">Opslaan</ActionButton>
            </div>
          </ActionForm>
          <ActionForm action={resolveAlert} className="space-y-2">
            <input type="hidden" name="id" value={alert.id} />
            <label htmlFor="resolve-note" className="block">Oplossen, met wat je hebt gedaan</label>
            <input id="resolve-note" name="note" maxLength={500} className="input" placeholder="Bijvoorbeeld: voeding vervangen" />
            <p className="text-xs text-mu">Meet NEXORA het probleem daarna nog steeds, dan gaat deze alert binnen een minuut weer open.</p>
            <ActionButton className="btn">Oplossen</ActionButton>
          </ActionForm>
        </div>
      </section>}
    </div>

    <section className="panel" aria-labelledby="geschiedenis">
      <div className="panel-head"><h3 id="geschiedenis">Geschiedenis<span className="count">{activity.length}</span></h3></div>
      {activity.length ? <ul className="feed">{activity.map((row) => <li key={row.id}>
        <time dateTime={row.created_at}>{formatDateTime(row.created_at)}</time>
        <span><b>{ACTIVITY_LABEL[row.action] ?? row.action}</b> door {actor(row)}{row.note && <small>{row.note}</small>}</span>
      </li>)}</ul> : <p className="panel-body text-sm text-mu">Nog geen geschiedenis.</p>}
    </section>
  </div>;
}
