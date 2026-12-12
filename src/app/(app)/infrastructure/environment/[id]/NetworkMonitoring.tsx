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

type Port = { name: string; alias: string | null; status: string; status_since: string; speed_mbps: number | null; in_mbps: number | null; out_mbps: number | null; measured_at: string };

/** Meten door een collector: aan of uit, reactietijd en de poorten naar andere netwerkapparaten. Alleen voor gevonden apparaten. */
export default async function NetworkMonitoring({ supabase, orgId, id, enabled, editor }: { supabase: AppSupabaseClient; orgId: string; id: string; enabled: boolean; editor: boolean }) {
  const [found, devices, portsResult, metrics] = await Promise.all([
    supabase.from("discovery_candidates").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("component_id", id).eq("status", "accepted"),
    supabase.rpc("monitored_devices", { p_org: orgId }).eq("component_id", id),
    supabase.from("network_ports").select("name,alias,status,status_since,speed_mbps,in_mbps,out_mbps,measured_at").eq("org_id", orgId).eq("component_id", id).order("name"),
    loadRollup(supabase, orgId, ["latency_ms", "packet_loss_percent", "temperature_c"], "24h", id),
  ]);
  const failed = found.error ?? devices.error ?? portsResult.error;
  if (failed) {
    await logError("device.network_failed", failed);
    return <section className="panel"><div className="panel-head"><h2>Meten door een collector</h2></div><p className="panel-body text-sm text-mu">Deze gegevens konden niet worden geladen.</p></section>;
  }
  if (!found.count) return null;
  const collector = devices.data?.[0]?.collector_name ?? null;
  const ports = (portsResult.data ?? []) as Port[];
  const series = (key: string, label: string) => seriesFromRollup(metrics ?? [], [{ key, label, color: "", field: "avg_value" }]);
  const has = (key: string) => (metrics ?? []).some((row) => row.metric === key);
  const note = metrics === null ? "metingen niet beschikbaar" : undefined;
  return <div className="space-y-5">
    <section className="panel min-w-0"><div className="panel-head"><h2>Meten door een collector</h2>
      {editor && (enabled ? <RowAction action={stopMonitoring} id={id} label="Stoppen met meten" busyLabel="Bezig…" confirm="Dit apparaat niet meer meten? De status wordt dan 'Niet gekoppeld'. Eerdere metingen blijven staan." />
        : <RowAction action={startMonitoring} id={id} label="Weer meten" busyLabel="Bezig…" />)}</div>
      <p className="panel-body text-sm">{collector ? <>Collector <b>{collector}</b> meet dit apparaat elke minuut.</>
        : !enabled ? "Meten staat uit voor dit apparaat."
        : <>Dit apparaat wordt nu niet door een collector gemeten. Dat klopt als het een eigen agent heeft; controleer anders de <Link href="/infrastructure/network-scan#collectors" className="text-ac underline">collector en het subnet</Link>.</>}</p>
      {ports.length > 0 && <div className="overflow-x-auto border-t border-ln"><table className="data-table min-w-[560px]">
        <caption className="sr-only">Poorten met een ander netwerkapparaat</caption>
        <thead><tr><th scope="col">Poort</th><th scope="col">Stand</th><th scope="col">Snelheid</th><th scope="col">Verkeer (Mbps)</th><th scope="col">Gemeten</th></tr></thead>
        <tbody>{ports.map((port) => <tr key={port.name}>
          <th scope="row" className="font-medium">{port.name}{port.alias && <span className="sub">{port.alias}</span>}</th>
          <td><Status severity={PORT_STATUS[port.status]?.severity ?? "unknown"} label={PORT_STATUS[port.status]?.label ?? port.status} /><span className="sub">gewijzigd {relativeTime(port.status_since)}</span></td>
          <td>{speedText(port.speed_mbps) ?? <span className="text-mu">Onbekend</span>}</td>
          <td>{trafficText(port.in_mbps, port.out_mbps) ?? <span className="text-mu">Nog niet bekend</span>}</td>
          <td>{relativeTime(port.measured_at)}</td>
        </tr>)}</tbody></table>
        <p className="border-t border-ln px-3 py-2 text-xs text-mu">Alleen poorten waarop een ander netwerkapparaat zit. Poorten van werkplekken worden niet gemeten.</p></div>}
    </section>
    <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
      <MetricChart title="Reactietijd, laatste 24 uur" unit="ms" series={series("latency_ms", "Reactietijd")} note={note} />
      {has("packet_loss_percent") && <MetricChart title="Pakketverlies, laatste 24 uur" unit="%" series={series("packet_loss_percent", "Pakketverlies")} note={note} />}
      {has("temperature_c") && <MetricChart title="Temperatuur, laatste 24 uur" unit="°C" series={series("temperature_c", "Warmste sensor")} note={note} />}
    </div>
  </div>;
}
