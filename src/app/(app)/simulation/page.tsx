import Link from "next/link";
import PageHeader from "@/components/PageHeader";
import Status from "@/components/Status";
import ActionForm, { ActionButton, RowAction } from "@/components/ActionForm";
import { getContext } from "@/lib/org";
import { canEdit, TYPES } from "@/lib/types";
import { deviceHref } from "@/lib/routes";
import { logError } from "@/lib/log";
import { getT } from "@/lib/i18n/server";
import {
  INTENSITY, RECOVERY, RESET_SCOPES, SCENARIOS, SCENARIO_STATUS, SPEEDS, SPEED_SECONDS, deviceClass, isScenarioKind, isScenarioStatus,
  scenarioProgress, type ResetScope, type ScenarioRow, type Speed,
} from "@/lib/demo-simulation";
import type { Severity } from "@/lib/severity";
import ScenarioForm, { type TargetDevice } from "./ScenarioForm";
import { controlSimulation, resetDemo, rollbackScenario, stopScenario } from "./actions";

export const dynamic = "force-dynamic";

type Sim = { status: string; speed: string; started_at: string; last_tick_at: string | null; last_action_at: string; ticks: number; auto_paused: boolean; history_complete: boolean };
type Device = { id: string; name: string; type: string; status: string; location: string | null };
type Event = { id: string; component_id: string | null; event_type: string; severity: string; message: string; created_at: string };

const STATUS_SEVERITY: Record<string, Severity> = { scheduled: "info", active: "warning", recovering: "info", finished: "ok", stopped: "unknown" };
const EVENT_SEVERITY: Record<string, Severity> = { critical: "critical", warning: "warning", info: "info" };

/**
 * Simulatiecentrum van de demo (ADR 0027): bedienen, scenario's, wat er gebeurt en terugzetten.
 * In productie staat hier alleen uitleg; de acties en de database weigeren daar alles.
 */
export default async function SimulationPage() {
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);

  if (environment !== "demo") {
    return <div className="space-y-5">
      <PageHeader section={t("Demo")} title={t("Simulatie")} description={t("Het simulatiecentrum bestaat alleen in de demo-omgeving.")} />
      <section className="panel" aria-labelledby="sim-prod">
        <div className="panel-head"><h2 id="sim-prod">{t("Je zit in productie")}</h2></div>
        <div className="panel-body space-y-2 text-sm">
          <p>{t("In productie komen alle gegevens van echte bronnen: agents, collectors en wat je zelf vastlegt. Hier wordt niets gesimuleerd en niets teruggezet.")}</p>
          <p className="text-mu">{t("Schakel bovenaan naar Demo om de simulatie te bedienen. De database weigert simulatiefuncties voor een productie-organisatie, ook als iemand ze rechtstreeks aanroept.")}</p>
        </div>
      </section>
    </div>;
  }

  const [simResult, scenarioResult, deviceResult, eventResult, alertResult] = await Promise.all([
    supabase.from("demo_simulations").select("status,speed,started_at,last_tick_at,last_action_at,ticks,auto_paused,history_complete").eq("org_id", orgId).maybeSingle(),
    supabase.from("demo_scenarios").select("id,kind,component_id,intensity,duration_minutes,starts_at,ends_at,recovery,status,stopped_at,finished_at,created_at")
      .eq("org_id", orgId).order("created_at", { ascending: false }).limit(40),
    supabase.from("components").select("id,name,type,status,location").eq("org_id", orgId).neq("status", "retired").order("name").limit(2000),
    supabase.from("infrastructure_events").select("id,component_id,event_type,severity,message,created_at").eq("org_id", orgId).eq("source", "demo")
      .order("created_at", { ascending: false }).limit(25),
    supabase.from("alerts").select("severity").eq("org_id", orgId).neq("status", "resolved").is("suppressed_reason", null).limit(1000),
  ]);
  for (const r of [simResult, scenarioResult, deviceResult, eventResult, alertResult]) if (r.error) await logError("simulation.load_failed", r.error);

  const sim = simResult.data as Sim | null;
  const scenarios = (scenarioResult.data ?? []) as ScenarioRow[];
  const devices = (deviceResult.data ?? []) as Device[];
  const events = (eventResult.data ?? []) as Event[];
  const openAlerts = alertResult.data ?? [];
  const names = new Map(devices.map((d) => [d.id, d.name]));
  const operator = canEdit(role);
  const admin = role === "admin";
  const now = new Date().getTime();
  const running = scenarios.filter((s) => s.status === "scheduled" || s.status === "active" || s.status === "recovering");
  const past = scenarios.filter((s) => s.status === "finished" || s.status === "stopped").slice(0, 15);
  const speed: Speed = sim && sim.speed in SPEEDS ? (sim.speed as Speed) : "normal";
  const targets: TargetDevice[] = devices.map((d) => ({ id: d.id, name: d.name, location: d.location ?? t("Zonder locatie"), cls: deviceClass(d.type, d.name), offline: d.status === "offline" }));

  const byLocation = new Map<string, { total: number; offline: number; maintenance: number }>();
  for (const d of devices) {
    const key = d.location ?? t("Zonder locatie");
    const row = byLocation.get(key) ?? { total: 0, offline: 0, maintenance: 0 };
    row.total += 1; if (d.status === "offline") row.offline += 1; if (d.status === "maintenance") row.maintenance += 1;
    byLocation.set(key, row);
  }
  const byType = new Map<string, number>();
  for (const d of devices) byType.set(d.type, (byType.get(d.type) ?? 0) + 1);

  const kindLabel = (kind: string) => isScenarioKind(kind) ? t(SCENARIOS[kind].label) : kind;
  const statusLabel = (status: string) => isScenarioStatus(status) ? t(SCENARIO_STATUS[status]) : status;
  const target = (id: string | null) => id && names.has(id) ? <Link href={deviceHref(id)}>{names.get(id)}</Link> : <span className="text-mu">—</span>;
  const stamp = (at: string | null) => at ? t.dateTime(at, { dateStyle: "short", timeStyle: "medium" }) : "—";

  return <div className="space-y-5">
    <PageHeader section={t("Demo")} title={t("Simulatie")}
      description={t("Bedien de gesimuleerde omgeving van NEXORA Demo Corporation: tempo, scenario's en terugzetten. Alles werkt alleen in deze demo-omgeving; productie blijft onaangeroerd.")}
      actions={operator && sim && <>
        {sim.status === "running"
          ? <ActionForm action={controlSimulation}><input type="hidden" name="action" value="pause" /><ActionButton className="btn">{t("Pauzeren")}</ActionButton></ActionForm>
          : <ActionForm action={controlSimulation}><input type="hidden" name="action" value="resume" /><ActionButton className="btn-primary">{t("Hervatten")}</ActionButton></ActionForm>}
      </>} />

    <div>
      <dl className="facts">
        <div><dt>{t("Simulatie")}</dt><dd><Status severity={sim?.status === "running" ? "ok" : "unknown"} label={sim?.status === "running" ? t("Loopt") : sim?.auto_paused ? t("Gepauzeerd (automatisch)") : t("Gepauzeerd")} /></dd></div>
        <div><dt>{t("Tempo")}</dt><dd>{t(SPEEDS[speed])} <span className="text-mu font-mono text-xs">· {t("elke {n} s", { n: SPEED_SECONDS[speed] })}</span></dd></div>
        <div><dt>{t("Laatste stap")}</dt><dd className="font-mono">{stamp(sim?.last_tick_at ?? null)}</dd></div>
        <div><dt>{t("Stappen")}</dt><dd className="font-mono">{t.num(sim?.ticks ?? 0)}</dd></div>
        <div><dt>{t("Historie")}</dt><dd>{sim?.history_complete === false ? <span className="text-wa">{t("Wordt aangevuld")}</span> : t("24 uur en 30 dagen")}</dd></div>
        <div><dt>{t("Scenario's")}</dt><dd className="font-mono">{t("{active} actief, {scheduled} gepland", { active: running.filter((s) => s.status !== "scheduled").length, scheduled: running.filter((s) => s.status === "scheduled").length })}</dd></div>
        <div><dt>{t("Open alerts")}</dt><dd className="font-mono"><Link href="/alerts">{openAlerts.length}</Link></dd></div>
      </dl>
      <p className="mt-1.5 text-xs text-mu">{sim?.auto_paused
        ? t("Na 2 uur zonder handeling pauzeert de simulatie zelf, zodat de demo niet onbeperkt meetpunten schrijft. Hervat om verder te gaan.")
        : t("De simulatie zet een stap zodra iemand de demo bekijkt (en elke minuut op de achtergrond zolang er de laatste 15 minuten iemand keek).")}</p>
    </div>
    {!operator && <p className="text-sm text-mu">{t("Je hebt alleen leesrechten: beheerders en engineers bedienen de simulatie.")}</p>}

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
      <div className="min-w-0 space-y-5">
        <section className="panel" aria-labelledby="sim-running">
          <div className="panel-head"><h2 id="sim-running">{t("Lopende en geplande scenario's")}<span className="count">{running.length}</span></h2></div>
          {running.length ? <div className="overflow-x-auto"><table className="data-table min-w-[620px]">
            <thead><tr><th scope="col">{t("Scenario")}</th><th scope="col">{t("Doel")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Venster")}</th><th scope="col">{t("Voortgang")}</th>{operator && <th scope="col"><span className="sr-only">{t("Bediening")}</span></th>}</tr></thead>
            <tbody>{running.map((s) => <tr key={s.id} data-sev={s.status === "active" ? "warning" : "info"}>
              <td><span className="font-medium">{kindLabel(s.kind)}</span><span className="sub">{t(INTENSITY[(s.intensity as 1 | 2 | 3)] ?? INTENSITY[2])} · {t("{n} min", { n: s.duration_minutes })} · {t(RECOVERY[s.recovery === "instant" ? "instant" : "gradual"])} {t("herstel")}</span></td>
              <td className="whitespace-nowrap">{target(s.component_id)}</td>
              <td><Status severity={STATUS_SEVERITY[s.status] ?? "unknown"} label={statusLabel(s.status)} /></td>
              <td className="whitespace-nowrap font-mono text-xs">{t.time(s.starts_at, { timeStyle: "short" })}–{t.time(s.ends_at, { timeStyle: "short" })}</td>
              <td className="font-mono text-xs">{s.status === "recovering" ? t("afbouwen") : <><progress className="sim-progress" max={100} value={scenarioProgress(s, now)} aria-label={t("Voortgang")} /> {scenarioProgress(s, now)}%</>}</td>
              {operator && <td><div className="flex justify-end gap-2">
                {s.status !== "recovering" && <RowAction action={stopScenario} id={s.id} label={t("Stoppen")} busyLabel={t("Bezig…")} className="btn" />}
                <RowAction action={rollbackScenario} id={s.id} label={t("Terugdraaien")} busyLabel={t("Bezig…")} className="btn" confirm={t("Waarden en status meteen terugzetten naar normaal?")} />
              </div></td>}
            </tr>)}</tbody>
          </table></div> : <p className="panel-body text-sm text-mu">{t("Er loopt geen scenario. De metingen volgen het normale dagritme met af en toe een piek.")}</p>}
        </section>

        <section className="panel" aria-labelledby="sim-activity">
          <div className="panel-head"><h2 id="sim-activity">{t("Wat de simulatie deed")}<span className="count">{events.length}</span></h2><Link href="/infrastructure/history" className="text-sm text-ac hover:underline">{t("Volledige geschiedenis")}</Link></div>
          {events.length ? <ol className="sim-log">{events.map((e) => <li key={e.id} data-sev={EVENT_SEVERITY[e.severity] ?? "info"}>
            <time className="font-mono text-xs text-mu" dateTime={e.created_at}>{stamp(e.created_at)}</time>
            <span>{e.message}{e.component_id && names.has(e.component_id) && <> · {target(e.component_id)}</>}</span>
          </li>)}</ol> : <p className="panel-body text-sm text-mu">{t("Nog geen gebeurtenissen van de simulatie.")}</p>}
        </section>

        {past.length > 0 && <section className="panel" aria-labelledby="sim-past">
          <div className="panel-head"><h2 id="sim-past">{t("Afgelopen scenario's")}<span className="count">{past.length}</span></h2></div>
          <div className="overflow-x-auto"><table className="data-table min-w-[560px]">
            <thead><tr><th scope="col">{t("Scenario")}</th><th scope="col">{t("Doel")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Begonnen")}</th><th scope="col">{t("Klaar")}</th></tr></thead>
            <tbody>{past.map((s) => <tr key={s.id}>
              <td>{kindLabel(s.kind)}<span className="sub">{t(INTENSITY[(s.intensity as 1 | 2 | 3)] ?? INTENSITY[2])}</span></td>
              <td>{target(s.component_id)}</td>
              <td><Status severity={STATUS_SEVERITY[s.status] ?? "unknown"} label={statusLabel(s.status)} /></td>
              <td className="font-mono text-xs">{stamp(s.starts_at)}</td>
              <td className="font-mono text-xs">{stamp(s.finished_at ?? s.stopped_at)}</td>
            </tr>)}</tbody>
          </table></div>
        </section>}

        <section className="panel" aria-labelledby="sim-infra">
          <div className="panel-head"><h2 id="sim-infra">{t("Gesimuleerde infrastructuur")}<span className="count">{devices.length}</span></h2><Link href="/topology" className="text-sm text-ac hover:underline">{t("Naar de topologie")}</Link></div>
          <div className="overflow-x-auto"><table className="data-table min-w-[480px]">
            <thead><tr><th scope="col">{t("Vestiging")}</th><th scope="col" className="num">{t("Apparaten")}</th><th scope="col" className="num">{t("Offline")}</th><th scope="col" className="num">{t("Onderhoud")}</th></tr></thead>
            <tbody>{[...byLocation].sort((a, b) => b[1].total - a[1].total).map(([location, row]) => <tr key={location} data-sev={row.offline ? "critical" : undefined}>
              <th scope="row">{location}</th><td className="num font-mono">{row.total}</td><td className="num font-mono">{row.offline || "—"}</td><td className="num font-mono">{row.maintenance || "—"}</td>
            </tr>)}</tbody>
          </table></div>
          <p className="panel-body text-xs text-mu">{[...byType].sort((a, b) => b[1] - a[1]).map(([type, n]) => `${TYPES[type] ? t(TYPES[type]) : type} ${n}`).join(" · ")}</p>
        </section>
      </div>

      <div className="min-w-0 space-y-5">
        {operator && <section className="panel" aria-labelledby="sim-start">
          <div className="panel-head"><h2 id="sim-start">{t("Scenario starten")}</h2></div>
          <div className="panel-body"><ScenarioForm devices={targets} /></div>
        </section>}

        {operator && <section className="panel" aria-labelledby="sim-speed">
          <div className="panel-head"><h2 id="sim-speed">{t("Tempo")}</h2></div>
          <div className="panel-body space-y-2">
            <div className="segmented" role="group" aria-label={t("Tempo")}>
              {(Object.keys(SPEEDS) as Speed[]).map((s) => <ActionForm key={s} action={controlSimulation} className="contents">
                <input type="hidden" name="action" value="speed" /><input type="hidden" name="speed" value={s} />
                <ActionButton className="sim-seg" aria-pressed={speed === s}>{t(SPEEDS[s])}</ActionButton>
              </ActionForm>)}
            </div>
            <p className="text-xs text-mu">{t("Langzaam: een stap per 3 minuten. Normaal: per minuut. Snel: per 20 seconden. Een open scherm vraagt elke 15 seconden om nieuwe stand.")}</p>
          </div>
        </section>}

        {operator && <section className="panel" aria-labelledby="sim-reset">
          <div className="panel-head"><h2 id="sim-reset">{t("Terugzetten")}</h2></div>
          <div className="panel-body space-y-3">
            {(Object.keys(RESET_SCOPES) as ResetScope[]).filter((scope) => admin || scope === "alerts").map((scope) => <ActionForm key={scope} action={resetDemo} className="sim-reset">
              <input type="hidden" name="scope" value={scope} />
              <div className="min-w-0"><p className="font-medium">{t(RESET_SCOPES[scope].label)}</p><p className="text-xs text-mu">{t(RESET_SCOPES[scope].help)}</p>
                <label className="mt-1 flex items-center gap-2 text-xs"><input type="checkbox" name="confirm" value="ja" required />{t("Ja, terugzetten")}</label></div>
              <ActionButton className={scope === "all" ? "btn-danger" : "btn"}>{t("Terugzetten")}</ActionButton>
            </ActionForm>)}
            {!admin && <p className="text-xs text-mu">{t("Metingen, topologie en alles terugzetten kan alleen een beheerder.")}</p>}
          </div>
        </section>}

        <section className="panel" aria-labelledby="sim-about">
          <div className="panel-head"><h2 id="sim-about">{t("Over deze demo")}</h2></div>
          <dl className="panel-body sim-about text-sm">
            <dt>{t("Wat is echt")}</dt><dd>{t("Niets: NEXORA Demo Corporation, haar apparaten, metingen en gebeurtenissen zijn fictief. Er gaan geen verbindingen naar buiten en er worden geen systemen aangestuurd.")}</dd>
            <dt>{t("Hoe metingen ontstaan")}</dt><dd>{t("Per apparaat en meetwaarde een vaste basis, een dagritme (werkdag, nacht, weekend, back-upvenster), ruis en af en toe een piek. Herhaalbaar: hetzelfde moment geeft dezelfde basiswaarde.")}</dd>
            <dt>{t("Scenario's")}</dt><dd>{t("Een scenario verandert de metingen van het doel en wat ervan afhangt (twee stappen volgens de afhankelijkheden). Alerts, incidenten en de topologie volgen vanzelf, met dezelfde regels als in productie.")}</dd>
            <dt>{t("Scheiding")}</dt><dd>{t("Alles staat in een eigen demo-organisatie. De database staat simulatiefuncties alleen toe voor een demo-organisatie en schrijft alleen bron 'demo'; productie kan geen gesimuleerde meetwaarden ontvangen.")}</dd>
          </dl>
        </section>
      </div>
    </div>
  </div>;
}
