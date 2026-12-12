import { signIn, signUp } from "./actions";
import Brand from "@/components/Brand";
import AuthStage from "@/components/AuthStage";
import SubmitButton from "@/components/SubmitButton";
import { safeNext } from "@/lib/security";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; message?: string; next?: string }> }) {
  const { error, message, next } = await searchParams;
  const nextPath = safeNext(next);
  return (
    <main className="login-shell">
      <AuthStage />
      <section className="login-panel">
        <div className="login-panel-inner">
          <Brand className="login-panel-brand" />
          <h1>Inloggen</h1>
          <p className="login-lead">Log in met je werkaccount om je IT-omgeving te beheren.</p>
          {error && <p role="alert" className="flash mb-4 text-sm">{error}</p>}
          {message && <p role="status" className="login-message mb-4 text-sm">{message}</p>}
          <form className="login-form">
            <input type="hidden" name="next" value={nextPath} />
            <label>E-mailadres<input name="email" type="email" required className="input" autoComplete="email" /></label>
            <label>Wachtwoord<input name="password" type="password" required minLength={8} className="input" autoComplete="current-password" /></label>
            <SubmitButton formAction={signIn} className="btn-primary login-submit justify-center">Inloggen</SubmitButton>
            <details className="login-register"><summary className="btn">Registreren</summary><label className="mt-3 block">Naam<input name="name" className="input" autoComplete="name" /></label><SubmitButton formAction={signUp} className="btn mt-3">Account registreren</SubmitButton></details>
          </form>
        </div>
      </section>
    </main>
  );
}
