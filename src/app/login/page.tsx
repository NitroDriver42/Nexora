import { signIn, signUp } from "./actions";
import Brand from "@/components/Brand";
import SubmitButton from "@/components/SubmitButton";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; message?: string; next?: string }> }) {
  const { error, message, next } = await searchParams;
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  return (
    <main className="login-shell">
      <section className="login-panel">
        <div className="login-panel-inner">
          <Brand />
          <p className="eyebrow mb-2">NEXORA toegang</p>
          <h1 className="mb-5">Welkom terug</h1>
          {error && <p role="alert" className="mb-3 rounded-lg bg-das px-3 py-2 text-sm text-da">{error}</p>}
          {message && <p role="status" className="mb-3 rounded-lg bg-acs px-3 py-2 text-sm text-ac">{message}</p>}
          <form className="card flex flex-col gap-3">
            <input type="hidden" name="next" value={safeNext} />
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
