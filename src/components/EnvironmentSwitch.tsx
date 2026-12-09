"use client";

import { useState, useTransition } from "react";
import type { Environment } from "@/lib/environment";
import { switchEnvironment } from "@/app/(app)/environment-actions";

const DETAIL_PATH = /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/|$)/i;

/** Wisselt tussen productie en de demo-omgeving (een aparte organisatie, ADR 0001). */
export default function EnvironmentSwitch({ current }: { current: Environment }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const select = (next: Environment) => {
    if (next === current || pending) return;
    setError(null);
    startTransition(async () => {
      const result = await switchEnvironment(next);
      if (!result.ok) { setError(result.error ?? "Wisselen is niet gelukt."); return; }
      // Volledig herladen: een andere organisatie mag niets van de vorige in de clientcache of in
      // een nog lopende actie achterlaten. Een detailpagina hoort bij één omgeving: dan naar het dashboard.
      const { pathname, search } = window.location;
      window.location.assign(DETAIL_PATH.test(pathname) ? "/dashboard" : pathname + search);
    });
  };

  const button = (value: Environment, label: string) => (
    <button type="button" aria-pressed={current === value} disabled={pending} onClick={() => select(value)}
      className={`rounded px-2 py-1 text-xs ${current === value ? "bg-acs font-bold text-ac" : "text-mu"}`}>{label}</button>
  );

  return (
    <div className="relative">
      <div className="flex items-center gap-1 rounded-md border border-ln bg-bg p-1" role="group" aria-label="Omgeving kiezen" aria-busy={pending}>
        {button("demo", "Demo")}
        {button("production", "Productie")}
      </div>
      {error && <p role="alert" className="absolute right-0 top-full z-10 mt-1 w-64 rounded-md bg-das px-3 py-2 text-xs text-da">{error}</p>}
    </div>
  );
}
