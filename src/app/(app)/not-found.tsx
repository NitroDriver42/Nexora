import Link from "next/link";
import { getT } from "@/lib/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return <div className="card"><h1>{t("Pagina niet gevonden")}</h1><p className="lead">{t("Deze pagina bestaat niet of is niet beschikbaar.")}</p><Link className="btn" href="/dashboard">{t("Naar dashboard")}</Link></div>;
}
