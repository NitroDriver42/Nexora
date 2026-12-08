# Changelog

## Fase 3 (2026-12-09): demo als sandbox-organisatie (ADR 0001)
Migratie `supabase/migrations/20261210000000_phase3_demo_sandbox.sql`.
- **Demo is een eigen organisatie** (`organizations.kind = 'demo'`, `parent_id` = productie-organisatie). RLS scheidt demo en productie nu per constructie; er bestaat geen enkele query meer die beide mengt.
- Leden en rollen gelden in beide: `app.membership_org()` leidt de sandbox terug naar de productie-organisatie; `is_member`/`has_role` gebruiken die. Leden toevoegen kan alleen aan de productie-organisatie.
- `org_id`, `kind` en `parent_id` liggen vast na aanmaak (triggers). `automation_tasks` krijgt een samengestelde FK naar zijn regel binnen dezelfde organisatie.
- **Datamigratie**: alle `is_demo`-apparaten met al hun onderliggende rijen (metingen, gebeurtenissen, risico's, hardware, taken, enz.) verhuizen per organisatie naar een nieuwe sandbox "<naam> (demo)". Bij gemengde koppelingen stopt de migratie en verandert er niets. De verhuizing schrijft auditregels zonder gebruiker.
- Demofuncties (`seed_demo_environment`, `seed_demo_telemetry`, `simulate_discovery`) werken alleen in een demo-organisatie; agentscans (`save_agent_hardware`) alleen in productie.
- Nieuw: `create_demo_organization(p_org)` (beheerder, idempotent, 6 per uur) maakt de sandbox met demodata.
- `create_topology_component` krijgt de organisatie mee (`orgId`) in plaats van het eerste lidmaatschap. Het AI-limiet is gedeeld tussen productie en demo.
- App: de omgevingsschakelaar kiest de organisatie via de httpOnly-cookie `nexora_org`, server-side gecontroleerd (`pickActiveOrg`, RLS). Een niet-beheerder zonder demo krijgt een melding. Alle `is_demo`/`?env`-filters op pagina's zijn weg; de oude cookie `nexora_environment` wordt genegeerd en opgeruimd.
- Tests: `phase3_smoke.sql` (lektest), `phase3_migration_pre/post.sql` (migratie op oude data); bestaande SQL-tests aangepast aan het sandboxmodel.

## Fase 2b (2026-12-08): overig fundament
Migratie `supabase/migrations/20261209000000_phase2b_foundation.sql`.
- **Rate limiting** in de database (`app.rate_limits`, vaste vensters). Inloggen: 30 per IP en 10 per account+IP per kwartier; registreren: 10 per IP per uur. De controle loopt vóór Supabase Auth en weigert bij een storing (faalt gesloten). Alleen SHA-256-hashes van IP en e-mailadres worden opgeslagen.
- Zware acties per gebruiker begrensd in de database: demotelemetrie verversen (6/uur), gesimuleerde scan en regels uitvoeren (30/uur). De oude functies staan als `app.*_impl`; de `public`-namen zijn wrappers.
- **Alles goedkeuren** is één RPC (`approve_all_tasks`): één transactie, beheerderscontrole en limiet.
- **Open redirect gerepareerd**: `next=/\evil.example` werd doorgelaten. Nu één geteste controle (`safeNext` in `src/lib/security.ts`) voor login, registratie en e-mailbevestiging.
- Middleware: `next` bij de loginredirect, `x-request-id` per verzoek, `/api/*` zonder sessie geeft 401-JSON i.p.v. een redirect, ververste sessiecookies gaan mee op redirects.
- **`/api/health`**: openbaar, zonder organisatiegegevens; 503 als de database niet bereikbaar is.
- **Gestructureerde logging** (`src/lib/log.ts`): JSON-regels met request-id; `src/instrumentation.ts` logt onafgevangen serverfouten met dezelfde digest die de foutpagina als referentie toont.
- **Gegenereerde Supabase-types** (`src/lib/database.types.ts`) in de servercliënt. Dit vond:
  - de hardwarelijst was altijd leeg (`components[0]` op een object);
  - `addComponent` valideerde het kritiekniveau niet;
  - onboarding ging door met een lege organisatie-ID.
- Hardwarelijst toont alleen apparaten uit de gekozen omgeving.
- Dashboard: een DB-fout bij de apparatenlijst toont de foutpagina i.p.v. "productie is leeg"; andere onderdelen melden "niet alle gegevens geladen"; afgekapte grafieken worden gemeld; demosignalen heten "Demodata".
- AI-assistent: geen quotumverbruik zonder API-sleutel; DB-fouten geven 503 i.p.v. een antwoord op lege data; ongeldige JSON geeft 400.
- Minimale wachtwoordlengte in Supabase 8 (gelijk aan de app).
- CI: lint, `npm audit` (kritiek, productie), `phase2b_smoke.sql` en een controle dat de types bij het schema passen.

## Fase 2a (2026-12-08): P0-reparaties
Zie `docs/audit/2026-12-08-fase-0-1-audit.md` en `docs/adr/`.
- **App hydrateerde niet**: de CSP blokkeerde de inline scripts van Next.js. De CSP wordt nu per verzoek met een nonce gezet (`src/lib/csp.ts`).
- **Middleware draaide nooit**: `middleware.ts` stond in de projectroot terwijl het project `src/` gebruikt. Verplaatst naar `src/middleware.ts`; sessieverversing en routebescherming werken nu.
- AI-assistent en "apparaat toevoegen" in Topologie werken weer via `public`-wrappers rond de `app`-functies; het AI-limiet ligt vast in de database.
- `seed_demo_telemetry` werkt weer (variabele overschaduwde tabelalias); demo heeft weer telemetrie.
- `simulate_discovery` maakt alleen demo-apparaten; de demo-seed koppelt niet meer aan productieapparaten.
- Database: omgeving van een apparaat ligt vast; demo en productie kunnen niet aan elkaar gekoppeld worden; via de API alleen bron `manual`.
- Standaardomgeving is productie; de UI noemt de voorbeeldomgeving "Demo".
- Topology staat zelfstandig in de hoofdnavigatie.
- Hardware-acties tonen fouten als melding (`flashError`/`ActionResult`) in plaats van de foutpagina.
- Thema: "Licht" werkt op een donker besturingssysteem; het initscript volgt systeemwijzigingen en leest localStorage veilig; `ThemeBootstrap` verwijderd.
- Tests: `supabase/tests/phase2a_smoke.sql`, `tests/theme.test.ts`, `tests/environment.test.ts`; `demo_telemetry_smoke.sql` gerepareerd.
- Git-repository met `main` als uitgangsstand en branch `fase-2a`.


## Fase 1 (gedeeltelijk uitgevoerd)
- Playwright, axe, Zod, ESLint/Prettier en Supabase CLI toegevoegd.
- AI-vraaglimiet per organisatie via `app.consume_ai_quota` toegevoegd.
- `create_topology_component` voert component, verbindingen, workloads en gebeurtenis in één database-transactie uit.
- Security headers, veilige `next`-redirects en een productie-Secure-omgevingcookie toegevoegd.
- Nieuwe migratieversies en database-smoketestdekking voor RPC-rechten en rollback zijn toegevoegd.

## Database en demodata
- Nieuwe migratie `20261201000000_demo_telemetry_and_audit.sql`.
- Voeg bron `demo` toe aan meetwaarden en gebeurtenissen.
- Verwijder telemetrie-audittriggers en auditruis voor `metric_samples`.
- Voeg `seed_demo_telemetry` toe voor idempotente admin-vernieuwing van demotelemetrie.
- Onboarding seedt na de demo-omgeving ook de telemetrie.

## Beveiliging en validatie
- Verwijderd ongeoorloofd `"use server"` uit de Supabase-serverhelper.
- Server Actions geven veilige Nederlandse databasemeldingen terug, met technische logging alleen server-side.
- IP, MAC, CIDR, UUID, vaste waarden, namen en organisatiegegevens worden server-side gevalideerd.
- Updates en deletes krijgen organisatie-ID filtering naast RLS.
- Topologiecreatie ruimt het nieuw aangemaakte apparaat op bij een vervolg-fout.

## Ontwerp
- Frutiger Aero en Console als apart huid-systeem in licht, donker en auto.
- Foutbanner, voortgangsknop, productiebadge, app-schil en fout-/laad-/404-staten toegevoegd.
- Banners, knoppen en invoervelden volgen de CSS-thema-variabelen.
- Bellen zijn vaste radiale lagen zonder doorkomende animaties; prefers-reduced-motion en reduced-transparency worden ondersteund.

## Monitoring en interface
- Deterministische sorteervolgorde voor gelijke meettijdstippen.
- Nieuwste meetwaarden worden begrensd en vervolgens voor grafieken omgekeerd.
- Dashboard en detailgrafieken tonen de meetbron als Integratie, Demodata of Handmatig geregistreerd.
- Topologie Delete verwijdert alleen verbindingen en controleert alle client-actieresultaten.
- AI-knoppen tonen geen emoji en zetten alleen na een succesvolle feedbackopslaan de beoordeling.
