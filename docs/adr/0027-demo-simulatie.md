# ADR 0027: Demo als levende simulatie, met de motor in de database

Status: aanvaard (2026-12-19). Migraties `20261225000000_demo_types_and_metrics.sql` en
`20261225010000_demo_simulation.sql`. Analyse en verslag: `docs/audit/2026-12-15-demo-2.md`.

## Context
De demo (ADR 0001, 0009) had een vaste historie: 24 uur en 30 dagen meetpunten, geschreven bij het openen, en daarna
veranderde er niets. Er was geen manier om een storing te laten zien, er waren twee locaties en geen Kubernetes,
load balancers, API-gateways of dienstmetingen. De opdracht (master prompt "Demo Environment 2.0") vraagt een
levende, bestuurbare simulatie binnen de bestaande applicatie, strikt gescheiden van productie, ook server-side.

## Besluit
1. **De motor zit in de database.** Eén verzameling SQL-functies is de enige bron van waarheid:
   - `app.demo_values(org, tijdstippen[])` berekent per apparaat en meetwaarde de waarde op een tijdstip, in één
     set-gebaseerde query;
   - historie, nieuwe stappen en terugzetten gebruiken die functie, dus ze sluiten op elkaar aan.

   Geen apart proces en geen timer in de browser. Een stap in de browser zou per tabblad dubbel lopen en buiten de
   scheiding vallen.
2. **Deterministisch model.** De waarde is de som van een paar onderdelen:
   - een vaste basis per soort apparaat (`app.demo_class`);
   - een dagritme (werkdag in Europe/Amsterdam, nacht met back-upbult, weekend);
   - ruis uit `hashint8extended` op apparaat, meetwaarde en tijdvak;
   - af en toe een piek;
   - het effect van scenario's.

   Hetzelfde moment geeft dezelfde basiswaarde (getoetst met `EXCEPT`). Willekeur zonder zaadje zou de tests
   onbetrouwbaar maken.
3. **Scenario's als rijen.** `demo_scenarios` legt per scenario vast: soort (10), doel, intensiteit (1-3), duur
   (1-240 min), start (binnen 24 uur), herstel (geleidelijk of direct) en status.
   - De statusovergangen zijn gepland → actief → herstellend → afgelopen, of gestopt.
   - Het effect (`app.demo_effects`) raakt het doel en wat ervan afhangt (twee stappen volgens `dependencies`).
     Een verkeerspiek raakt ook stroomopwaarts.
   - Het effect loopt op in 1 tot 5 minuten. Geleidelijk herstel bouwt af in max(5 min, 15 s per minuut duur).
   - "Apparaat offline" zet `components.status`. Daar volgen de status en de offline-alert in de demo al uit
     (ADR 0017), dus alerts en incidenten ontstaan via de bestaande `evaluate_alerts`, met dezelfde regels als in
     productie.
4. **Wie de stap zet.**
   - `public.demo_tick` loopt bij elke paginalading en bij elke live-poll in de demo (`/api/live`, elke 15 s).
   - pg_cron `nexora_demo_simulation` (elke minuut) houdt een demo gaande waar de laatste 15 minuten iemand keek.
   - Een rijslot (`for update skip locked`) voorkomt dubbele stappen.
   - Tempo: langzaam 180 s, normaal 60 s, snel 20 s per stap.
   - Na een gat haalt een stap maximaal 30 tijdstippen in, gelijk verdeeld, met het laatste precies op "nu".
5. **Opslag is begrensd.** Ruim 300.000 meetpunten per demo na opbouw; een stap schrijft er ~1.500.
   - Na 2 uur zonder handeling pauzeert de simulatie zelf.
   - pg_cron `nexora_purge_demo_samples` (elk uur) dunt live punten uit: na een uur één per 10 minuten, na een dag
     één per 12 uur, zoals de historie. Punten ouder dan 31 dagen gaan weg.
6. **Snel openen.** Een nieuwe demo of "Alles terugzetten" moet binnen de statement-limiet van 8 s.
   - Synchroon worden alleen de laatste 3 uur geschreven (~28.000 punten, 2,3 s inclusief de dataset).
   - De rest (24 uur per 10 min, 30 dagen per 12 uur) vult `app.demo_backfill` binnen een minuut aan via pg_cron
     (lokaal 17,7 s). De pagina toont "Historie: wordt aangevuld".
7. **Scheiding, in de database afgedwongen.**
   - Elke publieke functie (`demo_tick`, `demo_control`, `demo_start_scenario`, `demo_stop_scenario`,
     `demo_reset`) roept eerst `app.assert_demo_org` aan en weigert een productie-organisatie.
   - De tabellen zijn alleen leesbaar voor leden en hebben geen schrijfrechten voor `authenticated`.
   - De motor schrijft alleen bron `demo`.
   - De server-acties (`src/app/(app)/simulation/actions.ts`) weigeren productie ook. Dat is een tweede slot,
     niet het enige.
   - Rollen: beheerders en engineers bedienen, viewers kijken.
   - Metingen, topologie of alles terugzetten mag alleen een beheerder.
   - 240 bedieningen per uur per gebruiker.
8. **Dataset "NEXORA Demo Corporation".**
   - Utrecht (nu "Kantoor Utrecht") en Tilburg blijven, omdat bestaande tests en verhalen ervan uitgaan.
   - Erbij komen Hoofdkantoor Amsterdam, Datacenter Rotterdam, Ontwikkelcentrum Eindhoven en Cloudregio
     Frankfurt: 162 apparaten, 256 in totaal.
   - Nieuwe soorten: `kubernetes`, `load_balancer` en `api_gateway`.
   - Nieuwe meetwaarden: verzoeken per seconde, foutpercentage, responstijd, IOPS, querylatentie, cachetreffers,
     herstarts en pods.
9. **Eén pagina `/simulation`**, voor zowel bediening als informatie. In productie staat er alleen uitleg.
   - De DEMO-markering in de bovenbalk linkt ernaar, en de pagina is te vinden via zoeken.
   - Er komt geen nieuw navigatie-item: navigatie wijzigt alleen op verzoek (DESIGN §14).

## Gevolgen
- De bestaande schermen (dashboard, monitoring, topologie, alerts, geschiedenis) laten de simulatie zien zonder
  eigen demologica. Ze lezen dezelfde tabellen als in productie.
- `live_state` neemt `demo_simulations` mee in de stempel, zodat open schermen na een stap verversen.
- Tests met vaste aantallen uit de demo zijn bijgewerkt met waarden uit de database: 256 apparaten,
  266 afhankelijkheden, 81 risicobevindingen, 523 softwareregels, 302 verbindingen, 30 gebeurtenissen.
- Een test die de volledige historie nodig heeft, roept eerst `app.demo_backfill` aan.
- Productie verandert niet:
  - de motor raakt alleen organisaties met `kind = 'demo'`;
  - `purge_metric_samples` voor productie blijft gelijk;
  - de rest van de app gebruikt de nieuwe soorten en meetwaarden alleen als ze gemeld worden.
- Terugdraaien: zie het commentaar onderaan `20261225010000_demo_simulation.sql`.

## Overwogen
- **Simulatie in de browser of in een Node-proces.** Afgewezen:
  - de stap zou buiten de database-scheiding lopen;
  - meerdere tabbladen zouden elk een eigen stap zetten;
  - op Vercel draait geen blijvend proces.
- **Historie per rij in PL/pgSQL.** Afgewezen na meting: met `set search_path` wordt een functie niet ingelijnd,
  en 300.000 aanroepen duurden meer dan 60 s.
- **Alles synchroon opbouwen.** Afgewezen: 12,4 s, boven de limiet van 8 s.
