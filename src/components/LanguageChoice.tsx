"use client";

import { useState, useTransition } from "react";
import { setLocale } from "@/app/locale-actions";
import { LOCALES, LOCALE_LABELS, type Locale } from "@/lib/i18n";
import { useT } from "@/components/I18nProvider";
import { useHydrated } from "@/components/useHydrated";
import { useActivity } from "@/components/useActivity";
import { Spinner } from "@/components/Loader";

/** Toelichting per taal, in die taal zelf: wie de huidige taal niet leest, herkent de eigen taal toch. */
const NOTES: Record<Locale, string> = { nl: "Standaard", en: "Interface in English" };

/**
 * Nederlands of English. Slaat op (cookie en profiel) en laadt de pagina daarna volledig opnieuw: de server rendert
 * dan alles in de nieuwe taal, zonder half vertaalde schermen uit de clientcache (zie ActionForm, ADR 0013).
 */
export default function LanguageChoice({ initial }: { initial: Locale }) {
  const t = useT();
  const [locale, setChoice] = useState<Locale>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ready = useHydrated();
  useActivity(pending);

  function choose(next: Locale) {
    if (next === locale || pending) return;
    setChoice(next);
    setError(null);
    startTransition(async () => {
      const result = await setLocale(next);
      // Lukt alleen het profiel niet, dan staat het cookie al: de melding blijft staan en de volgende pagina is in de nieuwe taal.
      if (!result.ok) { setError(result.error ?? t("Opslaan is niet gelukt. Probeer het opnieuw.")); return; }
      window.location.reload();
    });
  }

  return <div>
    <div role="radiogroup" aria-label={t("Taal")} aria-busy={pending} className="theme-choice lang-choice">
      {LOCALES.map((item) => <button key={item} type="button" role="radio" aria-checked={locale === item} disabled={!ready || pending} onClick={() => choose(item)} className="theme-option">
        <span className="theme-option-label" lang={item}><span className="lang-code" aria-hidden="true">{item.toUpperCase()}</span>{LOCALE_LABELS[item]}</span>
        <span className="theme-option-note" lang={item}>{NOTES[item]}</span>
      </button>)}
    </div>
    {pending && <p role="status" className="mt-2 text-xs text-mu"><Spinner className="mr-1.5" />{t("Bezig met opslaan…")}</p>}
    {error && <p role="alert" className="mt-2 text-xs text-da">{error}</p>}
  </div>;
}
