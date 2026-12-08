# Voortgang NEXORA (master prompt v2)

| Fase | Status | Document |
|---|---|---|
| 0: beslispunten | Besloten 2026-12-08 | `docs/adr/0001`-`0008` |
| 1: audit | Afgerond 2026-12-08 | `docs/audit/2026-12-08-fase-0-1-audit.md` |
| 2a: P0-reparaties | Afgerond en goedgekeurd 2026-12-08 (gemerged in `main`) | `docs/CHANGELOG.md` |
| 2b: overig fundament | Afgerond op branch `fase-2b`, wacht op akkoord | `docs/CHANGELOG.md` |
| 3 t/m 11 | Niet gestart | |

## Open vragen
- Git-remote (GitHub?) voor CI en back-up van het werk.
- Opschonen van gemengde/fictieve data in bestaande databases (R2): alleen na akkoord.
- Afhankelijkheden bijwerken (elk een eigen akkoord): `@supabase/ssr` 0.6 → 0.12 (verwijdert de typecast in `src/lib/supabase/server.ts`), Next 15 → 16 (R7).
- Secret-scan in CI via een externe action (bijv. gitleaks): akkoord nodig (derde partij).

## Volgende stap (voorstel Fase 3)
Demo als sandbox-organisatie (ADR 0001): migratie van bestaande demodata, omgevingsschakelaar wordt organisatiekeuze, lektest demo ↔ productie. De tussentijdse triggers uit 2a en de `is_demo`-filters (zoals in `src/app/(app)/hardware/page.tsx`) kunnen daarna weg.
