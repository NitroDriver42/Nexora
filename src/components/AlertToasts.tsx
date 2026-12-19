"use client";

import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Status from "@/components/Status";
import { useT } from "@/components/I18nProvider";
import { alertHref } from "@/lib/alerts";
import type { AlertNews } from "@/lib/live";
import type { Msg } from "@/lib/i18n";

/** Hoe lang een melding blijft staan; stilgezet zolang de muis of de focus erop staat. */
const VISIBLE_MS = 12_000;
/** Meer dan dit tegelijk wordt onrustig: de rest staat samengevat als link naar Alerts. */
export const MAX_TOASTS = 3;

const HEADING: Record<AlertNews["action"], Msg> = { opened: "Nieuwe alert", reopened: "Alert opnieuw geopend", unsuppressed: "Alert niet meer onderdrukt" };
const noop = () => () => {};

/**
 * Meldingen in de app bij een nieuwe alert (ADR 0031). Alleen binnen NEXORA: er gaat niets naar buiten.
 * Via een portal in `<body>`: de zijbalk heeft in Vista een backdrop-filter, waarbinnen `position: fixed` niet werkt.
 * Het gebied bestaat al voordat er een melding is, zodat een schermlezer hem voorleest.
 */
export default function AlertToasts({ items, onClose }: { items: AlertNews[]; onClose: (alert: string) => void }) {
  const t = useT();
  const client = useSyncExternalStore(noop, () => true, () => false);
  if (!client) return null;
  const shown = items.slice(0, MAX_TOASTS);
  const more = items.length - shown.length;
  return createPortal(
    <section className="toast-stack" aria-label={t("Meldingen")} aria-live="polite">
      {shown.map((item) => <Toast key={item.alert} item={item} onClose={onClose} heading={t(HEADING[item.action])} />)}
      {more > 0 && <Link href="/alerts" className="toast-more" onClick={() => items.forEach((item) => onClose(item.alert))}>{t.plural(more, "Nog 1 nieuwe alert", "Nog {n} nieuwe alerts")}</Link>}
    </section>,
    document.body,
  );
}

function Toast({ item, heading, onClose }: { item: AlertNews; heading: string; onClose: (alert: string) => void }) {
  const t = useT();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const close = useRef(() => onClose(item.alert));
  useEffect(() => { close.current = () => onClose(item.alert); }, [item.alert, onClose]);
  const start = () => { clearTimeout(timer.current); timer.current = setTimeout(() => close.current(), VISIBLE_MS); };
  const pause = () => clearTimeout(timer.current);
  useEffect(() => { start(); return pause; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="toast" data-sev={item.severity} onMouseEnter={pause} onMouseLeave={start} onFocus={pause} onBlur={start}>
    <div className="toast-head">
      <Status severity={item.severity} label={heading} />
      <button type="button" className="toast-close" aria-label={t("Melding sluiten")} onClick={() => close.current()}>×</button>
    </div>
    <p className="toast-title">{item.title}</p>
    {item.device && <p className="toast-sub">{item.device}</p>}
    <Link href={alertHref(item.alert)} className="toast-link" onClick={() => close.current()}>{t("Bekijken")}</Link>
  </div>;
}
