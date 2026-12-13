# Dashboard- en UX-patronen van toonaangevende software (stand december 2026)

Onderzoeksnotities voor het productteam van NEXORA. Samengesteld op 2026-12-13, alleen uit openbare bronnen.

**Bewijslabels**
- `[n]` verwijst naar bron n in §6. Elke bron heb ik zelf geopend (2026-12).
- `[Hypothese]` is mijn eigen afleiding.
- `[Niet publiek gedocumenteerd]` betekent: niet gevonden in de geraadpleegde openbare bronnen. Het kan dus wel bestaan.
- `[Zoeksnippet]` betekent: alleen gezien in de samenvatting van een zoekresultaat. De pagina is niet geopend (of gaf 403/404) en staat daarom niet in §6. Behandel zo'n bewering als onbevestigd.
- ⚠ vóór 2025-06 markeert informatie die ouder is dan ongeveer 18 maanden.

**Methode.** Ongeveer 70 zoek- en ophaalacties op primaire bronnen: documentatie, changelogs, designblogs en prijspagina's. Ik heb geen accounts aangemaakt en geen ingelogde schermen bekeken. De NEXORA-context komt uit `docs/DESIGN.md` §13–16 en een korte blik op `src/lib/search.ts`, `src/components/Search.tsx` en `package.json`. Daaruit blijkt:
- Er bestaat al een Ctrl/⌘K-zoekvenster. Het bevat navigatie, rolgebonden snelacties (bijv. "Onderhoud plannen", "Offline apparaten bekijken" via `?status=offline`) en resultaten voor apparaten en software. Je bedient het met pijltjes en Enter.
- Er is geen grafiekbibliotheek, alleen `@xyflow/react` voor de topologie. De grafieken zijn dus waarschijnlijk eigen SVG [Hypothese].

---

## 1. Kernsamenvatting

1. **"Snel" is vooral architectuur plus toetsenbord, en niet één truc.**
   - Linear zet wijzigingen direct in een lokaal objectmodel (MobX, IndexedDB) en synchroniseert ze daarna via een transactiewachtrij en WebSocket-delta's. Dat weten we alleen uit een externe reverse-engineering die Linears CTO prees [52]; Linear documenteert het zelf nauwelijks [8].
   - Raycast houdt vensters voorverwarmd en verborgen klaar en laat een Rust-indexer zoeken [48].
   - Vercels gedocumenteerde snelheidswerk is renderhygiëne en lazy loading (⚠ 2022) [20].
   - Voor NEXORA: haal waargenomen snelheid uit toetsenbordbediening, URL-state en optimistische bevestiging van alertacties, niet uit een eigen sync-engine [Hypothese].
2. **Weergaven zijn eersteklas objecten.** Opgeslagen filter-, sorteer- en tijdcombinaties staan in de URL, zijn deelbaar en tonen "niet-opgeslagen wijzigingen". Je ziet dit bij Sentry [29], Notion [21], Linear [25], Datadog [6] en ServiceNow ("My Lists") [50]. NEXORA heeft al URL-filters, dus dit is de logische volgende stap.
3. **Tijd is gedeelde toestand.** Grafana en Datadog koppelen tijdsbereik en crosshair over alle grafieken, zetten tijd in de URL en laten je zoomen door te slepen [11][12][10].
4. **Afwezigheid is eerlijk benoemd.** Grafana scheidt "No value" ("–") van 0 en verbergt rijen zonder data [45][4]. Portainer onderscheidt "Heartbeat/Down" en heeft een grijs streepje voor "kon niet bepaald worden" [17][55]. Dat past direct op de heartbeat-toestanden van NEXORA.
5. **Context zonder te navigeren.** ServiceNow-workspaces werken met lijsten, recordpagina's en een zijpaneel met tabs [16]. Linear heeft een inbox met snooze en J/K-bediening [31].
6. **Toegankelijkheid.** ServiceNow documenteert het meest:
   - beweging beperken;
   - patronen of een datatabel in plaats van alleen kleur in grafieken;
   - knoppen tonen zonder hover [14].

   Datadog heeft grafiekmodi voor kleurenblindheid [44]. Grafana claimt alleen gedeeltelijke WCAG 2.1 AA-conformiteit [56].
7. **AI zit in de context, met bewijs.** Datadog presenteert AI-uitkomsten als hypothesen met gelinkt bewijs [58]. Dat sluit aan op NEXORA's alleen-lezen-assistent.
8. **Conflicten met Meetstaat:**
   - vrij versleepbare widget-dashboards en kaartrasters (Portainer-home [17]);
   - een zwevende mobiele onderbalk (Vercel [3]);
   - acties die alleen bij hover verschijnen (Retool [18]).

   Neem deze niet over.

---

## 2. Productanalyses

### 2.1 Datadog

1. **Naam:** Datadog (Dashboards, Notebooks, Bits AI).
2. **Website:** datadoghq.com
3. **Categorie:** SaaS-observability (infra, APM, logs, RUM).
4. **Doelgroep:** SRE-, DevOps- en platformteams. Het prijsmodel per host wijst op mid-market en enterprise [43] [Hypothese].
5. **Belangrijkste functies:**
   - Drie dashboardtypen [9]:
     - Dashboards: een grid van maximaal 12 kolommen.
     - Timeboards: automatische layout die het hele dashboard op één tijdstip toont, voor correlatie.
     - Screenboards: vrije layout.
   - Widgets: timeseries, query value, top list, table, distribution, pie, list, SLO en architecture [9].
   - Template variables filteren alle widgets [9]. "Change overlays" tonen wijzigingsevents op grafieken [9].
   - Notebooks voor onderzoek en postmortems [10].
6. **Onderscheidend:**
   - Grafieken in notebooks met een vast tijdsbereik krijgen automatisch een snapshot. Zo blijft het beeld behouden na de retentietermijn [10].
   - Toegankelijke kleurmodi per gebruiker [44].
   - Auditevents laten zien wie een dashboard gebruikte [6].
7. **Technische architectuur:**
   - Dashboards zijn JSON (kopiëren, importeren en exporteren) [6].
   - Notebooks v2 API (preview) maakt en bewerkt notebooks als Markdown [10].
   - De frontendstack heb ik niet onderzocht.
8. **API en integraties:**
   - Dashboards beheer je via de API [9].
   - Gedeelde grafieken buiten Datadog [9]; publieke dashboards verversen elke 30 s [9].
   - Integratie-dashboards verschijnen pas na installatie van een integratie [Zoeksnippet].
9. **Dashboard- en UX-structuur:**
   - **Layout:**
     - "High-density mode" zet groepswidgets naast elkaar en staat standaard aan op grote schermen [6].
     - Tabs binnen één dashboard, maximaal 100 [6].
     - TV-modus voor wandschermen [6].
   - **Tijd:**
     - Een standaardtijdvenster voor alle gebruikers [6].
     - Auto-refresh kan standaard gepauzeerd worden [6].
     - Een UTC-schakelaar [6].
     - De verversfrequentie schaalt mee met het bereik: bij een venster van 1–10 min elke 10 s, bij 1 week elk uur [9].
   - **Filters:**
     - Template variables op tags en facetten [6].
     - "Saved views" bewaren een set variabelewaarden voor de hele organisatie [6].
     - Bij een gekozen waarde komen de "associated values" van andere variabelen bovenaan [Zoeksnippet].
   - **Beheer:**
     - Versiegeschiedenis (preview, restore, clone) en clonen [6].
     - Wijzigingsevents in de Events Explorer [6].
     - Bewerkrechten per rol, team of gebruiker [6].
     - Een lijst met sneltoetsen [6].
   - **Notebooks:**
     - `/`-slashmenu en "smart chips" (`@mention`, `$TemplateVariable`, `+Resource`, `/date`) [10].
     - Grafieken volgen de globale notebooktijd. Scrubben of zoomen in één grafiek verandert de globale tijd. Per grafiek kun je die koppeling losmaken [10].
     - Opmerkingen in de marge en live multiplayer, met last-write-wins per widget [10].
     - Sjablonen (postmortem, incidentrapport, SLO-specificatie), types (Runbook, Investigation enz.), versiegeschiedenis en PDF-export [10].
   - **Mobiel:** een app met mobielvriendelijke dashboards en homescreen-widgets. Bewerken kan alleen in de browser [9].
   - **Crosshair-sync tussen grafieken:** [Niet publiek gedocumenteerd] in de geraadpleegde pagina's. Timeboards synchroniseren wel het tijdstip [9].
10. **Automatisering:** Bits Investigations starten vanuit monitors, synthetics of incidenten en posten bevindingen in Slack [58].
11. **AI in de UI:**
    - Bits Chat (web, mobiel, Slack) maakt dashboards, losse widgets of notebooks uit één prompt. Je verfijnt door een widget te selecteren [58].
    - Onderzoeken leveren hypothesen met gelinkt bewijs (traces, metrics, deploys). De AI staat als benoemde responder op het incident [58].
    - Er zijn geen numerieke betrouwbaarheidsscores beschreven [58].
12. **Licentie:** commercieel (SaaS).
13. **Prijs (gezien 2026-12):**
    - Infrastructure Pro $15/host/maand (jaarlijks) of $18 on-demand.
    - Enterprise $23 of $27.
    - Gratis tot 5 Basic-hosts met 1 dag retentie [43].
14. **Sterk:** dichtheid, gekoppelde tijd in notebooks, snapshots, kleurtoegankelijkheid en governance (audit, versies).
15. **Beperkingen:**
    - De accessible modes gelden alleen voor het Classic-palet. Consistent- en Semantic-paletten hebben geen toegankelijkheidsondersteuning [44].
    - Bij notebook-widgets kan last-write-wins werk overschrijven [10].
16. **Interessant voor NEXORA:**
    - een vaste tijd voor gekoppelde grafieken, losmaakbaar per grafiek;
    - snapshots van onderzoeksgrafieken;
    - opgeslagen variabelewaarden;
    - een verversritme dat meeschaalt met het tijdsbereik;
    - AI-hypothesen met bewijslinks.
17. **Bronnen:** [6][9][10][43][44][58]

### 2.2 Grafana (Grafana 13, docs v13.3)

1. **Naam:** Grafana (OSS, Enterprise, Cloud).
2. **Website:** grafana.com
3. **Categorie:** visualisatie en observability.
4. **Doelgroep:** ops-, SRE- en platformteams, van homelab tot enterprise. De gratis cloudlaag is beperkt tot 3 actieve gebruikers [37].
5. **Belangrijkste functies:**
   - Dashboards met variabelen [59].
   - Explore en saved queries (public preview) [13].
   - Alerting.
   - Grafana Assistant [13].
6. **Onderscheidend:** "Dynamic dashboards" zijn GA sinds 2026-04 [4]:
   - tabs en rijen, drie niveaus diep te nesten;
   - variabelen per sectie;
   - "auto grid" met minimale kolombreedte, rijhoogte en een maximum aantal kolommen;
   - conditionele weergave van panels, rijen of tabs op basis van variabelen of queryresultaat, en een rij verbergen als er geen data is [4].
7. **Technische architectuur:**
   - Dashboard-schema v2; v1 migreert automatisch bij het openen [4].
   - Provisioning via API, Terraform en Git Sync [4].
8. **API en integraties:**
   - Een JSON-model per dashboard [11].
   - Variabelen syncen naar de URL als `var-<naam>=waarde`; `skipUrlSync` sluit een variabele uit [59].
   - Tijd in de URL met `from`/`to`, `time` plus `time.window` en `timezone` [12].
9. **Dashboard- en UX-structuur:**
   - **Werkbalk** [12]: map-link, titel, ster (favoriet), het label "Public", Assistant, variabelen en filters, dashboardlinks, tijdkiezer, uitzoomen, verversen, auto-refresh, delen, modus Viewing/Editing, export, insights en een knop om de zijbalk en werkbalk te verbergen.
   - **Navigatie:**
     - een "content outline" als boom, waarmee je naar secties springt [4][12];
     - de bewerkzijbalk is vastgezet in bewerkmodus en zweeft in kijkmodus [4];
     - variabelen en annotaties staan in die zijbalk en niet meer in de instellingen [11].
   - **Tijdkiezer** [12]:
     - relatieve syntax `now-24h`, afronden met `now/d`, en semi-relatief `now/d+8h`;
     - fiscale eenheden;
     - de lijst met relatieve bereiken is filterbaar;
     - tijdsbereik kopiëren en plakken met `t+c`/`t+v`;
     - inzoomen door horizontaal te slepen of met `t+`, uitzoomen met `t-` of een dubbelklik.
   - **Verversen:** auto-refresh staat standaard uit. "Auto" kiest het interval op basis van tijdsbereik en browserbreedte [12]. "Refresh live dashboards" ververst panels waarvan het bereik "nu" bevat [11]. "Now delay" voorkomt nulls door aggregatievertraging [11].
   - **Gekoppelde grafieken:** de dashboardinstelling "Graph tooltip" kent drie standen [11]:
     - Default;
     - Shared crosshair: één hover toont de crosshair op alle grafieken;
     - Shared tooltip: ook de tooltips.
   - **Variabelen** [59]:
     - types Query, Custom, Text box, Constant, Data source, Interval, Filters (dashboardbrede key/value) en Switch;
     - geketende variabelen;
     - herhaalde panels per waarde.
   - **Sneltoetsen** [12]:
     - algemeen: `?` voor het overzicht, `Ctrl+K` voor het commandopalet, `Ctrl+S`, `f` voor finder, `d+k` voor kiosk, `d+e` om rijen uit te klappen, `d+s` voor instellingen;
     - op het panel onder de cursor of focus: `e`, `v`, `pu`, `pd` enz.
   - **Kioskmodus** verbergt menu en bovenbalk; Esc sluit hem af [12].
   - **"No data" versus nul:** de standaardoptie "No value" toont "–" bij een lege of null-waarde [45]. Daarnaast kun je met conditionele weergave verbergen bij geen data [4].
   - **Kleur:** "Classic palette (by series name)" houdt kleuren stabiel als series wisselen [45].
10. **Automatisering:**
    - Git Sync en provisioning [4].
    - Voorgestelde dashboards per databron, met een compatibiliteitsscore voor Prometheus (public preview) [13].
11. **AI in de UI:**
    - Grafana Assistant staat in de werkbalk [12] en is nu ook beschikbaar voor OSS en Enterprise [13].
    - Hij past voorgestelde dashboards aan [13].
    - Visualisatiesuggesties zijn GA [13].
12. **Licentie:** open-source kern met Enterprise en Cloud. De prijspagina verwijst naar een Open Source-sectie [37]; de licentievorm heb ik niet geverifieerd.
13. **Prijs (gezien 2026-12):**
    - Cloud Free: $0, 14 dagen retentie, 10k series, 50 GB logs, 3 actieve gebruikers.
    - Pro: vanaf $19/maand plus gebruik.
    - Enterprise: vanaf $25k/jaar [37].
14. **Sterk:**
    - het rijkste tijd- en variabelemodel;
    - alles staat in de URL;
    - conditionele layout;
    - uitgebreide sneltoetsen.
15. **Beperkingen:**
    - Grafana is "partially conformant with WCAG 2.1 AA" (verklaring van 2025-09-09). Niet alles is met het toetsenbord bereikbaar. Kleurenblindvriendelijke paletten en "naar datatabel wisselen" zijn nog gepland [56].
    - Tools die op het oude API-model leunen, kunnen problemen geven met tab-dashboards [Zoeksnippet].
16. **Interessant voor NEXORA:**
    - shared crosshair;
    - tijd en filters in de URL;
    - kopiëren en plakken van tijd;
    - "No value"-semantiek;
    - secties die verdwijnen of uitleg geven als er geen data is;
    - een `?`-overzicht van sneltoetsen;
    - kioskmodus.
17. **Bronnen:** [4][11][12][13][37][45][56][57][59]

### 2.3 Linear

1. **Naam:** Linear.
2. **Website:** linear.app
3. **Categorie:** issue- en projecttracking voor productteams.
4. **Doelgroep:** software- en productteams.
5. **Belangrijkste functies:**
   - Issues, teams met sub-teams, cycles en projecten [5].
   - Weergaven: lijst, bord, tijdlijn, split en fullscreen [1].
   - Inbox [31], filters [25], Insights en Dashboards [26].
6. **Onderscheidend:**
   - Een lokaal-eerst sync-engine: optimistische transacties, IndexedDB, WebSocket-delta's en oplopende sync-ID's om gemiste pakketten te detecteren [52]. Dit is een externe bron; volgens de pagina noemde Linears CTO de analyse "correct", maar niet dat hij de details heeft gecontroleerd.
   - De officiële talk (⚠ 2023) geeft geen details [8].
7. **Technische architectuur:**
   - Een Electron-app voor macOS en Windows naast de web-app [1].
   - Een MobX-objectgraaf, lazy hydration en GraphQL-mutaties [52] (extern).
8. **API en integraties:**
   - Een API met filtering; de docs verwijzen naar de ontwikkelaarsdocumentatie [25].
   - MCP-toegang zit in alle plannen [33].
9. **Dashboard- en UX-structuur:**
   - **Frame:**
     - Een "inverted L-shape": globale chrome die de hoofdweergave stuurt (⚠ 2024-03) [1].
     - Dichtheid is getest van "zeer compact" tot ruim [1].
     - De redesign van 2026-03-12 maakte headers, navigatie en weergavebediening gelijk over issues, projecten, reviews en documenten. De zijbalk werd iets gedimd zodat de inhoud meer opvalt [2].
   - **Zijbalk** [51]: Inbox, My Issues, Workspace (projecten en views), Teams en Favorites (vastgepinde pagina's).
   - **Werkruimtewisselaar:** een dropdown linksboven, met een unieke URL per werkruimte [5].
   - **Toetsenbord** [51]:
     - `⌘/Ctrl+K` opent het commandomenu (pagina's en acties op naam);
     - `/` zoekt, ook direct op ID (`LIN-123`);
     - `G` dan `I` gaat naar de Inbox, `G` dan `M` naar My Issues;
     - `?` toont de volledige lijst.
     - Sinds 2026-03 werken `⌘/Ctrl+cijfer`-sneltoetsen ook op niet-US-toetsenborden [2].
   - **Filters** [25]:
     - `F` opent het filtermenu;
     - "quick filters": typ direct een teamnaam, label enz.;
     - operatoren zoals *is either of*, *includes any/all/none* en *before/after*;
     - geneste AND/OR-groepen;
     - AI-filters in natuurlijke taal.
     - De hoofdfilters staan in de URL, maar weergaveopties en quick filters niet [25].
   - **Inbox** [31]:
     - `J`/`K` om te navigeren, `U` voor gelezen/ongelezen, `Alt+U` voor alles gelezen;
     - `H` voor snooze of herinnering (vrije tijdtaal: "next quarter", "for 2 weeks");
     - `Backspace` verwijdert, `Shift+Backspace` verwijdert alles wat gelezen is;
     - een Priority-tab;
     - maximaal 2.000 open meldingen.
   - **Dashboards** (alleen Enterprise) [26]:
     - grafiek, tabel of metriekblok;
     - filters op dashboardniveau die erven naar insights, plus filters per insight;
     - klik op een segment voor een gefilterde issuelijst (drill-down);
     - expliciet "Refresh data".
   - **Thema's:** gegenereerd in LCH uit drie variabelen (basis, accent, contrast) in plaats van 98. De contrastvariabele maakt "super high-contrast"-thema's mogelijk voor toegankelijkheid [1].
10. **Automatisering:** automations, een cloud coding agent en Triage Intelligence (Business+) [33].
11. **AI in de UI:** AI-filters [25], Linear Agent, Triage Intelligence, Insights en Asks [33].
12. **Licentie:** commercieel.
13. **Prijs (gezien 2026-12):**
    - Free: $0, 250 issues, 2 teams.
    - Basic: $10/gebruiker/maand.
    - Business: $16.
    - Enterprise: op maat [33].
14. **Sterk:** consistente sneltoetsen, URL-filters, een inbox die als werkwachtrij werkt, en contrast als themavariabele.
15. **Beperkingen:**
    - De sync-architectuur is niet officieel gedocumenteerd [8][52].
    - Er is geen openbare pagina met alle sneltoetsen in de docs-index [23].
    - Quick filters zitten niet in de URL [25].
    - Dashboards zijn alleen voor Enterprise [26].
16. **Interessant voor NEXORA:**
    - G-chords en `?`;
    - een inbox met snooze;
    - zoeken op ID (serienummer of IP);
    - drill-down van grafiek naar gefilterde lijst;
    - een contrastvariabele.
17. **Bronnen:** [1][2][5][8][23][25][26][31][33][51][52]

### 2.4 Vercel (dashboard)

1. **Naam:** Vercel Dashboard.
2. **Website:** vercel.com
3. **Categorie:** platform voor frontend-hosting en deployments.
4. **Doelgroep:** webontwikkelaars en -teams.
5. **Belangrijkste functies:**
   - Teams, projecten, deployments en instellingen.
   - Universele zoekfunctie (2025-06-23) [24].
   - Nieuwe navigatie (2026) [3][22].
6. **Onderscheidend:** "projects as filters": wissel met één klik tussen de team- en projectversie van dezelfde pagina [3][22].
7. **Technische architectuur:**
   - Gebouwd met Next.js. De performancepost gebruikt `next/script` en `next/font` (⚠ 2022-08) [20].
   - Prefetching en optimistische UI zijn [Niet publiek gedocumenteerd] in de geraadpleegde bronnen.
8. **API en integraties:** niet onderzocht. Buiten scope; Vercel heeft een CLI en API [Zoeksnippet].
9. **Dashboard- en UX-structuur:**
   - **Navigatie** (opt-in 2026-01-22, standaard 2026-02-26) [3][22]:
     - horizontale tabs zijn vervangen door een zijbalk die je kunt verbreden en verbergen;
     - dezelfde links op team- en projectniveau;
     - de volgorde is aangepast aan veelgebruikte workflows;
     - een zwevende onderbalk voor bediening met één hand op mobiel.
   - **Zoeken:** een zoekbalk rechtsboven op elke pagina vindt teams, projecten, deployments (filterbaar op branch), pagina's en instellingen. De AI "Navigation Assistant" vindt een pagina en past meteen filters toe [24].
   - **Commandomenu:** `⌘K`/`Ctrl+K` voor navigatie en acties, met de "Find"-balk via `F` [Zoeksnippet: de docs-pagina gaf 404].
   - **Performance** (⚠ 2022) [20]:
     - Lighthouse-score van 51 naar 94;
     - `isLoggedIn()` werd 400× per render aangeroepen; minder aanroepen bracht de render van ~270 naar ~90 ms;
     - resultaten van zuivere functies gecachet;
     - componenten buiten beeld lazy geladen met IntersectionObserver;
     - scripts van derden uitgesteld.
10. **Automatisering:** niet onderzocht (buiten de dashboard-UX).
11. **AI in de UI:** de Navigation Assistant [24].
12. **Licentie:** commercieel.
13. **Prijs (gezien 2026-12):**
    - Hobby: $0.
    - Pro: $20 per developer-seat per maand plus gebruik, met onbeperkt viewer-seats.
    - Enterprise: op maat [39].
14. **Sterk:** één consistente navigatie over twee niveaus en zoeken dat naar een gefilterde pagina leidt.
15. **Beperkingen:**
    - De publieke documentatie over toetsenbord, prefetching en toegankelijkheid is mager.
    - Een gebruiker meldde een probleem met Ctrl+K [Zoeksnippet, gebruikersmelding 2025].
16. **Interessant voor NEXORA:**
    - dezelfde pagina wisselen tussen organisatie en apparaat of locatie (scope als filter);
    - natuurlijke taal die naar een gefilterde URL leidt;
    - lazy rendering van zware panels.
17. **Bronnen:** [3][20][22][24][39]

### 2.5 Raycast

1. **Naam:** Raycast.
2. **Website:** raycast.com
3. **Categorie:** launcher en commandopalet op desktopniveau, met AI.
4. **Doelgroep:** ontwikkelaars en kenniswerkers op macOS en Windows. Raycast 2.0 draait op beide [48].
5. **Belangrijkste functies:**
   - Root Search en een actiepaneel [7].
   - Extensies (React/TypeScript) en een Store [32].
   - Raycast AI en AI Chat [34][48].
6. **Onderscheidend:**
   - Elk resultaat heeft een **actiepaneel** (`⌘K`) met een primaire (`↵`), secundaire (`⌘↵`) en tertiaire (`⌥↵`) actie. Typen filtert de acties [7].
7. **Technische architectuur** (2.0, public beta 2026-05-14) [48]:
   - Een native shell: Swift/AppKit op macOS, C#/.NET 8/WPF op Windows.
   - Systeem-webviews: WKWebView en WebView2.
   - Een gedeelde React/TS-frontend.
   - Eén langlevend Node-proces.
   - Rust voor de datalaag en de bestandsindexer, die op Windows de NTFS-MFT direct leest.
8. **API en integraties:** de extensie-API vraagt React, TypeScript en Node 22.14+ [32].
9. **Dashboard- en UX-structuur:**
   - **Toetsenbord** [7]:
     - `Esc` gaat één niveau terug, `⌘Esc` terug naar root;
     - `↑/↓` bovenaan de lijst bladert door de zoekgeschiedenis;
     - `⌘F` maakt een favoriet en `⇧⌘↑/↓` herschikt favorieten;
     - `⌥↑/↓` per pagina en `⌘↑/↓` per sectie;
     - Emacs-bindingen (standaard) of Vim-bindingen (`Ctrl+J/K`);
     - globale hotkeys per commando.
   - **Waargenomen snelheid** [48]:
     - vensters blijven "ordered front" maar onzichtbaar;
     - de webview staat al op volle grootte voordat het venster groeit;
     - het emoji-font wordt voorverwarmd;
     - de 60-FPS-limiet is ontgrendeld;
     - WebView2 wordt niet afgeknepen als het venster geen focus heeft.
   - **Conventies in 2.0:** geen pointer-cursor en geen hover-highlights op de meeste bediening, en native popovers [48].
10. **Automatisering:** commando's, quicklinks, snippets en extensies [34].
11. **AI in de UI:** Raycast AI zit in de Pro-, Plus- en Max-plannen. AI kan uit in de instellingen [34].
12. **Licentie:** commercieel. De extensies zijn open op GitHub [Zoeksnippet].
13. **Prijs (gezien 2026-12):**
    - Free.
    - Pro: $10/maand.
    - Plus: $20.
    - Max: $50.
    - Teams Pro: $15/gebruiker [34].
14. **Sterk:** één consistent actiemodel, volledig met het toetsenbord, voorspelbare terugknop (`Esc`).
15. **Beperkingen:**
    - 2.0 gebruikt meer geheugen: ~350–450 MB tegenover ~200–300 MB voor v1 [48].
    - Toegankelijkheid, drag-and-drop en IME vragen expliciet werk in de webview [48].
16. **Interessant voor NEXORA:**
    - een actiepaneel per zoekresultaat;
    - `Esc` als terugstap;
    - zoekgeschiedenis met `↑`;
    - favorieten in het palet.
17. **Bronnen:** [7][32][34][48]

### 2.6 Notion

1. **Naam:** Notion.
2. **Website:** notion.com
3. **Categorie:** werkruimte voor documenten en databases, met AI-agents.
4. **Doelgroep:** kenniswerkers en teams.
5. **Belangrijkste functies:**
   - Databaseweergaven: Table, Board, Timeline, Calendar, List, Gallery en Chart, plus Forms [21].
   - Agents (Notion 3.0, 2025-09-18) [54].
6. **Onderscheidend:**
   - Elke filter- en sorteerwijziging vraagt een keuze: alleen voor mij, of "Save for everyone" [21].
   - Weergaven verschijnen in de zijbalk onder hun database, gemarkeerd met "•" [21].
7. **Technische architectuur:** niet onderzocht.
8. **API en integraties:** MCP-integraties die lezen en schrijven, en AI-connectors (Slack, Drive, GitHub) [54].
9. **Dashboard- en UX-structuur:**
   - **Weergave-instellingen** [21]:
     - Layout, zichtbaarheid van eigenschappen, Filter, Sort, Group en Sub-group;
     - "Copy link to view";
     - geneste AND/OR-filtergroepen, drie niveaus diep;
     - lege groepen verbergen;
     - weergavetabs herschikken, met "{#} more…" bij te veel tabs, en tonen als icoon, tekst of beide (alleen voor jezelf).
   - **Toetsenbord** [49]:
     - `⌘/Ctrl+P` of `K` zoekt, of springt naar een recent bekeken pagina;
     - `⌘[`/`⌘]` voor terug en vooruit;
     - `⌘⇧L` wisselt licht en donker;
     - `/` opent het blokmenu;
     - selecteer meerdere databaserijen en druk `⌘/Ctrl+/` om ze samen te bewerken (bulk);
     - in de peek-weergave ga je naar vorige en volgende met `Ctrl(+Shift)+K/J`.
10. **Automatisering:** Custom Agents op schema of trigger. Bij de lancering heetten die "coming soon" [54].
11. **AI in de UI:**
    - Agents met een instructiepagina als geheugen [54].
    - AI schrijft formules uit gewone taal [54].
    - Enterprise krijgt Notion Agent, Custom Agents en Enterprise Search (beta) [38].
12. **Licentie:** commercieel.
13. **Prijs (gezien 2026-12, EUR):**
    - Free.
    - Plus: €9,50 per seat per maand.
    - Business: €19,50.
    - Enterprise: op maat [38].
14. **Sterk:** weergaven als gedeelde of persoonlijke objecten en bulkbewerking via het toetsenbord.
15. **Beperkingen:**
    - Of `⌘K` een zoekvenster opent of een link toevoegt, hangt af van de context (geselecteerde tekst) [49].
    - Of de AI in een zijbalk of chat zit, staat niet in de release [54].
16. **Interessant voor NEXORA:**
    - bij elk filter kiezen tussen "voor mij" en "voor iedereen";
    - bulkbewerking met één toets op een selectie;
    - peek met vorige en volgende.
17. **Bronnen:** [21][38][49][54]

### 2.7 Portainer

1. **Naam:** Portainer (Business Edition; Community Edition bestaat volgens de repo [53]).
2. **Website:** portainer.io
3. **Categorie:** beheer van containers en Kubernetes.
4. **Doelgroep:** ops-teams en MKB die Docker, Podman, Kubernetes of edge-omgevingen draaien.
5. **Belangrijkste functies:**
   - Een home-overzicht van omgevingen.
   - Docker-, Swarm-, K8s- en Azure-beheer per omgeving [17][53].
   - Een indicator voor image-updates [55].
6. **Onderscheidend:**
   - De statusbadge verschilt per agenttype: "Up/Down" tegenover "Heartbeat/Down" voor Edge-agents [17].
   - De image-indicator kent drie toestanden [55]:
     - groen vinkje: actueel;
     - oranje kruis: update beschikbaar;
     - grijs streepje: "couldn't determine".
7. **Technische architectuur:** een React-frontend. Het pad `app/react/sidebar` toont platformspecifieke sub-zijbalken voor Docker/Podman, Kubernetes en Azure [53].
8. **API en integraties:** niet onderzocht.
9. **Dashboard- en UX-structuur:**
   - **Home (STS)** [17]:
     - een gegroepeerd kaartenoverzicht van omgevingen;
     - een kopbalk met live gezondheidsverdeling, waarin "unassigned" omgevingen expliciet staan;
     - een klik op een segment van de kopbalk filtert de lijst en vervangt bestaande filters;
     - zoeken op naam;
     - filters op Group, Platform en Health;
     - sorteren op Age;
     - per kaart: containers, nodes, GPU, CPU en geheugen;
     - acties per kaart: bewerken, instellingen, certificaat, kubeconfig.
   - **Omgevingswissel** [53]:
     - de zijbalk toont het actieve platformicoon en de omgevingsnaam (afgekapt; de volledige naam via title en aria-label);
     - een X-knop "Clear environment" gaat terug naar home;
     - zonder keuze staat er "None selected";
     - de code bevat geen online/offline-indicator in de zijbalk.
   - **Containerlijst:** een zoekvak en een herlaadknop die alle image-checks opnieuw uitvoert [55]. Bulkacties en tabelinstellingen zijn [Niet publiek gedocumenteerd] in de geraadpleegde pagina.
   - **Ondersteuning:** een `?`-icoon opent de bijbehorende docs-sectie, een robot-icoon de AI-chatbot, en een klik op het versienummer toont de builddetails [17].
10. **Automatisering:** niet onderzocht.
11. **AI in de UI:** een AI-chatbot (robot-icoon) op home [17].
12. **Licentie:** open-source CE (publieke repo [53]) plus de commerciële Business Edition.
13. **Prijs (gezien 2026-12):**
    - Per node, niet per seat.
    - Starter: $1.045/jaar (5–15 nodes).
    - Scale: $2.095/jaar.
    - Enterprise: op maat.
    - "Start free" voor 3 nodes [35].
14. **Sterk:** eerlijke statussemantiek (onbekend, heartbeat) en een gezondheidsbalk die je als filter kunt gebruiken.
15. **Beperkingen:**
    - Kaartrasters op home.
    - Geen status van de actieve omgeving in de zijbalk [53].
    - Weinig gedocumenteerde tabel-UX [55].
16. **Interessant voor NEXORA:**
    - drie toestanden (ok / probleem / onbekend);
    - een heartbeat-label per agenttype;
    - een gezondheidsbalk die klikbaar filtert, wat past als segment in de consoleband.
    - **Conflict:** het kaartraster (Meetstaat: "witte kaarten met dezelfde vorm" niet).
17. **Bronnen:** [17][35][53][55]

### 2.8 Retool

1. **Naam:** Retool.
2. **Website:** retool.com
3. **Categorie:** low-code bouwer voor interne tools.
4. **Doelgroep:** interne-toolteams en operations.
5. **Belangrijkste functies:**
   - Apps met een Table-component [18].
   - Resource-omgevingen [19].
   - Workflows en AI-credits [36].
6. **Onderscheidend:**
   - De omgeving hangt aan de resource en niet aan de app. Wisselen verandert alleen de credentials [19].
   - Elke omgeving heeft een verplichte unieke naam en weergavekleur [19].
7. **Technische architectuur:**
   - Resources per omgeving.
   - `useEnvironment`-hook (apps), `retoolContext.environment` (classic) [19].
8. **API en integraties:** resources (databases en API's) met per-omgeving-configuratie [19].
9. **Dashboard- en UX-structuur:**
   - **Table** [18]:
     - kolomformaten (tags, checkboxes) en eigen kolommen;
     - kolomsamenvattingen (aggregaties);
     - kolommen verbergen via het kolommenu;
     - sorteren;
     - bewerkbare cellen en rijen toevoegen;
     - groeperen per kolom;
     - uitklapbare rijen met componenten;
     - rij-actieknoppen bij hover;
     - toolbar-knoppen;
     - rij- en celselectie;
     - (standaard)filters en zoeken;
     - paginering aan client- of serverzijde;
     - rijen downloaden;
     - vaste of dynamische rijhoogte.
   - **Omgevingswissel** [19]:
     - een selector in de statusbalk;
     - de preview herstart na bevestiging;
     - wisselen naar een omgeving waarin een gebruikte resource niet geconfigureerd is, kan niet;
     - `?_environment=staging` in de URL;
     - publieke links gaan standaard naar productie.
10. **Automatisering:** Workflows; Free heeft 500 runs per maand [36].
11. **AI in de UI:** AI-credits (250 per maand op Free) [36]. De UI-details heb ik niet onderzocht.
12. **Licentie:** commercieel (cloud of self-hosted) [36].
13. **Prijs (gezien 2026-12, EUR):**
    - Team: builder €9 / gebruiker €5 (jaarlijks).
    - Business: €46 / €14.
    - Free heeft alleen productie.
    - Auditlogs vanaf Business [36].
14. **Sterk:** een volledige set tabelfuncties en omgeving als expliciete, bevestigde wissel.
15. **Beperkingen:**
    - Rij-acties alleen bij hover [18]; dat is een toegankelijkheidsrisico [Hypothese].
    - Filters werken niet samen met paginering aan serverzijde [Zoeksnippet].
16. **Interessant voor NEXORA:**
    - een bevestigde omgevingswissel;
    - omgeving in de URL;
    - kolomsamenvattingen onder tabellen;
    - uitklapbare rijen als lichte disclosure.
17. **Bronnen:** [18][19][36]

### 2.9 ServiceNow (Next Experience, Workspaces)

1. **Naam:** ServiceNow AI Platform, Next Experience UI, Configurable Workspace, Service Operations Workspace (SOW).
2. **Website:** servicenow.com
3. **Categorie:** ITSM, ITOM en enterprise-workflowplatform.
4. **Doelgroep:** servicedesk-agents, IT-operators en enterprise-IT.
5. **Belangrijkste functies:**
   - Unified Navigation [15].
   - Workspaces (landingspagina, lijst, record, dashboards) [16].
   - SOW voor ITOM, met alertlijsten [50].
   - Otto/Now Assist [15].
6. **Onderscheidend:**
   - Workspaces bundelen "één gefocuste werkplek voor een hele taak", van case ontvangen tot sluiten [16].
   - De toegankelijkheidsvoorkeuren zijn het breedst gedocumenteerd [14].
7. **Technische architectuur:**
   - Pagina's in UI Builder, opgebouwd uit Next Experience Components [16].
   - Het Horizon-designsysteem; horizon.servicenow.com gaf 403.
8. **API en integraties:** niet onderzocht. SOW ITOM heeft een "Integrations Launchpad" [50].
9. **Dashboard- en UX-structuur:**
   - **Globale kop (Zurich)** [15]:
     - menu's All, Favorites, History, Workspaces (alleen bij toegang), Admin;
     - een "contextual app pill" met ster;
     - globaal zoeken;
     - een filterveld dat ontbrekende letters tolereert, waarin `naam.list` direct een lijst opent;
     - een scope-icoon dat rood wordt buiten Global;
     - een meldingenmenu;
     - het sneltoetsenvenster via `⌘/Ctrl+/`.
   - **Werkruimte** [16]:
     - lijsten en formulieren;
     - een recordpagina met activiteitenstroom, compose-gebied en een "tabs sidebar" (o.a. Agent Assist en formuliersjablonen);
     - een zijpaneel met gerelateerde records als kaarten, met een knop om de volledige lijst in een tweede tab te openen [Zoeksnippet: Horizon/docs];
     - meerdere lijsten in workspace-tabs openen via sneltoets of contextmenu [Zoeksnippet].
   - **SOW ITOM (Yokohama)** [50]:
     - zijbalk met Home, List, Express List, Integrations Launchpad, Alert automations en AIOps Dashboards;
     - Home toont: aan mij toegewezen alerts, teamalerts, niet-toegewezen teamalerts, gemonitorde services en open alerts;
     - een tabel "Alerts Assigned to You" (nummer, tijd, beschrijving, prioriteitsgroep, severity, bron, CI, state, node, metric, laatst bijgewerkt);
     - de tabs Lists en My Lists.
     - De Express List werkt live bij en je kunt herstelacties direct vanuit de lijst uitvoeren [Zoeksnippet].
   - **Toegankelijkheid** [14]:
     - sneltoetsen (Washington DC) en eigen sneltoetsen (Yokohama);
     - "Reduce the motion of animations";
     - "Replace colors with patterns in charts";
     - "Enable data table for charts";
     - "Show all buttons without hover";
     - "Do not auto-dismiss page alerts";
     - focus op tekst met een tooltip.
10. **Automatisering:** Alert automations (negeren, verrijken, groeperen, reageren) [50].
11. **AI in de UI:**
    - Een Otto-paneel (standaard of breed) voor samenvattingen en resolutienotities [15].
    - Now Assist-alertanalyse [Zoeksnippet].
    - Spraakinvoer voor Now Assist [14].
12. **Licentie:** commercieel.
13. **Prijs:** geen publieke prijslijst geraadpleegd [Niet publiek gedocumenteerd].
14. **Sterk:**
    - startpagina's per persona met "voor mij / mijn team / niet toegewezen";
    - het filterveld als navigator;
    - toegankelijkheid als gebruikersvoorkeur.
15. **Beperkingen:**
    - Configuratie per release verschilt sterk (Xanadu, Yokohama, Zurich, Australia).
    - De ontwerpdocumentatie (Horizon) is niet vrij te lezen (403).
    - "Polaris" kwam in geen enkele geraadpleegde bron voor; Next Experience is de huidige naam [Niet publiek gedocumenteerd].
16. **Interessant voor NEXORA:**
    - de verdeling "voor mij / team / niet toegewezen" voor Alerts en Risico's;
    - een zijpaneel met gerelateerde records;
    - grafiek → datatabel;
    - knoppen zonder hover;
    - een tolerant filterveld.
17. **Bronnen:** [14][15][16][50]

---

## 3. Ontdekte minder bekende producten

### 3.1 Tailscale admin console

1. Tailscale. 2. tailscale.com. 3. Mesh-VPN en zero-trust-netwerk. 4. IT en DevOps, van persoonlijk tot enterprise.
5. **Functies:** de Machines-lijst met filters en zoeken [28].
6. **Onderscheidend:** de filters zijn een kleine querytaal die in de URL staat (`?q=…`) [28].
7. Niet onderzocht.
8. Niet onderzocht.
9. **UX (Machines)** [28]:
   - **Filters:** Property, Last seen, Managed by, Shared, Disabled, Version, OS, OS Version, Auto-update en Posture Identity.
   - **Syntax:**
     - `lastseen:>3h`;
     - `lastseen:connected`;
     - `property:ephemeral-node lastseen:<5d` (AND);
     - `managedby:alice@…,bob@…,tag:builder` (OR binnen één sleutel);
     - `version:=1.32.2`.
   - Multi-select kan alleen bij Managed by en OS.
   - Elke filterchip heeft een eigen X, en het zoekveld heeft een X om alles te wissen.
   - De vrije zoektekst doorzoekt naam, host, Tailscale-IP, gebruiker, OS en versie. Hij is hoofdletterongevoelig en zoekt op deelwoorden, met één vrije zoekterm tegelijk.
   - Een gefilterde weergave deel je door de URL te kopiëren.
   - Laatst gevalideerd: 2026-01-05.
10. Niet onderzocht. 11. Niet gevonden. 12. Commercieel. Of de client open source is, heb ik niet geverifieerd.
13. **Prijs (2026-12):**
    - Personal: $0 (6 gebruikers).
    - Standard: $8/gebruiker/maand.
    - Premium: $18.
    - Enterprise: op maat.
    - Apparaten zijn onbeperkt [41].
14. **Sterk:** de syntax lees je als tekst en bedien je als chips, zonder aparte "opgeslagen weergaven".
15. **Beperkingen:** geen opgeslagen weergaven of export in de filterdocs [28].
16. **Voor NEXORA:**
    - Bijna één-op-één toepasbaar op de inventaris: `os:windows lastseen:>1d subnet:… tag:…`.
    - "Last seen" als filter op heartbeat-toestand.
17. **Bronnen:** [28][41]

### 3.2 Sentry

1. Sentry. 2. sentry.io. 3. Foutmonitoring en applicatieprestaties. 4. Ontwikkelteams.
5. **Functies:** Issues-feed, zoeken, Issue Views en Seer (AI) [29][40][47].
6. **Onderscheidend:** Issue Views tonen een **paarse stip** bij niet-opgeslagen wijzigingen, met "Save", "Save as new view" en "Reset" [29].
7. Niet onderzocht.
8. "Saved Searches" is verouderd en wordt omgezet naar Issue Views [Zoeksnippet].
9. **UX:**
   - Een view bewaart query, sortering, project, omgeving en tijdsbereik [29].
   - Views met een ster staan in de zijbalk en zijn met een greep te herschikken [29].
   - Alle views zijn zichtbaar in de organisatie. Alleen de maker en admins/managers mogen bewerken [29].
   - Als een view filtert op projecten waar je geen toegang toe hebt, zie je die issues niet [29].
   - Zoekbalk (⚠ 2024-09) [47]:
     - een filtermenu met categorieën;
     - preciezere autocomplete;
     - aggregaatfilters met ingebouwde documentatie;
     - zoekgeschiedenis;
     - volledig met toetsenbord óf muis.
   - De Issue Views-pagina is bijgewerkt op 2026-12-08 [29].
10. Seer Autofix-automatiseringen [40].
11. **AI in de UI:** Seer, met agentgesprekken en Autofix; per gebruik betaald, $5 tegoed op Team en Business [40].
12. Commercieel. Of Sentry open source is, heb ik hier niet geverifieerd.
13. **Prijs (2026-12):**
    - Developer: $0.
    - Team: $26/maand (jaarlijks) of $29.
    - Business: $80 of $89.
    - Plus gebruik [40].
14. **Sterk:** een levenscyclus van views (bewerkt, opslaan, opslaan als, reset).
15. **Beperkingen:** geen documentatie van sneltoetsen gevonden [Niet publiek gedocumenteerd].
16. **Voor NEXORA:** het patroon "gewijzigd" plus opslaan, opslaan als en terugzetten voor weergaven op Alerts en Inventaris. In Meetstaat geef je dat aan met icoon en woord, niet met alleen een kleurstip.
17. **Bronnen:** [29][40][47]

### 3.3 Cloudflare dashboard

1. Cloudflare dashboard. 2. cloudflare.com. 3. Netwerk-, beveiligings- en ontwikkelplatform. 4. Van MKB-websites tot enterprise.
5. **Functies:** quick search [46]; een in 2026 samengevoegde navigatie voor Zero Trust en het hoofddashboard [27].
6. **Onderscheidend:** zoekresultaten zijn gegroepeerd per scope: "websites", "website-only products" en "account-wide products". Je kunt eerst de site of eerst het product kiezen [46].
7. Niet onderzocht. 8. Niet onderzocht.
9. **UX:**
   - `Ctrl/⌘+K` of een vergrootglas in de bovenbalk. Resultaten verschijnen na elke toetsaanslag (⚠ 2022-09; pagina gewijzigd in 2026-07) [46].
   - Bij de lancering waren er geen recente zoekopdrachten, en geen resultaten voor objecten zoals DNS-records of IP's [46].
   - Op 2026-10-12 werd de navigatie samengevoegd: Zero Trust-producten zitten nu in de primaire navigatie, met hernoemde groepen ("Traffic Controls") [27].
   - Een accountwisselaar bovenaan de zijbalk [Zoeksnippet, 2023].
10–11. Niet onderzocht. 12. Commercieel. 13. Niet onderzocht.
14. **Sterk:** zoeken langs twee assen (object × product).
15. **Beperkingen:** zoeken dekte geen configuratieobjecten [46], terwijl die voor een beheertool juist cruciaal zijn.
16. **Voor NEXORA:**
    - Zoekresultaten groeperen per scope: Apparaten, Software, Pagina's, Acties.
    - Zoeken op site of locatie gevolgd door een product of functie: "kantoor-Utrecht → monitoring" [Hypothese].
17. **Bronnen:** [27][46]

### 3.4 incident.io

1. incident.io. 2. incident.io. 3. Incidentmanagement, on-call en statuspagina's. 4. Engineering- en ops-teams.
5. **Functies:** incidenten, on-call, Catalog en statuspagina's [42][60].
6. **Onderscheidend:** de Catalog modelleert systemen, features en eigenaarteams. Alerts worden op eigenaarschap gerouteerd en kanalen nodigen automatisch de juiste mensen uit [60].
7. Niet onderzocht.
8. Synchroniseert de catalog vanuit Cortex of OpsLevel en gekoppelde tools [60].
9. **UX** (UI-refresh 2024-06-04, ⚠) [30]:
   - een inklapbare zijbalk;
   - eenvoudigere paginakoppen;
   - incidentkaarten die je snel scant, met extra details pas bij hover;
   - duidelijkere badges en iconen voor status en severity;
   - filterpopovers met checkboxes voor meerdere waarden;
   - grotere, gevulde iconen die op klein formaat leesbaar blijven.
10. **Automatisering:** workflows op eigenaarschap. Onderhoudsvensters zitten in Pro [42].
11. **AI in de UI:** "Catalog AI" helpt bij het opzetten van catalogustypes [60].
12. Commercieel.
13. **Prijs (2026-12):**
    - Basic: gratis.
    - Team: $15/gebruiker (jaarlijks) of $19.
    - Pro: $25.
    - On-call: +$10/+$20 [42].
14. **Sterk:** eigenaarschap als ruggengraat van filters en routing.
15. **Beperkingen:** details op hover (toegankelijkheid). De refresh is ouder dan 18 maanden.
16. **Voor NEXORA:**
    - "Eigenaar" of "team" per apparaat als filter- en routeringsas voor alerts en risico's.
    - Multi-select-filterpopovers.
17. **Bronnen:** [30][42][60]

*Niet onderzocht wegens tijdsbudget: Better Stack, PostHog, Axiom, Plane en Attio.*

---

## 4. Patronen

### 4.1 Gedeelde patronen (in ≥3 producten)

| Patroon | Producten (bewijs) | Relevantie voor NEXORA |
|---|---|---|
| Commandomenu / zoeken via ⌘/Ctrl+K | Linear [51], Raycast [7], Grafana [12], Notion [49], Cloudflare [46], Vercel [Zoeksnippet] | Bestaat al. Uitbreiden met acties per resultaat en recente items |
| Overzicht van sneltoetsen (`?` of `⌘/`) | Linear [51], Grafana [12], ServiceNow [15], Datadog [6] | Ontbreekt [Hypothese] |
| Opgeslagen of gedeelde weergaven | Datadog [6], Notion [21], Sentry [29], Linear [25][26], ServiceNow "My Lists" [50] | Hoog: URL-filters bestaan al |
| Filters en tijd in de URL, deelbaar | Linear [25], Grafana [12][59], Tailscale [28], Notion [21], Retool [19], Sentry [29] | Gedeeltelijk aanwezig (inventaris) |
| Gestructureerde filtertaal of operatoren | Tailscale [28], Sentry [47], Linear [25], Grafana-tijdsyntax [12] | Filterbalk uitbreiden |
| Inklapbare of verbreedbare zijbalk | Vercel [3], incident.io [30], Grafana [12], Portainer [53], Linear [1] | Navigatie ligt vast; alleen styling |
| Werkruimte-, tenant- of omgevingscontext in de chrome | Linear [5], ServiceNow [15], Portainer [53], Retool [19], Vercel [3] | Organisatie en demo-sandbox |
| Eén gedeelde tijd voor meerdere grafieken | Grafana [11][12], Datadog [9][10], Linear-dashboards (filters erven) [26] | Monitoring, apparaatdetail |
| Auto-refresh of live met pauze | Datadog [6][9], Grafana [11][12], ServiceNow Express List [Zoeksnippet], Linear-sync [52] | `useLive` bestaat al |
| Versiegeschiedenis en herstel | Datadog dashboards en notebooks [6][10], Grafana (restore deleted) [Zoeksnippet] | Auditlog en tijdlijn bestaan al |
| Toegankelijke grafiekkleuren, patronen of datatabel | Datadog [44], ServiceNow [14], Grafana (gepland) [56] | Gedeeltelijk (§13) |
| Contrast- of high-contrast-optie | Linear [1], Datadog [44], ServiceNow (Theme Builder) [14] | Nog niet als voorkeur |
| Beweging beperken | ServiceNow [14], Grafana [57] | Controleren |
| Rij-acties bij hover | Retool [18], incident.io [30] | ⚠ Conflict met toegankelijkheid; liever zichtbaar of via toetsenbord |
| Contextuele AI-assistent (paneel of chat) | Datadog [58], ServiceNow [15], Grafana [13], Portainer [17], Vercel [24], Linear [25], Notion [54] | De alleen-lezen-assistent bestaat al |
| Drill-down van grafiek of segment naar gefilterde lijst | Linear-dashboards [26], Portainer-gezondheidsbalk [17], Datadog notebooks (zoomen naar globale tijd) [10] | Consoleband → Inventaris/Alerts |
| Bulkselectie en -acties | Retool [18], Notion [49], Linear-inbox [31] | Alerts, Inventaris |

### 4.2 Zeldzame of onderscheidende patronen

- **Conditionele secties, en verbergen bij "geen data"** (Grafana) [4]. Verder nergens zo expliciet.
- **Variabelen per sectie**: tabs met eigen filters (Grafana) [4].
- **Markering voor niet-opgeslagen view, plus "Save as new" en "Reset"** (Sentry) [29].
- **Snapshots van grafiekbeelden met een vast bereik** (Datadog) [10].
- **"Onbekend" als eigen toestand** (grijs streepje) **en "Heartbeat" als statuswoord per agenttype** (Portainer) [17][55].
- **Een kopbalk met gezondheidssegmenten die direct filtert** (Portainer) [17].
- **Projecten als filter: dezelfde pagina op een ander niveau** (Vercel) [3].
- **Primaire, secundaire en tertiaire actietoets per resultaat** (Raycast) [7].
- **Tijdsbereik kopiëren en plakken tussen schermen** met `t+c`/`t+v` (Grafana) [12].
- **Een navigatiefilter dat ontbrekende letters tolereert, plus `naam.list`-afkortingen** (ServiceNow) [15].
- **Een verversritme dat meeschaalt met het tijdsbereik** (Datadog) [9]. **"Auto" kiest het interval op basis van bereik en schermbreedte** (Grafana) [12].
- **Toegankelijkheid als set gebruikersvoorkeuren**: knoppen zonder hover, meldingen niet automatisch sluiten, datatabel voor grafieken (ServiceNow) [14].
- **Een themageneratie met een contrastvariabele** (Linear) [1].
- **Natuurlijke taal die een filter of pagina-URL oplevert** (Linear AI-filters [25], Vercel Navigation Assistant [24]).
- **Een lokaal-eerst sync-engine** (Linear) [52]. Zeldzaam en duur.

### 4.3 Wat goed samengaat

1. **Opgeslagen weergave + URL-state + "gewijzigd"-markering + gestructureerde filtertaal.** De URL is de waarheid, de weergave is een benoemde URL, en de filtertaal maakt de URL leesbaar (Tailscale + Sentry + Linear).
2. **Commandomenu + actiepaneel + `?`-overzicht + G-chords.** Eén toetsenbordmodel, waarbij het commandomenu ook de sneltoetsen leert (Raycast + Linear + Grafana).
3. **Gedeelde tijd + crosshair + tijd in URL + kopiëren en plakken van tijd + live alleen als "nu" in beeld is** (Grafana + Datadog).
4. **"Geen data ≠ 0" + conditionele secties + uitleg waarom** (Grafana + Portainer).
5. **Lijst + zijpaneel + J/K + bulkselectie.** Een werkwachtrij zonder paginawissels (ServiceNow + Linear + Retool).
6. **AI-uitleg + bewijslinks + AI die een zichtbare filterquery schrijft** (Datadog + Linear). De AI doet een voorstel en de mens ziet het als controleerbare query.

---

## 5. UX-feature-kandidaten voor NEXORA

Per kandidaat zijn deze randvoorwaarden steeds gecontroleerd:
- **Meetstaat:** tabellen eerst, geen tellerkaarten als eerste blok, status altijd met icoon en woord, waarden in mono, bewerken achter disclosure, maximaal 2–3 reeksen per grafiek.
- **Navigatie:** de items en logica liggen vast.
- **Projectregels:** `t()` voor teksten, `flashError` en `ActionResult`, `.eq("org_id", orgId)`, RLS.

### K1 — Opgeslagen weergaven in de filterbalk ("Weergaven") — **P0**, M

- **Wat:** een benoemde combinatie van filter, sortering, kolommen en (waar relevant) tijdsbereik per lijst. Persoonlijk of voor de hele organisatie, met de knoppen "Opslaan", "Opslaan als nieuw" en "Terugzetten".
- **Probleem:** engineers stellen dezelfde filters steeds opnieuw in, zoals "offline Windows-servers locatie X" of "kritieke alerts niet toegewezen". Gedeelde werkafspraken leven nu in losse links.
- **Hoe:** een weergave is een benoemde querystring op een route. Wijkt de huidige URL af van de opgeslagen weergave, dan verschijnt de markering "gewijzigd".
- **Producten:** Sentry Issue Views [29], Notion "Save for everyone" [21], Datadog saved views [6], Linear custom views [25], ServiceNow My Lists [50].
- **Wat het interessant maakt:**
  - Sentry heeft een volledige levenscyclus: gewijzigd, opslaan, opslaan als, reset. Weergaven met een ster komen in de zijbalk [29].
  - Notion laat bij elke wijziging kiezen tussen "voor iedereen" en "alleen ik" [21].
- **Binnen NEXORA (Meetstaat):**
  - Een strook weergaven als tabs in mono, direct boven `.filter-bar`. **Niet** in de linkernavigatie, want die ligt vast.
  - "Gewijzigd" verschijnt als klein icoon plus het woord "gewijzigd", niet als alleen een gekleurde stip.
  - Beheer (hernoemen, delen, verwijderen) achter `.disclosure`.
  - Een standaardweergave per rol is mogelijk, bijvoorbeeld viewer: "Alleen open alerts".
- **Schermen:** Inventaris, Alerts, Risico's, Software, Geschiedenis, Auditlog en Netwerk.
- **Afhankelijkheden:**
  - Een nieuwe tabel `saved_views` (org_id, owner_id, route, query, shared, position) met RLS.
  - Server Actions met `flashError`.
  - Een versie op het querystring-schema, zodat oude weergaven migreren als filterparameters veranderen.
- **Complexiteit:** M.
- **Risico's:**
  - Gedeelde weergaven tonen per gebruiker andere data door RLS en rollen. Leg dat in de UI uit, zoals Sentry doet [29].
  - Weergaven raken stuk als filterparameters wijzigen.
- **Prioriteit P0:** het meest voorkomende patroon (≥5 producten). Het bouwt direct voort op de bestaande URL-filters en levert dagelijkse tijdwinst in alle lijstschermen.

### K2 — Eerlijke afwezigheid: "geen data", nul, onbekend en n.v.t. — **P0**, S–M

- **Wat:** één consistente weergave van waarden in tabellen, `.facts`, de consoleband en grafieken. Er zijn vier betekenissen:
  - gemeten 0 → `0` in mono;
  - geen meting in dit bereik → "–" plus "geen meting";
  - bron niet bereikbaar of onbekend → icoon plus "onbekend" en "sinds 14:02";
  - niet van toepassing → "n.v.t.".
- **Probleem:** bij monitoring met rollups en heartbeats lijkt een gat in de data op "0 % CPU" of op "alles goed". Dat leidt tot verkeerde conclusies.
- **Hoe:**
  - De API levert `null` met een reden in plaats van 0.
  - Een gedeelde `Value`-component kiest de juiste weergave.
  - Grafieken tekenen gaten en interpoleren niet. Een grafiekkop toont "geen data sinds hh:mm" in plaats van een laatste waarde.
- **Producten:**
  - Grafana "No value" (standaard "–") [45], een rij verbergen bij geen data [4] en "now delay" tegen nulls [11].
  - Portainer met een grijs streepje voor "couldn't determine" [55] en "Heartbeat/Down" [17].
  - Tailscale met `lastseen:connected` [28].
- **Wat het interessant maakt:** Portainer maakt "onbekend" tot een volwaardige derde toestand naast ok en probleem. Grafana maakt de lege weergave configureerbaar.
- **Binnen NEXORA:**
  - Past precies op §7 en §13 (status met icoon en woord, waarden in mono).
  - "Onbekend" krijgt een eigen neutraal icoon en woord, nooit alleen grijs.
  - In de consoleband: "3 apparaten zonder heartbeat" als woord plus aantal, zonder tellerkaart.
- **Schermen:** Overzicht (consoleband), Monitoring, apparaatdetail (`.kv`), Inventaris (kolommen laatst gezien en CPU), Netwerk (SNMP) en Risico's.
- **Afhankelijkheden:**
  - Rollup-queries moeten lege buckets als `null` teruggeven.
  - Heartbeat-toestanden bestaan al.
  - i18n-teksten.
- **Complexiteit:** S voor de component, M als rollup-API's aangepast moeten worden.
- **Risico's:** inconsistentie als niet alle schermen meegaan. Daarom één component plus lintregel [Hypothese].
- **Prioriteit P0:** het raakt de juistheid van monitoring. Het is goedkoop en voorkomt foute beslissingen.

### K3 — Commandomenu met actiepaneel, recente items en zoeken op identificatie — **P1**, M

- **Wat:** de bestaande Ctrl/⌘K-zoek uitbreiden.
  - **Actiepaneel per resultaat:** Enter is de primaire actie, Ctrl/⌘+Enter de secundaire, en Ctrl/⌘K binnen het resultaat toont alle acties.
  - **Recente items en zoekgeschiedenis:** `↑` bovenaan.
  - **Exacte treffers eerst:** IP, MAC en serienummer.
  - **Groepen:** Apparaten / Software / Alerts / Pagina's / Acties.
- **Probleem:** zoeken brengt je nu naar een pagina, maar de volgende stap vraagt opnieuw klikken. Veelgebruikte objecten moet je steeds opnieuw zoeken.
- **Hoe:**
  - Het resultaattype bepaalt de actielijst. Een apparaat heeft bijvoorbeeld: Openen, In topologie tonen, Geschiedenis, IP kopiëren, Onderhoud plannen.
  - De lijst wordt gefilterd op rol, net als de huidige `roles` in `search.ts`.
- **Producten:**
  - Raycast-actiepaneel en primaire, secundaire en tertiaire toetsen, met zoekgeschiedenis [7].
  - Linear: Cmd+K voor pagina's en acties, en zoeken op ID [51].
  - Notion: "jump to recently viewed" [49].
  - Cloudflare: groepen per scope [46].
  - ServiceNow: een filter dat ontbrekende letters tolereert [15].
- **Wat het interessant maakt:** het actiepaneel maakt van zoeken een manier om te handelen zonder dat er een extra scherm nodig is.
- **Binnen NEXORA:**
  - Resultaatregels zoals `.data-table`-rijen: IP en serienummer in mono, status met icoon en woord.
  - Geen grote iconen.
  - Muterende acties (bevestigen, onderhoud) openen een bevestigingsstap in het palet, wat lijkt op een disclosure.
- **Schermen:** alle schermen. Vooral Inventaris, Alerts en Topologie (naar node springen).
- **Afhankelijkheden:**
  - Het bestaande zoek-endpoint krijgt resultaattypes en actiedefinities.
  - Recente items per gebruiker (localStorage of een tabel).
  - Server Actions die `ActionResult` teruggeven.
- **Complexiteit:** M.
- **Risico's:**
  - Te veel acties maken het palet traag of onoverzichtelijk.
  - Een muterende actie via het palet moet even goed gecontroleerd en geaudit worden als via het scherm.
- **Prioriteit P1:** het palet bestaat al. Dit is een hefboom met hoge waarde, maar niet essentieel.

### K4 — Toetsenbordlaag: `?`-overzicht, G-chords en J/K in tabellen — **P1**, M

- **Wat:**
  - `?` opent een overzicht van sneltoetsen per scherm.
  - `G` dan een letter navigeert naar een hoofdscherm.
  - In tabellen: `J`/`K` om rijen te kiezen, `Enter` om te openen, `X` om te selecteren, en op Alerts `A` voor bevestigen (rolgebonden).
  - Een instelling om sneltoetsen met één letter uit te zetten.
- **Probleem:** power users (engineers) werken veel in lijsten. Muisbediening is traag en vermoeiend.
- **Producten:**
  - Linear: `G I`, `G M`, `?`, en in de inbox `J/K`, `U`, `H` [51][31].
  - Grafana: `?`, `d+k`, `e`/`v` op het gefocuste panel [12]. Paneelsneltoetsen werken sinds 2024 ook op toetsenbordfocus [57].
  - ServiceNow: `⌘/Ctrl+/` en eigen sneltoetsen, die je eerst moet aanzetten [15][14].
  - Raycast: Vim- en Emacs-bindingen [7].
- **Wat het interessant maakt:**
  - Linear repareerde in 2026 sneltoetsen voor niet-US-toetsenborden [2]. Dat is relevant voor Nederlandse en Belgische layouts (AZERTY bij Vlaamse klanten [Hypothese]).
  - ServiceNow maakt sneltoetsen opt-in [14].
- **Binnen NEXORA:**
  - Het overzicht als `.settings-row`-tabel met `kbd` in mono.
  - De geselecteerde rij krijgt een duidelijke focusrand (haarlijn plus accent, geen gloed).
  - De letters zijn gelijk in NL en EN; de labels gaan via `t()`.
- **Schermen:** alle lijsten, Overzicht en Topologie (`F` om te passend te maken [Hypothese]).
- **Afhankelijkheden:**
  - Een centrale hotkey-registry die invoervelden respecteert.
  - Focusbeheer in `.data-table`.
  - Een voorkeur in Instellingen → Weergave.
- **Complexiteit:** M.
- **Risico's:**
  - Conflicten met screenreader- en browsertoetsen.
  - WCAG 2.1 SC 2.1.4 (sneltoetsen met één teken moeten uit te zetten of aan te passen zijn). Dat is kennis van de norm; de normtekst heb ik in dit onderzoek niet geopend.
- **Prioriteit P1:** hoge waarde voor de kerndoelgroep (engineers), en het versterkt K3 en K8.

### K5 — Gedeelde tijdas: crosshair-sync, slepen om te zoomen en tijd in de URL — **P1**, M

- **Wat:** op Monitoring en apparaatdetail:
  - één tijdsbereik voor alle grafieken;
  - een haarlijn bij hover op dezelfde tijd in alle grafieken, met de waarden van dat moment in elke grafiekkop;
  - slepen om in te zoomen, dubbelklik om uit te zoomen;
  - `van`/`tot` in de URL;
  - "tijd kopiëren" en "tijd plakken" tussen schermen.
- **Probleem:** correlatie tussen bijvoorbeeld CPU, geheugen en een heartbeat-gat kost nu losse grafieken en losse tijdkiezers. Links naar "het moment van de storing" zijn niet te delen.
- **Producten:**
  - Grafana: Shared crosshair en tooltip [11]; slepen om te zoomen, `t-`, `t+c`/`t+v`, en `from`/`to` in de URL [12]; live verversen alleen als het bereik "nu" bevat [11].
  - Datadog: zoomen in een notebookgrafiek verandert de globale tijd, per grafiek los te koppelen [10]; Timeboards tonen één tijdstip [9].
- **Wat het interessant maakt:** Grafana maakt van tijd een overdraagbaar object (URL, klembord). Datadog laat een uitzondering per grafiek toe.
- **Binnen NEXORA:**
  - De tijdkiezer staat in de feitenstrook onder `PageHeader`, in mono.
  - De haarlijn gebruikt de haarlijntoken.
  - Maximaal 2–3 reeksen per grafiek; de waarde in de kop blijft de niet-kleurgebonden aanwijzing (§13).
  - Zodra het bereik in het verleden ligt, pauzeert `useLive` en meldt de kop "live gepauzeerd" (icoon plus woord).
- **Schermen:** Monitoring, apparaatdetail, Alert-detail (bereik rond het alerttijdstip) en Geschiedenis (tijdlijn naar het bereik).
- **Afhankelijkheden:**
  - De grafiekcomponent; waarschijnlijk eigen SVG [Hypothese].
  - Rollup-endpoints die een bereik accepteren.
  - Validatie van URL-parameters.
- **Complexiteit:** M.
- **Risico's:**
  - Prestaties bij veel grafieken. Gebruik lazy rendering, zoals Vercel met IntersectionObserver [20].
  - Tijdzones: NEXORA moet de organisatietijdzone en `t.dateTime` gebruiken.
- **Prioriteit P1:** het kernpatroon van beide observability-leiders en direct nuttig bij alerts. Het is wel een uitbreiding, niet essentieel voor de basis.

### K6 — Contextpaneel ("Inzage") naast lijsten — **P1**, M–L

- **Wat:** selecteer je een rij in Alerts, Inventaris of Risico's, dan opent rechts een paneel. Daarin staan:
  - `.facts` (apparaat, IP in mono, laatste heartbeat, eigenaar);
  - een korte `.feed` (laatste gebeurtenissen);
  - afhankelijkheden en impact uit de topologie;
  - acties achter `.disclosure`.

  `J`/`K` schuift de selectie door terwijl het paneel open blijft.
- **Probleem:** bij triage wissel je nu steeds tussen lijst en detail. Je verliest daarbij je plek en je filters.
- **Producten:**
  - ServiceNow: een tabs-zijbalk op de recordpagina [16] en gerelateerde records als kaarten in een zijpaneel [Zoeksnippet].
  - Linear: split view [1].
  - Notion: peek met vorige en volgende [49].
  - Grafana: een zijbalk die in bewerkmodus vastzit en in kijkmodus zweeft [4].
- **Wat het interessant maakt:** ServiceNow verdeelt het werk: de lijst om te kiezen, het paneel voor context en de volledige pagina voor diepe bewerking.
- **Binnen NEXORA:**
  - Het paneel is een vlak `--sf`-paneel met haarlijn, zonder schaduw.
  - Tot 860 px wordt het een gewone route (de navigatie is daar een strook).
  - In de URL: `?inzage=<id>`, zodat je het kunt delen.
- **Schermen:** Alerts (grootste winst), Inventaris, Risico's en Automatisering (voorstellen beoordelen).
- **Afhankelijkheden:**
  - Bestaande detail-loaders.
  - Next.js-routepatronen (parallel of intercepting routes) [Hypothese].
  - Topologie-impactquery.
- **Complexiteit:** M–L.
- **Risico's:**
  - Te veel informatie in een smal paneel.
  - Dubbel onderhoud tussen paneel en detailpagina. Hergebruik daarom de componenten.
- **Prioriteit P1:** grote winst voor de werkstroom rond alerts.

### K7 — Gestructureerde filtertaal met chips in de filterbalk — **P1**, M–L

- **Wat:** de filterbalk accepteert tokens zoals:

  ```
  status:offline  os:windows  laatst:>3u  subnet:10.0.4.0/24  locatie:utrecht,amersfoort
  ```

  Elk token wordt een chip met een eigen ×. Een komma betekent OR binnen een sleutel, een spatie AND tussen sleutels. Autocomplete stelt sleutels en waarden uit de eigen organisatie voor, met zoekgeschiedenis.
- **Probleem:** bij een inventaris met honderden apparaten zijn dropdownfilters traag en kun je ze niet kopiëren of plakken.
- **Producten:**
  - Tailscale: `q=`-syntax `lastseen:>3h`, OR/AND-semantiek, chips [28].
  - Sentry: een filtermenu in categorieën, autocomplete, zoekgeschiedenis en bediening met toetsenbord én muis [47].
  - Linear: `F`, quick filters en operatoren [25].
- **Wat het interessant maakt:** Tailscale bewijst dat een kleine, leesbare syntax genoeg is voor een admin-console met apparaten. Dat is NEXORA's domein.
- **Binnen NEXORA:**
  - De chips staan in mono in `.filter-bar`.
  - De bestaande dropdowns blijven als "bouwer" die tokens schrijft.
  - Sleutels zijn tweetalig (aliassen `last`/`laatst`), maar de URL gebruikt één canonieke vorm.
- **Schermen:** Inventaris, Software, Alerts, Risico's, Auditlog en Geschiedenis.
- **Afhankelijkheden:**
  - Een gedeelde parser voor server en client.
  - Mapping naar Supabase-queries, altijd met `.eq("org_id", orgId)`.
  - Invoervalidatie: whitelist van sleutels, en CIDR- en datumparsing.
  - Achterwaarts compatibel met de bestaande URL-parameters.
- **Complexiteit:** M–L.
- **Risico's:**
  - Leercurve voor niet-technische viewers. Houd de dropdowns daarom.
  - Mogelijke injectie of zware queries. Gebruik een parser met whitelist en limieten.
- **Prioriteit P1:** sterk passend bij het domein. K1 profiteert ervan, want weergaven worden leesbaar.

### K8 — Bulkselectie en bulkacties — **P1**, M

- **Wat:**
  - Een checkboxkolom in `.data-table`, `Shift`-klik voor een bereik, en `X` via het toetsenbord.
  - Boven de tabel verschijnt een vaste **selectiestrook** (niet zwevend) met "3 geselecteerd" en de acties die bij je rol horen: Bevestigen, Snoozen…, Toewijzen, Onderhoudsvenster, Tag toevoegen.
  - Daarna een resultaat-feed: "2 bevestigd, 1 overgeslagen: al opgelost".
- **Probleem:** bij een alertstorm of een herindeling van de inventaris wordt rij-voor-rij werken onwerkbaar.
- **Producten:**
  - Retool: enkele of meervoudige rijselectie en toolbarknoppen [18].
  - Notion: `⌘/Ctrl+/` op geselecteerde rijen [49].
  - Linear-inbox: alles gelezen of alles gelezen verwijderen [31].
  - incident.io: multi-select met checkboxes [30].
- **Wat het interessant maakt:** Notion maakt bulk een toetsenbordactie. Linear toont dat bulk ook op "alles gelezen" kan werken in plaats van op een selectie.
- **Binnen NEXORA:**
  - Destructieve acties staan achter een disclosure plus bevestiging.
  - Elke actie per item in de auditlog.
  - Status als icoon en woord in de resultaatregel.
  - Acties zijn altijd zichtbaar, niet alleen bij hover (zie K12).
- **Schermen:** Alerts, Inventaris, Risico's en Software (bijv. markeren als goedgekeurd).
- **Afhankelijkheden:**
  - Server Actions met id-lijsten: `.in("id", ids).eq("org_id", orgId)`, met validatie op lengte.
  - Een `ActionResult` dat gedeeltelijk succes kan melden.
  - Een audit-trigger.
- **Complexiteit:** M.
- **Risico's:**
  - Per ongeluk massaal bevestigen. Gebruik bevestiging en een tijdelijke "ongedaan maken" [Hypothese].
  - Prestaties bij grote selecties.
- **Prioriteit P1:** essentieel bij alertstormen. Het is P1 omdat één-voor-één wel werkt en NEXORA zich op het MKB richt.

### K9 — Persoonlijke opvolging: "Voor mij / Mijn team / Niet toegewezen" plus snooze — **P2**, M–L

- **Wat:** een persoonlijke werkwachtrij van alerts, risico's en goedkeuringsvoorstellen die aan jou of je team zijn toegewezen. Met `J`/`K`, snooze (`H`), gelezen of ongelezen, en een prioriteitsfilter.
- **Probleem:** wie moet nu iets doen? Een gedeelde alertlijst maakt verantwoordelijkheid diffuus.
- **Producten:**
  - Linear-inbox: snooze in vrije tijdtaal, Priority-tab [31].
  - ServiceNow SOW Home: "assigned to you / team / unassigned" [50], plus een meldingenmenu in de kop [15].
- **Wat het interessant maakt:** de driedeling van ServiceNow werkt zonder een nieuw object ("inbox"). Het is alleen een weergave.
- **Binnen NEXORA (let op het conflict):**
  - De navigatie-items liggen vast, dus er komt **geen nieuw navigatie-item**.
  - Optie A, zonder conflict: drie vaste weergaven (K1) op Alerts en Risico's, plus een `.feed`-blok "Voor jou" op Overzicht onder de consoleband.
  - Optie B: een meldingenicoon in de bovenbalk. Dat raakt het frame (§14) en vraagt een ontwerpbesluit.
- **Schermen:** Overzicht, Alerts, Risico's en Automatisering (goedkeuringen).
- **Afhankelijkheden:**
  - Toewijzing per alert of risico (bestaat die al? [Niet bekend]).
  - Een snooze-model per gebruiker. Dat verschilt van de alert-snooze die voor iedereen geldt.
- **Complexiteit:** M (optie A) tot L (optie B).
- **Risico's:** verwarring tussen een persoonlijke snooze en een alert-snooze voor de hele organisatie.
- **Prioriteit P2:** waardevol, maar optie A valt grotendeels onder K1.

### K10 — Onderzoeksdossier bij een alert ("Onderzoek") — **P2**, L

- **Wat:** een dossier bij een alert of incident met:
  - grafieken met een vastgezet tijdsbereik, met een snapshot van de rollup-data;
  - notities;
  - gekoppelde gebeurtenissen uit Geschiedenis en Auditlog;
  - een sjabloon (bijv. "Storing", "Nazorg");
  - export.
- **Probleem:** kennis uit een storingsanalyse verdwijnt in chat. Na de retentietermijn zijn de grafieken weg.
- **Producten:** Datadog Notebooks:
  - globale tijd, snapshots voor vaste bereiken, sjablonen (postmortem), opmerkingen in de marge, versiegeschiedenis, PDF [10];
  - Bits genereert notebooks uit een prompt [58].
- **Wat het interessant maakt:** snapshots maken bewijs duurzaam, los van retentie.
- **Binnen NEXORA:**
  - Een `.feed` met `.node`-tijdlijn en ingebedde grafieken (maximaal 2–3 reeksen).
  - Notities in Plex Sans.
  - Geen chatbubbels.
  - Bewerken achter een knop.
- **Schermen:** Alert-detail, Geschiedenis, Risico's (risico onderbouwen) en Auditlog.
- **Afhankelijkheden:**
  - Opslag van snapshots (jsonb).
  - Een rich-texteditor (nieuwe dependency).
  - Exportroute.
  - RLS.
- **Complexiteit:** L.
- **Risico's:**
  - De scope groeit richting incidentmanagement (incident.io-terrein).
  - Opslagkosten.
- **Prioriteit P2:** onderscheidend voor MKB, maar pas zinvol na K2 en K5.

### K11 — Conditionele secties op apparaatdetail: "toon wat er is, verklaar wat ontbreekt" — **P2**, M

- **Wat:** secties op apparaatdetail hangen af van de beschikbare bron:
  - agent: hardware en software;
  - SNMP: interfaces;
  - collector: detectiefeiten.

  Ontbreekt een bron, dan staat er één ingeklapte regel, bijvoorbeeld "SNMP-interfaces — geen bron: SNMP niet ingesteld · Instellen", in plaats van een leeg paneel of nullen.
- **Probleem:** lege panels lijken op een fout of op "niets aan de hand".
- **Producten:**
  - Grafana: conditionele weergave op variabele of queryresultaat, en verbergen bij geen data [4]; voorgestelde dashboards per databron [13].
  - Portainer: kaartmetrieken en sub-zijbalken per omgevingstype [17][53].
  - Datadog: integratie-dashboards pas na installatie [Zoeksnippet].
- **Binnen NEXORA:**
  - `.disclosure`-regels in mono.
  - De link "Instellen" gaat naar Integraties of naar de netwerkscan (EmptyProduction-patroon bestaat al).
- **Schermen:** apparaatdetail, Netwerk en Monitoring.
- **Afhankelijkheden:** bronmetadata per apparaat en K2.
- **Complexiteit:** M.
- **Risico's:** secties die verspringen tussen apparaten maken de oriëntatie lastiger. Houd daarom een vaste volgorde aan.
- **Prioriteit P2:** een logische vervolgstap op K2.
- ⚠ **Conflict:** niet overnemen als vrij versleepbaar widget-dashboard (Datadog/Grafana custom layout). Dat botst met de vaste Meetstaat-opbouw en het verbod op tellerkaarten als eerste blok.

### K12 — Toegankelijkheidsvoorkeuren en grafiekalternatieven — **P1**, S–M

- **Wat:** in Instellingen → Weergave:
  - "Beweging beperken": standaard volgt het `prefers-reduced-motion`;
  - "Grafieken ook als tabel": per grafiek een disclosure "Toon als tabel";
  - "Knoppen altijd tonen": geen acties die alleen bij hover verschijnen;
  - "Meldingen niet automatisch sluiten";
  - "Hoog contrast", inclusief ondersteuning voor `forced-colors`.
- **Probleem:** gebruikers met beperkingen, NOC-schermen en audits (WCAG).
- **Producten:**
  - ServiceNow: beweging, patronen, datatabel, knoppen zonder hover, niet automatisch sluiten [14].
  - Datadog: modi voor protanopie, deuteranopie en tritanopie, hoog contrast en lage verzadiging [44].
  - Grafana: volgt reduced motion [57]; datatabel en paletten gepland [56].
  - Linear: een contrastvariabele [1].
- **Wat het interessant maakt:** ServiceNow maakt toegankelijkheid tot zichtbare voorkeur in plaats van een verborgen compliance-item.
- **Binnen NEXORA:**
  - Rijen in `.settings-row`.
  - Grafiekreeksen zijn al gecontroleerd op kleurenblindheid (§13). De tabel is een extra.
  - Het Vista-thema respecteert al `prefers-reduced-transparency` (§15).
  - Hoog contrast via CSS-variabelen in `globals.css` (projectregel).
- **Schermen:** alle schermen met grafieken (Monitoring, Overzicht, apparaatdetail) en alle tabellen met rij-acties.
- **Afhankelijkheden:** voorkeuren per account (bestaat voor thema en taal), CSS-tokens en grafiekcomponent.
- **Complexiteit:** S–M.
- **Risico's:** een extra themavariant ("hoog contrast") moet door alle vier de thema's heen getest worden.
- **Prioriteit P1:** goedkoop en compliance-relevant. "Toon als tabel" bij grafieken is bovendien een directe WCAG-winst (tekstalternatief) [Hypothese].

### K13 — Organisatie- en omgevingscontext: altijd zichtbaar en veilig wisselen — **P2**, S–M

- **Wat:**
  - De demo-sandbox en de productieorganisatie zijn in het frame altijd te onderscheiden met een mono-label, icoon en woord ("DEMO").
  - Wisselen van organisatie behoudt de huidige pagina, met de filters die voor de nieuwe organisatie geldig zijn.
  - Wisselen vraagt bevestiging als er niet-opgeslagen invoer is.
- **Probleem:** in een multi-tenant-app zijn verwisselingen tussen tenants de duurste fout.
- **Producten:**
  - Retool: een verplichte kleur per omgeving, een bevestigde wissel, en `_environment` in de URL [19].
  - ServiceNow: een rood scope-icoon buiten Global [15].
  - Portainer: actieve omgeving met platformicoon in de zijbalk, en "Clear environment" [53].
  - Vercel: dezelfde pagina op een ander niveau [3].
  - Linear: een werkruimte-dropdown met unieke URL [5].
- **Binnen NEXORA:**
  - De bovenbalk toont al organisatie en omgeving (§14). Dit is versterking, geen nieuw element.
  - **Conflict:** alleen kleur (Retool) mag niet; altijd een woord erbij.
- **Schermen:** het frame (bovenbalk), Toegang en Instellingen.
- **Afhankelijkheden:** sessie- of organisatiecontext en het routing-schema.
- **Complexiteit:** S–M.
- **Risico's:** filterparameters die in de andere organisatie niet bestaan. Laat die vallen met een melding.
- **Prioriteit P2:** waardevol voor MSP-achtige gebruikers met meerdere organisaties [Hypothese]. Voor de meeste gebruikers met één organisatie is het minder relevant.

### K14 — Contextuele AI-uitleg met bewijs, en AI die een zichtbare filter schrijft — **P2**, L

- **Wat:**
  - **Uitleg:** op alert, apparaat of risico opent een knop "Leg uit" de bestaande alleen-lezen-assistent, gevuld met context. Het antwoord bestaat uit `.facts` plus een `.feed`, en elke bewering linkt naar een record (meting, gebeurtenis, auditregel).
  - **Vraag naar filter:** natuurlijke taal, zoals "Windows-servers zonder heartbeat sinds gisteren", wordt omgezet naar filtertokens (K7). Die zijn zichtbaar en bewerkbaar voordat ze worden toegepast.
- **Probleem:** engineers vertrouwen een AI-oordeel zonder bewijs niet, en viewers kennen de filtersyntax niet.
- **Producten:**
  - Datadog Bits: hypothesen met gelinkt bewijs, als benoemde responder; widget selecteren en verfijnen [58].
  - ServiceNow: Otto-paneel met samenvattingen [15].
  - Linear AI-filters [25].
  - Vercel Navigation Assistant past filters toe [24].
  - Grafana Assistant [13].
  - Portainer-chatbot [17].
- **Wat het interessant maakt:** AI levert een controleerbaar artefact (query, links) in plaats van alleen proza.
- **Binnen NEXORA:**
  - Een paneel, geen ronde chatbubbels (Meetstaat).
  - Een AI-label als icoon plus woord.
  - Alleen lezen: acties blijven bij de mens, wat aansluit op de goedkeuring in Automatisering.
- **Schermen:** Alerts, apparaatdetail, Risico's, Assistent en de filterbalk.
- **Afhankelijkheden:**
  - De bestaande assistent.
  - Context ophalen per record met RLS.
  - K7-parser als doelformaat.
- **Complexiteit:** L.
- **Risico's:**
  - Hallucinaties: daarom zijn bewijslinks verplicht en wordt een antwoord zonder bron niet getoond [Hypothese].
  - Kosten.
  - Privacy van tenantdata.
- **Prioriteit P2:** onderscheidend, maar afhankelijk van K7 en van de rijpheid van de assistent.

### K15 — Wandscherm- of kioskmodus voor het overzicht — **P3**, S

- **Wat:** `?kiosk=1` op Overzicht verbergt het frame. Je ziet alleen de consoleband en de tabel met open alerts in groter formaat. Live bijwerken loopt via `useLive`, en `Esc` sluit de modus.
- **Probleem:** een NOC- of servicedeskscherm toont nu de volledige app-chrome.
- **Producten:** Grafana kiosk (`d+k`, `Esc`) [12]; Datadog TV-modus [6]. Publieke Datadog-dashboards verversen elke 30 s [9].
- **Binnen NEXORA:**
  - Dezelfde Meetstaat-componenten, alleen geschaald.
  - Geen animaties.
  - Toegang voor de viewer-rol.
- **Schermen:** Overzicht.
- **Afhankelijkheden:** `useLive` en de bestaande frame-layout.
- **Complexiteit:** S.
- **Risico's:**
  - Sessies die lang open staan (verlopende tokens).
  - Inbranden van het scherm.
- **Prioriteit P3:** een kleine niche. Experimenteel tot klanten erom vragen.

### Prioriteitenoverzicht

| # | Kandidaat | Prio | Complexiteit | Bouwt op |
|---|---|---|---|---|
| K1 | Opgeslagen weergaven | P0 | M | URL-filters |
| K2 | Geen data ≠ 0 ≠ onbekend | P0 | S–M | heartbeat, rollups |
| K3 | Commandomenu met acties en recente items | P1 | M | bestaande Ctrl/⌘K |
| K4 | `?`, G-chords, J/K | P1 | M | K3 |
| K5 | Gedeelde tijdas en crosshair | P1 | M | Monitoring, `useLive` |
| K6 | Contextpaneel "Inzage" | P1 | M–L | detailpagina's |
| K7 | Filtertaal met chips | P1 | M–L | filterbalk, K1 |
| K8 | Bulkacties | P1 | M | Alerts, audit |
| K12 | Toegankelijkheidsvoorkeuren | P1 | S–M | Instellingen → Weergave |
| K9 | Voor mij / team / niet toegewezen | P2 | M–L | K1 |
| K10 | Onderzoeksdossier | P2 | L | K2, K5 |
| K11 | Conditionele secties | P2 | M | K2 |
| K13 | Organisatiecontext en veilig wisselen | P2 | S–M | frame |
| K14 | AI-uitleg met bewijs en AI → filter | P2 | L | assistent, K7 |
| K15 | Kioskmodus | P3 | S | Overzicht |

**Expliciet afgeraden** (conflict met Meetstaat of met de vaste navigatie):
- vrij versleepbare widget-grids als startpagina (Datadog, Grafana);
- kaartrasters voor objectlijsten (Portainer-home [17]);
- een zwevende mobiele onderbalk (Vercel [3]); de navigatie is tot 860 px een strook;
- acties die alleen bij hover verschijnen (Retool [18], incident.io [30]);
- glas en blur buiten het Vista-thema (Raycast/Linear Liquid Glass [48]);
- status die alleen met kleur wordt aangegeven (Retool-omgevingskleur [19]).

---

## 6. Bronnen

Allemaal geopend in 2026-12. De publicatiedatum staat erbij waar bekend.

1. https://linear.app/now/how-we-redesigned-the-linear-ui (2024-03-28 ⚠)
2. https://linear.app/changelog/2026-03-12-ui-refresh (2026-03-12)
3. https://vercel.com/changelog/new-dashboard-navigation-available (2026-01-22)
4. https://grafana.com/whats-new/2026-04-08-dynamic-dashboards-is-now-generally-available/ (2026-04-08)
5. https://linear.app/docs/conceptual-model
6. https://docs.datadoghq.com/dashboards/configure/
7. https://manual.raycast.com/keyboard-shortcuts
8. https://linear.app/now/scaling-the-linear-sync-engine (2023-06-29 ⚠)
9. https://docs.datadoghq.com/dashboards/
10. https://docs.datadoghq.com/notebooks/
11. https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/modify-dashboard-settings/
12. https://grafana.com/docs/grafana/latest/dashboards/use-dashboards/ (docs v13.3, afgeleid uit de bestandsnaam van een screenshot)
13. https://grafana.com/blog/grafana-13-release-all-the-latest-features (GrafanaCON 2026)
14. https://www.servicenow.com/docs/r/accessibility/next-experience-accessibility-features-and-updates.html
15. https://www.servicenow.com/docs/r/zurich/platform-user-interface/using-the-next-experience-global-header.html (Zurich)
16. https://www.servicenow.com/docs/r/B5UZKOeMGcpyrvR2CNl5Dw/VDfCb4A_EMnVdX7IH0R1~w ("Exploring Configurable Workspace", Xanadu)
17. https://docs.portainer.io/sts/user/home
18. https://docs.retool.com/apps/guides/data/table
19. https://docs.retool.com/org-users/guides/environments
20. https://vercel.com/blog/how-we-made-the-vercel-dashboard-twice-as-fast (2022-08-09 ⚠)
21. https://www.notion.com/help/views-filters-and-sorts
22. https://vercel.com/changelog/dashboard-navigation-redesign-rollout (2026-02-26)
23. https://linear.app/llms.txt
24. https://vercel.com/changelog/dashboard-universal-search (2025-06-23)
25. https://linear.app/docs/filters.md
26. https://linear.app/docs/dashboards.md
27. https://developers.cloudflare.com/changelog/post/2026-10-12-unified-dashboard-navigation/ (2026-10-12)
28. https://tailscale.com/kb/1176/filters (laatst gevalideerd 2026-01-05)
29. https://docs.sentry.io/product/issues/issue-views/ (bijgewerkt 2026-12-08)
30. https://incident.io/changelog/ui-refresh (2024-06-04 ⚠)
31. https://linear.app/docs/inbox.md
32. https://developers.raycast.com/basics/getting-started
33. https://linear.app/pricing
34. https://www.raycast.com/pricing
35. https://www.portainer.io/pricing
36. https://retool.com/pricing
37. https://grafana.com/pricing/
38. https://www.notion.com/pricing
39. https://vercel.com/pricing
40. https://sentry.io/pricing/
41. https://tailscale.com/pricing
42. https://incident.io/pricing
43. https://www.datadoghq.com/pricing/ (alleen het eerste deel van de pagina gelezen)
44. https://docs.datadoghq.com/dashboards/guide/widget_colors/
45. https://archive.grafana.com/docs/grafana/v13.2/visualizations/panels-visualizations/configure-standard-options/
46. https://blog.cloudflare.com/quick-search-beta/ (2022-09-28 ⚠; pagina gewijzigd in 2026-07)
47. https://sentry.io/changelog/improved-search-ui (2024-09-23 ⚠)
48. https://www.raycast.com/blog/a-technical-deep-dive-into-the-new-raycast (2026-05-14)
49. https://www.notion.com/help/keyboard-shortcuts
50. https://www.servicenow.com/docs/r/Tm19yM2Ui3~uN9XFBacppg/SMYZRHcDJz3_9sEtNsQQdQ (SOW for ITOM UI, Yokohama)
51. https://linear.app/enablement/guide/navigating-linear
52. https://github.com/wzhudev/reverse-linear-sync-engine (externe reverse-engineering, niet officieel)
53. https://raw.githubusercontent.com/portainer/portainer/develop/app/react/sidebar/EnvironmentSidebar.tsx (broncode, develop-branch)
54. https://www.notion.com/releases/2025-09-18 (2025-09-18)
55. https://docs.portainer.io/user/docker/containers
56. https://grafana.com/accessibility/ (2025-09-09)
57. https://grafana.com/whats-new/2024-06-25-recent-accessibility-improvements/ (2024-06-25 ⚠, datum uit de URL)
58. https://www.datadoghq.com/blog/dash-2026-new-feature-roundup-ai/ (2026-06-09; eerste ~100k tekens gelezen)
59. https://grafana.com/docs/grafana/latest/dashboards/variables/
60. https://incident.io/catalog

**Geprobeerd maar niet gelezen (dus geen bron):** horizon.servicenow.com (403) en vercel.com/docs/personal-accounts/command-menu (404).

---

## 7. Open vragen en gaten in dit onderzoek

**Snelheid**
- Optimistische UI en prefetching zijn voor Vercel en Linear niet officieel gedocumenteerd. Voor Linear steunt dit onderzoek op een externe reverse-engineering [52]. Voor Vercel is de enige performancebron uit 2022 [20].
- Of Vercels ⌘K-commandomenu nog bestaat naast de universele zoekbalk, kon ik niet verifiëren (404).

**Datadog**
- Gesynchroniseerde crosshair tussen grafieken in dashboards heb ik niet in de docs gevonden.
- Automatisch gegenereerde dashboards per entiteit (host- of servicepagina's) zijn alleen via zoeksnippets gezien.

**ServiceNow**
- Het contextuele zijpaneel (Related Records-kaarten), de live Express List en de Now Assist-alertanalyse zijn alleen via snippets gezien. Horizon gaf 403.
- "Polaris" kwam in geen enkele bron voor. Is dat een oudere of interne naam?
- Er is geen publieke prijs.

**Portainer**
- Bulkacties, tabelinstellingen (kolommen, auto-refresh) en het gedrag van de omgevingswissel in de UI zijn niet in de geraadpleegde docs beschreven. Alleen de broncode bevestigt de zijbalk [53].

**Overig**
- **Mobiel en responsief:** alleen Vercel (onderbalk) en Datadog (app) zijn gedocumenteerd. Linear-mobiel, Notion-mobiel en Grafana-mobiel heb ik niet onderzocht.
- **Lege toestanden en onboarding:** weinig primair bewijs (Grafana-voorgestelde dashboards [13]). Er is geen vergelijkende analyse van lege schermen gemaakt.
- **WCAG-conformiteitsclaims** vond ik alleen bij Grafana (gedeeltelijk AA) [56]. Voor Linear, Vercel, Raycast, Notion, Retool en Portainer heb ik geen toegankelijkheidsverklaring gevonden of bekeken.
- **Niet onderzocht:**
  - de producten Better Stack, PostHog, Axiom, Plane en Attio;
  - de prijzen van Cloudflare en ServiceNow;
  - ontwerpbeslissingen die alleen in conferentietalks (video) staan.
- **Geen visuele verificatie:** er zijn geen screenshots of demo's van ingelogde omgevingen bekeken. De layoutbeschrijvingen komen uit documentatie, niet uit observatie.

**Voor NEXORA zelf (niet beantwoord)**
- Hebben alerts en risico's al een toewijzing per persoon of team (K9)?
- Kan de rollup-API `null` en 0 onderscheiden (K2)?
- Pauzeert `useLive` bij een historisch bereik (K5)?
- Zijn er meerdere organisaties per gebruiker in productie (K13)?
- Bestaat er een gebruikersbehoefte aan kioskmodus (K15)?
- Gebruikersonderzoek met de doelgroep (MKB-beheerders, NL) is nodig om K4 en K7 te valideren, want toetsenbord en syntax zijn power-user-features.
