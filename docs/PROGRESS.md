# Voortgang NEXORA (master prompt v2)

| Fase | Status | Document |
|---|---|---|
| 0: beslispunten | Besloten 2026-12-08 | `docs/adr/0001`-`0008` |
| 1: audit | Afgerond 2026-12-08 | `docs/audit/2026-12-08-fase-0-1-audit.md` |
| 2a: P0-reparaties | Afgerond en goedgekeurd 2026-12-08 (gemerged in `main`) | `docs/CHANGELOG.md` |
| 2b: overig fundament | Afgerond en goedgekeurd 2026-12-09 (gemerged in `main`) | `docs/CHANGELOG.md` |
| 3: demo als sandbox-organisatie | Afgerond en goedgekeurd 2026-12-09 (gemerged in `main`) | `docs/CHANGELOG.md`, ADR 0001 |
| 3b: demo-dataset, lege productie, lektest | Afgerond en goedgekeurd 2026-12-09 (gemerged in `main`) | `docs/CHANGELOG.md`, ADR 0009, `docs/ERD.md` |
| 4: ontwerp en thema's | Afgerond en goedgekeurd 2026-12-09 (gemerged in `main`) | `docs/DESIGN.md`, ADR 0002, 0003, 0010 |
| 5: één IT-omgeving en topologie | Afgerond op branch `fase-5`, wacht op akkoord | `docs/CHANGELOG.md`, ADR 0011 |
| 6 t/m 11 | Niet gestart | |

## Open vragen
- CI-uitslag op GitHub controleren (lokaal geen `gh`).
- Opschonen van gemengde/fictieve data in bestaande databases (R2): alleen na akkoord.
- Afhankelijkheden bijwerken (elk een eigen akkoord): `@supabase/ssr` 0.6 → 0.12 (verwijdert de typecast in `src/lib/supabase/server.ts`), Next 15 → 16 (R7).
- Secret-scan in CI via een externe action (bijv. gitleaks): akkoord nodig (derde partij).

## Volgende stap
Na akkoord op Fase 5: merge naar `main`, daarna Fase 6 (statusmachine en ingest, zie master prompt). De contractstap (`is_demo` verwijderen) kan pas als iedere database de Fase 3-migratie heeft gedraaid.
