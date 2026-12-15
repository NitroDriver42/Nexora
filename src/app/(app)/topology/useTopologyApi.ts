"use client";

import { useEffect, useState } from "react";
import { activity } from "@/lib/activity";

export type ApiState<T> = { data: T | null; loading: boolean; failed: boolean; at: Date | null };
type Done<T> = { request: string | null; data: T | null; failed: boolean; at: Date | null };

/**
 * Haalt meetgegevens op bij /api/topology (ADR 0025). De vorige uitkomst blijft staan tot de nieuwe er is (het paneel
 * dimt, ADR 0022); een verouderd antwoord wordt genegeerd. `key` verandert bij verversen. `url` null: niets ophalen.
 * "Bezig" volgt uit het verschil tussen het gevraagde en het laatst beantwoorde verzoek, zonder extra render.
 */
export function useTopologyApi<T>(url: string | null, key: number): ApiState<T> {
  const request = url ? `${key}|${url}` : null;
  const [done, setDone] = useState<Done<T>>({ request: null, data: null, failed: false, at: null });
  useEffect(() => {
    if (!url || !request) return;
    const controller = new AbortController();
    activity.track(fetch(url, { cache: "no-store", signal: controller.signal, redirect: "manual" }))
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as T;
        if (!controller.signal.aborted) setDone({ request, data, failed: false, at: new Date() });
      })
      .catch(() => { if (!controller.signal.aborted) setDone((current) => ({ ...current, request, failed: true })); });
    return () => controller.abort();
  }, [url, request]);
  const current = done.request === request;
  return { data: done.data, loading: !!request && !current, failed: current && done.failed, at: done.at };
}
