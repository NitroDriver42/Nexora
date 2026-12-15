# ADR 0026: Automatisering bij afhankelijkheden per statement, drempelalerts via de index

Status: aanvaard (2026-12-15). Migraties `20261224000000_automation_dependencies_statement.sql` en
`20261224010000_alert_signals_org_filter.sql`.

## Context
De rijtrigger `automation_dependencies` (migratie `20261118010000_automation.sql`) draaide bij elke nieuwe of
verwijderde afhankelijkheid `app.run_automations_internal` voor de hele organisatie. Die loopt alle apparaten langs
en telt per apparaat de volledige impact met `impact_of`. `impact_of` somt alle eenvoudige paden op.

Gemeten bij de proef van Topologie 2.0 (`docs/audit/2026-12-15-topologie-2.md` §6), met 1200 apparaten:
- in een nog lege graaf kostte één afhankelijkheid ~230 ms; 49 rijen in één insert duurden 11,2 s en liepen
  tegen de statement-limiet van 8 s;
- in een verbonden graaf (1200 afhankelijkheden) kostte één volledige run 42 s. Dan faalt ook het tekenen van één
  lijn in de kaart.

## Besluit
1. **Alleen wat kan veranderen.** Een afhankelijkheid raakt alleen de SPOF-regel ("impact ≥ drempel"). Eigenaar,
   verouderd, certificaat en ontdekt hangen aan het apparaat en hebben hun eigen trigger op `components`.
   - Een nieuwe lijn A → B (A hangt af van B) vergroot alleen de impact van B en van alles waar B van afhangt.
     Alleen die apparaten worden nagekeken.
   - Een verwijderde lijn verkleint de impact. Daar volgt geen nieuw voorstel uit, en bestaande voorstellen bleven
     ook voorheen staan. Er is daarom geen trigger meer bij verwijderen.
2. **Eén keer per statement.** De trigger is `for each statement` met een transitietabel (`new_rows`), en werkt per
   organisatie in het statement.
3. **Stoppen bij de drempel.** `app.impact_reaches(apparaat, drempel)` telt bereikbare apparaten met `UNION` in
   plaats van paden, en stopt zodra de drempel gehaald is. De verzameling is dezelfde als die van `impact_of`.
   Apparaten waarvoor al een voorstel bestaat, worden overgeslagen; `enqueue` zou ze toch negeren.
4. **Volledige run sneller, met dezelfde uitkomst.** `run_automations_internal` (knop "Automatiseringen uitvoeren",
   wijzigen van organisatie-instellingen) gebruikt ook `impact_reaches`.
5. **Ongewijzigd.** `impact_of` zelf (gebruikt door de impactanalyse), de regels, de voorstellen, de automatische
   acties, de grens `pg_trigger_depth() > 1` en de rechten. De nieuwe functies staan in schema `app` en zijn niet
   uitvoerbaar voor `anon` of `authenticated`.
6. **Drempelalerts via de index.** `app.alert_signals` zocht per regel en apparaat metingen op `component_id`
   zonder `org_id`. De enige passende index op `metric_samples` begint met `org_id` (de index op
   `component_id` is in fase 3b verwijderd), dus elke opzoeking werd een scan: 15 ms in plaats van 0,4 ms. Lokaal
   duurde `evaluate_alerts` (pg_cron, elke minuut) daardoor gemiddeld 164 s. Met `ms.org_id = t.org_id` erbij
   kost `alert_signals` 0,7 s, met dezelfde 73.032 signalen. Een meting hoort altijd bij de organisatie van haar
   apparaat, dus de uitkomst verandert niet. Verder is de functie gelijk aan de versie uit fase 8a.

## Gevolgen
- 1800 afhankelijkheden in een dichte graaf van 600 apparaten gaan in één statement in 0,6 s. Voorheen duurde dat
  per rij al langer dan de limiet.
- `supabase/tests/automation_spof_smoke.sql` (ook in CI) toetst:
  - de drempel, stroomopwaarts nakijken, buiten gebruik, en verwijderen;
  - de grote graaf binnen 8 s, zonder gemiste voorstellen;
  - dezelfde antwoorden als `impact_of` voor elke drempel van 0 tot 7;
  - de rechten.
- Gedragsverschil: een nieuwe afhankelijkheid start niet meer de andere regels voor de hele organisatie. Wie
  bijvoorbeeld een certificaat over de grens ziet schuiven, vindt het voorstel na "Automatiseringen uitvoeren" of na
  een wijziging aan het apparaat, zoals bij elk ander apparaat.
- Terugdraaien: zie het commentaar onderaan de migratie.
