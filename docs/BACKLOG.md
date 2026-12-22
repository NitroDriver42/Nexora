# Backlog

Punten die bewust buiten een fase zijn gelaten. Nummer = herkomst.

| Punt | Herkomst | Waarom nog niet |
|---|---|---|
| `@supabase/ssr` bijwerken naar 0.12 en de cast in `src/lib/supabase/server.ts` verwijderen | 2b | Afhankelijkheidswijziging: akkoord nodig (R10) |
| Next 15 → 16 (postcss-advies) | 1 / 2b | Grote upgrade, eigen werkpakket (R7) |
| Secret-scan in CI (bijv. gitleaks-action) | 2b | Externe action: akkoord nodig |
| Vitest 3 → 5 (kritieke meldingen in `vitest` en `tinypool`, alleen ontwikkeling) | Beveiligingsaudit 2026-12-13 | Nieuwe hoofdversie: akkoord nodig (R44) |
| CI-job die migraties naar test en productie uitvoert (ADR 0005) | Beveiligingsaudit 2026-12-13 | Pas zinvol met gehoste Supabase-projecten |
| Knop "Wachtwoord vergeten" op het inlogscherm | Beveiligingsaudit 2026-12-13 | Nieuwe functie; vraagt een SMTP-dienst online. Nu via Supabase (ADR 0024 §5) |
| Eigen SMTP-dienst voor herstelmails in productie | Beveiligingsaudit 2026-12-13 | Externe dienst: akkoord nodig |
| Inactiviteitstime-out voor sessies en leaked password protection in het Supabase-project | Beveiligingsaudit 2026-12-13 | Instelling van het gehoste project (mogelijk betaald abonnement) |
| `/auth/callback` opruimen: niet meer gebruikt sinds registratie dicht is (alleen nog nodig voor OAuth of magic links) | Beveiligingsaudit 2026-12-13 | Klein; geen risico. Adres en tekst zijn al hersteld (ADR 0024 §6) |
| Commits voortaan met het `noreply`-adres van GitHub | Beveiligingsaudit 2026-12-13 | Git-instelling van de gebruiker |
| ~~Favicon en app-icoon (`src/app/icon.svg`)~~ | Vercel-controle 2026-12-13 | Opgelost 2026-12-19 |
| `maxDuration` per route vastleggen in de code in plaats van alleen in Vercel | Vercel-controle 2026-12-13 | Pas na meten op Vercel (assistent, demo aanmaken) |
| MFA (TOTP) voorbereiden voor beheerders | 2b | Fase 9 (beveiliging), na Supabase-projectkeuze |
| `src/app/global-error.tsx` voor fouten in de root-layout | 2b | Klein; samen met de ontwerpfase (4) |
| ~~Limiet op de ingest van de agent~~ | 2b | Opgelost in Fase 6a (per IP, sleutel en organisatie) |
| Ingelogde gebruiker op `/login?next=…` gaat naar het dashboard i.p.v. `next` | 2b | Klein gebruiksgemak |
| Contractstap: kolom `components.is_demo`, trigger `components_derive_is_demo` en de tussentijdse 2a-triggers verwijderen | 3 | Eerst moet de expand-stap (Fase 3) overal gedraaid zijn |
| Restende `is_demo` in `src/lib/types.ts` (pagina-selects zijn in 3b weg) | 3 | Verdwijnt met de contractstap |
| Toevoegen op `/infrastructure/environment` wordt niet altijd verwerkt (R11) | 3 (gezien in browsercontrole, bestaat al op `main`) | Buiten de scope van Fase 3 |
| CI: migratietest (`db reset --version 20261209000000`, pre, `migration up`, post) | 3 | Handmatig geverifieerd; eenmalige migratie |
| Apparaatstatus afleiden (niet geregistreerd, online, offline, onbekend, monitoring niet beschikbaar, laatst gezien) | 3b (§6.4) | Hoort bij de statusmachine van Fase 6 (§9.1); vraagt heartbeats en een latest-value-RPC |
| Live simulator voor demo-heartbeats (§6.3) | 3b | Na de ingest-API (Fase 6) |
| Fictieve gebruikers per rol in de demo (§6.3) | 3b | Accounts zijn echte Auth-gebruikers; ontwerpkeuze nodig |
| ~~Topologie met 90+ apparaten is druk~~ | 3b | Fase 5: groeperen op locatie, type of VLAN, filters en minimap |
| ~~Apparatenlijst prefetcht elke zichtbare detaillink~~ | 3b | Opgelost in Fase 5 (`prefetch={false}`, paginering) |
| ~~Horizontale overloop op 390 px (dashboard, kop)~~ | 3b | Opgelost in Fase 4 (schermafbeelding mobiel) |
| Lektest voor de AI-route met gegevens (vraagt een OpenAI-sleutel of een nep-API) | 3b | Zonder sleutel laadt de route geen gegevens; code filtert op `orgId` |
| Risico's, hardware, automatisering, toegang en auditlog nog als kaartlijst in plaats van tabel met `<Status>` | 4 | Volgende fase die deze schermen raakt |
| Grafiekas op 390 px is klein (SVG schaalt mee) | 4 (schermafbeelding mobiel) | Aparte mobiele weergave of as-labels verbergen |
| Visuele regressie (schermafbeelding-vergelijking) in CI | 4 | Vraagt referentiebeelden per OS-renderer; nu handmatig bekeken |
| Detailpagina apparaat: tabbladen en kop staan (Fase 5); het bewerkformulier en de verbindingenlijst zijn nog de oude, dichte formulieren | 4 / 5 | Eigen werkpakket: leesweergave met een aparte bewerkmodus |
| Hardwaretab: kaarten (`card`, `th`/`td`) naar `panel`/`data-table` | 5 | Visueel; werkt en is toegankelijk |
| Topologie: groepen als echte kaders (subflows) en lijnen bundelen bij veel werkplekken | 5 (schermafbeelding) | Groeperen in kolommen werkt; kaders vragen een eigen node-type |
| Topologie: impactweergave ook voor fysieke verbindingen (nu alleen software-afhankelijkheden) | 5 | Vraagt een regel welke fysieke verbinding een storing doorgeeft |
| Ondertekende verzoeken (HMAC, tijdstempel) of mTLS voor apparaatsleutels | 6a / 7a (§8.2, "zou moeten") | Vraagt een tweede geheim of certificaten per apparaat: ontwerpkeuze nodig (R18) |
| Kandidaten aanmaken als een API-sleutel een onbekend apparaat meldt (nu 404) | 6a (§8.4/8.5) | Besloten in 7a: alleen een token per apparaat (ADR 0014). De collector heeft sinds 7b een kandidatenlijst; de ingest-API nog niet |
| Monitoringstatus in de inventarislijst, op de topologiekaart en op het dashboard | 6a / 7c | Fase 8 (monitoring-UI), samen met R20 |
| Health check: laatste geslaagde pg_cron-run tonen | 6a | Fase 10 (operatie) |
| Datumveld op de apparaatpagina toont de browsernotatie (mm/dd/yyyy in een Engelstalige browser) | 6a (schermafbeelding) | Eigen datumweergave; klein |
| Verzender voor de outbox (e-mail, Slack of Teams) en webhooks met HMAC-ondertekening | 6b / 8b | Geparkeerd 2026-12-11: nog niets naar buiten versturen. Externe dienst en kosten: akkoord nodig |
| Herladen na acties (ADR 0013) terugbrengen tot een zachte verversing, nu R11 zonder `loading.tsx` niet meer optreedt | 6b / 7b | Eerst langer volgen en per formulier meten |
| Beschikbaarheid voor demo-apparaten (nu "Niet gemeten": de demo heeft geen heartbeats) | 6b | Na de live simulator voor demo-heartbeats |
| "Certificaatwaarschuwing (dagen)" in Instellingen overlapt met de drempel van de regel "Certificaat verloopt" | 6b | Samenvoegen vraagt een keuze welke van de twee blijft |
| Alerts per apparaat filteren via de URL (nu alleen zoeken op naam) | 6b | Klein gebruiksgemak |
| Agent ondertekenen, MSI, winget en ondertekende automatische updates | 7a (§8.2, ADR 0004) | Certificaat kost geld; akkoord nodig (R25, R26) |
| Contractstap: `hardware_agents`, `save_agent_hardware` en `(de)activate_hardware_agent` verwijderen | 7a | Eerst moet 7a overal draaien; `hardware_inventory_smoke.sql` gaat dan mee |
| Dubbele apparaten samenvoegen vanuit het signaal, en een signaal verbergen dat geen probleem is | 7a (§8.5) | Keuze van de gebruiker: voorlopig alleen signaleren |
| Agent: proxy-instellingen van Windows gebruiken | 7a | Nu alleen `HTTPS_PROXY` in de omgeving van de service |
| Agent downloaden vanuit NEXORA | 7a | Pas zinvol met een ondertekend bestand |
| Meerdere tokens tegelijk maken voor een uitrol | 7a | Nu één token per apparaat met de hand |
| Windows-tests van de agent in CI (Windows-runner) | 7a | Virtuele runners missen hardwaregegevens; nu met de hand op een pc |
| ~~Gevonden apparaten blijvend meten (SNMP, ping) en verbindingen uit LLDP/CDP~~ | 7b | Opgelost in Fase 7c |
| Fabrikant afleiden uit het MAC-adres (IEEE-lijst) | 7b | Extra databestand dat bijgehouden moet worden |
| Meerdere vondsten tegelijk toevoegen of negeren | 7b | Eerst zien hoe groot de lijsten in de praktijk zijn |
| Waarschuwen als een nieuw, onbekend apparaat verschijnt | 7b | Alertregel; in Fase 8a bewust niet gekozen |
| Voortgangsbalk bij navigeren op een trage verbinding | 7b (R32) | Klein; meten dat R11 er niet door terugkomt |
| IPv6 en het eigen netwerk van Linux- of macOS-collectors | 7b | De agent is nu alleen voor Windows; IPv6 vraagt een andere zoekmethode |
| Grafiek van het verkeer per poort (nu alleen de laatste waarde) | 7c | Vraagt een meetreeks per poort; past bij Fase 8 |
| ~~Alertregel voor een weggevallen verbinding~~ | 7c | Opgelost in Fase 8a |
| CPU, geheugen en temperatuur uit merkeigen MIB's | 7c | Per merk apart, en alleen met een apparaat om op te testen |
| Afhankelijkheden voorstellen uit bevestigde verbindingen | 7c | Vraagt een regel voor de richting van een storing |
| Dag- of uurgemiddelden langer dan 30 dagen bewaren | 7c (R34) | Nieuwe tabel; eerst kijken of het gemist wordt |
| Meer dan 500 apparaten per collector | 7c | Nu: een tweede collector |
| Contractstap: `offline` uit de toegestane waarden van `components.status` in productie halen | 8a (ADR 0017) | Pas als niemand de oude waarde meer gebruikt; raakt de demo niet |
| Grafieken op het overzicht live bijwerken | 8a | Nu alleen bij een nieuwe alert of statuswissel; elke minuut verversen kost een volledige paginalading |
| Zoeken op poortnaam, VLAN, locatie en eigenaar; recente zoekopdrachten | 8a | Eerst zien waar mensen op zoeken |
| Auditlog-pagina: zelfde weergave als de geschiedenis (oud en nieuw, namen) | 8a | De geschiedenis toont alleen infrastructuur; Toegang en Instellingen staan alleen in de auditlog |
| Kaart: na een filter inzoomen op de overgebleven apparaten (nu blijft bij 500 apparaten de hele kaart in beeld en zijn 10 offline apparaten één stip) | 8a (schermafbeelding) | Bestond al; filteren op status is sinds 8a zinvoller |
| ~~Melding in de applicatie zelf (pop-up) bij een nieuwe alert~~ | 8b | Gebouwd: ADR 0031 |
| Eigen 404-pagina (`src/app/not-found.tsx`) in het Nederlands en in de stijl van elk thema; nu toont Next.js zijn Engelse standaardpagina op een wit vlak, in alle thema's | Vista Aero (ADR 0020) | Bestond al vóór het thema; klein, eigen stap |
| Tekst uit de database vertalen: titels en details van alerts, gebeurtenissen, bevindingen bij risico's, automatiseringstaken, namen van standaard alertregels en de demodata. Vraagt dat de databasefuncties een sleutel met waarden opslaan in plaats van een Nederlandse zin | Taal (ADR 0021) | Raakt triggers, monitoring en automatisering; de gebruiker koos eerst alleen de interface |
| Taalkeuze op de inlogpagina (nu Nederlands tot je inlogt, of de taal uit het cookie) | Taal (ADR 0021) | Na het inloggen geldt de taal van het profiel |
| Uitnodiging ook per e-mail versturen (Supabase met SMTP) | ADR 0023 | Externe dienst; online eerst SMTP instellen |
| "Wachtwoord vergeten" op het inlogscherm (herstellink per e-mail) | ADR 0023 | Vraagt e-mail (SMTP); nu kan een beheerder een nieuwe link maken zolang iemand nooit heeft ingelogd |
| Iemand zonder lidmaatschap kan via de onboarding een eigen organisatie maken (bijv. na intrekken van de toegang) | ADR 0023 | Productkeuze: wie mag een organisatie aanmaken? Geen toegang tot andere organisaties |
| Toegang intrekken van een gebruikt account verwijdert nooit het account zelf; accounts deactiveren of verwijderen voor beheerders | ADR 0023 | Vraagt een beheerder over het hele platform; ontwerpkeuze |
| Eigen SMTP-dienst online, en daarna de sjablonen `invite.html` en `recovery.html` in het Supabase-project (Free staat sjablonen zonder SMTP niet toe) | DEPLOYMENT §7 | Externe dienst; tot dan werkt een herstelmail online niet goed |
| Testproject in Supabase voor Vercel Preview, met eigen variabelen | DEPLOYMENT §2 | Extra project; Preview staat tot dan uit (Ignored Build Step) |
| `OPENAI_API_KEY` op Vercel voor de assistent | DEPLOYMENT §7 | Externe dienst met kosten; eigen keuze |
| Een scenario starten of stoppen, pauzeren of het tempo wijzigen terwijl de demo nog wordt opgebouwd wacht tot 8 s en geeft een algemene fout; `demo_reset` gebruikt `app.demo_lock` en meldt meteen "probeer het over een minuut opnieuw". Ook in `demo_start_scenario`, `demo_stop_scenario` en `demo_control` gebruiken | CI 2026-12-22 | Klein; alleen in de eerste minuten van een nieuwe demo. Vraagt een migratie |
