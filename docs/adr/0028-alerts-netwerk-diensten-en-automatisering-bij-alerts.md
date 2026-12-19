# ADR 0028: Alerts voor netwerk en diensten, en automatisering die op alerts reageert

Status: aanvaard (2026-12-19). Migratie `20261226000000_alert_types_and_automations.sql`.

## Context
De demo-simulatie (ADR 0027) produceert latentie, pakketverlies, foutpercentages en responstijden, maar de alertregels
kenden alleen CPU, geheugen en opslag als drempel. Een netwerkcongestie of een verminderde dienst gaf dus geen alert.

De automatisering kende vijf vaste regels die op apparaatgegevens reageren: eigenaar, verouderd, certificaat, SPOF
en ontdekt. Op een alert reageerde niets. De opdracht vroeg om acht voorbeeldautomatiseringen. Die hebben pas
betekenis als er een gebeurtenis is om op te reageren.

## Besluit
1. **Vier drempelregels erbij**:

   | Regel | Meetwaarde | Drempel |
   |---|---|---|
   | `latency_high` | `latency_ms` | 1-60.000 ms, hele getallen |
   | `packet_loss_high` | `packet_loss_percent` | 0,1-100 % |
   | `error_rate_high` | `error_rate_percent` | 0,1-100 % |
   | `response_time_high` | `response_time_ms` | 1-60.000 ms, hele getallen |

   - Ze gebruiken dezelfde tak van `app.alert_signals` als CPU, geheugen en opslag. Alle metingen in het venster
     liggen op of boven de drempel: de alert gaat open. Ligt de laatste meting eronder: de alert gaat dicht.
   - Zonder metingen van die soort doet de regel niets.
   - De tekst noemt de eenheid (ms of %).
2. **Standaard aan of uit per omgeving**:
   - **Productie**: elke organisatie krijgt de vier regels, maar uitgeschakeld (100 ms, 2 %, 5 %, 500 ms). Er
     verandert dus niets tot een beheerder ze aanzet.
   - **Demo**: aangeschakeld, met drempels die bij de simulatie passen (75 ms, 1,5 %, 4 %, 450 ms, steeds
     5 minuten). Bij het normale dagritme blijven ze stil. Bij een scenario vanaf "middel" gaan ze af (latentie
     vanaf "hoog"), en een enkele piek kan er ook één openen.
3. **Automatisering bij alerts**: acht regels met trigger `alert_<regeltype>` voor offline, CPU, geheugen, opslag,
   latentie, pakketverlies, foutpercentage en responstijd.
   - **Wanneer**: als een alert van dat type opengaat, opnieuw opengaat of niet langer onderdrukt is. Een
     onderdrukte alert (onderhoud, of het bovenliggende apparaat is offline) start niets.
   - **Hoe**: een trigger op `public.alerts` roept de bestaande `app.enqueue_automation_tasks` aan. Goedkeuren,
     afwijzen, "Alles goedkeuren", de audit en "Regels nu uitvoeren" werken zoals voorheen. Een volledige run
     neemt nu ook de open alerts mee.
   - **Wat een actie doet**: alleen een intern opvolgpunt (een risico met bron `rule`), nooit een externe actie of
     een wijziging aan het apparaat.
   - **Goedkeuring**: uitval, latentie en pakketverlies worden automatisch vastgelegd. CPU, geheugen, opslag en
     diensten wachten op goedkeuring.
   - **Aan of uit**: in productie staan de acht uit, in de demo aan.
4. **Eén voorstel per regel en apparaat**, zoals bij de bestaande regels (`unique (org_id, rule_id, component_id)`).
   Een alert die later opnieuw opengaat, maakt geen tweede voorstel; het open opvolgpunt blijft het aanspreekpunt.
5. **UI**:
   - de alertregels kennen de nieuwe types, met per type een eigen standaarddrempel, stap en eenheid
     (`RULE_TYPES` in `src/lib/alerts.ts`);
   - de automatiseringspagina toont per regel waar hij op reageert (`AUTOMATION_TRIGGERS`).

## Gevolgen
- **Demo**: een scenario leidt nu zichtbaar tot een alert, een voorstel en (na goedkeuring) een opvolgpunt. De
  offline apparaten van de dataset krijgen direct een uitvalvoorstel.
- **Productie**: niets verandert tot een beheerder een regel aanzet. De vier regels en acht automatiseringen staan
  klaar in Alerts › Regels en Automatisering.
- **Tests**:
  - `supabase/tests/alert_automation_smoke.sql` (ook in CI);
  - aantallen in `automation_smoke` (26 regels), `phase6b` en `phase8a` (12 alertregels);
  - unittests in `tests/alerts.test.ts`.
- **Terugdraaien**: zie het commentaar onderaan de migratie.

## Overwogen
- **Eén generieke trigger "alert opent" met het regeltype als parameter.** Afgewezen: de unieke sleutel
  `(org_id, trigger_key, action_key)` laat dan maar één regel per actie toe, en de pagina kan niet tonen waarop een
  regel reageert.
- **Nieuwe regels in productie meteen aan.** Afgewezen: dat zou zonder vraag nieuwe alerts en voorstellen geven bij
  bestaande klanten.
- **Bij elke heropening een nieuw voorstel.** Afgewezen voor nu: dat vraagt een andere unieke sleutel op
  `automation_tasks`, en bij een wisselende meting zou het lijstje snel volstromen.
