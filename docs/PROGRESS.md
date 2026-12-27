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
| 8c: export en import (CSV) | Gebouwd en online 2026-12-19 | ADR 0029 |
| Meldingen in de app bij een nieuwe alert | Gebouwd en online 2026-12-19 (gemerged in `main`, code online via Vercel); geen migratie | ADR 0031 |
| Layout Update: ontwerpsysteem Meetstaat | Goedgekeurd 2026-12-12 (gemerged in `main`) | ADR 0018, `docs/DESIGN.md` §13 |
| Layout Update 2.0: achtergronden, navigatie, bovenbalk | Goedgekeurd 2026-12-12 (gemerged in `main`) | ADR 0019, `docs/DESIGN.md` §14 |
| Thema Windows Vista Aero | Goedgekeurd 2026-12-12 (gemerged in `main`); migratie op de lokale ontwikkeldatabase uitgevoerd (2026-12-12, met back-up vooraf) | ADR 0020, `docs/DESIGN.md` §15 |
| Taal: Nederlands of English | Goedgekeurd 2026-12-12 (gemerged in `main`); migratie op de lokale ontwikkeldatabase uitgevoerd (2026-12-12, met back-up vooraf) | ADR 0021, `docs/DESIGN.md` §16 |
| Laadindicator | Goedgekeurd 2026-12-12 (gemerged in `main`) | ADR 0022, `docs/DESIGN.md` §17 |
| Accounts uitnodigen (registratie dicht) | Goedgekeurd 2026-12-13 (gemerged in `main`); migratie op de lokale ontwikkeldatabase uitgevoerd en lokale Supabase herstart (2026-12-13, met back-up vooraf) | ADR 0023 |
| Beveiliging voor online gebruik en voorbereiding op Vercel | Goedgekeurd 2026-12-14 (gemerged in `main`); migratie op de lokale ontwikkeldatabase uitgevoerd en lokale Supabase herstart (met back-up vooraf) | ADR 0024, `docs/audit/2026-12-13-beveiliging-en-vercel.md`, `docs/DEPLOYMENT.md` |
| Topologie 2.0 | Gebouwd en goedgekeurd 2026-12-15; migratie lokaal en online, code online via Vercel | ADR 0025, `docs/audit/2026-12-15-topologie-2.md` |
| Automatisering bij afhankelijkheden | Gebouwd 2026-12-15, online 2026-12-19: één trigger per statement, SPOF alleen waar de impact kan groeien | ADR 0026 |
| Demo 2.0: levende simulatie | Gebouwd 2026-12-15, goedgekeurd 2026-12-19; migraties lokaal en online, code online via Vercel | ADR 0027, `docs/audit/2026-12-15-demo-2.md` |
| Alerts voor netwerk en diensten, automatisering bij alerts | Gebouwd en online 2026-12-19 | ADR 0028 |
| Redesign 3.0: werkruimtes Infrastructuur, Alerts, Toegang | Gebouwd en goedgekeurd 2026-12-19 (gemerged in `main`, code online via Vercel); geen migratie | ADR 0030, `docs/DESIGN.md` §19 |
| 9 t/m 11 | Niet gestart | |

## Open vragen
- Opschonen van gemengde/fictieve data in bestaande databases (R2): alleen na akkoord.
- Afhankelijkheden bijwerken (elk een eigen akkoord): `@supabase/ssr` 0.6 → 0.12 (verwijdert de typecast in `src/lib/supabase/server.ts`), Next 15 → 16 (R7).
- Secret-scan in CI via een externe action (bijv. gitleaks): akkoord nodig (derde partij).

## Volgende stap
Accounts uitnodigen (ADR 0023) staat in `main` (2026-12-13). De ontwikkeldatabase heeft migratie `20261221000000_member_invitations`, en de lokale Supabase draait met `enable_signup = false` en `otp_expiry = 86400` (registratie geeft `signup_disabled`). `.env.local` heeft `SUPABASE_SERVICE_ROLE_KEY`.

Beveiliging voor online gebruik (ADR 0024) staat in `main` (2026-12-14). De ontwikkeldatabase heeft migratie `20261222000000_revoke_anon_key_management` en de lokale Supabase draait met de e-mailsjablonen. Nog apart beslissen: Next 16 en Vitest 5 (R44) en het gehoste Supabase-project (`docs/DEPLOYMENT.md`).

NEXORA staat online (2026-12-15) op https://nexora-lilac-six-65.vercel.app: Supabase Free in Frankfurt met alle migraties, Vercel Hobby met functies in `fra1`. Het hoofdaccount en de productie-organisatie zijn overgezet met dezelfde wachtwoordcode (DEPLOYMENT §6 en §7). De eigenaar heeft online ingelogd en Toegang geopend (2026-12-15): account, wachtwoord en beheerdersrechten werken.

Open: migraties `20261229000000_demo_controls_lock.sql` en `20261230000000_storage_forecast.sql` online uitvoeren, R39 blijven meten (nu beperkt), en uit de zes-rollenopdracht de QA-ronde.
