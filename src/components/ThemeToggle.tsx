"use client";

import { useState, useTransition } from "react";
import { setThemeMode } from "@/app/theme-actions";
import { THEME_LABELS, THEME_MODES, type ThemeMode } from "@/lib/theme";
import Icon from "@/components/Icon";
import { useHydrated } from "@/components/useHydrated";
import { useT } from "@/components/I18nProvider";
import { useActivity } from "@/components/useActivity";
import type { Msg } from "@/lib/i18n";

const NOTES: Record<ThemeMode, Msg> = { system: "Volgt de instelling van je computer", light: "Lichte werkruimte", dark: "Donkere werkruimte", vista: "Glas, glans en aurora" };
const ICONS: Record<ThemeMode, "monitor" | "sun" | "moon" | "window"> = { system: "monitor", light: "sun", dark: "moon", vista: "window" };

function applyMode(mode: ThemeMode) {
  const root = document.documentElement;
  root.setAttribute("data-mode", mode);
  root.classList.toggle("dark", mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches));
  root.classList.toggle("vista", mode === "vista");
}

/** Systeem, Licht, Donker of Windows Vista Aero. Wisselt direct in de pagina en slaat daarna op (cookie en profiel). */
export default function ThemeToggle({ initial }: { initial: ThemeMode }) {
  const [mode, setMode] = useState<ThemeMode>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useActivity(pending);
  const ready = useHydrated();
  const t = useT();

  function choose(next: ThemeMode) {
    setMode(next);
    applyMode(next);
    setError(null);
    startTransition(async () => {
      const result = await setThemeMode(next);
      if (!result.ok) setError(result.error ?? t("Opslaan is niet gelukt."));
    });
  }

  return <div>
    <div role="radiogroup" aria-label={t("Weergave")} className="theme-choice">
      {THEME_MODES.map((item) => <button key={item} type="button" role="radio" aria-checked={mode === item} disabled={!ready} onClick={() => choose(item)} className="theme-option">
        <span className={`theme-swatch is-${item}`} aria-hidden="true"><span className="theme-swatch-top" /><span className="theme-swatch-side" /><span className="theme-swatch-panel" /></span>
        <span className="theme-option-label"><Icon name={ICONS[item]} />{t(THEME_LABELS[item])}</span>
        <span className="theme-option-note">{t(NOTES[item])}</span>
      </button>)}
    </div>
    {error && <p role="alert" className="mt-2 text-xs text-da">{error}</p>}
  </div>;
}
