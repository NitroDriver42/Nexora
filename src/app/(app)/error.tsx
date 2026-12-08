"use client";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card">
      <h2>Er ging iets mis</h2>
      {error.digest && <p className="mb-3 text-sm text-mu">Referentie: {error.digest}</p>}
      <button className="btn" onClick={reset}>Opnieuw proberen</button>
    </div>
  );
}
