"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useT } from "./I18nProvider";

export default function FlashBanner() {
  const params = useSearchParams();
  const router = useRouter();
  const t = useT();
  const message = params.get("fout");
  const [visible, setVisible] = useState(Boolean(message));

  const close = useCallback(() => {
    setVisible(false);
    const next = new URLSearchParams(params.toString());
    next.delete("fout");
    router.replace(next.size ? `?${next.toString()}` : "?");
  }, [params, router]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(close, 10000);
    return () => window.clearTimeout(timer);
  }, [message, close]);

  if (!visible || !message) return null;
  return <p role="alert" className="flash" style={{ margin: 12 }}>{t.loose(message)}<button type="button" className="btn ml-3" onClick={close}>{t("Sluiten")}</button></p>;
}
