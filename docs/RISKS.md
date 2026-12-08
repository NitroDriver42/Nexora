# Risicoregister

| # | Risico | Kans | Impact | Maatregel | Status |
|---|---|---|---|---|---|
| R1 | Demo- en productiedata mengen (één vlag `is_demo`, naamruimte gedeeld) | Middel | Hoog | Fase 3: demo is een eigen organisatie (ADR 0001); RLS scheidt per constructie; lektest `supabase/tests/phase3_smoke.sql`. Restant: kolom `is_demo` nog aanwezig (afgeleid, contractstap) | Gemitigeerd |
| R2 | Bestaande lokale data bevat al gemengde koppelingen of fictieve productieapparaten van vóór fase 2a | Hoog | Middel | Controlequery in `docs/audit/2026-12-08-fase-0-1-audit.md` §11; opschonen alleen na akkoord | Open |
| R3 | Monitoringgrafieken tonen onvolledige tijdreeksen (limiet 1000 rijen); met demodata over 24 uur al het geval | Zeker | Middel | 2b: dashboard meldt het afkappen; Fase 6: bucketing-RPC en latest-value-RPC | Zichtbaar gemaakt |
| R4 | Geen rate limiting op login, registratie en zware acties | Middel | Middel | 2b: limieten in de database (`app.rate_limits`), login/registratie vóór Supabase Auth, zware RPC's per gebruiker. Ingest van de agent volgt in de agentfase | Grotendeels gemitigeerd |
| R5 | `connect-src` staat loopback toe (nodig voor de lokale agent) | Laag | Laag | Herzien bij de Go-agent (ADR 0004) | Geaccepteerd |
| R6 | Geen Git-remote: werk staat alleen lokaal | Middel | Hoog | Remote `origin` op GitHub ingericht (2026-12-09) | Opgelost |
| R7 | `postcss`-kwetsbaarheid via Next 15 (npm audit, high) | Laag | Laag (build-tijd) | Upgrade naar Next 16 in een eigen werkpakket; CI blokkeert vanaf 2b op kritieke productiekwetsbaarheden | Open |
| R8 | De IP-limiet vertrouwt de eerste waarde van `x-forwarded-for`. Achter Vercel zet de proxy die zelf; bij zelf hosten zonder vertrouwde proxy kan een aanvaller hem vervalsen en de IP- en account+IP-limiet omzeilen | Laag (Vercel) / Hoog (zelf hosten) | Middel | Alleen hosten achter een proxy die de header overschrijft (ADR 0005); bij twijfel de accountlimiet los van het IP maken (afweging: lock-out van slachtoffers) | Open |
| R9 | Limietsleutels zijn ongezouten SHA-256-hashes; een IPv4-adres is daaruit terug te rekenen | Laag | Laag | Rijen verlopen na een dag (opruimen bij ± 2% van de aanroepen); later eventueel een geheime pepper via een omgevingsvariabele | Geaccepteerd |
| R10 | `@supabase/ssr` 0.6 en supabase-js 2.119 hebben verschillende generics; de servercliënt is daarom met een cast getypeerd | Middel | Laag | Upgrade `@supabase/ssr` na akkoord; CI controleert dat `database.types.ts` gelijk is aan het schema | Open |
| R11 | Bestaand probleem (al op `main`): na "apparaat toevoegen" op `/infrastructure/environment` past de client het antwoord soms niet toe (invoer blijft staan, knop blijft bezig) en wordt ongeveer elke tweede verzending opgeslagen | Middel | Middel | Onderzoeken in een eigen werkpakket; tot dan na toevoegen de pagina verversen | Open |
| R12 | De Fase 3-migratie schrijft auditregels zonder gebruiker (`user_id` leeg) voor de verhuisde apparaten; de bestaande auditlog blijft bij de productie-organisatie | Zeker (eenmalig) | Laag | Gedocumenteerd; herkenbaar aan tijdstip van de migratie | Geaccepteerd |
