"use client";

import { useT } from "@/components/I18nProvider";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  return (
    <div className="card">
      <h2>{t("Er ging iets mis")}</h2>
      {error.digest && <p className="mb-3 text-sm text-mu">{t("Referentie: {id}", { id: error.digest })}</p>}
      <button className="btn" onClick={reset}>{t("Opnieuw proberen")}</button>
    </div>
  );
}
