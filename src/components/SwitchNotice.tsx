"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SWITCHED_PARAM } from "@/lib/environment";
import { m } from "@/lib/i18n";
import { useT } from "./I18nProvider";
import { useHydrated } from "./useHydrated";

const MESSAGE = {
  demo: m("Je werkt nu in de demo-omgeving. Alle gegevens hier zijn fictief."),
  production: m("Je werkt nu in de productieomgeving met echte apparaten."),
} as const;

/** Bevestigt een omgevingswissel (master prompt §6.5); verdwijnt vanzelf of met Sluiten. */
export default function SwitchNotice() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const t = useT();
  // Pas in de browser tonen: wie direct na het wisselen doorklikt, heeft al een andere URL dan de server zag (hydratiefout).
  const hydrated = useHydrated();
  const value = params.get(SWITCHED_PARAM);
  const message = value === "demo" || value === "production" ? MESSAGE[value] : null;
  const [visible, setVisible] = useState(Boolean(message));

  const close = useCallback(() => {
    setVisible(false);
    const next = new URLSearchParams(params.toString());
    next.delete(SWITCHED_PARAM);
    router.replace(next.size ? `${pathname}?${next.toString()}` : pathname);
  }, [params, pathname, router]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(close, 6000);
    return () => window.clearTimeout(timer);
  }, [message, close]);

  if (!hydrated || !visible || !message) return null;
  return (
    <p role="status" className="switch-notice">
      {t(message)}
      <button type="button" className="btn ml-3" onClick={close}>{t("Sluiten")}</button>
    </p>
  );
}
