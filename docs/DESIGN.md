# Ontwerpbrief NEXORA

Status: vastgesteld (Fase 4, 2026-12-09). Keuze D2: een mix van A, B en C (§12, ADR 0002).

## 1. Doelgebruikers en taken

| Gebruiker | Kernvraag | Taken | Frequentie |
|---|---|---|---|
| IT-beheerder (MKB, 1-3 personen) | "Is er iets stuk, en wat merkt de organisatie ervan?" | storing vinden, oorzaak volgen via topologie, apparaat opzoeken op naam/IP/eigenaar | dagelijks, vaak kort |
| Netwerkbeheerder | "Welk segment of welke uplink is het probleem?" | netwerken/VLAN's, poorten, verkeer per locatie | bij storingen |
| IT-manager / eigenaar | "Lopen we risico?" | verouderde systemen, garantie, open risico's, rapport | wekelijks |
| Lezer (auditor, MSP-klant) | "Wat is er gebeurd?" | auditlog, gebeurtenissen | incidenteel |

Kerntaak: in minder dan 10 seconden zien of er iets mis is en waar. Daarna in maximaal 2 klikken bij het apparaat met de oorzaak.

## 2. Analyse van de huidige UI

| Bevinding | Bewijs | Gevolg |
|---|---|---|
| Decoratieve stijl met verlopen, bellen en blur op inhoud | `src/app/globals.css:134-155`, `:147` (kaarten), `:150-151` (knoppen) | weinig contrast, onrustig, trage rendering bij blur |
| Dode CSS voor een oud thema | `src/app/globals.css:164` t/m einde (492 regels) | onderhoudslast, ADR 0003 |
| Kaarten als standaardcontainer | 72× `className="card` in `src/` | lijsten met apparaten worden tegels in plaats van scanbare tabellen |
| Gemengd Engels en Nederlands | `src/components/Nav.tsx:9-11` ("IT Infrastructure", "Topology", "Operations", "AI Assistant"), `src/app/(app)/hardware/page.tsx:73`, `src/app/(app)/infrastructure/layout.tsx:10` | inconsistent, in strijd met de taalregel |
| Twee stijlen en drie modi in één schakelaar, "Auto" in plaats van "Systeem" | `src/components/ThemeToggle.tsx:7`, `:71` | §12 vraagt Systeem/Licht/Donker met Systeem als standaard |
| Thema alleen in `localStorage`, niet per gebruiker | `src/components/ThemeToggle.tsx:20`, `:28`, `:63-64` | voorkeur gaat verloren op een ander apparaat |
| Thema wordt vóór de eerste render gezet (goed) | `src/app/layout.tsx:12-14` | geen flits; dit mechanisme houden we |
| Geen icoonset: losse inline-SVG's | 3× `<svg` in `src/**/*.tsx` | iconen ontbreken waar ze status moeten dragen |

## 3. Tonaliteit en microcopy

- Zakelijk, kort en feitelijk, in het Nederlands. Werkwoorden op knoppen ("Apparaat toevoegen", "Bekijk storing").
- Een status is een toestand met een oorzaak ("Offline sinds 11:24 (3 u 10 min)"), geen oordeel.
- Geen marketingtaal in de applicatie. Geen Engelse labels; vaktermen als VLAN, CPU en IP blijven.
- Lege toestand: zeg wat er ontbreekt en wat de volgende stap is (zie `src/components/EmptyProduction.tsx`).
- Demo is altijd zichtbaar als demo met fictieve gegevens (Fase 3).

## 4. Informatiehiërarchie

1. **Wat is stuk**: open meldingen op ernst, nieuwste en ernstigste eerst.
2. **Waar**: locatie, netwerk, afhankelijke apparaten.
3. **Trend**: grafiek met maximaal 2-3 reeksen per grafiek, geen grafiek met 20+ lijnen.
4. **Inventaris**: tabellen met filter, sortering en paginering.
5. **Beheer en instellingen**: secundair, achter de navigatie.

## 5. Dichtheid

Beheerders scannen lijsten van tientallen tot honderden rijen. De standaard is daarom compact (rijhoogte 32-40 px, tekst 13-14 px), met tabellen boven kaarten (§11.2). Richting B toont wat een ruimere dichtheid kost. Vanaf 390 px breed valt een tabel terug op naam, status en één kerngegeven per rij.

## 6. Principes (inspiratie, niet kopiëren)

| Bron | Wat we overnemen als principe |
|---|---|
| Datadog | één tijdsvenster voor de hele pagina; grafieken delen de tijdas |
| Grafana | panelen op een raster; legenda bij de lijn, niet los |
| PRTG | statustelling bovenaan (online/waarschuwing/offline/onbekend) als ingang naar een gefilterde lijst |
| Zabbix | ernst als vaste schaal met vaste kleur, icoon en woord |
| Meraki | per locatie eerst "is alles in orde", details pas op verzoek |
| Intune | apparaat als detailpagina met tabbladen (overzicht, software, geschiedenis) |
| UniFi | topologie toont oorzaak en gevolg: welke apparaten achter een uitgevallen switch zitten |

## 7. Statussysteem (vast, in alle richtingen gelijk)

| Status | Kleur | Icoon | Woord |
|---|---|---|---|
| Normaal / online | groen | vinkje | Online |
| Waarschuwing | oranje | driehoek | Waarschuwing / oorzaak ("CPU 91%") |
| Kritiek / offline | rood | cirkel met kruis | Kritiek / Offline |
| Onbekend | grijs | cirkel met vraagteken | Onbekend |
| Informatie / onderhoud | blauw | cirkel met i | Onderhoud |

Status is nooit alleen kleur: altijd icoon plus woord. Waar het woord visueel ontbreekt (een compacte feed), krijgt het icoon tekst voor schermlezers (`sr-only`). Kleuren worden CSS-variabelen per modus met een contrast van minstens 4,5:1 op de achtergrond.

## 8. Iconen en typografie

- **Eén lijnicoonset**: 1,5 px lijn op een raster van 24 px. In de mockups staan die als inline-SVG (`docs/design/generate.mjs`). Beslisvraag: (a) een eigen set van circa 25 inline-SVG-iconen in `src/components/Icon.tsx`, zonder nieuwe afhankelijkheid, of (b) `lucide-react` (ISC-licentie, tree-shakeable), dat een nieuwe afhankelijkheid is en akkoord vereist.
- **Lettertype**: systeemfonts (`system-ui`, Segoe UI, ...), dus niets extern te laden en geen privacy- of laadtijdkosten. Cijfers tabular (`font-variant-numeric: tabular-nums`). Richting C gebruikt monospace voor IP-adressen en waarden.

## 9. Drie richtingen

De mockups zijn statische HTML met fictieve gegevens uit de demo-dataset. Ze worden gegenereerd door `node docs/design/generate.mjs` en vastgelegd met `node docs/design/screenshot.mjs` (1440 × 900). Ze zijn bedoeld om te kiezen, niet om te bouwen.

### A. Werkbank: compact, tabel eerst

Donkere zijbalk, lichte werkruimte, blauw accent, tekst van 13 px. Een statustelling bovenaan leidt naar gefilterde tabellen; de tabel heeft sparklines en bulkselectie. Voor dagelijkse beheerders die veel rijen scannen.

- Dashboard: [licht](design/richtingen/a-dashboard-licht.png) · [donker](design/richtingen/a-dashboard-donker.png)
- Tabel: [licht](design/richtingen/a-tabel-licht.png)
- Detail: [licht](design/richtingen/a-detail-licht.png)

### B. Rustig overzicht: ruim, eerst de samenvatting

Navigatie bovenaan, tekst van 15 px, teal accent. Een banner vat de situatie samen in een zin ("2 problemen vragen nu je aandacht"), gevolgd door een lijst "Wat aandacht vraagt". Voor de IT-manager en de beheerder met weinig tijd. Toont minder rijen per scherm.

- Dashboard: [licht](design/richtingen/b-dashboard-licht.png) · [donker](design/richtingen/b-dashboard-donker.png)
- Tabel: [licht](design/richtingen/b-tabel-licht.png)
- Detail: [licht](design/richtingen/b-detail-licht.png)

### C. Controlekamer: donker eerst, panelen

Iconenbalk links, panelen op een raster van 12 kolommen, monospace voor getallen, een beschikbaarheidsheatmap per locatie en een live gebeurtenissenfeed. Geschikt voor een wandscherm of NOC. Het risico is dat het compact en technisch oogt voor een incidentele gebruiker.

- Dashboard: [donker](design/richtingen/c-dashboard-donker.png) · [licht](design/richtingen/c-dashboard-licht.png)
- Tabel: [donker](design/richtingen/c-tabel-donker.png)
- Detail: [donker](design/richtingen/c-detail-donker.png)

### Vergelijking

| | A Werkbank | B Rustig overzicht | C Controlekamer |
|---|---|---|---|
| Rijen per scherm (1440×900) | ~16 | ~9 | ~16 |
| Snelste antwoord op "wat is stuk" | telling + meldingen | banner in één zin | heatmap + feed |
| Mobiel (390 px) | zijbalk wordt een menu | blijft het eenvoudigst | panelen stapelen; feed eerst |
| Bouwomvang | gemiddeld | laag | hoog (heatmap, feed) |
| Risico | oogt zakelijk en "druk" | te weinig dichtheid voor grote inventaris | minder toegankelijk voor incidentele gebruiker |

Ongeacht de keuze kunnen onderdelen worden gemengd (bijvoorbeeld de banner van B boven het dashboard van A). Dat noemen we dan expliciet in ADR 0002.

## 10. Thema's (§12, ADR 0003)

- Eén stijl (de gekozen richting) in drie modi: **Systeem** (standaard), **Licht** en **Donker**. Aero vervalt en de dode CSS vanaf `src/app/globals.css:164` wordt verwijderd.
- Alle kleuren, hoeken, schaduwen en afstanden worden CSS-variabelen in `src/app/globals.css`; componenten gebruiken alleen variabelen.
- Geen flits: het bestaande initscript (`src/app/layout.tsx:14`) zet de modus vóór de eerste render. Voor de voorkeur per gebruiker komt er een cookie naast een kolom in het profiel, zodat de server het juiste attribuut al rendert. Dit raakt de database: een migratie die alleen een kolom toevoegt, voorgelegd in het fasevoorstel.
- Blur alleen op zijbalk, bovenbalk en login, met een terugval bij `prefers-reduced-transparency` (bestaat al: `src/app/globals.css:157-158`).
- Het "vastlopen" wordt onderzocht: hypothese is blur op veel kaarten plus het opnieuw tekenen van grote grafieken. Dit wordt gemeten vóór en na, met een performance-trace.
- Tests: elke combinatie van stijl en modus (1 × 3) per kernscherm, als visuele regressie in Playwright, plus axe.

## 11. Besluiten

1. **D2**: mix van A, B en C (§12).
2. **Iconen**: eigen set in `src/components/Icon.tsx`, geen nieuwe afhankelijkheid.
3. **Themavoorkeur per gebruiker**: kolom `profiles.theme_mode` plus cookie `nexora_theme` (ADR 0003).

## 12. Gekozen ontwerp (vervangen door §13)

> Vervangen op 2026-12-11 door het ontwerpsysteem Meetstaat (§13, ADR 0018). Hieronder staat de oude stijl ter naslag.

Eis van de gebruiker: een mix van de drie richtingen die niet oogt als een AI-gegenereerd sjabloon. Dat vertaalt zich in wat er **niet** in zit: geen verlopen, glans, blur, gloed, paarse of teal accenten, decoratieve illustraties, emoji, ronde "pil"-knoppen of kaarten met grote schaduwen. Wat er wel in zit, komt uit het werk zelf:

| Onderdeel | Herkomst | Waar |
|---|---|---|
| Zijbalk met iconen en groepen, compacte tabellen | A | `src/components/Nav.tsx`, `.data-table` |
| Statustelling die naar een gefilterde lijst leidt | A, PRTG | `src/app/(app)/dashboard/page.tsx` |
| Eén zin die de toestand samenvat | B | idem, `.summary` |
| "Wat aandacht vraagt", op ernst gesorteerd | B, Zabbix | idem |
| Gebeurtenissenfeed met tijd in monospace | C | `.feed` |
| Monospace voor IP-adressen en getallen | C | `.mono`, `.stat-value` |
| Locaties met verdeling online/onderhoud/offline | Meraki | dashboard, `.location-row` |

Tokens (`src/app/globals.css`): koel grafiet (`--bg`, `--sf`, `--sf2`, `--ink`, `--mu`, `--ln`, `--ln2`), één accent (`--ac`), statuskleuren (`--ok`, `--wa`, `--da`, `--unk`, `--inf`) met lichte varianten, demo-oranje (`--demo`), hoeken 4/6/8 px, systeemfont en monospace. Contrast van statuskleuren op het vlak: Licht 5,4-6,1 : 1, Donker 6,9-8,5 : 1 (berekend; axe zonder fouten op 13 routes in beide modi).

Gemeten effect op het "vastlopen" (§10): zie ADR 0010. Schermafbeeldingen van het resultaat zijn bij de fase-rapportage bekeken (dashboard, apparaten, detail, monitoring, topologie, risico's, instellingen; Licht en Donker; 390 px).

## 13. Meetstaat (Layout Update, ADR 0018)

Een meetstaat: een rustig vlak waarop metingen, gebeurtenissen en besluiten als tabellen en tijdlijnen staan. Bovenaan het overzicht staat de toestand als één donkere consoleband. De linkernavigatie is ongewijzigd gebleven, en de rest sluit erop aan met dezelfde grafiettinten en haarlijnen.

**Wel**: IBM Plex Sans en Mono (zelf gehost), hoeken van 2 tot 4 px, vlakke panelen zonder schaduw, tabellen met kleine hoofdletterkoppen, een ernstrand links in een rij, tijd en getallen in mono, tijdlijnen met statusknopen, een feitenstrook onder koppen, en bewerken achter een knop.
**Niet**: tellerkaarten als eerste blok, witte kaarten met dezelfde vorm, verlopen, gloed, blur, paarse of blauwe verlopen, emoji, grote iconen, ronde chatbubbels.

| Bouwsteen | Waar |
|---|---|
| `PageHeader` | elke pagina; `sub` binnen tabbladen |
| `.console` | overzicht: toestand, uitlezingen, statusbalk |
| `.data-table` + `tr[data-sev]` | inventaris, alerts, risico's, automatisering, netwerk, software, auditlog |
| `.feed` + `.node` | gebeurtenissen, afgehandelde voorstellen, alertgeschiedenis |
| `.facts` / `.facts.is-count` | apparaat- en alertkop, risico's, automatisering |
| `.kv`, `.disclosure` | apparaatgegevens, alerttoestand |
| `.filter-bar` | inventaris, software, geschiedenis, alerts, risico's |
| `.settings-row` | instellingen |

Grafiekreeksen: `--chart-1` en `--chart-2`, per modus gecontroleerd op kleurenblindheid en contrast. In elke grafiekkop staat de laatste waarde per reeks, met een kleurstreepje en de naam. Kleur alleen is dus nooit de enige aanwijzing. Statussen blijven icoon plus woord (§7).

Schermafbeeldingen van alle routes zijn bekeken in Licht, Donker en op 390 px. Op 390 px loopt geen enkele pagina breder dan het scherm.

## 14. Frame en achtergronden (Layout Update 2.0, ADR 0019)

§13 blijft gelden voor de inhoud. Deze paragraaf gaat over wat eromheen staat: het frame, de achtergrond en het inlogscherm.

**Frame**: bovenbalk en navigatie vormen één donker L-vormig frame, in Licht en in Donker. Het frame heeft eigen tokens (`--frame`, `--frame-2`, `--frame-3`, `--frame-ln`, `--frame-ink`, `--frame-mu`, `--frame-ac`). Inhoud gebruikt nooit frametokens, en het frame gebruikt nooit `--sf` of `--ink`.
- De bovenbalk bevat het logo, de organisatie, zoeken, de omgeving, het account en Uitloggen. Er zit geen themaknop in.
- In de navigatie staan de groepskoppen in mono. Het actieve item heeft een accentbalk links en een accentkleurig icoon. Tot 860 px is de navigatie een horizontale strook.

**Achtergrond**: elk thema heeft een eigen ontwerp, op één vaste laag (`body::before`) achter alles.

| | Licht: tekentafel | Donker: printplaat en scoop |
|---|---|---|
| Raster | punten om de 12 px, hoofdlijn om de 96 px, kruisjes | lijnen om de 24 px, hoofdlijn om de 120 px, knooppunten |
| Motief | hoogtelijnen rechtsboven en linksonder | sporen met knopen langs de randen |
| Licht | koelere band bovenaan | gloed linksboven, onder 5 % dekking |

**Regels**
- Tekst staat altijd op een dicht vlak: panelen gebruiken `--sf`. Stroken met kerngegevens op de pagina (`.facts`, `.stat-grid`) gebruiken `--band`.
- Geen animatie en geen JavaScript voor de achtergrond. De SVG's zijn samen 3,8 KB.
- Een nieuwe achtergrond hoort in `src/app/backdrops/` en wordt per thema aangewezen in `globals.css`. Gebruik nooit inline stijl per pagina.

**Inlogscherm**: links het verhaal (logo, korte omschrijving, vier echte functies, een illustratie per thema), rechts het formulier op een dicht vlak. Onboarding gebruikt dezelfde opbouw.

**Paginakop**: met `PageHeader` en `section` staat de navigatiegroep als mono-kicker boven de titel.

**Thema**: alleen in Instellingen, onder Weergave, met Systeem, Licht en Donker en een voorbeeldje per keuze.

## 15. Thema Windows Vista Aero (ADR 0020)

Een vierde thema, alleen voor wie het kiest. Windows Vista Aero is de bron en Frutiger Aero een aanvulling. Licht, Donker en Systeem (§13 en §14) veranderen niet.

| Onderdeel | Vista |
|---|---|
| Bureaublad | eigen aurora (`vista-aurora.svg`): diepblauw, turquoise en groene lichtbanen |
| Frame | glas: donkerblauwe tint, blur, reflectie in de bovenste helft, heldere randen, tekst met schaduw |
| Werkruimte | wit venster met afgeronde hoeken en een glasrand |
| Navigatie | zoals het startmenu: helder glas bij zweven, blauw glas met gloed voor het actieve item |
| Koppen | Segoe UI, regulier, `#003399`; groepskoppen `#1e3287` met een verlopende lijn |
| Bediening | tweekleurige glans (`--v-btn*`), hoofdknop in blauw glas, velden met Vista-randen, echte tabbladen |
| Selectie | zoals in Verkenner: lichtblauw verloop met een rand (`--v-select`, `--v-hot`) |
| Iconen | gekleurd met verloop, omtrek en glans (`aero-icons.tsx`); bedieningstekens blijven lijnen |

**Regels**
- Elke regel staat onder `:root.vista`. Gebruik de `--v-*`-variabelen en geen losse kleuren in componenten.
- Tekst staat op wit of op voldoende donker glas. Voor tekst op glas is `--frame` minstens 74 % dekkend.
- `prefers-reduced-transparency` geeft effen glas.
- Grafieken houden de gevalideerde reeksen van Licht.
- Statussen blijven icoon plus woord. De Vista-statusiconen zijn bollen met een teken: vinkje, kruis, i of ?. Een waarschuwing is een amber driehoek.

## 16. Taal (ADR 0021)
- Nederlands is de brontaal en de standaard; Engels is een keuze per account (Instellingen → Weergave → Taal).
- Schrijf nooit een losse tekst in een component. Gebruik `t("…")` (server: `getT()`, client: `useT()`) en zet de Engelse vertaling in het passende bestand in `src/lib/i18n/en/`.
- Datums en getallen alleen via `t.date`, `t.time`, `t.dateTime` en `t.num`, nooit met een vaste `nl-NL`.
- Engels is gemiddeld langer dan Nederlands. Knoppen en labels mogen dus niet op een vaste breedte rekenen; controleer nieuwe schermen op 390 px in beide talen.
- De taalkeuze toont elke taal in haar eigen taal (`lang` op het label), zodat iemand haar ook herkent als hij de andere taal niet leest.

## 17. Laadindicator (ADR 0022)
- Eén beeld voor laden: het netwerk uit het logo met een meetschaal (`NexoraLoader`); klein als `.nx-spin` / `Spinner`. Gebruik geen andere spinner.
- Een andere pagina: de sluier over de werkruimte (`RouteLoader`, automatisch). Gegevens binnen een paneel: de indicator in het paneel en de oude inhoud gedimd, geen sluier. Achtergrond: alleen het logo pulseert.
- Een bezige knop krijgt `is-pending` en `aria-busy`; de tekst mag blijven of "Bezig…" worden.
- Beweging: één ritme (`--nx-cycle`, 1,8 s). Bij minder beweging alleen kleur en dekking.
- Kleuren alleen via de tokens; Vista heeft eigen regels onder `:root.vista`.

## 18. Topologie (ADR 0025)
- Kerncijfers als één meetstrook (`.topo-figures`), net als `.facts`: geen losse tellerkaarten. Elke cel is een knop die filtert of de weergave wisselt.
- Weergaven zijn tabbladen (`.topo-views`), zoals de tabbladen van een apparaat; in Vista dezelfde tabbladvorm als bij Hardware.
- Knooppunt: icoon, naam en één regel kenmerken, met links een rail in de statuskleur (`sev-*`, zoals `tr[data-sev]`). Onder zoom 0,55 alleen icoon en naam. Alerts als kleine badge, nooit als status.
- Lijn: streepjes = soort relatie, kleur = status (grijs, oranje, rood; blauw = geselecteerd of gemarkeerd), dikte = gemeten poortverkeer, pijl = richting, stip aan het begin = waargenomen. De legenda toont dezelfde tekens.
- Gegevens die er niet zijn, staan er als "Geen databron" of "geen bron", met uitleg. Nooit een lege grafiek zonder reden en nooit een verzonnen waarde.
- Grafiekkleuren: `--chart-1`, `--chart-2` en alleen bij vergelijken `--chart-3`. Warmtekaart en Sankey: één tint (`--chart-1`), tekst in inkt, de stap ook als rail. Statuskleuren alleen voor status.
- Detailpaneel rechts op brede schermen, onder de kaart onder 1100 px. Op 390 px twee kerncijfers per rij en geen horizontaal scrollen.

## 19. Werkruimtes: Infrastructuur, Alerts, Toegang (ADR 0030)
- Patroon: lijst met paneel ernaast (`.split-view`, `.explorer`). De selectie staat in de URL (`?asset=`, `?alert=`, `?lid=`), de geselecteerde rij krijgt `.is-selected` (achtergrond `--acs`, rail `--ac`). Paneel sticky en eigen scroll; sluiten met × of "Terug naar de lijst".
- Samenvatting als één strook (`.explorer-ribbon`, `.roster`, `.triage`), met een gestapelde balk waarvan de legenda filtert. Geen losse tellerkaarten.
- Groepen in een tabel via `.group-row` (klasse, ernst, rol of dag), met aantal. De ernstrail (`tr[data-sev]`) blijft de enige kleur in een rij; de status staat als tekst en icoon.
- Lange lijsten scrollen in een eigen vlak met vaste kop (`.queue-scroll`); dat vlak is met het toetsenbord bereikbaar en heeft een eigen naam.
- Toestand van alerts en leden als `.state-chip` (open, bevestigd, onderdrukt, opgelost, actief, uitgenodigd): tekst in een getinte rand, nooit alleen kleur.
- Elke pagina houdt een eigen vorm: de verkenner heeft drie kolommen (klassen, lijst, inspector), de alerts een tabbalk met wachtrij en onderzoek, Toegang een ledenlijst met identiteitskaart, rechtenmatrix en wijzigingen.
- Nieuwe klassen hebben eigen namen; hergebruik nooit een klasse van een andere pagina voor een ander uiterlijk (`.health-bar` en `.health-legend` horen bij het dashboard).
- Onder 1100 px één kolom en vervangt een selectie de lijst; onder 640 px vallen IP-adres, belasting en "Lid sinds" weg.
