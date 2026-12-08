# Changelog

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
