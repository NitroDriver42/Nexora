# ADR 0022: Laadindicator

Status: voorgesteld (2026-12-12). Wacht op akkoord voor de merge. Bouwt voort op ADR 0021 (de tekst is vertaald).

## Context
De gebruiker vroeg om een eigen laadindicator die past bij het thema en de huisstijl van NEXORA, en die in beeld komt
"elke keer als NEXORA laadt of gegevens ophaalt". Tot nu toe was er alleen:
- een standaard draaiende ring in knoppen met een server-actie (`.is-pending`);
- losse teksten zoals "Zoeken…" en "Even denken…".

Bij het wisselen van pagina bleef de oude pagina zonder enig teken staan tot de nieuwe er was.

## Besluit

### Ontwerp
`src/components/Loader.tsx` en de sectie Laadindicator in `src/app/globals.css`. Het beeld is het netwerk uit het logo: een middelpunt met drie knooppunten. Om de beurt gaat er een puls naar een knooppunt, dat dan oplicht. Zo meet NEXORA zijn apparaten. Daaromheen staat een meetschaal (Meetstaat, ADR 0018) met een meelopende wijzer. Eén ritme van 1,8 s voor alles.

| Thema | Uitwerking |
|---|---|
| Licht en Donker | Kleuren uit de tokens (`--ac`, `--acs`, `--ln2`). Een vlak paneel met een monospace-onderschrift in kapitalen |
| Windows Vista Aero | Een glazen venster op de aurora, glanzende knooppunten (`url(#nxa-glass)` / `url(#nxa-blue)`), een cyaan gloed op de wijzer en het onderschrift in Segoe UI |
| Minder beweging | Niets draait of verschuift. De knooppunten lichten rustig op (alleen kleur en dekking) en de sluier staat er direct |
| Hoog contrast | Systeemkleuren (`CanvasText`, `Canvas`) |

Er zijn drie vormen:
1. **Groot, over de werkruimte** (`RouteLoader`), zolang een andere pagina laadt.
   - Een halfdoorzichtige sluier met in het midden de indicator en "Gegevens ophalen…".
   - Bovenbalk en navigatie blijven bruikbaar.
   - De sluier verschijnt pas na 150 ms, zodat een snelle wissel niet flitst.
   - Schermlezers horen het via een `role="status"`.
2. **Klein** (`.nx-spin`, `Spinner`): hetzelfde netwerkje als masker, met een meelopende lichtbundel in de tekstkleur. Het staat in elke bezige knop (`.is-pending`, die de oude ring vervangt) en in statusregels: zoeken, de assistent, taal opslaan, omgeving wisselen en het monitoringpaneel.
3. **Het logo in de bovenbalk** pulseert zolang er iets wordt opgehaald, ook op de achtergrond (live bijwerken elke 30 s, het verversen van grafieken). Elke puls duurt minstens 700 ms, zodat een snelle meting geen flits is.

### Wanneer
`src/lib/activity.ts` houdt twee dingen bij:

**Navigatie.** Die begint bij:
- een klik op een interne link (niet bij een nieuw tabblad, een download, de API of een anker op dezelfde pagina);
- een GET-formulier (filters);
- terug of vooruit;
- een zoekresultaat.

Ze eindigt zodra het adres verandert, of na 12 s als dat nooit gebeurt.

**Activiteit.** Die wordt gemeld door:
- formulieren en knoppen met een server-actie (`SubmitButton`, `ActionForm`, `RowAction`);
- `fetch` naar `/api/search`, `/api/assistant` en `/api/live`;
- verversen via `router.refresh` (live, grafieken);
- wisselen van thema, taal en omgeving.

Een andere periode of een ander apparaat in het monitoringpaneel toont de indicator in het paneel zelf, en de oude grafieken worden gedimd. Een sluier over de hele pagina zou daar te veel zijn.

### Bewust geen `loading.tsx`
Met `loading.tsx` streamt Next.js de pagina. Een `notFound()` of `redirect()` in de pagina komt dan pas na de eerste bytes. Daardoor zou:
- een onbekend of ander-organisatie-apparaat status 200 krijgen in plaats van 404;
- een doorverwijzing via de client lopen.

Bestaande werking gaat voor bruikbaarheid. Daarom ziet de gebruiker bij het allereerste laden van een tabblad de laadbalk van de browser, en vanaf dan bij elke wissel de laadindicator van NEXORA.

## Gevolgen
- Een nieuwe client-component die gegevens ophaalt, meldt dat met `activity.track(fetch(…))` of `useActivity(pending)`. Anders pulseert het logo niet.
- Een nieuwe knop met een server-actie gebruikt `SubmitButton`, `ActionButton` of `RowAction`, of zet zelf `is-pending` en `aria-busy`.
- Een programmatische `router.push` naar een andere pagina roept eerst `activity.startNavigation()` aan; `leavesPage` zegt of dat nodig is.

## Getest
- `tests/activity.test.ts` (9 tests):
  - de minimale pulsduur;
  - werk dat elkaar overlapt;
  - een dubbele afmelding;
  - een belofte die slaagt of mislukt;
  - een navigatie en de maximale duur;
  - welke kliks een navigatie starten.
- `e2e/loader.spec.ts`:
  - bij een vertraagde navigatie verschijnt de indicator, zonder axe-schendingen, en verdwijnt hij weer;
  - een anker start niets;
  - een knop met een server-actie is bezig en het logo pulseert.
- Volledige e2e-suite op een productiebuild in de verify-kopie.
- Schermafdrukken tijdens het laden (navigatie, knop, zoeken, paneel, logo) in Licht, Donker en Vista, op 1440 px en 390 px en met minder beweging. Daarnaast uitvergrote frames van de animatie.
- Uitslag: alle 18 e2e-tests slagen op een productiebuild in de verify-kopie. Een eerdere run viel op axe-contrast, omdat axe draaide terwijl de sluier nog infadede; de test wacht nu tot de sluier volledig zichtbaar is. Daarna slaagde de laadtest 4 keer achter elkaar en de volledige suite opnieuw. `statement_timeout` voor `authenticated` stond alleen in de tijdelijke testdatabase op 20 s (R39). TypeScript, lint en 267 unittests slagen.
