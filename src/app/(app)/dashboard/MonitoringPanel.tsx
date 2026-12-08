"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import MetricChart from "@/components/MetricChart";
import { PERIODS, type ChartSeries, type Period } from "@/lib/monitoring";

type Device = { id: string; name: string };
type Props = { period: Period; selectedComponent: string; devices: Device[]; componentNames: Record<string, string>; charts: { resources: ChartSeries[]; network: ChartSeries[]; availability: ChartSeries[] } };

export default function MonitoringPanel({ period, selectedComponent, devices, componentNames, charts }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const timer = window.setInterval(refresh, 30_000);
    return () => window.clearInterval(timer);
  }, [router]);
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value && value !== "all") next.set(key, value); else next.delete(key);
    router.push(`${pathname}${next.size ? `?${next.toString()}` : ""}`);
  };
  return <section className="mt-4">
    <div className="monitor-toolbar">
      <div className="flex flex-wrap gap-1" aria-label="Meetperiode">{PERIODS.map((item) => <button type="button" key={item.value} onClick={() => update("range", item.value)} className={`period-button ${period === item.value ? "is-active" : ""}`}>{item.label}</button>)}</div>
      <label className="flex items-center gap-2 text-xs text-mu">Apparaat
        <select value={selectedComponent} onChange={(event) => update("component", event.target.value)} className="input h-8 w-52 py-1 text-xs" aria-label="Filter metingen op apparaat">
          <option value="all">Alle apparaten</option>{devices.map((device) => <option value={device.id} key={device.id}>{device.name}</option>)}
        </select>
      </label>
      <span className="ml-auto text-xs text-mu">Verversing elke 30 sec.</span>
    </div>
    <div className="mt-3 grid gap-3 xl:grid-cols-3">
      <MetricChart title="CPU & geheugen" unit="%" series={charts.resources} componentNames={componentNames} />
      <MetricChart title="Netwerkverkeer" unit="Mb/s" series={charts.network} componentNames={componentNames} />
      <MetricChart title="Beschikbaarheid" unit="ms / %" series={charts.availability} componentNames={componentNames} />
    </div>
  </section>;
}
