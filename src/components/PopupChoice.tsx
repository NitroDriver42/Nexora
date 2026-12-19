"use client";

import { useSyncExternalStore } from "react";
import { useT } from "@/components/I18nProvider";
import { POPUP_KEY, parsePopupSetting, type PopupSetting } from "@/lib/live";
import type { Msg } from "@/lib/i18n";

const OPTIONS: [PopupSetting, Msg, Msg][] = [
  ["all", "Alle nieuwe alerts", "Waarschuwing en kritiek"],
  ["critical", "Alleen kritiek", "Waarschuwingen alleen in de lijst"],
  ["off", "Uit", "Het aantal bij Alerts telt wel mee"],
];
const CHANGED = "nexora-popups-changed";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGED, callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener(CHANGED, callback); };
}
function read(): PopupSetting {
  try { return parsePopupSetting(window.localStorage.getItem(POPUP_KEY)); } catch { return "all"; }
}

/** Pop-ups bij een nieuwe alert (ADR 0031): per browser, in localStorage. Andere tabbladen volgen direct. */
export default function PopupChoice() {
  const t = useT();
  const setting = useSyncExternalStore(subscribe, read, () => "all" as PopupSetting);
  function choose(next: PopupSetting) {
    try { window.localStorage.setItem(POPUP_KEY, next); } catch { /* privémodus: de keuze geldt dan niet */ }
    window.dispatchEvent(new Event(CHANGED));
  }
  return <div role="radiogroup" aria-label={t("Pop-up bij een nieuwe alert")} className="theme-choice">
    {OPTIONS.map(([value, label, note]) => <button key={value} type="button" role="radio" aria-checked={setting === value} onClick={() => choose(value)} className="theme-option">
      <span className="theme-option-label">{t(label)}</span>
      <span className="theme-option-note">{t(note)}</span>
    </button>)}
  </div>;
}
