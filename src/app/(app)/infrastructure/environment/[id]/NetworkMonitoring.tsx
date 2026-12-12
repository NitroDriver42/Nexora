import Link from "next/link";
import { RowAction } from "@/components/ActionForm";
import MetricChart from "@/components/MetricChart";
import Status from "@/components/Status";
import { startMonitoring, stopMonitoring } from "@/app/(app)/infrastructure/network-scan/actions";
import { PORT_STATUS, speedText, trafficText } from "@/lib/discovery";
import { logError } from "@/lib/log";
import { seriesFromRollup } from "@/lib/monitoring";
import { loadRollup } from "@/lib/metrics-server";
import { relativeTime } from "@/lib/monitoring-status";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";

type Port = { name: string; alias: string | null; status: string; status_since: string; speed_mbps: number | null; in_mbps: number | null; out_mbps: number | null; measured_at: string };

/** Meten door een collector: aan of uit, reactietijd en de poorten naar andere netwerkapparaten. Alleen voor gevonden apparaten. */
export default async function NetworkMonitoring({ supabase, orgId, id, enabled, editor }: { supabase: AppSupabaseClient; orgId: string; id: string; enabled: boolean; editor: boolean }) {
  const t = await getT();
  const [found, devices, portsResult, metrics] = await Promise.all([
    supabase.from("discovery_candidates").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("component_id", id).eq("status", "accepted"),
    supabase.rpc("monitored_devices", { p_org: orgId }).eq("component_id", id),
    supabase.from("network_ports").select("name,alias,status,status_since,speed_mbps,in_mbps,out_mbps,measured_at").eq("org_id", orgId).eq("component_id", id).order("name"),
    loadRollup(supabase, orgId, ["latency_ms", "packet_loss_percent", "temperature_c"], "24h", id),
  ]);
  const failed = found.error ?? devices.error ?? portsResult.error;
  if (failed) {
    await logError("device.network_failed", failed);
    return <section className="panel"><div className="panel-head"><h2>{t("Meten door een collector")}</h2></div><p className="panel-body text-sm text-mu">{t("Deze gegevens konden niet worden geladen.")}</p></section>;
  }
  if (!found.count) return null;
  const collector = devices.data?.[0]?.collector_name ?? null;
  const ports = (portsResult.data ?? []) as Port[];
  const series = (key: string, label: string) => seriesFromRollup(metrics ?? [], [{ key, label, color: "", field: "avg_value" }]);
  const has = (key: string) => (metrics ?? []).some((row) => row.metric === key);
  const note = metrics === null ? t("metingen niet beschikbaar") : undefined;
  return <div className="space-y-5">
    <section className="panel min-w-0"><div className="panel-head"><h2>{t("Meten door een collector")}</h2>
      {editor && (enabled ? <RowAction action={stopMonitoring} id={id} label={t("Stoppen met meten")} busyLabel={t("Bezig…")} confirm={t("Dit apparaat niet meer meten? De status wordt dan 'Niet gekoppeld'. Eerdere metingen blijven staan.")} />
        : <RowAction action={startMonitoring} id={id} label={t("Weer meten")} busyLabel={t("Bezig…")} />)}</div>
      <p className="panel-body text-sm">{collector ? <>{t("Collector")} <b>{collector}</b> {t("meet dit apparaat elke minuut.")}</>
        : !enabled ? t("Meten staat uit voor dit apparaat.")
        : <>{t("Dit apparaat wordt nu niet door een collector gemeten. Dat klopt als het een eigen agent heeft; controleer anders de")} <Link href="/infrastructure/network-scan#collectors" className="text-ac underline">{t("collector en het subnet")}</Link>.</>}</p>
      {ports.length > 0 && <div className="overflow-x-auto border-t border-ln"><table className="data-table min-w-[560px]">
        <caption className="sr-only">{t("Poorten met een ander netwerkapparaat")}</caption>
        <thead><tr><th scope="col">{t("Poort")}</th><th scope="col">{t("Stand")}</th><th scope="col">{t("Snelheid")}</th><th scope="col">{t("Verkeer (Mbps)")}</th><th scope="col">{t("Gemeten")}</th></tr></thead>
        <tbody>{ports.map((port) => <tr key={port.name}>
          <th scope="row" className="font-medium">{port.name}{port.alias && <span className="sub">{port.alias}</span>}</th>
          <td><Status severity={PORT_STATUS[port.status]?.severity ?? "unknown"} label={PORT_STATUS[port.status]?.label ?? port.status} /><span className="sub">{t("gewijzigd {when}", { when: relativeTime(port.status_since, t) })}</span></td>
          <td>{speedText(port.speed_mbps, t) ?? <span className="text-mu">{t("Onbekend")}</span>}</td>
          <td>{trafficText(port.in_mbps, port.out_mbps, t) ?? <span className="text-mu">{t("Nog niet bekend")}</span>}</td>
          <td>{relativeTime(port.measured_at, t)}</td>
        </tr>)}</tbody></table>
        <p className="border-t border-ln px-3 py-2 text-xs text-mu">{t("Alleen poorten waarop een ander netwerkapparaat zit. Poorten van werkplekken worden niet gemeten.")}</p></div>}
    </section>
    <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
      <MetricChart title={t("Reactietijd, laatste 24 uur")} unit="ms" series={series("latency_ms", t("Reactietijd"))} note={note} />
      {has("packet_loss_percent") && <MetricChart title={t("Pakketverlies, laatste 24 uur")} unit="%" series={series("packet_loss_percent", t("Pakketverlies"))} note={note} />}
      {has("temperature_c") && <MetricChart title={t("Temperatuur, laatste 24 uur")} unit="°C" series={series("temperature_c", t("Warmste sensor"))} note={note} />}
    </div>
  </div>;
}
