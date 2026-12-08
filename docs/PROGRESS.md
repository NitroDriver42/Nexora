# Voortgang NEXORA (master prompt v2)

| Fase | Status | Document |
|---|---|---|
| 0: beslispunten | Besloten 2026-12-08 | `docs/adr/0001`-`0008` |
| 1: audit | Afgerond 2026-12-08 | `docs/audit/2026-12-08-fase-0-1-audit.md` |
| 2a: P0-reparaties | Afgerond op branch `fase-2a`, wacht op akkoord | `docs/CHANGELOG.md` |
| 2b: overig fundament | Niet gestart | |
| 3 t/m 11 | Niet gestart | |

## Open vragen
- Git-remote (GitHub?) voor CI en back-up van het werk.
- Opschonen van gemengde/fictieve data in bestaande databases (R2): alleen na akkoord.

## Volgende stap (voorstel Fase 2b)
`next`-parameter in de middleware-redirect, rate limiting (login, AI, zware acties), gegenereerde Supabase-types, correlatie-ID + `/api/health`, foutafhandeling dashboard (DB-fout ≠ lege productie), `approveAll` als één RPC, Next 16 (postcss-advies).
