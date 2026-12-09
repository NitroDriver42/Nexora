# Backlog

Punten die bewust buiten een fase zijn gelaten. Nummer = herkomst.

| Punt | Herkomst | Waarom nog niet |
|---|---|---|
| `@supabase/ssr` bijwerken naar 0.12 en de cast in `src/lib/supabase/server.ts` verwijderen | 2b | Afhankelijkheidswijziging: akkoord nodig (R10) |
| Next 15 → 16 (postcss-advies) | 1 / 2b | Grote upgrade, eigen werkpakket (R7) |
| Secret-scan in CI (bijv. gitleaks-action) | 2b | Externe action: akkoord nodig |
| MFA (TOTP) voorbereiden voor beheerders | 2b | Fase 9 (beveiliging), na Supabase-projectkeuze |
| `src/app/global-error.tsx` voor fouten in de root-layout | 2b | Klein; samen met de ontwerpfase (4) |
| Limiet op de ingest van de agent | 2b | Komt met de Go-agent (ADR 0004) |
| Ingelogde gebruiker op `/login?next=…` gaat naar het dashboard i.p.v. `next` | 2b | Klein gebruiksgemak |
| Contractstap: kolom `components.is_demo`, trigger `components_derive_is_demo` en de tussentijdse 2a-triggers verwijderen | 3 | Eerst moet de expand-stap (Fase 3) overal gedraaid zijn |
| Restende `is_demo` in selects/types: `src/app/(app)/infrastructure/page.tsx`, `infrastructure/monitoring/page.tsx`, `topology/page.tsx`, `src/lib/types.ts` | 3 | Onschadelijk (geen filter meer); verdwijnt met de contractstap |
| Toevoegen op `/infrastructure/environment` wordt niet altijd verwerkt (R11) | 3 (gezien in browsercontrole, bestaat al op `main`) | Buiten de scope van Fase 3 |
| CI: migratietest (`db reset --version 20261209000000`, pre, `migration up`, post) | 3 | Handmatig geverifieerd; eenmalige migratie |
