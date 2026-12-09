"use client";

import { useState, useTransition } from "react";
import { switchDestination, type Environment } from "@/lib/environment";
import { switchEnvironment } from "@/app/(app)/environment-actions";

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
      // Volledig herladen: een andere organisatie mag niets van de vorige in de clientcache, in open
      // formulieren of in een nog lopende actie achterlaten. Filters vervallen; de pagina bevestigt de wissel.
      window.location.assign(switchDestination(window.location.pathname, next));
    });
  };

  const button = (value: Environment, label: string) => (
    <button type="button" aria-pressed={current === value} disabled={pending} onClick={() => select(value)}
      className={`env-option rounded px-2 py-1 text-xs ${value === "demo" ? "is-demo" : ""} ${current === value ? "is-current font-bold" : "text-mu"}`}>{label}</button>
  );

  return (
    <div className="relative">
      <div className="flex items-center gap-1 rounded-md border border-ln bg-bg p-1" role="group" aria-label="Omgeving kiezen" aria-busy={pending}>
        {button("demo", "Demo")}
        {button("production", "Productie")}
      </div>
      {pending && <p role="status" className="absolute right-0 top-full z-10 mt-1 w-64 rounded-md border border-ln bg-sf px-3 py-2 text-xs text-mu">Bezig met wisselen… De eerste keer wordt de demo-omgeving aangemaakt; dat duurt enkele seconden.</p>}
      {error && <p role="alert" className="absolute right-0 top-full z-10 mt-1 w-64 rounded-md bg-das px-3 py-2 text-xs text-da">{error}</p>}
    </div>
  );
}
