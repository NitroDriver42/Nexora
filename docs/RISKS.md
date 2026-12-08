# Risicoregister

| # | Risico | Kans | Impact | Maatregel | Status |
|---|---|---|---|---|---|
| R1 | Demo- en productiedata mengen (één vlag `is_demo`, naamruimte gedeeld) | Middel | Hoog | Fase 2a: databasetriggers en bron-policies als tussenoplossing; Fase 3: sandbox-organisatie (ADR 0001) + lektest | Deels gemitigeerd |
| R2 | Bestaande lokale data bevat al gemengde koppelingen of fictieve productieapparaten van vóór fase 2a | Hoog | Middel | Controlequery in `docs/audit/2026-12-08-fase-0-1-audit.md` §11; opschonen alleen na akkoord | Open |
| R3 | Monitoringgrafieken tonen onvolledige tijdreeksen (limiet 1000 rijen) | Zeker | Middel | Fase 6: bucketing-RPC en latest-value-RPC | Open |
| R4 | Geen rate limiting op login, ingest en zware acties | Middel | Middel | Fase 2b | Open |
| R5 | `connect-src` staat loopback toe (nodig voor de lokale agent) | Laag | Laag | Herzien bij de Go-agent (ADR 0004) | Geaccepteerd |
| R6 | Geen Git-remote: werk staat alleen lokaal | Middel | Hoog | Remote inrichten (ADR 0005) | Open |
| R7 | `postcss`-kwetsbaarheid via Next 15 (npm audit, high) | Laag | Laag (build-tijd) | Upgrade naar Next 16 in een eigen werkpakket | Open |
