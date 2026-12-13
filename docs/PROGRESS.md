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
| Taal: Nederlands of English | Goedgekeurd 2026-12-12 (gemerged in `main`); migratie op de lokale ontwikkeldatabase uitgevoerd (2026-12-12, met back-up vooraf) | ADR 0021, `docs/DESIGN.md` §16 |
| Laadindicator | Goedgekeurd 2026-12-12 (gemerged in `main`) | ADR 0022, `docs/DESIGN.md` §17 |
| Accounts uitnodigen (registratie dicht) | Klaar op branch `accounts-uitnodigen`, wacht op akkoord (2026-12-13). Migratie nog niet op de ontwikkeldatabase | ADR 0023 |
| 9 t/m 11 | Niet gestart | |

## Open vragen
- CI-uitslag op GitHub controleren (lokaal geen `gh`).
- Opschonen van gemengde/fictieve data in bestaande databases (R2): alleen na akkoord.
- Afhankelijkheden bijwerken (elk een eigen akkoord): `@supabase/ssr` 0.6 → 0.12 (verwijdert de typecast in `src/lib/supabase/server.ts`), Next 15 → 16 (R7).
- Secret-scan in CI via een externe action (bijv. gitleaks): akkoord nodig (derde partij).

## Volgende stap
Accounts uitnodigen (ADR 0023) staat klaar op de branch `accounts-uitnodigen` en wacht op akkoord. Na akkoord:
1. pushen en samenvoegen met `main`;
2. een back-up van de ontwikkeldatabase maken en daarna migratie `20261221000000_member_invitations` uitvoeren;
3. de lokale Supabase opnieuw starten, zodat `enable_signup = false` en `otp_expiry = 86400` gelden. De gegevens blijven bewaard.

Open daarna nog: R39 (demo aanmaken zit op de grens van de time-out), 8c (export en import), meldingen in de app
zelf, en de punten uit de zes-rollenopdracht (beveiligingsaudit, Vercel-voorbereiding, QA-ronde).
