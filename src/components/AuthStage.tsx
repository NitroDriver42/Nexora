import Brand from "@/components/Brand";
import LoginScene from "@/components/LoginScene";
import { getT } from "@/lib/i18n/server";

/** Het linkervlak van inloggen en onboarding: merk, wat NEXORA doet en het beeld bij het thema (ADR 0019). */
export default async function AuthStage() {
  const t = await getT();
  return <section className="login-stage" aria-label={t("Over NEXORA")}>
    <Brand />
    <div className="login-pitch">
      <p className="eyebrow">{t("IT-monitoring en automatisering")}</p>
      <p className="login-claim">{t("Je IT-omgeving, gemeten en bijgehouden.")}</p>
      <ul className="login-points">
        <li>{t("Gemeten status van elk apparaat, netwerk en verbinding")}</li>
        <li>{t("Alerts met onderhoudsvensters en opvolging")}</li>
        <li>{t("Automatisering die eerst om goedkeuring vraagt")}</li>
        <li>{t("Een volledige geschiedenis van wat er gebeurde")}</li>
      </ul>
    </div>
    <LoginScene />
  </section>;
}
