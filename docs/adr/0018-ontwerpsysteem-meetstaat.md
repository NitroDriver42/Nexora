# ADR 0018: Ontwerpsysteem "Meetstaat" (Layout Update)

Status: uitgevoerd (2026-12-11) op branch `layout-update`. Vervangt de gekozen stijl uit `docs/DESIGN.md` §12. ADR 0003 (één stijl, drie modi) blijft gelden.

## Context
De gebruiker vroeg om een volledige visuele update met een eigen identiteit. Het moest geen generiek SaaS- of AI-sjabloon worden, en het mocht ook niet ogen als helpdesk, ticketing of hardwarebeheer. NEXORA gaat over monitoring, automatisering, gebeurtenissen, geschiedenis en trends. De vorige stijl (§12) was rustig, maar bestond vooral uit witte kaarten met dezelfde vorm. Het overzicht begon met vier tellerkaarten, Risico's en Automatisering waren lange lijsten zonder hiërarchie, en de grafieken gebruikten een kleurenpaar dat voor kleurenblinden niet goed te onderscheiden was.

## Voorwaarden van de gebruiker
| Voorwaarde | Uitwerking |
|---|---|
| De linkernavigatie verandert niet | `src/components/Nav.tsx` is niet aangeraakt. In de CSS zijn alleen de hoeken van de navigatie naar eigen variabelen verplaatst (`--r-nav`, `--r-nav-sm`), met dezelfde waarden als voorheen |
| Alleen visueel en UX | Geen wijziging in database, API, acties, rechten, automatisering of monitoring. Elke query, elk formulier en elke server action is gelijk gebleven |
| Geen verzonnen gegevens | Elk getal op een pagina komt uit een bestaande query. Waar een telling over een beperkte reeks gaat, staat dat erbij ("Tellingen over de laatste 22 voorstellen") |
| Lettertype | IBM Plex (keuze van de gebruiker, 2026-12-11) |

## Besluit

### Karakter
Een meetstaat: een rustig vlak waarop metingen, gebeurtenissen en besluiten als tabellen en tijdlijnen staan, met de toestand bovenaan als één donkere "consoleband". Kleur alleen waar ze iets betekent: ernst, status en de twee grafiekreeksen. Geen schaduwen, verlopen, blur, emoji of grote iconen.

### Typografie
- **IBM Plex Sans** (400, 500 en 600) voor tekst en **IBM Plex Mono** (400 en 500) voor getallen, IP-adressen, tijden en labels.
- Zelf gehost via `@fontsource/ibm-plex-sans` 5.3.1 en `@fontsource/ibm-plex-mono` 5.3.2. De versies staan vast. Alleen de Latin-subsets, ongeveer 100 KB samen. Er gaat geen verzoek naar een externe server, dus de CSP (`font-src 'self' data:`) blijft gelijk. Licentie: SIL Open Font License 1.1.
- Geïmporteerd in `src/app/layout.tsx`, vóór `globals.css`.

### Tokens (`src/app/globals.css`)
- Vlakken: Licht `--bg #f4f5f7`, `--sf #fff`, `--sf2 #f0f2f4`. Donker `--bg #0d0f12`, `--sf #14171b`, `--sf2 #1a1e23`.
- Console: `--console` met eigen statuskleuren (`--console-ok`, `-wa`, `-da`, `-unk`, `-inf`), in beide modi donker.
- Hoeken 2, 3 en 4 px. De navigatie houdt 6 en 4 px.
- Grafiekreeksen: Licht `--chart-1 #2563d4` en `--chart-2 #c2530f`, Donker `#5b92f5` en `#d9772f`. Ze zijn gecontroleerd met de paletvalidator (kleurenblindheid, contrast en helderheid). Het oude paar `#1f5fbf`/`#8a5cc2` haalde de controle op kleurenblindheid niet.

### Bouwstenen
| Klasse of component | Gebruik |
|---|---|
| `PageHeader` (`src/components/PageHeader.tsx`) | Vaste paginakop: titel, uitleg, meta en acties. Met `sub` wordt het een kop binnen tabbladen (`.page-sub`) |
| `.console`, `.console-readouts`, `.console-health` | Toestand van het overzicht: één zin, zes uitlezingen en een statusbalk van alle apparaten in gebruik |
| `.section-head` | Sectiekop met een haarlijn |
| `.data-table`, `tr[data-sev]` | Tabellen met kleine hoofdletterkoppen. Een gekleurde rand links geeft de ernst aan (kritiek, waarschuwing, onbekend, informatie, normaal) |
| `.feed` met `.node` | Tijdlijn: tijd in mono, statusknoop op een doorlopende lijn |
| `.facts`, `.facts.is-count` | Strook met feiten of tellingen onder een kop |
| `.kv` | Gegevenslijst: label links, waarde rechts |
| `.disclosure` | Bewerken achter een knop, zodat lezen voorop staat |
| `.filter-bar` | Filterformulier op een iets donkerder vlak |
| `.settings`, `.settings-row` | Instellingen als rijen: uitleg links, formulier rechts |
| `.chat-log`, `.chat-turn` | Gesprek met de assistent als verslag: vraag en antwoord, geen ronde bubbels |

### Pagina's
- **Overzicht**: consoleband met de toestand, dan "Wat aandacht vraagt" als tabel en locaties. Ernaast een tijdlijn met gebeurtenissen en het automatiseringsoverzicht (wachtend, uitgevoerd, regels actief). Daaronder metingen en apparaten per type. De vier tellerkaarten vervallen.
- **Infrastructuur**: inventaris en meting als twee gescheiden reeksen, de hoogste belasting met meters, en tijdlijnen voor gebeurtenissen en inventarisaties.
- **Apparaat**: kop met naam in mono, status, "laatst gezien" en een feitenstrook. Gegevens staan eerst als leeslijst. Bewerken zit achter "Gegevens bewerken", met hetzelfde formulier en dezelfde knop "Gegevens opslaan".
- **Alerts**: dezelfde kop als het apparaat, met een feitenstrook. Geschiedenis als tijdlijn naast het opvolgen.
- **Risico's**: twee tabellen (gevonden door regels, handmatig) met een ernstrand, een link naar het apparaat en een telling per prioriteit.
- **Automatisering**: acties in de paginakop, tellingen als strook, wachtende voorstellen als tabel met besluitknoppen, regels ernaast, en afgehandelde voorstellen als tijdlijn.
- **Netwerk, software, geschiedenis, auditlog, instellingen, assistent**: dezelfde koppen, filterbalken en tabellen.

## Gevolgen
- Eén nieuwe afhankelijkheid (twee lettertypepakketten, alleen CSS en woff2). Geen JavaScript in de bundel.
- Twee e2e-controles volgen de nieuwe opbouw. Het overzicht toont "niet gemeten" nu bij de uitlezing Gemeten en niet meer bij Online (`e2e/live.spec.ts`). Op de apparaatpagina opent de test eerst "Gegevens bewerken". De link in het paneel Afhankelijkheden heet nu "Bekijk op de kaart", zodat er maar één link "In topologie" is.
- Op 390 px loopt geen enkele pagina breder dan het scherm. Brede tabellen scrollen binnen hun paneel.
- `docs/DESIGN.md` §12 is vervangen door §13.

## Getest
- tsc, lint en 242 unittests: geslaagd.
- e2e (15 tests, met axe in vijf specs): 15 geslaagd op de dev-server en 15 geslaagd op een productiebuild (`next build` en `next start`) in de verify-stack.
- axe (WCAG 2.1 AA) op alle routes in Licht en Donker: geen schendingen.
- Schermafbeeldingen van alle routes bekeken in Licht, Donker en op 390 px. Op 390 px loopt geen pagina breder dan het scherm.
- De hydration-melding die soms in de console stond, komt van Playwright: dat zet `caret-color` op invoervelden voordat React klaar is. Het is geen fout in de app.
