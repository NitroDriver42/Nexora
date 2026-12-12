import Brand from "@/components/Brand";
import LoginScene from "@/components/LoginScene";

/** Het linkervlak van inloggen en onboarding: merk, wat NEXORA doet en het beeld bij het thema (ADR 0019). */
export default function AuthStage() {
  return <section className="login-stage" aria-label="Over NEXORA">
    <Brand />
    <div className="login-pitch">
      <p className="eyebrow">IT-monitoring en automatisering</p>
      <p className="login-claim">Je IT-omgeving, gemeten en bijgehouden.</p>
      <ul className="login-points">
        <li>Gemeten status van elk apparaat, netwerk en verbinding</li>
        <li>Alerts met onderhoudsvensters en opvolging</li>
        <li>Automatisering die eerst om goedkeuring vraagt</li>
        <li>Een volledige geschiedenis van wat er gebeurde</li>
      </ul>
    </div>
    <LoginScene />
  </section>;
}
