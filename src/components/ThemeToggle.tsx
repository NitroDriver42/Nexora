"use client";

import { useEffect, useSyncExternalStore } from "react";

type Skin = "aero" | "console";
type Mode = "light" | "dark" | "auto";
export const SKINS: { value: Skin; label: string }[] = [{ value: "aero", label: "Aero" }, { value: "console", label: "Console" }];

function subscribeTheme(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("nexora-theme-change", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("nexora-theme-change", onChange);
  };
}

function getSkinSnapshot(): Skin {
  try {
    return window.localStorage.getItem("skin") === "console" ? "console" : "aero";
  } catch {
    return "aero";
  }
}

function getModeSnapshot(): Mode {
  try {
    const saved = window.localStorage.getItem("theme");
    return saved === "light" || saved === "dark" ? saved : "auto";
  } catch {
    return "auto";
  }
}

function getServerSkinSnapshot(): Skin {
  return "aero";
}

function getServerModeSnapshot(): Mode {
  return "auto";
}

export default function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const skin = useSyncExternalStore(subscribeTheme, getSkinSnapshot, getServerSkinSnapshot);
  const mode = useSyncExternalStore(subscribeTheme, getModeSnapshot, getServerModeSnapshot);

  useEffect(() => {
    document.documentElement.setAttribute("data-skin", skin);
  }, [skin]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", mode === "dark" || (mode === "auto" && media.matches));
    apply();
    if (mode === "auto") {
      media.addEventListener("change", apply);
      return () => media.removeEventListener("change", apply);
    }
  }, [mode]);

  function write(s: Skin, m: Mode) {
    try {
      localStorage.setItem("skin", s);
      localStorage.setItem("theme", m);
    } catch {}
    window.dispatchEvent(new Event("nexora-theme-change"));
  }

  return <div className={compact ? "theme-toggle theme-toggle-compact" : "theme-toggle"}>
    <div role="radiogroup" aria-label="Uiterlijk"><span className="theme-label">Uiterlijk</span>{SKINS.map((item) => <button key={item.value} type="button" role="radio" aria-checked={skin === item.value} onClick={() => write(item.value, mode)}>{item.label}</button>)}</div>
    <div role="radiogroup" aria-label="Weergave"><span className="theme-label">Weergave</span>{(["light", "dark", "auto"] as Mode[]).map((item) => <button key={item} type="button" role="radio" aria-checked={mode === item} onClick={() => write(skin, item)}>{item === "light" ? "Licht" : item === "dark" ? "Donker" : "Auto"}</button>)}</div>
  </div>;
}
