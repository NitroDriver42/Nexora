import { signIn, signUp } from "./actions";
import Brand from "@/components/Brand";
import SubmitButton from "@/components/SubmitButton";
import { safeNext } from "@/lib/security";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; message?: string; next?: string }> }) {
  const { error, message, next } = await searchParams;
  const nextPath = safeNext(next);
  return (
    <main className="login-shell">
      <section className="login-panel">
        <div className="login-panel-inner">
          <Brand />
          <h1 className="mb-1 mt-6">Inloggen</h1>
          <p className="mb-5 text-sm text-mu">Log in met je werkaccount om je IT-omgeving te beheren.</p>
          {error && <p role="alert" className="mb-3 rounded-md bg-das px-3 py-2 text-sm text-da">{error}</p>}
          {message && <p role="status" className="mb-3 rounded-md bg-acs px-3 py-2 text-sm text-ac">{message}</p>}
          <form className="card flex flex-col gap-3">
            <input type="hidden" name="next" value={nextPath} />
            <label className="text-sm text-mu">E-mailadres<input name="email" type="email" required className="input mt-1" autoComplete="email" /></label>
            <label className="text-sm text-mu">Wachtwoord<input name="password" type="password" required minLength={8} className="input mt-1" autoComplete="current-password" /></label>
            <div className="flex gap-2 pt-1">
              <SubmitButton formAction={signIn} className="btn-primary flex-1 justify-center">Inloggen</SubmitButton>
            </div>
            <details><summary className="btn">Registreren</summary><label className="mt-3 block text-sm text-mu">Naam<input name="name" className="input mt-1" autoComplete="name" /></label><SubmitButton formAction={signUp} className="btn mt-3">Account registreren</SubmitButton></details>
          </form>
        </div>
      </section>
    </main>
  );
}
