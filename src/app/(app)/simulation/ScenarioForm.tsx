"use client";

import { useState } from "react";
import ActionForm, { ActionButton } from "@/components/ActionForm";
import { useT } from "@/components/I18nProvider";
import { INTENSITY, RECOVERY, SCENARIOS, SCENARIO_KINDS, canTarget, type DeviceClass, type ScenarioKind } from "@/lib/demo-simulation";
import { startScenario } from "./actions";

export type TargetDevice = { id: string; name: string; location: string; cls: DeviceClass; offline: boolean };

/** Scenario starten. De apparatenlijst toont alleen apparaten waarop het gekozen scenario werkt. */
export default function ScenarioForm({ devices }: { devices: TargetDevice[] }) {
  const t = useT();
  const [kind, setKind] = useState<ScenarioKind>("cpu_load");
  const groups = new Map<string, TargetDevice[]>();
  for (const d of devices) {
    if (!canTarget(kind, d.cls)) continue;
    if (kind === "device_offline" && d.offline) continue;
    groups.set(d.location, [...(groups.get(d.location) ?? []), d]);
  }
  const options = [...groups].sort(([a], [b]) => a.localeCompare(b, t.locale));
  const instant = kind === "recovery";

  return <ActionForm action={startScenario} className="sim-form" aria-label={t("Scenario starten")}>
    <div className="sim-field">
      <label htmlFor="sim-kind">{t("Scenario")}</label>
      <select id="sim-kind" name="kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as ScenarioKind)}>
        {SCENARIO_KINDS.map((k) => <option key={k} value={k}>{t(SCENARIOS[k].label)}</option>)}
      </select>
      <p className="sim-help">{t(SCENARIOS[kind].effect)}</p>
    </div>
    <div className="sim-field">
      <label htmlFor="sim-target">{t("Doel")}</label>
      <select id="sim-target" name="component" className="input" required key={kind} defaultValue="">
        <option value="" disabled>{t("Kies een apparaat…")}</option>
        {options.map(([location, list]) => <optgroup key={location} label={location}>
          {list.map((d) => <option key={d.id} value={d.id}>{d.name}{d.offline ? ` · ${t("offline")}` : ""}</option>)}
        </optgroup>)}
      </select>
      <p className="sim-help">{t("{n} apparaten passen bij dit scenario.", { n: options.reduce((sum, [, list]) => sum + list.length, 0) })}</p>
    </div>
    <fieldset className="sim-field" disabled={instant}>
      <legend>{t("Intensiteit")}</legend>
      <div className="segmented" role="radiogroup">
        {([1, 2, 3] as const).map((i) => <label key={i} className="sim-radio"><input type="radio" name="intensity" value={i} defaultChecked={i === 2} />{t(INTENSITY[i])}</label>)}
      </div>
    </fieldset>
    <div className="sim-row">
      <div className="sim-field"><label htmlFor="sim-duration">{t("Duur (minuten)")}</label>
        <input id="sim-duration" name="duration" type="number" min={1} max={240} defaultValue={15} required className="input font-mono" disabled={instant} /></div>
      <div className="sim-field"><label htmlFor="sim-start-in">{t("Start over (minuten)")}</label>
        <input id="sim-start-in" name="start_in" type="number" min={0} max={1440} defaultValue={0} className="input font-mono" disabled={instant} /></div>
      <div className="sim-field"><label htmlFor="sim-recovery">{t("Herstel")}</label>
        <select id="sim-recovery" name="recovery" className="input" defaultValue="gradual" disabled={instant}>
          {(Object.keys(RECOVERY) as (keyof typeof RECOVERY)[]).map((r) => <option key={r} value={r}>{t(RECOVERY[r])}</option>)}
        </select></div>
    </div>
    {instant && <>
      <input type="hidden" name="intensity" value="1" /><input type="hidden" name="duration" value="1" />
      <input type="hidden" name="start_in" value="0" /><input type="hidden" name="recovery" value="gradual" />
    </>}
    <ActionButton className="btn-primary">{instant ? t("Herstel starten") : t("Scenario starten")}</ActionButton>
  </ActionForm>;
}
