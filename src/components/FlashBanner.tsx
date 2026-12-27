"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useT } from "./I18nProvider";

export default function FlashBanner() {
  const params = useSearchParams();
  const router = useRouter();
  const t = useT();
  const message = params.get("fout");
  // De layout blijft staan bij een geweigerd formulier: de melding komt dan pas ná het laden in de URL. Onthoud daarom
  // welke melding is gesloten, en vergeet dat zodra hij uit de URL is (dezelfde fout kan opnieuw komen).
  const [closed, setClosed] = useState<string | null>(null);
  if (!message && closed !== null) setClosed(null);

  const close = useCallback(() => {
    setClosed(message);
    const next = new URLSearchParams(params.toString());
    next.delete("fout");
    router.replace(next.size ? `?${next.toString()}` : "?");
  }, [message, params, router]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(close, 10000);
    return () => window.clearTimeout(timer);
  }, [message, close]);

  if (!message || closed === message) return null;
  return <p role="alert" className="flash" style={{ margin: 12 }}>{t.loose(message)}<button type="button" className="btn ml-3" onClick={close}>{t("Sluiten")}</button></p>;
}
