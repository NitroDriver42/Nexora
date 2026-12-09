"use client";

import { useState, useTransition } from "react";
import { setThemeMode } from "@/app/theme-actions";
import { THEME_LABELS, THEME_MODES, type ThemeMode } from "@/lib/theme";
import Icon from "@/components/Icon";

const ICONS: Record<ThemeMode, "monitor" | "sun" | "moon"> = { system: "monitor", light: "sun", dark: "moon" };

function applyMode(mode: ThemeMode) {
  const root = document.documentElement;
  root.setAttribute("data-mode", mode);
  root.classList.toggle("dark", mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches));
}

/** Systeem, Licht of Donker. Wisselt direct in de pagina en slaat daarna op (cookie en profiel). */
export default function ThemeToggle({ initial, compact = false }: { initial: ThemeMode; compact?: boolean }) {
  const [mode, setMode] = useState<ThemeMode>(initial);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function choose(next: ThemeMode) {
    setMode(next);
    applyMode(next);
    setError(null);
    startTransition(async () => {
      const result = await setThemeMode(next);
      if (!result.ok) setError(result.error ?? "Opslaan is niet gelukt.");
    });
  }

  return <div className={compact ? "segmented segmented-compact" : "segmented-wrap"}>
    <div role="radiogroup" aria-label="Weergave" className="segmented">
      {THEME_MODES.map((item) => <button key={item} type="button" role="radio" aria-checked={mode === item} onClick={() => choose(item)} title={compact ? THEME_LABELS[item] : undefined}>
        <Icon name={ICONS[item]} />{compact ? <span className="sr-only">{THEME_LABELS[item]}</span> : <span>{THEME_LABELS[item]}</span>}
      </button>)}
    </div>
    {error && <p role="alert" className="mt-2 text-xs text-da">{error}</p>}
  </div>;
}
