# Changelog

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
