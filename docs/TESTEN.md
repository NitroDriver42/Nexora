# Testgids NEXORA

Test in lagen: goedkope, snelle tests eerst. Wat een laag al vangt, hoef je niet met de hand te testen.

## Laag 1: database en rechten (belangrijkste laag)
Hier zit het grootste risico: klantdata mag nooit uitlekken tussen organisaties.

```bash
supabase db reset
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls_smoke.sql
```
Eindigt de uitvoer op `ROLLBACK` zonder fout, dan klopt: rollen (admin/engineer/viewer), isolatie tussen
organisaties, beveiliging van de laatste beheerder, impactanalyse en risicoregels. Voeg bij elke nieuwe tabel
een stuk toe aan dit script.

## Laag 2: unit tests
```bash
npm test && npm run typecheck
```
Dekt pure logica: `src/lib/graph.ts`, ingest- en hardwarepayloads, aansluitmethoden, thema/CSP, omgeving, `safeNext`/limietsleutels (`src/lib/security.ts`), logging en de toegestane waarden. Voeg hier alleen pure logica toe.

De Windows-agent heeft eigen tests, zie "Windows-agent (Fase 7a)" hieronder.

## Laag 3: handmatig scenario met drie rollen
Gebruik drie browserprofielen (of een gewoon en twee privévensters) met drie accounts.

| Stap | Verwacht |
|---|---|
| Maak A aan in Supabase Studio, log in, maak organisatie met demodata | In de demo-omgeving: 256 apparaten en 81 risico's |
| A: Toegang, nodig B uit als Engineer en C als Alleen lezen; open elke link in een eigen profiel en kies een wachtwoord | Beide verschijnen bij Leden, eerst als Uitgenodigd en na activeren als Actief |
| B: voeg component toe, sleep in Topologie, leg een afhankelijkheid | Wijzigingen blijven na verversen |
| B: Instellingen | Velden uitgeschakeld |
| C: bekijk alle pagina's | Geen formulieren of knoppen om te wijzigen; Auditlog toont melding |
| A: zet SPOF-drempel op 300 | Single-point-of-failure-risico's verdwijnen |
| A: voeg component zonder eigenaar toe | Direct een "Geen eigenaar"-risico |
| Maak D aan in Studio (geen lid) en log in | Onboarding; ziet geen data van A |
| Registreren via de API (`POST /auth/v1/signup` met de anon-sleutel) | 422 `signup_disabled` |

## Laag 4: rechten omzeilen (de database moet het afvangen)
Haal de sessietoken van C (viewer) uit de browser (DevTools, Application, Cookies) en probeer direct de API:
```bash
curl -X POST "$SUPABASE_URL/rest/v1/components" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN_C" \
  -H "Content-Type: application/json" -d '{"org_id":"<org-id>","name":"hack","type":"server"}'
```
Verwacht een fout (RLS). Doe hetzelfde met het token van D en de org-id van A: ook dan niets.

## Laag 5: AI-assistent
Zet `OPENAI_API_KEY` in `.env.local`. Stel met de demodata deze vragen en controleer de antwoorden:

| Vraag | Juist antwoord |
|---|---|
| Wat gebeurt er als FW-01 uitvalt? | 55 apparaten worden geraakt |
| Welke componenten hebben geen eigenaar? | Alleen SRV-APP-02 |
| Wat is het IP-adres van SRV-DB-01? | Staat niet in de data (geen verzinsel) |
| Welke database gebruikt Exchange? | Er is geen Exchange geregistreerd |

Let op: laatste twee zijn hallucinatietests. Verzint de assistent iets, dan moet de prompt in
`src/app/api/assistant/route.ts` strenger. Test ook met een viewer: die mag vragen stellen.

## Hardware-inventaris
Na `supabase db reset`, voer ook `supabase/tests/hardware_inventory_smoke.sql` uit met dezelfde psql-verbinding als hierboven. De test controleert organisatiegebonden rechten, read-only toegang voor viewers, hergebruik van agent-ID's, vervanging van de software-inventaris en scanregistratie.

## SQL-laag demodata

Voer na alle migraties ook de demotelemetrietest uit:

```bash
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/demo_telemetry_smoke.sql
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/phase2a_smoke.sql   # P0-reparaties fase 2a
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/phase2b_smoke.sql   # rate limiting, health, approve_all fase 2b
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/phase3_smoke.sql    # lektest demo-sandbox fase 3
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/phase3b_smoke.sql   # demo-dataset: invarianten, netwerkregels
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/phase4_smoke.sql    # themavoorkeur, metric_series (toegang, grenzen)
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/vista_theme_smoke.sql # thema Windows Vista Aero in het profiel
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/locale_smoke.sql    # taalkeuze in het profiel
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/invite_smoke.sql    # leden uitnodigen (ADR 0023)
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/security_smoke.sql  # functierechten voor anon (ADR 0024)
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/topology_smoke.sql  # topologie 2.0: laatste waarde, reeksen, percentielen, toegang, grenzen
```

De test controleert het aanroepen voor/na seed, meer dan 150.000 meetpunten, bron `demo`, een nieuw meetmoment,
30 gebeurtenissen, minstens 24 workloads en 97 verbindingen, afwezigheid van auditruis en weigering voor een viewer.

## Uiterlijk en bruikbaarheid

Controleer de thema's Licht, Donker en Windows Vista Aero in een schone browsercontext. Controleer ook
systeemvoorkeur `dark` zonder opgeslagen keuze (Systeem volgt dan Donker), het echte `/login`-scherm en een breedte van
390 px. Controleer aparte Voortgangstoestanden van knoppen, een foutmelding via `?fout=`, dat Delete in
de topologie niets verwijdert, de mobiele werkbalk, de oranje DEMO-markering en
`prefers-reduced-motion: reduce`.

## Automatische Phase 1-controles

```bash
npm run e2e
npm run lint
```

Playwright controleert redirectbeveiliging, security headers, themawisseling en axe-toegankelijkheid op `/login`.
De workflow in `.github/workflows/ci.yml` draait deze controles na Supabase-reset en database-smoketests.

## Later
- End-to-end tests met Playwright voor het scenario van laag 3.
- Een testomgeving op Supabase (gratis project) en Vercel Preview voor je eigen server en Cisco-firewall.

## Migratietest Fase 3 (eenmalig, op oude data)
Controleert dat bestaande `is_demo`-data volledig naar de sandbox verhuist en productie niets verliest:

```bash
npx supabase db reset --version 20261209000000
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/phase3_migration_pre.sql
npx supabase migration up --local
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/phase3_migration_post.sql
npx supabase db reset   # daarna weer schoon
```
Gemengde koppelingen laten de migratie stoppen zonder wijzigingen; controleer dat dan met de query uit de foutmelding.

## Lektest in de browser (Fase 3b)
`e2e/leak.spec.ts` maakt een gebruiker, een organisatie met demo en canary's (`PROD-CANARY-*`, `DEMO-CANARY-*`) en laadt elke pagina en detailroute in beide omgevingen. Vereist een draaiende Supabase:

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key uit supabase status> npm run e2e
# of tegen een al draaiende build:
E2E_BASE_URL=http://127.0.0.1:3000 NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=… npx playwright test e2e/leak.spec.ts
```
Voeg bij een nieuwe pagina de route toe aan `ROUTES` in de test.

`e2e/inventory.spec.ts` (Fase 5) controleert de doorverwijzingen van oude adressen, filters en sortering in de URL, dat Delete en Backspace op de topologie niets verwijderen, groeperen en het tekstoverzicht. Playwright draait met één worker: elke spec maakt een eigen demo-organisatie, en tegelijk aanmaken kan de statement-timeout raken.

## Alerts, onderhoud en meldingen (Fase 6b)
- `supabase/tests/phase6b_smoke.sql`:
  - standaardregels;
  - openen, dedupe en heropenen;
  - "geen data, geen besluit";
  - onderdrukken door onderhoud en door een offline bovenliggend apparaat;
  - snooze en bevestigen met activiteit;
  - onderhoud dagelijks en wekelijks, ook rond middernacht en zomertijd;
  - beschikbaarheid zonder onderhoud;
  - outbox: idempotentie, rate limit, stille uren, retries;
  - geen voorkeuren en geen outbox in de demo;
  - rechten per rol.

  Twee mutaties zijn gecontroleerd: het test faalt als `is_production_org` altijd waar is, of als `down_ancestor` niets teruggeeft.
- `tests/alerts.test.ts`: toestand, filters in de URL, roosterteksten, invoercontrole.
- `e2e/alerts.spec.ts`: van een alert via pg_cron (wacht tot 150 s) tot bevestigen, snoozen, onderhoud, een regel wijzigen en verwijderen, voorkeuren, en "de demo zet niets in de outbox".
- Let op bij handmatig testen: na een actie herlaadt de pagina (ADR 0013). Blijft een knop op "Bezig…" staan, dan is dat R11.

## Ingest-API (Fase 6a)
- `supabase/tests/phase6a_smoke.sql`: sleutels alleen als hash en niet leesbaar, viewer en demo geweigerd, organisatiegrens (sleutel en apparaatsleutel), dubbelzinnige hostname 409, gedeeltelijke acceptatie van metingen, idempotentie, eenmalig enrollment, vervangen en intrekken, statusafleiding met hysterese en onderhoud, pg_cron-job aanwezig.
- `tests/ingest.test.ts`: Zod-contract, Bearer-header, HTTP-vertaling, bodylimiet.
- `e2e/ingest.spec.ts`: token maken in de app, `/api/v1/enroll`, `/api/v1/ingest`, status op de apparaatpagina, intrekken, demo weigert.
- Handmatig tegen een draaiende app: zie de curl-voorbeelden in `docs/INTEGRATIE.md`.

## Windows-agent (Fase 7a)
- `sh agent/build.sh`: gofmt, vet en de tests van `agent/core` (wachtrij, volgorde, backoff, Retry-After, ingetrokken sleutel, klokverschil, redirects, payloadgrenzen) in Docker; ook in CI.
- `agent/dist/agent-tests.exe` op een Windows-pc: DPAPI, metingen, het echte inventarisscript en maprechten. De tests tonen geen gegevens van de computer.
- `supabase/tests/phase7a_smoke.sql`: grenzen van `inventory.hardware`, niets overschrijven, signalen, rechten per rol, afmelden.
- `e2e/agent.spec.ts`: een nagebootste agent van token tot alert en afmelden, met axe in Licht en Donker.
- Met de hand, als administrator (niet geautomatiseerd; zie ook de collector hieronder):
  1. `install`, en controleer dat het apparaat Online wordt en de service NEXORA Agent draait;
  2. herstart de pc, en controleer dat het apparaat vanzelf weer Online wordt;
  3. open `C:\Program Files\NEXORA Agent\data` als gewone gebruiker: dat moet worden geweigerd;
  4. zet het netwerk enkele minuten uit: daarna moeten de metingen zijn aangevuld;
  5. `uninstall`, en controleer dat service en map weg zijn en de sleutel bij Integraties is ingetrokken.

## Collector en netwerkdetectie (Fase 7b)
- `sh agent/build.sh` test ook `agent/discovery`, met een nagebootst netwerk: grenzen van subnetten (ook in een met de hand gewijzigd bestand), niets scannen zonder toestemming op de computer, tempo, stoppen (vanuit NEXORA, ingetrokken sleutel, `collector disable`, service stopt, tijdvenster), vondsten bewaren bij een storing, en geheimen die nergens leesbaar zijn.
- `supabase/tests/phase7b_smoke.sql`: rollen, organisatiegrens, geen demo, tijdvensters (ook middernacht en zomertijd), planning, adressen buiten het subnet, herkennen zonder dubbelen, koppelen zonder overschrijven, opruimen.
- `tests/discovery.test.ts` en `e2e/network-scan.spec.ts`: invoercontrole, en een nagebootste collector van aanwijzen tot uitzetten. Er wordt geen echt netwerk gescand.
- SNMP tegen een echte `snmpd` (met de hand, in een eigen Docker-netwerk): start een container met Net-SNMP en de gebruikers uit `agent/discovery/snmp_real_test.go`, en draai in hetzelfde netwerk `NEXORA_SNMP_TARGET=<ip> go test -run TestRealSNMP ./discovery`.
- Ping en ARP op Windows: `agent/dist/agent-tests.exe -test.run TestProber`. Met `NEXORA_NEIGHBOUR` (bijvoorbeeld het adres van WSL) en `NEXORA_ABSENT` (een leeg adres in hetzelfde virtuele netwerk) ook tegen een echte buur.
- Met de hand op een echt netwerk, met toestemming:
  1. `collector enable` en een subnet in NEXORA; controleer dat gevonden apparaten kloppen met de werkelijkheid;
  2. een subnet alleen in NEXORA toevoegen: er mag niets gescand worden, en het staat als "Niet toegestaan op de computer";
  3. een switch en een printer uitlezen met SNMPv3;
  4. tijdens een scan op Uitzetten klikken: het logboek toont "Afgebroken".

## Blijvend meten en verbindingen (Fase 7c)
- `supabase/tests/phase7c_smoke.sql`: wie op de meetlijst staat, geen meting buiten die lijst, stille collector geeft onbekend, ander apparaat op het adres, poorten en verbindingen, twee kanten van één kabel, rechten, demo, opruimen na 30 dagen.
- `sh agent/build.sh`: het meetritme, gemiddelden, MAC-controle, de buffer bij een storing en het weglaten van computers en telefoons, met een nagebootst netwerk.
- `e2e/network-scan.spec.ts`: een nagebootste collector meet, iemand bevestigt een verbinding, de poort valt weg en de kaart toont "verbroken".
- LLDP tegen echte software (met de hand, in een eigen Docker-netwerk): start containers met `snmpd` en `lldpd`, waarvan één zich als switch meldt en één als gewone computer. Draai in hetzelfde netwerk `NEXORA_LLDP_TARGET=<ip> go test -run TestRealPoll ./discovery`. De switch moet gevonden worden, de computer niet.
- Met de hand op een echt netwerk, met toestemming:
  1. werk de collector bij naar 1.2.0 en voeg een switch toe: binnen twee minuten staat hij op Online;
  2. vergelijk de poorten en het verkeer met de beheerpagina van de switch;
  3. bevestig een verbinding, trek de kabel eruit en steek hem terug: de kaart volgt;
  4. stop de service op de collector: de apparaten worden onbekend en er komt één alert.

## Status, live, zoeken en geschiedenis (Fase 8a)
- `supabase/tests/phase8a_smoke.sql`: status alleen uit metingen (ook onderhoudsvenster, buiten gebruik en de demo), "Verbinding weggevallen" (beide kanten, oude metingen, de andere kant offline), zoeken op naam, IP, MAC, serienummer en software, jokertekens, oud en nieuw in de geschiedenis, bladeren zonder gaten of dubbelen, en dat niemand iets van een andere organisatie ziet.
- Unittests: `tests/health.test.ts` (samenvatting, kiesbare status), `tests/live.test.ts`, `tests/search.test.ts`, `tests/history.test.ts`.
- `e2e/live.spec.ts`: een ingevuld apparaat is niet online, zoeken met het toetsenbord, onderhoud kiezen en terugzien in de geschiedenis, bladeren, en een alert die zonder verversen verschijnt terwijl half getypte tekst blijft staan. Axe in licht en donker. De lektest laadt ook `/api/search`, `/api/live` en de geschiedenis met filters.
- Met de hand: laat een tabblad een uur open staan en kijk of de teller bij Alerts klopt en klikken blijft werken.

## Automatisering bij afhankelijkheden (ADR 0026)
- `supabase/tests/automation_spof_smoke.sql` (ook in CI): drempel, stroomopwaarts nakijken, buiten gebruik, verwijderen, 1800 afhankelijkheden in één statement binnen 8 s zonder gemiste voorstellen, gelijk aan `impact_of` voor elke drempel 0-7, en geen aanroep door gebruikers.

## Topologie 2.0 (ADR 0025)
- `supabase/tests/topology_smoke.sql` (ook in CI): laatste waarde per apparaat, reeksen per apparaat en over de organisatie (gemiddelden gelijk aan de ruwe metingen), het eind van een eigen periode, oplopende percentielen, weigering voor een niet-lid, de grenzen (tijdvak, periode, aantal meetwaarden en apparaten) en geen EXECUTE voor `anon`.
- `tests/topology-workspace.test.ts`: het model (soorten, herkomst waargenomen of handmatig, poortverkeer, afgeleide workloads en agents, lagen, bevestigde en mogelijke impact, kerncijfers, filters, inklappen), alle indelingen (eigen plek per knooppunt, deterministisch, lussen) met een prestatietest van 1000 knooppunten en 2000 lijnen, de meetperiodes (ook: geen vorige periode buiten de bewaartermijn van 30 dagen), de API-invoer, de URL-staat en het ophalen in blokken van 1000 rijen (`allPages`: precies op de grens, afkappen, fout).
- `e2e/topology.spec.ts`: weergaven, kerncijfers als filter, drie indelingen, zoeken, het detailpaneel met tabbladen en pijltjestoetsen, het contextmenu, een soort verbergen, de meetperiode in de URL, een gedeelde link, axe in de metingen-weergave, de API (400, 404 voor een vreemd apparaat, `no-store`, geen toegang zonder login, elke soort en periode tot 30 dagen geeft 200) en 390 px zonder horizontaal scrollen in kaart, metingen en verkeer.
- De lektest laadt ook drie topologieweergaven en `/api/topology` (laatste, tijdlijn, statistiek, apparaat van de andere omgeving).
- Met de hand: Licht, Donker en Vista op 1440, 1024 en 390 px; volledig scherm; een topologie van meer dan 400 apparaten start ingeklapt per type.

## Demo-simulatie (ADR 0027)
- `supabase/tests/demo_simulation_smoke.sql` (ook in CI, ~40 s), in deze volgorde:
  - **Openen**: binnen 8 s, met 256 apparaten in zes vestigingen en de nieuwe soorten. Alleen de laatste 3 uur
    staan er al; het verhaal (SRV-APP-02) loopt, er zijn 30 gebeurtenissen en productie blijft leeg.
  - **Historie aanvullen**: meer dan 250.000 punten, tot 29 dagen terug, en elke 10 minuten in de laatste 24 uur.
    Verder: het gat van de offline switch, geen negatieve waarden of percentages boven 100, determinisme
    (`EXCEPT`) en 's middags meer CPU dan 's nachts.
  - **Alerts**: CPU-alert op SRV-APP-02 en opslag-alert op NAS-UTR-01 via de gewone `evaluate_alerts`.
  - **Rechten**:
    - viewer: lezen en `demo_tick` mogen, bedienen, terugzetten en schrijven niet;
    - buitenstaander: ziet niets;
    - productie: elke functie geweigerd en het productieapparaat blijft gelijk.
  - **Bediening**: pauzeren, hervatten, tempo, en de `live_state`-stempel verandert na een stap.
  - **Scenario's**: offline, Kubernetes, piek, opslag en gepland met tijdreizen (gepland → actief → afgelopen,
    apparaat weer online). Verder stoppen, terugdraaien, herstel, maximaal 10 tegelijk, en een engineer die alerts
    terugzet maar niet alles.
  - **Terugzetten**: alles terugzetten binnen 8 s.
  - **Inhalen en opruimen**: 30 stappen inhalen met de laatste precies op nu, zelf pauzeren na 2 uur, en
    uitdunnen tot één punt per 10 minuten met het laatste uur volledig.
  - **Inrichting**: rechten op de functies en de pg_cron-taken.
- `supabase/tests/demo_controls_lock_smoke.sql` (ook in CI, ~12 s): een tweede sessie houdt de simulatie vast. Tijdens
  het opbouwen weigert elke bediening meteen met uitleg en verandert er niets; daarna wacht de bediening kort. Deze test
  legt een kleine eigen demo vast en ruimt die zelf op.
- `tests/demo-simulation.test.ts`: scenario's en doelen (gelijk aan `app.demo_class`), invoercontrole met
  Nederlandse meldingen, doorgeven van databasemeldingen, voortgang en het polltempo van `/api/live` in de demo.
- `e2e/simulation.spec.ts`:
  - productie toont alleen uitleg, en de database weigert `demo_control`, `demo_reset` en `demo_tick` voor
    productie;
  - in de demo, via de DEMO-markering: het verhaal, een verkeerspiek op FRA-GW-001 (de doellijst filtert per
    scenario), tempo, pauzeren en hervatten, stoppen (herstelt) en terugdraaien, alerts terugzetten;
  - axe, en geen consolefouten.
- De lektest laadt ook `/simulation`.
- Opslagvoorspelling: `tests/capacity.test.ts` (berekening), de SQL-test hierboven (`storage_daily`, vier systemen die
  vollopen) en `e2e/simulation.spec.ts`. Met de hand: demo › Infrastructuur › Monitoring › "Opslag loopt vol".
- `e2e/inventory.spec.ts` en `e2e/topology.spec.ts` tellen alle knooppunten via het tekstoverzicht: met 256 demo-apparaten tekent de kaart alleen wat in beeld is.
- Bestaande tests met demotellingen zijn bijgewerkt (256 apparaten, 266 afhankelijkheden, 81 risicobevindingen).
  `phase3b`, `phase4` en `demo_telemetry` roepen eerst `app.demo_backfill` aan, omdat de volledige historie
  daarna pas bestaat.
- Met de hand: `/simulation` in Licht, Donker en Vista op 1440, 1024 en 390 px. Start een scenario en kijk in
  Topologie › Metingen, Monitoring en Alerts of het binnen een paar minuten zichtbaar is.

## Meldingen in de app (ADR 0031)
- `tests/live.test.ts`: cursor en meldingen uit het antwoord van `/api/live` (ongeldige weg, hoogstens vijf, tekst begrensd), alleen cijfers als cursor, de instelling (alles, alleen kritiek, uit) en elke alert één keer.
- `e2e/alert-popups.spec.ts`: een alert die na het laden opengaat, geeft een pop-up (toegankelijk); "Bekijken" opent de alert; na herladen geen melding voor een bestaande alert; met "Uit" geen pop-up maar wel het aantal bij Alerts. Duurt tot enkele minuten (evaluatie elke minuut).

## CSV-export en -import (ADR 0029)
- `supabase/tests/import_smoke.sql` (ook in CI): een viewer mag niet importeren; een engineer voegt toe en werkt bij, alleen genoemde kolommen veranderen en er verdwijnt niets; standaardwaarden; alles of niets bij een fout; dubbele naam, apparaat van een andere organisatie en een andere organisatie als doel worden geweigerd; meer dan 1.000 rijen of geen lijst geweigerd; een import in de demo blijft demo; anon mag niet; de auditlog legt het vast.
- `tests/csv.test.ts`: aanhalingstekens, CSV-injectie, BOM en CRLF, scheidingsteken per taal, terug te lezen wat geschreven is, Nederlandse tijd, bestandsnaam met demo, en de importplanning (nieuw, bijwerken, ongewijzigd, fouten, Engelse koppen, locaties, export terug als import, grenzen).
- `e2e/export-import.spec.ts`: export met filter en formule-escape, knoppen, voorbeeld met fouten (geen opslaan), import na bevestigen, Engelse export met komma's, toegankelijkheid; een viewer kan exporteren maar niet importeren en krijgt geen auditlog; zonder sessie 401.
- `e2e/leak.spec.ts`: de vier exports in productie en demo bevatten nooit gegevens van de andere kant.

## Alerts voor netwerk en diensten, automatisering bij alerts (ADR 0028)
- `supabase/tests/alert_automation_smoke.sql` (ook in CI):
  - **Productie**: twaalf standaardregels; de vier nieuwe en de acht alertautomatiseringen staan uit. Drempels buiten de grenzen worden geweigerd.
  - **Uit, en aan**: een uitgeschakelde regel geeft geen alert. Aangezet: een latentie-alert met "ms" in de tekst.
  - **Voorstellen**: "Regels nu uitvoeren" pakt open alerts op. Een nieuwe alert opent een voorstel via de trigger; opnieuw openen maakt geen tweede. Onderdrukt door onderhoud: geen voorstel.
  - **Demo**: regels en automatiseringen aan met demodrempels, en geen netwerk- of dienstalert zonder scenario.
    - Offline apparaten krijgen een uitvalvoorstel (niet als de alert onderdrukt is).
    - Het verhaal op SRV-APP-02 geeft een CPU-voorstel dat wacht op goedkeuring.
    - Een verminderde dienst op FRA-GW-001 geeft een foutpercentage-alert en een voorstel; goedkeuren legt het opvolgpunt vast.
  - **Rechten**: de nieuwe interne functies zijn niet aanroepbaar.
- `tests/alerts.test.ts`: drempels voor ms (hele getallen) en procenten (vanaf 0,1), en standaarddrempels binnen de grenzen.
