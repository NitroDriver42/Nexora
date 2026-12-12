"use client";

import { useEffect, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import MetricChart from "@/components/MetricChart";
import { useHydrated } from "@/components/useHydrated";
import { PERIODS, type ChartSeries, type Period } from "@/lib/monitoring";
import { useT } from "@/components/I18nProvider";
import { useActivity } from "@/components/useActivity";
import { Spinner } from "@/components/Loader";

type Device = { id: string; name: string };
export type PanelChart = { title: string; unit: string; series: ChartSeries[]; note?: string };
type Props = { period: Period; selectedComponent: string; devices: Device[]; charts: PanelChart[]; columns?: 2 | 3 };

/** Periode- en apparaatkeuze met de bijbehorende grafieken. Ververst elke 30 s zolang het tabblad zichtbaar is. */
export default function MonitoringPanel({ period, selectedComponent, devices, charts, columns = 2 }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const ready = useHydrated();
  const t = useT();
  // Achtergrond (elke 30 s): alleen het logo pulseert. Een andere periode of ander apparaat: het paneel toont dat het laadt.
  const [refreshing, startRefresh] = useTransition();
  const [changing, startChange] = useTransition();
  useActivity(refreshing || changing);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") startRefresh(() => router.refresh()); };
    const timer = window.setInterval(refresh, 30_000);
    return () => window.clearInterval(timer);
  }, [router]);
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value && value !== "all") next.set(key, value); else next.delete(key);
    startChange(() => router.push(`${pathname}${next.size ? `?${next.toString()}` : ""}`, { scroll: false }));
  };
  return <section className="space-y-3" aria-busy={changing}>
    <div className="monitor-toolbar">
      <div className="segmented" role="group" aria-label={t("Meetperiode")}>{PERIODS.map((item) => <button type="button" key={item.value} aria-pressed={period === item.value} disabled={!ready} onClick={() => update("range", item.value)}>{t(item.label)}</button>)}</div>
      <label className="flex items-center gap-2 text-sm text-mu">{t("Apparaat")}
        <select value={selectedComponent} disabled={!ready} onChange={(event) => update("component", event.target.value)} className="input w-56 py-1">
          <option value="all">{t("Alle apparaten")}</option>{devices.map((device) => <option value={device.id} key={device.id}>{device.name}</option>)}
        </select>
      </label>
      <span className="ml-auto font-mono text-xs text-mu" role="status">{changing ? <><Spinner className="mr-1.5" />{t("Gegevens ophalen…")}</> : t("Ververst elke 30 s")}</span>
    </div>
    <div className={`monitor-charts grid gap-3 ${columns === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2"}${changing ? " is-loading" : ""}`}>
      {charts.map((chart) => <MetricChart key={chart.title} {...chart} />)}
    </div>
  </section>;
}
