# Changelog

## Opslag loopt vol: voorspelling (2026-12-27)
Migratie `supabase/migrations/20261230000000_storage_forecast.sql` (leesfunctie `storage_daily`, en het demomodel). **Nog niet online uitgevoerd.** Tot dan meldt het vak dat de voorspelling niet beschikbaar is; de rest werkt. Herkomst: `research/emerging-technology/aiops-emerging.md` (F2).
- **Monitoring** toont welke apparaten binnen 30 dagen 95% opslag bereiken, met groei per dag en verwachte datum. De **apparaatpagina** noemt het bij Signalen.
- Een rechte lijn door de daggemiddelden van 14 dagen, zonder AI. Alleen bij een duidelijke stijging; na opruimen tellen alleen de dagen erna.
- **Demo**: vier systemen (EHV-SRV-003, RDC-DB-002, FRA-DB-001, RDC-STO-002) lopen om de beurt vol en worden opgeruimd. Bestaande demo's krijgen dit met de migratie; alleen hun demometingen van opslag veranderen.
- **Tests**: `tests/capacity.test.ts`, `demo_simulation_smoke.sql` en `e2e/simulation.spec.ts`.
- **Opgelost**: hydratiefout als je direct na een omgevingswissel doorklikte (`SwitchNotice`), en een wachtfout in `e2e/simulation.spec.ts` die de test af en toe rood maakte.

## Garantie bewaken (2026-12-27)
Geen migratie: de datums stonden al in de database en in de demo, maar waren nergens te zien. Herkomst: `research/it-service-management/itsm-asset-management.md` (§4.7: waarschuwen vóór het einde van de garantie).
- **Infrastructuur** toont hoeveel apparaten binnen 90 dagen uit de garantie lopen; het getal opent die lijst.
- **Inventaris**: filter op garantie (binnen 90 dagen of verlopen), met de kolom "Garantie tot" om op te sorteren. De CSV-export volgt het filter. Apparaten buiten gebruik tellen niet mee.
- **Apparaatpagina**: "Aangeschaft op" en "Garantie tot" zijn te zien en te bewerken.
- **Hersteld**: een foutmelding na een geweigerd formulier verscheen niet als de pagina al openstond (`FlashBanner`). Dat gold voor elk formulier dat zijn fouten via `flashError` meldt.
- **Demo**: werkt meteen, ook in bestaande demo's (bij een nieuwe demo 9 apparaten binnen 90 dagen en 23 verlopen).
- **Tests**: `tests/warranty.test.ts` en `e2e/inventory.spec.ts`.

## Simulatie bedienen tijdens het opbouwen van een demo (2026-12-27)
Migratie `supabase/migrations/20261229000000_demo_controls_lock.sql` (vier functies; geen tabellen of gegevens gewijzigd). **Nog niet online uitgevoerd.**
- **Scenario starten of stoppen, pauzeren en tempo wijzigen** melden in de eerste minuten van een nieuwe demo nu meteen "De demo wordt nog opgebouwd; probeer het over een minuut opnieuw." Eerst: tot 8 seconden wachten en dan een algemene fout.
- **Terugzetten** geeft die melding alleen nog tijdens het opbouwen. Valt de actie samen met een gewone simulatiestap, dan wacht hij kort in plaats van te weigeren.
- **Tests**: `supabase/tests/demo_controls_lock_smoke.sql`, met een tweede sessie die de simulatie vasthoudt.

## CI hersteld en uitdunnen van demometingen (2026-12-22)
Migratie `supabase/migrations/20261228000000_purge_demo_samples_plan.sql` (één functie; geen tabellen of gegevens gewijzigd). Online uitgevoerd.
- **Uitdunnen** (`app.purge_demo_samples`, elk uur via pg_cron) kon met verouderde tabelstatistieken uren doorlopen. Daardoor liep CI sinds Demo 2.0 vast op `demo_simulation_smoke.sql`. De functie verwijdert nu via de primaire sleutel: 0,3 s in plaats van afgebroken na 20 s.
- **CI** gebruikt de Supabase CLI uit `package-lock.json` en heeft tijdslimieten (90 minuten, SQL-tests 20 minuten).
- **Toegankelijkheid**: in Vista past de tabbalk op `/topology` niet altijd; tijdens het laden was hij dan niet met het toetsenbord te scrollen. Nu wel.
- **Documentatie** gelijkgetrokken met de online omgeving en Demo 2.0.

## Werkruimtes: Infrastructuur, Alerts en Toegang (Redesign 3.0, 2026-12-19)
Geen migratie, geen nieuwe afhankelijkheden, geen API-wijzigingen. Besluit: ADR 0030; ontwerpregels: `docs/DESIGN.md` §19.
- **Infrastructuur** (`/infrastructure`) is een verkenner: strook met statusverdeling en kerngetallen, klassen links (servers, netwerk, werkplekken, VM's, containers, databases, opslag, cloud, overig), een gegroepeerde lijst met zoeken, sorteren, belasting en alerts, en rechts een inspector met kenmerken, belasting, alerts, gebeurtenissen, samenhang en acties.
- **Alerts** (`/alerts`) is een triageconsole: tabbladen met aantallen, een wachtrij per ernst (opgelost: per dag), en het onderzoek van een alert naast de lijst met het getroffen apparaat, andere open alerts en gebeurtenissen. `/alerts/[id]` gebruikt hetzelfde onderzoek.
- **Toegang** (`/access`) is een werkruimte: rolverdeling, ledenlijst per rol, identiteitskaart met rol kiezen en intrekken, rechtenmatrix met de gekozen rol gemarkeerd, en wijzigingen in toegang uit de auditlog.
- De selectie staat in de URL (`?asset=`, `?alert=`, `?lid=`). Alle bestaande acties, filters, de CSV-export en de rechtencontrole zijn ongewijzigd.
- Licht, Donker en Vista; op smalle schermen één kolom en vervangt de selectie de lijst.
- **Tests**: `tests/workspaces.test.ts` (12 tests); `e2e/invite.spec.ts` opent eerst het lid.

## Meldingen in de app bij een nieuwe alert (2026-12-19)
Geen migratie. Besluit: ADR 0031.
- **Pop-up rechtsonder** als er een alert opengaat (of heropent) terwijl je NEXORA open hebt: ernst, titel, apparaat en "Bekijken". Hoogstens drie tegelijk; verdwijnt na 12 seconden, behalve met muis of focus erop.
- **Instellingen › Meldingen in NEXORA**: per browser alle nieuwe alerts, alleen kritiek, of uit.
- Er gaat niets naar buiten. In de demo alleen demo-alerts.
- **R39** (demo aanmaken en de tijdsgrens): gemeten, nu 3 s lokaal en 4,4 s online tegen een grens van 8 s; status Beperkt.

## CSV-export en -import (Fase 8c, 2026-12-19)
Migratie `supabase/migrations/20261227000000_import_components.sql` (één functie; geen tabellen of gegevens gewijzigd). Besluit: ADR 0029.
- **Exporteren (CSV)** op de inventaris, alerts, risico's en auditlog (`/api/export/…`).
  - Met dezelfde filters als de lijst, zonder paginering (tot 20.000 rijen).
  - Nederlands met `;`, Engels met `,`; UTF-8 met BOM, zodat Excel accenten goed toont.
  - Formules in cellen worden onschadelijk gemaakt (CSV-injectie).
  - Een export uit de demo heet `nexora-demo-…csv` en bevat alleen demogegevens. De auditlog alleen voor beheerders en engineers.
- **Importeren (CSV)** van apparaten (`/infrastructure/environment/import`, beheerders en engineers).
  - Eerst een voorbeeld: nieuw, bijwerken, ongewijzigd en fouten per rij. Pas na "Importeren" wordt opgeslagen, in één transactie.
  - Herkenning aan de naam; lege cellen veranderen niets; er wordt nooit iets verwijderd.
  - Nederlandse en Engelse koppen; een export van de inventaris kan terug als import. Voorbeeldbestand te downloaden.
- **Code**: de zoekvragen van de inventaris en de alertlijst staan nu in `src/lib/list-queries.ts`, gedeeld door pagina en export.
- **Tests**: `tests/csv.test.ts`, `supabase/tests/import_smoke.sql` (in CI), `e2e/export-import.spec.ts`; de lektest controleert ook de exports, de taaltest ook de importpagina.

## Alerts voor netwerk en diensten, automatisering bij alerts (2026-12-19)
Migratie `supabase/migrations/20261226000000_alert_types_and_automations.sql` (checks, functies, een trigger en standaardregels; geen bestaande gegevens gewijzigd). Besluit: ADR 0028.
- **Vier nieuwe alertregels**: hoge latentie, pakketverlies, hoog foutpercentage en trage responstijd. Het zijn drempelregels zoals CPU en geheugen, met ms of % in de tekst.
- **Acht automatiseringen bij alerts**: offline, CPU, geheugen, opslag, latentie, pakketverlies, foutpercentage en responstijd.
  - Een geopende alert (niet onderdrukt) leidt tot een voorstel. Uitval en netwerk worden automatisch vastgelegd; de rest wacht op goedkeuring.
  - Elk voorstel legt alleen een intern opvolgpunt vast.
  - "Regels nu uitvoeren" neemt ook open alerts mee.
- **Productie ongewijzigd**: de nieuwe regels en automatiseringen staan klaar maar uit. In de demo staan ze aan, met drempels die bij de simulatie passen.
- **Pagina's**: Alerts › Regels kent de nieuwe types (eigen standaarddrempel, stap en eenheid); Automatisering toont waar elke regel op reageert.
- **Reparatie demo** (migratie `20261226010000_demo_tick_skip_locked.sql`): in de eerste minuut na het openen van een demo kon elke pagina tot 8 s hangen en een fout loggen. Het aanvullen van de historie hield de simulatierij vast, en `demo_tick` wachtte daarop. Nu slaat `demo_tick` een vastgehouden rij over (3 ms in plaats van 8 s). Gevonden door de lektest.
- **Tests**: `supabase/tests/alert_automation_smoke.sql` (in CI), unittests voor de drempels; tellingen in `automation_smoke`, `phase6b` en `phase8a` bijgewerkt.

## Demo 2.0: levende simulatie (2026-12-15)
Migraties `supabase/migrations/20261225000000_demo_types_and_metrics.sql` (drie soorten apparaten, acht meetwaarden) en `20261225010000_demo_simulation.sql` (motor, twee tabellen, twee pg_cron-taken). Raakt alleen demo-organisaties. Besluit: ADR 0027; verslag: `docs/audit/2026-12-15-demo-2.md`.
- **NEXORA Demo Corporation**: 256 apparaten in zes vestigingen.
  - Bestaand: Utrecht (nu "Kantoor Utrecht") en Tilburg.
  - Nieuw: Hoofdkantoor Amsterdam, Datacenter Rotterdam, Ontwikkelcentrum Eindhoven en Cloudregio Frankfurt.
  - Daarin Kubernetes-clusters, load balancers, API-gateways, containers, databases en opslag, met afhankelijkheden, workloads, software en risico's.
- **Levende metingen**: één deterministisch model (dagritme, nacht en back-up, weekend, ruis, pieken).
  - Het model schrijft per stap ~1.500 punten, voor 18 meetwaarden.
  - Nieuwe meetwaarden: verzoeken per seconde, foutpercentage, responstijd, IOPS, querylatentie, cachetreffers, herstarts en pods.
  - Historie: 24 uur per 10 minuten en 30 dagen per 12 uur.
- **Simulatie** (`/simulation`, via de DEMO-markering in de bovenbalk):
  - starten, pauzeren en hervatten, tempo (3 min, 1 min of 20 s per stap);
  - tien scenario's met doel, intensiteit, duur, start (ook later) en herstel (geleidelijk of direct);
  - stoppen en terugdraaien;
  - wat de simulatie deed, en afgelopen scenario's;
  - terugzetten van metingen, alerts, topologie of alles, met bevestiging.
- **Effecten**: een scenario raakt het doel en wat ervan afhangt.
  - Alerts, status, topologie, monitoring en geschiedenis volgen via dezelfde regels als in productie.
  - "Apparaat offline" zet het apparaat offline en brengt het na afloop terug.
- **Scheiding in de database**: elke simulatiefunctie weigert productie, de tabellen zijn alleen leesbaar en de motor schrijft alleen bron `demo`. Viewers kijken; beheerders en engineers bedienen; alleen beheerders zetten metingen, topologie of alles terug.
- **Snel en begrensd**:
  - een nieuwe demo opent binnen 2,5 s, en de historie wordt binnen een minuut aangevuld;
  - zelf pauzeren na 2 uur zonder handeling;
  - uitdunnen van live punten elk uur;
  - een stap per kijkend scherm, plus pg_cron als vangnet.
- **Topologie**: iconen en weergaven voor de nieuwe soorten.
  - Grafieken voor verzoeken per seconde, foutpercentage en responstijd zodra een dienst ze meldt; anders "Geen databron".
  - Het detailpaneel toont de nieuwe meetwaarden per apparaat.
- **Tests**: `supabase/tests/demo_simulation_smoke.sql` (in CI), `tests/demo-simulation.test.ts`, `e2e/simulation.spec.ts`; de lektest laadt `/simulation`. Tellingen in bestaande tests zijn bijgewerkt met waarden uit de database.

## Automatisering bij afhankelijkheden en drempelalerts (2026-12-15)
Migraties `supabase/migrations/20261224000000_automation_dependencies_statement.sql` en `20261224010000_alert_signals_org_filter.sql` (alleen functies en een trigger; geen tabellen of gegevens). Besluit: ADR 0026.
- **Sneller**: een nieuwe afhankelijkheid draaide voor elke rij alle regels voor de hele organisatie (42 s per rij bij 1200 verbonden apparaten). Nu één keer per statement, alleen de SPOF-regel, en alleen voor de apparaten waarvan de impact kan groeien. 1800 afhankelijkheden in één statement: 0,6 s.
- **Zelfde uitkomst**: de SPOF-telling stopt bij de drempel en geeft voor elk apparaat hetzelfde antwoord als `impact_of`. Verwijderen start geen run meer (de impact daalt dan alleen).
- **Tests**: `supabase/tests/automation_spof_smoke.sql` (in CI).
- **Drempelalerts**: migratie `20261224010000_alert_signals_org_filter.sql`. `alert_signals` zoekt metingen nu via de index (met `org_id`); lokaal ging `evaluate_alerts` van gemiddeld 164 s naar 0,7 s, met dezelfde uitkomst.

## Topologie 2.0 (2026-12-15)
Migratie `supabase/migrations/20261223000000_topology_metrics.sql` (alleen drie leesfuncties; geen tabellen of gegevens gewijzigd). Besluit: ADR 0025; verslag: `docs/audit/2026-12-15-topologie-2.md`.
- **Weergaven**: Overzicht, Netwerk, Infrastructuur, Applicaties, Afhankelijkheden, Verkeer, Problemen en impact, Cloud en containers, Metingen. De keuze staat in de URL.
- **Kerncijfers**: knooppunten, online, offline, verstoord, actieve verbindingen, open alerts, doorvoer en gemiddelde latentie, met de verandering ten opzichte van de vorige periode. Klikken filtert.
- **Kaart**: een icoon per soort, een statusrail, alertbadges, lijnen per relatiesoort met richting, status, gemeten verkeer en herkomst (waargenomen of handmatig). Verder: tooltip op lijnen, contextmenu, minikaart, volledig scherm, meerdere knooppunten selecteren, soorten en lijnen verbergen, en groepen in- en uitklappen.
- **Indelingen**: eigen, hiërarchisch, horizontale stroom, krachtgestuurd, cirkel, raster, geclusterd.
- **Detailpaneel**: Overzicht, Prestaties, Afhankelijkheden, Alerts, Gebeurtenissen, Metadata.
- **Grafieken**: CPU, geheugen, doorvoer, latentie met P50-P99, pakketverlies, verbindingsactiviteit, beschikbaarheid, warmtekaart, verdeling van verkeer, tijdlijn en een Sankey van verkeersstromen. Tot drie apparaten vergelijken. Foutpercentage en verzoeken per seconde tonen "Geen databron".
- **Filters en periode**: soort, status, locatie, netwerk, applicatie, drempels voor CPU, geheugen en latentie, alleen met alerts, zoeken op naam, hostname of IP. Meetperiode 15 min tot 30 dagen of een eigen periode. Vernieuwen, automatisch verversen en "Bijgewerkt".
- **Grote omgevingen**: boven 400 apparaten start de kaart geclusterd en ingeklapt; boven 200 knooppunten wordt alleen getekend wat in beeld is. Gegevens komen in blokken van 1000 rijen (`src/lib/paged.ts`), zodat niets stil wegvalt boven de PostgREST-grens (RISKS R3).
- **Behouden**: filters, groeperen met "Indeling bewaren", slepen en opslaan, een afhankelijkheid tekenen, verwijderen met bevestiging, `?focus=`, het tekstoverzicht, en Delete doet niets.
- **Tests**: `supabase/tests/topology_smoke.sql` (in CI), `tests/topology-workspace.test.ts` (30), `e2e/topology.spec.ts`; de lektest laadt de nieuwe weergaven en de API.

## Online via Vercel (2026-12-15)
Geen codewijziging; alleen inrichting en documentatie.
- **Supabase**: project `nexora` (Free, Frankfurt `eu-central-1`) met alle 25 migraties; `security_smoke.sql` slaagt online, de vijf `pg_cron`-taken draaien. Geen seeddata.
- **Auth online**: registratie uit (getest: `signup_disabled`), links 24 uur geldig, wachtwoord minstens 8 tekens, Site URL en Redirect URL op het Vercel-adres. Eigen e-mailsjablonen kunnen op Free niet zonder SMTP.
- **Vercel**: project `nexora` gekoppeld aan GitHub (`main` is productie), functies in Frankfurt (`fra1`), vier variabelen in Production (`SUPABASE_SERVICE_ROLE_KEY` en `SITE_URL` als geheim).
- **Preview uit**: Vercel bouwt alleen `main` (Ignored Build Step); de twee Previews zonder database zijn verwijderd.
- **Hoofdaccount en productie-organisatie** overgezet (DEPLOYMENT §6): account met dezelfde wachtwoordcode, identiteit, profiel, organisatie, lidmaatschap als beheerder, 8 alertregels en 5 automatiseringsregels. Controlesom lokaal en online gelijk. Geen apparaten, metingen, auditlog of demo.

## Beveiliging voor online gebruik en voorbereiding op Vercel (2026-12-13)
Migratie `supabase/migrations/20261222000000_revoke_anon_key_management.sql` (alleen rechten ingetrokken; geen tabellen of gegevens). Rapport: `docs/audit/2026-12-13-beveiliging-en-vercel.md`; besluit: ADR 0024.
- **Sessiecookies** zijn nu `HttpOnly` en `SameSite=Lax`, en in productie `Secure` (`src/lib/supabase/cookies.ts`).
- **HSTS** op elke route (`max-age=63072000`, zonder `includeSubDomains`).
- **Sleutelbeheer**: vijf beheerfuncties voor sleutels en tokens zijn niet meer aanroepbaar zonder in te loggen.
- **Apparaatpagina's** controleren het id uit de URL voordat het in een databasefilter gaat; anders een 404.
- **Herstelmail**: eigen sjablonen voor uitnodigen en wachtwoordherstel, met een link naar `/welkom`. Die pagina toont bij herstel "Wachtwoord kiezen", zonder naamveld.
- **`/auth/callback`** stuurt door naar `SITE_URL` of het adres van de bezoeker, niet meer naar `localhost`; de foutmelding is vertaald.
- **README**: startstappen kloppen weer met het project (geen `supabase init`), het oude themaverhaal is vervangen en er is een verwijzing naar `docs/DEPLOYMENT.md`.
- **Repository**: `.gitignore` sluit alle `.env`-bestanden behalve `.env.example` uit, plus `.vercel`, back-ups, lokale databases, logs en sleutelbestanden. `.env.example` herschreven met uitleg per variabele.
- **Node**: `engines.node >= 22`; CI draait op Node 24 in plaats van 20.
- **Handleiding**: `docs/DEPLOYMENT.md` voor GitHub, Vercel, het Supabase-project en het overzetten van het hoofdaccount.
- **Tests**: `tests/hardening.test.ts` (7), `supabase/tests/security_smoke.sql` (in CI), `e2e/recovery.spec.ts`; de callback-test in `e2e/phase1.spec.ts` controleert ook het adres.

## Accounts uitnodigen (2026-12-13)
Migratie `supabase/migrations/20261221000000_member_invitations.sql` (alleen functies; geen tabellen of gegevens gewijzigd). Geen wijziging in monitoring, automatisering of de machine-API's (ADR 0023).
- **Oorzaak hersteld**: "Geen gebruiker met dit e-mailadres. Laat de persoon zich eerst registreren." kwam doordat NEXORA alleen bestaande accounts kon toevoegen. Accounts ontstonden alleen via openbare registratie.
- **Uitnodigen** in Toegang: een beheerder vult e-mailadres, naam en rol in. Bestaat het account nog niet, dan maakt NEXORA het aan en toont het één keer een link van 24 uur, die de beheerder zelf doorgeeft. Bestaat het al, dan wordt het meteen lid.
- **Activeren** op `/welkom`: de persoon kiest een wachtwoord en komt op het dashboard, met de gekozen rol. Een gebruikte of verlopen link werkt niet meer.
- **Ledenlijst**: beheerders zien e-mailadressen en de status Uitgenodigd of Actief. Er zijn knoppen voor "Nieuwe link" en "Uitnodiging intrekken". Intrekken verwijdert een account dat nooit is gebruikt.
- **Geen dubbele accounts of stille rolwijziging**: nog een keer uitnodigen geeft "Dit account is al lid van de organisatie".
- **Openbare registratie dicht**: de knop "Registreren" en de actie zijn weg, en Supabase weigert `/auth/v1/signup` (`enable_signup = false`). Ook magic link, anoniem inloggen, OAuth en uitnodigen zonder beheersleutel worden geweigerd, en een lid kan zichzelf geen beheerder maken (getest). Het eerste account maak je in Supabase Studio.
- **Nieuwe omgevingsvariabelen**: `SUPABASE_SERVICE_ROLE_KEY` (alleen server) en `SITE_URL` (optioneel).
- **CI**: geeft de beheersleutel door aan de e2e-tests en draait nu ook `vista_theme_smoke.sql`, `locale_smoke.sql` en `invite_smoke.sql`.
- **Tests**: `tests/invite.test.ts`, `supabase/tests/invite_smoke.sql`, `e2e/invite.spec.ts`; e2e-testgebruikers via `e2e/users.ts`.

## Laadindicator (2026-12-12)
Geen wijziging in gegevens, monitoring, automatisering, API of rechten (ADR 0022).
- **Eigen laadindicator**: het netwerk uit het logo meet zijn drie knooppunten om de beurt, binnen een meetschaal met een meelopende wijzer. Eigen uitwerking in Licht, Donker en Windows Vista Aero; rustig bij minder beweging.
- **Andere pagina**: de werkruimte krijgt een sluier met de indicator en "Gegevens ophalen…", tot de pagina er is. Bovenbalk en navigatie blijven bruikbaar.
- **Knoppen en statusregels**: een kleine variant in elke bezige knop (vervangt de draaiende ring) en bij zoeken, de assistent, taal, omgeving en het monitoringpaneel.
- **Op de achtergrond**: het logo in de bovenbalk pulseert zolang er gegevens worden opgehaald, ook bij live bijwerken.
- **Tests**: `tests/activity.test.ts` en `e2e/loader.spec.ts`.

## Taal: Nederlands of English (2026-12-12)
Migratie `supabase/migrations/20261220000000_profile_locale.sql` (alleen een nieuwe kolom `profiles.locale`, standaard `nl`). Verder geen wijziging in monitoring, automatisering, API of rechten (ADR 0021).
- **Taalkeuze** in Instellingen onder Weergave: Nederlands of English. De keuze wordt direct toegepast, per account bewaard en na het inloggen overgenomen.
- **Vertaald**: alle schermen, knoppen, labels, meldingen en foutteksten, de assistent, en datums en getallen (`en-GB`). Nederlands blijft de standaard.
- **Blijft Nederlands**: tekst die al in de database staat (alerttitels, gebeurtenissen, risico's, taken, demodata) en meldingen van de machine-API's.
- **Reparatie**: de kolom Hardware in de inventaris was altijd leeg, en het tabblad Hardware op de apparaatpagina stond er ook zonder gegevens. Beide tonen nu de juiste stand.
- **Tests**: `tests/i18n.test.ts`, `supabase/tests/locale_smoke.sql` en `e2e/locale.spec.ts` (met axe op twintig routes in het Engels).

## Thema Windows Vista Aero (2026-12-12)
Migratie `supabase/migrations/20261219000000_theme_vista_aero.sql` (alleen de toegestane waarden van `profiles.theme_mode`). Verder geen wijziging in gegevens, monitoring, automatisering, API of rechten (ADR 0020).
- **Nieuw thema "Windows Vista Aero"** in Instellingen onder Weergave, naast Systeem, Licht en Donker. Het wordt direct toegepast, per account bewaard en is nooit donker, ook niet op een donker systeem.
- **Bureaublad**: een eigen aurora-achtergrond, diepblauw met turquoise en groene lichtbanen.
- **Glas**: bovenbalk en navigatie zijn van glas, met reflectie en een gloed op het actieve item. De werkruimte is een venster met een glasrand.
- **Iconen**: elk object- en statusicoon heeft een gekleurde Vista-variant met glans, waaronder het vierkleurige schild bij Risico's.
- **Bediening**: knoppen, velden, keuzelijsten, schakelaars, tabbladen, tabellen, selecties en voortgangsbalken in Vista-stijl. Het lettertype is Segoe UI, met IBM Plex als terugval.
- **Inloggen en onboarding**: het formulier staat in een venster op de aurora.
- **Toegankelijkheid**: axe geeft in Vista geen schendingen. Wie minder doorzichtigheid instelt, krijgt effen glas.
- **Tests**: `tests/theme.test.ts`, `e2e/theme.spec.ts` (axe in Vista en een nieuw scenario) en `supabase/tests/vista_theme_smoke.sql`.

## Layout Update 2.0 (2026-12-12): achtergronden, navigatie en bovenbalk
Geen migratie. Geen wijziging in gegevens, monitoring, automatisering, API of rechten (ADR 0019).
- **Inlogscherm en onboarding**: nieuw ontwerp. Links staan een korte omschrijving en een illustratie die bij het thema past, rechts het formulier. De formulieren werken zoals voorheen.
- **Achtergronden**: twee eigen ontwerpen door de hele applicatie. Licht is een tekentafel met een puntraster en hoogtelijnen, Donker een printplaat met sporen. Panelen blijven dicht, zodat tekst altijd goed leesbaar is.
- **Bovenbalk**: loopt over de volle breedte, met het logo (link naar het overzicht), de organisatie, zoeken, de omgeving, het account en Uitloggen.
- **Linkernavigatie**: nieuwe vormgeving in hetzelfde donkere frame als de bovenbalk. Het actieve item heeft een accentbalk en groepen zijn gescheiden door een lijn. De items en de werking zijn niet gewijzigd.
- **Thema**: de wisselaar rechtsboven is weg. Je kiest het thema nu in Instellingen onder Weergave (Systeem, Licht of Donker), met een voorbeeldje per keuze. Het wordt direct toegepast en bewaard zoals voorheen.
- **Paginakoppen**: boven de titel staat de groep uit de navigatie (Opvolging, Inzicht, Beheer, Infrastructuur).
- **Tests**: `e2e/theme.spec.ts` kiest het thema in Instellingen en controleert dat de bovenbalk geen themaknoppen meer heeft.

## Layout Update (2026-12-11): ontwerpsysteem Meetstaat
Geen migratie. Geen wijziging in gegevens, acties of rechten (ADR 0018).
- **Nieuwe uitstraling** op alle pagina's: IBM Plex als lettertype, vlakke panelen, tabellen met een ernstrand, tijdlijnen en tijden en getallen in monospace. De linkernavigatie is ongewijzigd.
- **Overzicht**: de toestand staat bovenaan in één band, met alerts, aandacht, offline, gemeten, verouderd en voorstellen, en een statusbalk van alle apparaten. Daaronder wat aandacht vraagt, locaties, gebeurtenissen als tijdlijn, automatisering en metingen. De vier tellerkaarten zijn weg.
- **Infrastructuur**: inventaris en meting apart, met de hoogste belasting per apparaat.
- **Apparaat en alert**: een kop met feitenstrook. Gegevens eerst om te lezen; bewerken achter "Gegevens bewerken".
- **Risico's en automatisering**: tabellen met ernst, links naar het apparaat en tellingen. Afgehandelde voorstellen staan als tijdlijn.
- **Instellingen** als rijen met uitleg; de **assistent** als gespreksverslag.
- **Grafieken**: kleuren die ook voor kleurenblinden te onderscheiden zijn, en de laatste waarde per reeks in de kop.
- **Mobiel**: op 390 px loopt geen pagina meer breder dan het scherm.
- **Afhankelijkheid**: `@fontsource/ibm-plex-sans` 5.3.1 en `@fontsource/ibm-plex-mono` 5.3.2 (zelf gehost, geen extern verzoek).
- **Tests**: `e2e/live.spec.ts` volgt de nieuwe opbouw van het overzicht en de apparaatpagina.

## Fase 8a (2026-12-11): één gemeten status, live bijwerken, zoeken en geschiedenis
Migratie `supabase/migrations/20261218000000_phase8a_status_search_history.sql` (ADR 0017).
- **Eén status, overal dezelfde**: Online, Offline en Onbekend komen alleen nog uit metingen. Een apparaat dat niemand meet, heet "Niet gemeten" en telt niet meer als online. Dat geldt voor het overzicht, de inventaris, de apparaatpagina, de kaart, de netwerklijst en de AI-assistent.
- **Met de hand** kies je in productie alleen nog In gebruik, Onderhoud of Buiten gebruik. In de demo verandert niets.
- **Overzicht**: de samenvatting zegt hoeveel apparaten niet gemeten worden en zegt nooit "alles in orde" over apparaten die niemand meet. Apparaten met status onbekend staan bij wat aandacht vraagt.
- **Live**: nieuwe alerts en statuswissels verschijnen zonder verversen, binnen ongeveer een halve minuut. Bij Alerts staat het aantal actieve alerts. Typen en slepen worden niet onderbroken.
- **Zoeken** (knop bovenaan of Ctrl+K): apparaten op naam, hostname, IP-adres, MAC-adres en serienummer, software, pagina's en snelle acties.
- **Geschiedenis**: één tijdlijn met filters op soort, apparaat, tekst en periode, en doorbladeren naar ouder. Wijzigingen tonen oud en nieuw en wie het deed, in plaats van een kort id.
- **Nieuwe alertregel** "Verbinding weggevallen": een bevestigde verbinding is weg terwijl het apparaat aan de andere kant nog werkt. Staat voor elke organisatie aan, na 10 minuten.
- **API** (met sessie): `GET /api/live` en `GET /api/search`.
- **Opgelost**:
  - een knop die je aanklikte terwijl de pagina nog laadde, deed niets; het formulier ging dan als adres met alle velden mee. Knoppen, filters en de omgevingswissel zijn nu uitgeschakeld tot de pagina klaar is;
  - Verwijderen en Toegang intrekken konden in dat moment zonder bevestigingsvraag doorgaan;
  - onterechte hydration-meldingen in de console over de nonce en de minikaart.
- **Tests**: `supabase/tests/phase8a_smoke.sql`, `tests/health.test.ts`, `tests/live.test.ts`, `tests/search.test.ts`, `tests/history.test.ts`, `e2e/live.spec.ts` en nieuwe routes in de lektest.

## Fase 7c (2026-12-11): netwerkapparaten blijvend meten en verbindingen vinden
Migratie `supabase/migrations/20261217000000_phase7c_collector_monitoring.sql` (ADR 0016).
- **Blijvend meten**: elk gevonden apparaat dat iemand toevoegt of koppelt, meet de collector vanzelf elke minuut. Met status, reactietijd en pakketverlies, en via SNMP ook CPU, temperatuur en de poorten naar andere netwerkapparaten. Uit te zetten per apparaat.
- **Eerlijke status**: valt de collector stil, dan worden zijn apparaten onbekend in plaats van offline, met één alert bij de collector. Antwoordt er een ander apparaat op het adres, dan staat dat erbij.
- **Gevonden verbindingen** (Netwerkdetectie): voorstellen uit LLDP en CDP. Na bevestigen staat de verbinding op de kaart en volgt zij de poort.
- **Status van verbindingen** is nu zichtbaar op de kaart, op de apparaatpagina en in de netwerklijst. Dat was alleen in de database te zien, of als Engels woord.
- **Bewaartermijn**: losse metingen in productie worden na 30 dagen definitief verwijderd. Voorheen bleven ze altijd staan, al beweerde `PRIVACY.md` anders.
- **Agent 1.2.0**: meten door de collector. Zonder collectorrol verandert er niets.
- **Opgelost**: de topologiekaart toonde soms geen enkele lijn (ADR 0016).
- **API**: `POST /api/v1/collector/measurements`.
- **Tests**: `supabase/tests/phase7c_smoke.sql`, Go-tests in `agent/discovery`, uitbreidingen in `tests/discovery.test.ts`, `tests/monitoring-status.test.ts` en `e2e/network-scan.spec.ts`.

## Fase 7b (2026-12-11): collector en netwerkdetectie
Migratie `supabase/migrations/20261216000000_phase7b_discovery.sql` (ADR 0015).
- **Netwerkdetectie** (nieuw tabblad onder Infrastructuur): een computer met de agent zoekt apparaten in subnetten die een beheerder toestaat, in NEXORA én op de computer zelf. Met rooster, tempo, optioneel tijdvenster en "Nu scannen".
- **Gevonden apparaten** staan in een eigen lijst en tellen nergens mee tot iemand ze toevoegt, koppelt of negeert. Lijkt een vondst op een bekend apparaat, dan staat dat erbij.
- **SNMP**: fabrikant, model, serienummer en naam, met SNMPv3 (of v2c na een uitdrukkelijke keuze). De aanmelding blijft op de collector.
- **Scanlogboek**: wat er gescand is, wanneer, waarom en met welk resultaat.
- **Agent 1.1.0**: nieuwe opdrachten `collector` en `snmp`. Zonder die opdrachten verandert er niets.
- **Apparaat aansluiten**: de collector is nu een beschikbare methode voor netwerkapparatuur.
- **Opgelost**:
  - klikken op filters en tabbladen bleef in de productiebuild geregeld hangen. Oorzaak was het gedeelde laadscherm "Laden…"; dat is weg (R11, ADR 0015);
  - een onbekend apparaat geeft nu een echte 404;
  - een bericht met een NUL-teken liet de ingest steeds opnieuw falen;
  - de eerste kolom van sommige tabellen was grijs, met een los lijntje onder de laatste rij.
- **API**: `POST /api/v1/collector/config` en `POST /api/v1/collector/scans`.
- **Tests**: `supabase/tests/phase7b_smoke.sql`, `tests/discovery.test.ts`, Go-tests in `agent/discovery`, `e2e/network-scan.spec.ts`.

## Fase 7a (2026-12-10): Windows-agent en Apparaat aansluiten
Migratie `supabase/migrations/20261215000000_phase7a_agent.sql` (ADR 0014).
- **Nieuwe Windows-agent** (`agent/`, Go): draait als service, meldt elke minuut status en belasting en elke dag hardware en software. Bij een storing bewaart hij metingen tot 24 uur en stuurt ze later zonder dubbelen na. Bouwen: `sh agent/build.sh`.
- **Apparaat aansluiten** vervangt "Detectie en agents": kies het soort apparaat en zie welke methode past. Netwerkapparatuur uitlezen staat er als nog niet beschikbaar bij.
- **Mogelijk dubbel of verwisseld**: signalen bij hetzelfde serienummer, dezelfde systeem-UUID, hetzelfde MAC-adres of dezelfde computernaam, en bij een computernaam die niet klopt. NEXORA voegt niets samen.
- **Ingest-API**: neemt hardware (`inventory.hardware`) en `agent.version` aan; nieuw is `POST /api/v1/unenroll`.
- **Overzicht**: "Nu online" en "Aangesloten apparaten" tonen gemeten waarden in plaats van "Niet beschikbaar".
- **Verwijderd**: de Python-agent, de knop "Detecteer mijn laptop" en agenttoegang aan- en uitzetten. Eerder gelezen hardwaregegevens blijven staan.
- **Opgelost**:
  - op Integraties bleef de knop na het maken van een token vaak op "Bezig…" staan (R11);
  - op smalle schermen liepen pagina's met brede tabellen buiten beeld, onder andere de inventaris en Alerts;
  - de hardwarepagina toonde de status als "active".
- **Beveiliging**: in productie mag de browser geen verbinding met localhost meer maken (R5).
- **Tests**: `supabase/tests/phase7a_smoke.sql`, `tests/connect.test.ts`, Go-tests in `agent/`, `e2e/agent.spec.ts`; een agent-job in CI.

## Fase 6b (2026-12-09): alerts, onderhoud, beschikbaarheid en meldingen-outbox
Migratie `supabase/migrations/20261214000000_phase6b_alerts_maintenance_outbox.sql` (ADR 0013).
- **Nieuwe pagina Alerts** onder Opvolging, met drie tabbladen:
  - Alerts: zoeken, filteren op toestand en ernst, snel bevestigen;
  - Regels;
  - Onderhoud.

  Op het dashboard staat een tegel met actieve alerts, en op de apparaatpagina een link naar de alerts van dat apparaat.
- **Alertregels**: zeven vaste typen met instelbare ernst, drempel, minimale duur en scope (alle apparaten, type of locatie). Elke organisatie krijgt ze als standaardregels. Alleen beheerders wijzigen regels.
- **Levenscyclus**: open, bevestigd (met notitie), gesnoozed (1 uur tot 1 week), onderdrukt en opgelost (met notitie, of automatisch zodra het probleem weg is). Per regel en apparaat is er één actieve alert. Een probleem dat binnen een uur terugkomt, opent dezelfde alert opnieuw. De geschiedenis toont wie wat deed, en "NEXORA" voor automatische stappen.
- **Onderdrukking**: tijdens onderhoud, of als een bovenliggend apparaat offline is, gaat er geen melding uit. De alert blijft zichtbaar met de reden.
- **Onderhoudsvensters**: eenmalig, elke dag of elke week, voor een apparaat, type of locatie, in Nederlandse tijd. De monitoringstatus (6a) gebruikt dezelfde vensters.
- **Gemeten beschikbaarheid** op Infrastructuur > Monitoring:
  - per apparaat;
  - onderhoud telt niet mee;
  - "onbekend" staat apart;
  - zonder heartbeats staat er "Niet gemeten".
- **Meldingen**:
  - een eigen voorkeur per gebruiker (e-mail aan/uit, vanaf ernst, stille uren) en een beleid per organisatie, op Instellingen;
  - meldingen komen in een outbox met idempotentie, een limiet van 20 per uur en retries met backoff;
  - er wordt nog niets verzonden (Fase 8);
  - de demo maakt nooit meldingen.
- **Acties herladen de pagina**: knoppen en formulieren op de alertpagina's en bij Meldingen geven een fout bij het formulier en laden na succes de pagina opnieuw. Reden: in de productiebuild bleef de client-router na een server-actie geregeld hangen (ADR 0013, R11).
- **Kleine verbetering**: `flashError` haalt een oude foutmelding uit de URL voordat er een nieuwe bij komt (`src/lib/flash.ts`).
- **Tests**:
  - `supabase/tests/phase6b_smoke.sql`, ook in CI;
  - `tests/alerts.test.ts`;
  - `e2e/alerts.spec.ts`: van een cron-alert tot bevestigen, snoozen, onderdrukken door onderhoud, een regel wijzigen en verwijderen, voorkeuren opslaan en "demo verstuurt niets";
  - lektest en axe met de nieuwe routes.

## Fase 6a (2026-12-09): ingest-API, sleutels en monitoringstatus
Migratie `supabase/migrations/20261213000000_phase6a_ingest_and_status.sql` (ADR 0012).
- **Apparaat aansluiten**: een beheerder maakt op de nieuwe pagina Integraties een eenmalig token voor een apparaat. Het apparaat ruilt dat via `POST /api/v1/enroll` in voor een eigen sleutel. Opnieuw aansluiten vervangt de oude sleutel; intrekken werkt direct.
- **API-sleutels** voor systemen die voor meerdere apparaten leveren, met naam, verloopdatum, "laatst gebruikt" en intrekken.
- **`POST /api/v1/ingest`**: heartbeat, metingen en inventaris. Zod-validatie, bodylimiet 1 MB, 500 metingen en 5000 softwareregels per verzoek, idempotent via `sequence`, rate limits per sleutel, organisatie en IP met `Retry-After`. Metingen met een onbekende naam of een tijdstip buiten het venster worden per meting geweigerd en teruggemeld. De demo neemt niets aan.
- **Herkennen van apparaten** met een organisatiesleutel: component_id, agent-id, serienummer, MAC, hostname. Twijfel geeft een fout (409), nooit een stille koppeling.
- **Monitoringstatus**: online, onbekend of offline uit de laatste heartbeat, elke minuut bepaald door pg_cron, met hysterese tegen flapperen. Overgangen worden gebeurtenissen, behalve bij apparaten in onderhoud. De apparaatkop toont "Monitoring" en "laatst gezien".
- **Veiligheid**: sleutels staan alleen als SHA-256-hash in de database en zijn voor gebruikers niet leesbaar; geen service-role-sleutel in de app. Beheerhandelingen staan in de auditlog zonder het geheim.
- **Toegankelijkheid**: vijf keuzelijsten op de apparaatpagina hadden geen naam (axe `select-name`).
- **Documentatie**: `docs/INTEGRATIE.md`, `docs/openapi.yaml`, `docs/PRIVACY.md`.
- **Tests**: `supabase/tests/phase6a_smoke.sql` (ook in CI), `tests/ingest.test.ts`, `tests/monitoring-status.test.ts`, `e2e/ingest.spec.ts`; lektest met `/integrations`.

## Fase 5 (2026-12-09): één IT-omgeving en een bruikbare topologie
Geen databasewijziging (ADR 0011).
- **Eén inventaris**: Hardware en IT-omgeving zijn samengevoegd op `/infrastructure/environment`. Een apparaat staat er één keer; hardware is een tabblad van het apparaat. Handmatig hardware registreren zit nu bij Detectie en agents.
- **Oude adressen** verwijzen permanent door: `/components`, `/hardware`, `/infrastructure/hardware` (ook met id) en `/infrastructure/topology`.
- **Inventaris** server-side: zoeken (naam, hostname, locatie, eigenaar, service, begin van een IP-adres), filters op type, status, locatie en "met hardwaregegevens", sorteerbare kolommen, 50 per pagina. Alles staat in de URL, dus een link deelt precies dezelfde weergave. Detaillinks prefetchen niet meer.
- **Apparaatdetail**: vaste kop met status, IP, locatie en belang, met tabbladen Overzicht, Hardware en "In topologie". Geen hardwaregegevens geeft een uitleg in plaats van een 404. De grafiek op het apparaat gebruikt de samengevatte reeksen.
- **Topologie** blijft los in de navigatie en kreeg: status als icoon plus woord op elke node, minimap, groeperen op locatie, type of VLAN, filters en focus in de URL, selecteren met Tab en Enter, verplaatsen met de pijltjestoetsen (wordt opgeslagen), een tekstoverzicht van afhankelijkheden, en foutmeldingen bij opslaan.
- **Veiligheid**: de Delete- en Backspace-toets verwijderen op de kaart niets meer (eerder kon een geselecteerde verbinding met Delete verdwijnen). Verwijderen kan alleen in het detailpaneel, met bevestiging.
- **Tests**: `tests/inventory.test.ts`, `tests/topology.test.ts`, `e2e/inventory.spec.ts` (doorverwijzingen, URL-filters, Delete-toets, groeperen, tekstoverzicht); lektest met de nieuwe routes; axe ook op `/topology`.

## Fase 4, stap 2 (2026-12-09): ontwerpsysteem, thema en "vastlopen"
Migratie `supabase/migrations/20261212000000_phase4_theme_and_metric_series.sql` (ADR 0002, 0003, 0010).
- **Uiterlijk**: één stijl (mix van richting A, B en C) met tokens in `src/app/globals.css`; Aero, Console en Frutiger verwijderd. Zijbalk met iconen, compacte tabellen, status met icoon en woord, monospace voor IP-adressen en getallen.
- **Weergave**: Systeem (standaard), Licht en Donker; per gebruiker bewaard (`profiles.theme_mode`) en zonder flits door de server gerenderd.
- **Dashboard**: samenvatting in één zin, statustelling, "Wat aandacht vraagt", gebeurtenissenfeed, locaties, twee grafieken met elk hoogstens twee reeksen.
- **Vastlopen opgelost**: grafieken gebruiken samengevatte reeksen (`metric_series`) in plaats van 1000 losse punten; pagina 4× kleiner, verversen blokkeert de browser niet meer merkbaar.
- **Nederlands**: navigatie, tabbladen en koppen ("IT Infrastructure", "Topology", "Risk & Insights" e.d.) vertaald.
- **Tests**: `supabase/tests/phase4_smoke.sql`, `e2e/theme.spec.ts` (keuze per gebruiker, axe in Licht en Donker), bijgewerkte themetests.

## Fase 4, stap 1 (2026-12-09): ontwerpbrief en drie richtingen
- `docs/DESIGN.md`: doelgebruikers, analyse van de huidige UI, tonaliteit, hiërarchie, dichtheid, statussysteem, iconen, thema-aanpak.
- `docs/design/`: generator en schermafbeeldingen van drie richtingen (dashboard, tabel, detail). Alleen documentatie; de applicatie is niet gewijzigd.

## Fase 3b (2026-12-09): demo-dataset, netwerkmodel, lege productie en lektest
Migratie `supabase/migrations/20261211000000_phase3b_demo_dataset.sql` (ADR 0009).
- **Netwerkmodel**: tabellen `locations` en `networks` (subnet, VLAN, gateway, DNS) met RLS en samengestelde FK's. Apparaten krijgen locatie, netwerk, afdeling, aanschafdatum en garantie. De database controleert dat het IP in het netwerk ligt en dat het netwerk bij de locatie van het apparaat hoort.
- **Eén centrale demo-dataset** (`app.demo_catalog`): een fictief bedrijf met 2 locaties, 4 afdelingen en 94 apparaten (netwerk, servers, VM's, opslag, printers, 60 werkplekken, toepassingen en cloud), software met verouderde en end-of-life versies, 30 dagen getrapte metingen en een verhaal: gisteren een opgeloste switchstoring in Utrecht, nu een open storing in Tilburg met offline werkplekken. De oude 11 apparaten zitten erin, dus bestaande demo's worden bij "Demodata verversen" aangevuld.
- Demo-hardware heet in de app "Demodata" / "Fictief demo-apparaat", niet "Handmatig".
- **Lege productie** (§6.4): dashboard, infrastructuuroverzicht, apparatenlijst en topologie tonen "Nog geen apparaten aangesloten" met de bestaande acties. "Netwerkbron koppelen" staat er eerlijk als nog niet beschikbaar.
- **Omgevingswissel** (§6.5): de oranje indicator hoort nu bij Demo (streep en label "DEMO · fictieve gegevens"); productie is neutraal. Wisselen laat filters vallen en bevestigt de wissel. Een pad als `//andere-site` kan niet meer als bestemming dienen.
- Teksten die niet meer klopten: het infrastructuuroverzicht zei in Demo dat demodata was uitgesloten; de topologie zei in productie altijd "nog zonder aangesloten apparaten".
- Detailpagina en metingen filteren altijd op de organisatie; de overbodige index op `metric_samples (component_id, …)` is weg.
- **Lektest** `e2e/leak.spec.ts`: canary's in productie en demo; 19 pagina's en 3 detailroutes in beide omgevingen; de volledige HTML (ook de RSC-payload) mag geen canary van de andere kant bevatten. Bewezen gevoelig: zonder organisatiefilter op de risicopagina faalt de test.
- CI: de Postgres-service die poort 54322 met Supabase deelde is weg; `phase3b_smoke.sql` en de lektest draaien mee.
- Documentatie: `docs/ERD.md` (domeinmodel), ADR 0009.

## Fase 3 (2026-12-09): demo als sandbox-organisatie (ADR 0001)
Migratie `supabase/migrations/20261210000000_phase3_demo_sandbox.sql`.
- **Demo is een eigen organisatie** (`organizations.kind = 'demo'`, `parent_id` = productie-organisatie). RLS scheidt demo en productie nu per constructie; er bestaat geen enkele query meer die beide mengt.
- Leden en rollen gelden in beide: `app.membership_org()` leidt de sandbox terug naar de productie-organisatie; `is_member`/`has_role` gebruiken die. Leden toevoegen kan alleen aan de productie-organisatie.
- `org_id`, `kind` en `parent_id` liggen vast na aanmaak (triggers). `automation_tasks` krijgt een samengestelde FK naar zijn regel binnen dezelfde organisatie.
- **Datamigratie**: alle `is_demo`-apparaten met al hun onderliggende rijen (metingen, gebeurtenissen, risico's, hardware, taken, enz.) verhuizen per organisatie naar een nieuwe sandbox "<naam> (demo)". Bij gemengde koppelingen stopt de migratie en verandert er niets. De verhuizing schrijft auditregels zonder gebruiker.
- Demofuncties (`seed_demo_environment`, `seed_demo_telemetry`, `simulate_discovery`) werken alleen in een demo-organisatie; agentscans (`save_agent_hardware`) alleen in productie.
- Nieuw: `create_demo_organization(p_org)` (beheerder, idempotent, 6 per uur) maakt de sandbox met demodata.
- `create_topology_component` krijgt de organisatie mee (`orgId`) in plaats van het eerste lidmaatschap. Het AI-limiet is gedeeld tussen productie en demo.
- App: de omgevingsschakelaar kiest de organisatie via de httpOnly-cookie `nexora_org`, server-side gecontroleerd (`pickActiveOrg`, RLS). Een niet-beheerder zonder demo krijgt een melding. Alle `is_demo`/`?env`-filters op pagina's zijn weg; de oude cookie `nexora_environment` wordt genegeerd en opgeruimd.
- Tests: `phase3_smoke.sql` (lektest), `phase3_migration_pre/post.sql` (migratie op oude data); bestaande SQL-tests aangepast aan het sandboxmodel.

## Fase 2b (2026-12-08): overig fundament
Migratie `supabase/migrations/20261209000000_phase2b_foundation.sql`.
- **Rate limiting** in de database (`app.rate_limits`, vaste vensters). Inloggen: 30 per IP en 10 per account+IP per kwartier; registreren: 10 per IP per uur. De controle loopt vóór Supabase Auth en weigert bij een storing (faalt gesloten). Alleen SHA-256-hashes van IP en e-mailadres worden opgeslagen.
- Zware acties per gebruiker begrensd in de database: demotelemetrie verversen (6/uur), gesimuleerde scan en regels uitvoeren (30/uur). De oude functies staan als `app.*_impl`; de `public`-namen zijn wrappers.
- **Alles goedkeuren** is één RPC (`approve_all_tasks`): één transactie, beheerderscontrole en limiet.
- **Open redirect gerepareerd**: `next=/\evil.example` werd doorgelaten. Nu één geteste controle (`safeNext` in `src/lib/security.ts`) voor login, registratie en e-mailbevestiging.
- Middleware: `next` bij de loginredirect, `x-request-id` per verzoek, `/api/*` zonder sessie geeft 401-JSON i.p.v. een redirect, ververste sessiecookies gaan mee op redirects.
- **`/api/health`**: openbaar, zonder organisatiegegevens; 503 als de database niet bereikbaar is.
- **Gestructureerde logging** (`src/lib/log.ts`): JSON-regels met request-id; `src/instrumentation.ts` logt onafgevangen serverfouten met dezelfde digest die de foutpagina als referentie toont.
- **Gegenereerde Supabase-types** (`src/lib/database.types.ts`) in de servercliënt. Dit vond:
  - de hardwarelijst was altijd leeg (`components[0]` op een object);
  - `addComponent` valideerde het kritiekniveau niet;
  - onboarding ging door met een lege organisatie-ID.
- Hardwarelijst toont alleen apparaten uit de gekozen omgeving.
- Dashboard: een DB-fout bij de apparatenlijst toont de foutpagina i.p.v. "productie is leeg"; andere onderdelen melden "niet alle gegevens geladen"; afgekapte grafieken worden gemeld; demosignalen heten "Demodata".
- AI-assistent: geen quotumverbruik zonder API-sleutel; DB-fouten geven 503 i.p.v. een antwoord op lege data; ongeldige JSON geeft 400.
- Minimale wachtwoordlengte in Supabase 8 (gelijk aan de app).
- CI: lint, `npm audit` (kritiek, productie), `phase2b_smoke.sql` en een controle dat de types bij het schema passen.

## Fase 2a (2026-12-08): P0-reparaties
Zie `docs/audit/2026-12-08-fase-0-1-audit.md` en `docs/adr/`.
- **App hydrateerde niet**: de CSP blokkeerde de inline scripts van Next.js. De CSP wordt nu per verzoek met een nonce gezet (`src/lib/csp.ts`).
- **Middleware draaide nooit**: `middleware.ts` stond in de projectroot terwijl het project `src/` gebruikt. Verplaatst naar `src/middleware.ts`; sessieverversing en routebescherming werken nu.
- AI-assistent en "apparaat toevoegen" in Topologie werken weer via `public`-wrappers rond de `app`-functies; het AI-limiet ligt vast in de database.
- `seed_demo_telemetry` werkt weer (variabele overschaduwde tabelalias); demo heeft weer telemetrie.
- `simulate_discovery` maakt alleen demo-apparaten; de demo-seed koppelt niet meer aan productieapparaten.
- Database: omgeving van een apparaat ligt vast; demo en productie kunnen niet aan elkaar gekoppeld worden; via de API alleen bron `manual`.
- Standaardomgeving is productie; de UI noemt de voorbeeldomgeving "Demo".
- Topology staat zelfstandig in de hoofdnavigatie.
- Hardware-acties tonen fouten als melding (`flashError`/`ActionResult`) in plaats van de foutpagina.
- Thema: "Licht" werkt op een donker besturingssysteem; het initscript volgt systeemwijzigingen en leest localStorage veilig; `ThemeBootstrap` verwijderd.
- Tests: `supabase/tests/phase2a_smoke.sql`, `tests/theme.test.ts`, `tests/environment.test.ts`; `demo_telemetry_smoke.sql` gerepareerd.
- Git-repository met `main` als uitgangsstand en branch `fase-2a`.


## Fase 1 (gedeeltelijk uitgevoerd)
- Playwright, axe, Zod, ESLint/Prettier en Supabase CLI toegevoegd.
- AI-vraaglimiet per organisatie via `app.consume_ai_quota` toegevoegd.
- `create_topology_component` voert component, verbindingen, workloads en gebeurtenis in één database-transactie uit.
- Security headers, veilige `next`-redirects en een productie-Secure-omgevingcookie toegevoegd.
- Nieuwe migratieversies en database-smoketestdekking voor RPC-rechten en rollback zijn toegevoegd.

## Database en demodata
- Nieuwe migratie `20261201000000_demo_telemetry_and_audit.sql`.
- Voeg bron `demo` toe aan meetwaarden en gebeurtenissen.
- Verwijder telemetrie-audittriggers en auditruis voor `metric_samples`.
- Voeg `seed_demo_telemetry` toe voor idempotente admin-vernieuwing van demotelemetrie.
- Onboarding seedt na de demo-omgeving ook de telemetrie.

## Beveiliging en validatie
- Verwijderd ongeoorloofd `"use server"` uit de Supabase-serverhelper.
- Server Actions geven veilige Nederlandse databasemeldingen terug, met technische logging alleen server-side.
- IP, MAC, CIDR, UUID, vaste waarden, namen en organisatiegegevens worden server-side gevalideerd.
- Updates en deletes krijgen organisatie-ID filtering naast RLS.
- Topologiecreatie ruimt het nieuw aangemaakte apparaat op bij een vervolg-fout.

## Ontwerp
- Frutiger Aero en Console als apart huid-systeem in licht, donker en auto.
- Foutbanner, voortgangsknop, productiebadge, app-schil en fout-/laad-/404-staten toegevoegd.
- Banners, knoppen en invoervelden volgen de CSS-thema-variabelen.
- Bellen zijn vaste radiale lagen zonder doorkomende animaties; prefers-reduced-motion en reduced-transparency worden ondersteund.

## Monitoring en interface
- Deterministische sorteervolgorde voor gelijke meettijdstippen.
- Nieuwste meetwaarden worden begrensd en vervolgens voor grafieken omgekeerd.
- Dashboard en detailgrafieken tonen de meetbron als Integratie, Demodata of Handmatig geregistreerd.
- Topologie Delete verwijdert alleen verbindingen en controleert alle client-actieresultaten.
- AI-knoppen tonen geen emoji en zetten alleen na een succesvolle feedbackopslaan de beoordeling.
