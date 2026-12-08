# Backlog

Punten die bewust buiten een fase zijn gelaten. Nummer = herkomst.

| Punt | Herkomst | Waarom nog niet |
|---|---|---|
| `@supabase/ssr` bijwerken naar 0.12 en de cast in `src/lib/supabase/server.ts` verwijderen | 2b | Afhankelijkheidswijziging: akkoord nodig (R10) |
| Next 15 → 16 (postcss-advies) | 1 / 2b | Grote upgrade, eigen werkpakket (R7) |
| Secret-scan in CI (bijv. gitleaks-action) | 2b | Externe action: akkoord nodig |
| MFA (TOTP) voorbereiden voor beheerders | 2b | Fase 9 (beveiliging), na Supabase-projectkeuze |
| `src/app/global-error.tsx` voor fouten in de root-layout | 2b | Klein; samen met de ontwerpfase (4) |
| Omgevingsschakelaar toont "Productie" terwijl `?env=test` in de URL demo laat zien | 2b (gezien in browsercontrole) | Verdwijnt met de sandbox-organisatie (Fase 3) |
| Limiet op de ingest van de agent | 2b | Komt met de Go-agent (ADR 0004) |
| Ingelogde gebruiker op `/login?next=…` gaat naar het dashboard i.p.v. `next` | 2b | Klein gebruiksgemak |
