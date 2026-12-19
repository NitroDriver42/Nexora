import Link from "next/link";
import { getContext } from "@/lib/org";
import { canEdit } from "@/lib/types";
import { getT } from "@/lib/i18n/server";
import ImportForm from "./ImportForm";

/** Apparaten importeren uit CSV (ADR 0029): eerst een voorbeeld, pas daarna opslaan. */
export default async function ImportDevices() {
  const [{ role, environment, org }, t] = await Promise.all([getContext(), getT()]);
  return <>
    <div className="page-sub">
      <div>
        <h2>{t("Apparaten importeren")}</h2>
        <p className="text-sm">{environment === "demo"
          ? t("Je importeert in de demo-omgeving. Productie verandert niet.")
          : t("Je importeert in {org}.", { org: org.name })}</p>
      </div>
      <div className="flex gap-2"><Link className="btn" href="/infrastructure/environment">{t("Terug naar de inventaris")}</Link></div>
    </div>
    {canEdit(role)
      ? <ImportForm templateHref="/api/export/inventaris-sjabloon" />
      : <p className="panel panel-body text-sm text-mu">{t("Alleen beheerders en engineers kunnen apparaten importeren.")}</p>}
  </>;
}
