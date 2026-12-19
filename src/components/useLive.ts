"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { activity } from "@/lib/activity";
import { useActivity } from "./useActivity";
import { useRouter } from "next/navigation";
import { announceAlerts, isBusy, nextDelay, parseLiveResponse, type AlertNews, type LiveState } from "@/lib/live";
import type { T } from "@/lib/i18n";

const HOME = "/dashboard";

/**
 * Houdt het aantal alerts bij en ververst de pagina als er iets nieuws is. Alleen in een zichtbaar tabblad, nooit
 * terwijl iemand typt of sleept. Stopt als de sessie voorbij is; de volgende klik gaat dan naar het inlogscherm.
 * Met een cursor (de laatste alertactiviteit bij het laden) meldt `onNews` alerts die daarna opengaan (ADR 0031).
 */
export function useLive(orgId: string, initial: LiveState, t: T, cursor: number | null = null, onNews?: (news: AlertNews[]) => void) {
  const router = useRouter();
  const [counts, setCounts] = useState(initial);
  const [announcement, setAnnouncement] = useState("");
  const seen = useRef(initial.stamp);
  const since = useRef(cursor);
  const notify = useRef(onNews);
  useEffect(() => { notify.current = onNews; }, [onNews]);
  useEffect(() => { if (since.current === null) since.current = cursor; }, [cursor]);
  // Verversen telt als ophalen: het logo pulseert tot de nieuwe stand er is.
  const [refreshing, startRefresh] = useTransition();
  useActivity(refreshing);

  // De layout is opnieuw gerenderd: dat is de nieuwste stand.
  const [rendered, setRendered] = useState(initial.stamp);
  if (rendered !== initial.stamp) { setRendered(initial.stamp); setCounts(initial); }
  useEffect(() => { seen.current = initial.stamp; }, [initial.stamp]);

  useEffect(() => {
    let stopped = false, failures = 0, pointerDown = false, lastActivity = 0;
    let due: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined, dueTimer: ReturnType<typeof setTimeout> | undefined;
    let alerts = initial.alerts;
    let base: number | undefined;

    const applyWhenIdle = () => {
      clearTimeout(dueTimer);
      if (!due || stopped) return;
      if (document.hidden || isBusy(document, pointerDown, Date.now() - lastActivity)) { dueTimer = setTimeout(applyWhenIdle, 2_000); return; }
      const run = due; due = null; run();
    };
    const schedule = () => { clearTimeout(timer); if (!stopped && !document.hidden) timer = setTimeout(poll, nextDelay(failures, base)); };
    async function poll() {
      try {
        // Zonder sessie stuurt de middleware door naar /login: niet volgen, maar stoppen.
        const response = await activity.track(fetch(since.current === null ? "/api/live" : `/api/live?na=${since.current}`, { redirect: "manual", cache: "no-store" }));
        if (response.type === "opaqueredirect" || response.status === 401) { stopped = true; return; }
        const state = response.ok ? parseLiveResponse(await response.json()) : null;
        if (!state) throw new Error("geen geldige stand");
        failures = 0;
        base = state.pollMs;
        if (stopped) return;
        if (state.org !== orgId) {
          // In een ander tabblad is van omgeving gewisseld: volledig herladen, zodat er niets van de vorige blijft staan.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          due = () => window.location.assign(HOME);
        } else {
          if (state.cursor !== undefined) {
            if (since.current !== null && state.news?.length) notify.current?.(state.news);
            since.current = Math.max(since.current ?? 0, state.cursor);
          }
          if (state.alerts !== alerts) { alerts = state.alerts; setAnnouncement(announceAlerts(state, t)); }
          setCounts(state);
          if (state.stamp !== seen.current) { seen.current = state.stamp; due = () => startRefresh(() => router.refresh()); }
        }
        applyWhenIdle();
      } catch { failures += 1; }
      schedule();
    }
    const onVisible = () => { clearTimeout(timer); if (!document.hidden && !stopped) void poll(); };
    const onDown = () => { pointerDown = true; lastActivity = Date.now(); };
    const onUp = () => { pointerDown = false; };
    const onKey = () => { lastActivity = Date.now(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    window.addEventListener("keydown", onKey, true);
    schedule();
    return () => {
      stopped = true; clearTimeout(timer); clearTimeout(dueTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [orgId, router, t]); // eslint-disable-line react-hooks/exhaustive-deps
  return { counts, announcement };
}
