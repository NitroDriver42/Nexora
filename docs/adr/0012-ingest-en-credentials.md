# ADR 0012: ingest-API, credentials en statusafleiding

Status: aanvaard (2026-12-09), uitgevoerd in Fase 6a.

## Context
Apparaten en integraties moeten zelf gegevens aan NEXORA leveren (master prompt §8.2, §8.6, §9.1). Tot nu toe kwam alles binnen via de browser van een ingelogde gebruiker. De app gebruikt geen Supabase service-role-sleutel, en dat willen we zo houden.

Keuzes van de gebruiker (2026-12-09): Fase 6 in twee delen (6a, 6b); tokens als hash met controle in een databasefunctie; pg_cron als planner; meldingen alleen via een outbox, zonder te verzenden.

## Besluit
- **Drie soorten geheimen**, alle in de database gemaakt en één keer getoond. Opgeslagen wordt alleen `sha256(token)`; de hashkolom is voor gebruikers niet leesbaar (kolomrechten).
  - `nxk_…`: API-sleutel van de organisatie (scope `ingest`, optioneel verloopdatum).
  - `nxe_…`: enrollment-token voor één apparaat, eenmalig, 5 min tot 24 uur geldig.
  - `nxd_…`: apparaatcredential, gebonden aan één apparaat; opnieuw aansluiten vervangt het vorige.
- **Routes** `POST /api/v1/enroll` en `POST /api/v1/ingest` werken zonder sessie. Ze valideren met Zod (`src/lib/ingest.ts`), begrenzen de body (1 MB) en roepen met de anon-sleutel `public.enroll_device` en `public.ingest` aan. Die security-definer-functies controleren het token, de organisatie (alleen productie), rate limits, idempotentie (`credential + sequence`) en schrijven alleen binnen die organisatie.
- **Apparaat herkennen** met een organisatiesleutel: `component_id`, agent-id, serienummer, MAC, hostname, in die volgorde. Geen treffer is 404, meer dan één is 409: nooit stil samenvoegen (§8.5). Een apparaatcredential negeert de payload en schrijft altijd naar het eigen apparaat.
- **Monitoringtoestand** in `monitoring_states` (eigen tabel, geen audit-trigger: een heartbeat per minuut op `components` zou de auditlog vullen). pg_cron draait elke minuut `app.evaluate_monitoring()`: online onder 2× het interval, onbekend tot 5×, daarna offline. Een overgang geldt pas na twee opeenvolgende evaluaties (hysterese) en geeft een gebeurtenis, behalve bij apparaten in onderhoud.

## Gevolgen
- Geen service-role-sleutel in de app; RLS en de functies blijven de grens.
- Een publieke functie is een groter aanvalsoppervlak. Daarom: vaste tokenlengte en -voorvoegsel, rate limit per IP vóór de tokencontrole, per credential en per organisatie, en alles opnieuw begrensd in SQL. Getest in `supabase/tests/phase6a_smoke.sql`.
- Ondertekende verzoeken (HMAC) en mTLS staan nog open (R18); ze komen met de agent in Fase 7.
- De status hangt achter met hoogstens ongeveer twee minuten (planner plus hysterese).
- Terugdraaien staat onderaan de migratie `20261213000000_phase6a_ingest_and_status.sql`.
