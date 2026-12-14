import Link from "next/link";
import Brand from "@/components/Brand";
import AuthStage from "@/components/AuthStage";
import SubmitButton from "@/components/SubmitButton";
import { createClient } from "@/lib/supabase/server";
import { parseInviteType, PASSWORD_MAX, PASSWORD_MIN, validTokenHash } from "@/lib/invite";
import { getT } from "@/lib/i18n/server";
import { activateAccount } from "./actions";

type Search = { token_hash?: string; type?: string; stap?: string; error?: string };

/** Account activeren met een uitnodigingslink (ADR 0023). Openbaar pad: de persoon heeft nog geen sessie. */
export default async function Welcome({ searchParams }: { searchParams: Promise<Search> }) {
  const { token_hash: hash, type, stap, error } = await searchParams;
  const t = await getT();
  const token = validTokenHash(hash) ? hash : null;
  // Zonder token alleen het wachtwoord kiezen, en alleen met een sessie uit een net gebruikte link.
  const passwordOnly = !token && stap === "wachtwoord" && !!(await (await createClient()).auth.getUser()).data.user;
  const usable = Boolean(token) || passwordOnly;
  // recovery: een nieuwe link van de beheerder of een herstelmail uit Supabase (ADR 0024); dezelfde stap, andere woorden.
  const recovery = Boolean(token) && parseInviteType(type) === "recovery";
  const title = recovery ? t("Wachtwoord kiezen") : t("Account activeren");

  return (
    <main className="login-shell">
      <AuthStage />
      <section className="login-panel">
        <div className="login-panel-inner">
          <Brand className="login-panel-brand" />
          <h1>{title}</h1>
          {usable
            ? <p className="login-lead">{recovery
              ? t("Kies een nieuw wachtwoord voor je NEXORA-account. Daarna log je in met je e-mailadres en dit wachtwoord.")
              : t("Je bent uitgenodigd voor NEXORA. Kies een wachtwoord; daarna log je voortaan in met je e-mailadres en dit wachtwoord.")}</p>
            : <p className="login-lead">{t("Deze pagina werkt alleen met een uitnodigingslink. Vraag de beheerder van je organisatie om een nieuwe link.")}</p>}
          {error && <p role="alert" className="flash mb-4 text-sm">{t.loose(error)}</p>}
          {usable ? <form className="login-form" action={activateAccount}>
            {token && <input type="hidden" name="token_hash" value={token} />}
            {token && parseInviteType(type) !== "invite" && <input type="hidden" name="type" value={parseInviteType(type)} />}
            {token && !recovery && <label>{t("Naam (optioneel)")}<input name="name" className="input" autoComplete="name" maxLength={120} /></label>}
            <label>{t("Nieuw wachtwoord")}<input name="password" type="password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} className="input" autoComplete="new-password" aria-describedby="password-rule" /></label>
            <p id="password-rule" className="text-xs text-mu">{t("Minimaal 8 tekens.")}</p>
            <label>{t("Herhaal het wachtwoord")}<input name="repeat" type="password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} className="input" autoComplete="new-password" /></label>
            <SubmitButton className="btn-primary login-submit justify-center">{recovery ? t("Wachtwoord opslaan") : t("Account activeren")}</SubmitButton>
          </form> : <Link href="/login" className="btn">{t("Naar inloggen")}</Link>}
        </div>
      </section>
    </main>
  );
}
