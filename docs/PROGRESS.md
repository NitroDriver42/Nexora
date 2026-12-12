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
| 5: één IT-omgeving en topologie | Afgerond en goedgekeurd 2026-12-09 (gemerged in `main`) | `docs/CHANGELOG.md`, ADR 0011 |
| 6a: ingest, sleutels, monitoringstatus | Afgerond en goedgekeurd 2026-12-09 (gemerged in `main`) | ADR 0012, `docs/INTEGRATIE.md`, `docs/PRIVACY.md` |
| 6b: alerting, onderhoudsvensters, outbox | Afgerond en goedgekeurd 2026-12-10 (gemerged in `main`) | ADR 0013, `docs/CHANGELOG.md` |
| 7a: Windows-agent | Goedgekeurd 2026-12-10 (gemerged in `main`); service-installatie nog met de hand te testen | ADR 0014, `docs/WINDOWS_AGENT.md` |
| 7b: collector, netwerkdetectie, SNMP | Goedgekeurd 2026-12-11 (gemerged in `main`); nog niet op een echt netwerk getest | ADR 0015, `docs/WINDOWS_AGENT.md` |
| 7c: gevonden apparaten blijvend meten, verbindingen via LLDP/CDP | Goedgekeurd 2026-12-11 (gemerged in `main`); nog niet op een echte switch getest | ADR 0016 |
| 8a: één gemeten status, live bijwerken, zoeken, geschiedenis | Goedgekeurd 2026-12-11 (gemerged in `main`) | ADR 0017 |
| 8b: meldingen versturen (e-mail, Slack of Teams) | Geparkeerd 2026-12-11 op verzoek van de gebruiker: eerst moet de applicatie lokaal goed draaien. Niets versturen naar buiten; meldingen in de applicatie zelf mogen wel | `docs/BACKLOG.md` |
| 8c: export en import (CSV) | Niet gestart | |
| Layout Update: ontwerpsysteem Meetstaat | Goedgekeurd 2026-12-12 (gemerged in `main`) | ADR 0018, `docs/DESIGN.md` §13 |
| Layout Update 2.0: achtergronden, navigatie, bovenbalk | Goedgekeurd 2026-12-12 (gemerged in `main`) | ADR 0019, `docs/DESIGN.md` §14 |
| Thema Windows Vista Aero | Goedgekeurd 2026-12-12 (gemerged in `main`); migratie op de lokale ontwikkeldatabase uitgevoerd (2026-12-12, met back-up vooraf) | ADR 0020, `docs/DESIGN.md` §15 |
| Taal: Nederlands of English | Klaar op branch `i18n-engels` (2026-12-12); wacht op akkoord voor de merge en voor de migratie op de lokale ontwikkeldatabase | ADR 0021, `docs/DESIGN.md` §16 |
| Laadindicator | Klaar op branch `laadindicator` (2026-12-12, bouwt voort op `i18n-engels`); wacht op akkoord voor de merge | ADR 0022, `docs/DESIGN.md` §17 |
| 9 t/m 11 | Niet gestart | |

## Open vragen
- CI-uitslag op GitHub controleren (lokaal geen `gh`).
- Opschonen van gemengde/fictieve data in bestaande databases (R2): alleen na akkoord.
- Afhankelijkheden bijwerken (elk een eigen akkoord): `@supabase/ssr` 0.6 → 0.12 (verwijdert de typecast in `src/lib/supabase/server.ts`), Next 15 → 16 (R7).
- Secret-scan in CI via een externe action (bijv. gitleaks): akkoord nodig (derde partij).

## Volgende stap
De Layout Update staat in `main` (2026-12-12). Layout Update 2.0 (achtergronden, frame, thema in Instellingen) staat ook in `main` (2026-12-12). Het thema Windows Vista Aero staat ook in `main` (2026-12-12). De taalkeuze (Nederlands of English, ADR 0021) staat klaar op de branch `i18n-engels`; de migratie `20261220000000_profile_locale` is nog niet op de ontwikkeldatabase uitgevoerd. De laadindicator (ADR 0022) staat klaar op de branch `laadindicator`, die op `i18n-engels` voortbouwt. De lokale ontwikkeldatabase is bijgewerkt tot en met de migratie `20261219000000_theme_vista_aero` (2026-12-12, met back-up vooraf); de Layout Updates raken de database niet. Open risico: het aanmaken van een demo zit op de grens van de statement-timeout (R39). Daarna in overleg: 8c (export en import) of meldingen in de applicatie zelf. Fase 8b (meldingen naar buiten) blijft geparkeerd.
