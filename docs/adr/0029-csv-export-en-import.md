# ADR 0029: CSV-export en -import

Status: aanvaard (2026-12-19). Migratie `20261227000000_import_components.sql`.

## Context
Fase 8c uit PROGRESS ("export en import (CSV)") had geen nadere uitwerking. De audit van 2026-12-08 noemde alleen
dat export nog niet bestond. Gebruikers willen lijsten naar een spreadsheet halen (rapportage, overdracht) en een
bestaande apparatenlijst in één keer inlezen in plaats van elk apparaat met de hand toe te voegen.

## Besluit
1. **Export** via `GET /api/export/{inventaris|alerts|risicos|auditlog}`, met een knop op elke pagina.
   - Met de sessie van de gebruiker en voor de actieve organisatie; RLS blijft de grens. Een demo-export bevat
     alleen demogegevens en heet `nexora-demo-…csv`.
   - Inventaris en alerts gebruiken dezelfde zoekvraag als de lijst (`src/lib/list-queries.ts`): de export bevat
     precies wat de lijst met dezelfde filters toont, zonder paginering, tot 20.000 rijen.
   - Risico's: de bevindingen door regels en de handmatige risico's in één bestand, met een kolom Bron.
   - Auditlog: alleen voor beheerders en engineers (zoals de pagina), alle wijzigingen aan apparaten.
2. **Bestandsformaat**: UTF-8 met BOM, CRLF. Het scheidingsteken volgt de taal: `;` in het Nederlands (Excel met
   Nederlandse instellingen), `,` in het Engels. Tijden als `2026-12-19 14:03` in Nederlandse tijd. Keuzes
   (type, belang, status) als leesbare naam in de taal van de gebruiker.
3. **CSV-injectie**: een tekstcel die met `=`, `+`, `-`, `@`, tab of CR begint, krijgt een `'` ervoor, zodat
   een spreadsheet hem niet als formule uitvoert (OWASP). Bij import verdwijnt die `'` weer.
4. **Import van apparaten** op `/infrastructure/environment/import`, alleen voor beheerders en engineers.
   - **Eerst een voorbeeld**: nieuw, bijwerken, ongewijzigd en fouten per rij. Opslaan kan pas na een klik, en
     niet zolang er fouten in het bestand staan.
   - **Herkennen** aan de naam, zonder op hoofdletters te letten. Twee bestaande apparaten die alleen in
     hoofdletters verschillen, of een naam die twee keer in het bestand staat: een fout.
   - **Lege cellen veranderen niets** en er wordt **nooit iets verwijderd**. Bij bijwerken gaan alleen de
     kolommen die echt anders zijn naar de database.
   - Kolommen worden herkend aan de Nederlandse of Engelse kop, de databasenaam of een gangbare variant
     (`ip`, `mac`, `os`). Onbekende kolommen worden genoemd en genegeerd. Een export van de inventaris kan dus
     ongewijzigd terug als import.
   - Een locatie die al bestaat, wordt gekoppeld; anders komt de tekst in het vrije locatieveld.
   - Grenzen: 512 kB en 1.000 rijen per bestand.
5. **Opslaan in één transactie**: `public.import_components(p_org, p_rows)`, `security invoker`, dus RLS op
   `components` geldt. De functie controleert de rol vooraf voor een duidelijke melding, werkt alleen bij binnen
   de organisatie (`id` en `org_id`) en raakt alleen de kolommen in `patch`. Eén fout: niets opgeslagen.
   De server rekent het plan bij opslaan opnieuw uit op de gegevens van dat moment; het voorbeeld in de browser
   wordt niet vertrouwd. De audittrigger legt elke wijziging vast.
6. **Status, verouderd en hardware** staan wel in de export, maar de import negeert ze: status komt uit metingen
   (ADR 0017), hardware uit de agent of de registratie.

## Gevolgen
- Een geïmporteerd apparaat in de demo is een demo-apparaat (de database leidt `is_demo` af van de organisatie).
- Geen import voor alerts, risico's of de auditlog: die ontstaan uit metingen, regels of wijzigingen.
- Tests: `tests/csv.test.ts` (opmaak, injectie, terugleesbaarheid, planning), `supabase/tests/import_smoke.sql`
  (rechten, alles-of-niets, alleen genoemde kolommen, andere organisatie, demo), `e2e/export-import.spec.ts`,
  en de exports in `e2e/leak.spec.ts`.

## Terugdraaien
`drop function public.import_components(uuid, jsonb);` en de exportroute en importpagina verwijderen.
