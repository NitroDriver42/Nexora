# NEXORA — overdrachtsdocument voor AI-assistenten

Dit document is bedoeld als startpunt voor een andere AI-agent of ontwikkelaar die NEXORA moet begrijpen, controleren of verder ontwikkelen. Lees dit bestand samen met `README.md`, `docs/TESTEN.md` en de relevante bronbestanden.

## 1. Doel van het project

NEXORA is een webapplicatie voor IT-infrastructuurbeheer. Een organisatie kan haar IT-componenten registreren, onderlinge afhankelijkheden visualiseren, risico's opvolgen en infrastructuurmetingen/topologie bekijken. Er is ook een AI-assistent die vragen beantwoordt op basis van beperkte organisatiegegevens.

De interface en foutmeldingen zijn hoofdzakelijk Nederlandstalig.

## 2. Technologie

- Next.js 15 met App Router en React 19
- TypeScript met strikte typecontrole
- Tailwind CSS
- Supabase voor authenticatie, PostgreSQL en Row Level Security (RLS)
- `@supabase/ssr` voor server-side sessies/cookies
- `@xyflow/react` voor de interactieve topologie
- Vitest voor unit tests
- OpenAI Chat Completions API voor de optionele AI-assistent

Vereiste runtime volgens de project-README: Node.js 22 of hoger (`engines` in package.json; CI draait op 24). Supabase CLI en Docker zijn nodig voor de lokale databaseworkflow.

## 3. Belangrijkste mappen en bestanden

| Pad | Verantwoordelijkheid |
|---|---|
| `src/app/(app)/` | Beveiligde applicatiepagina's: dashboard, componenten, topologie, risico's, audit, automatisering, instellingen en assistant |
| `src/app/(app)/actions.ts` | Server Actions voor schrijven/wijzigen/verwijderen |
| `src/app/api/assistant/route.ts` | Server API-route voor vragen aan de AI-assistent |
| `src/lib/org.ts` | Huidige gebruiker, organisatie en rol ophalen |
| `src/lib/supabase/server.ts` | Supabase-serverclient en cookiebeheer |
| `src/lib/types.ts` | Gedeelde types, rollen en rechtenhelpers |
| `src/lib/graph.ts` | Pure logica voor afhankelijkheden/impact en posities |
| `src/lib/monitoring.ts` | Monitoring- en meetwaardelogica |
| `src/components/` | Herbruikbare UI-componenten |
| `supabase/migrations/` | Database-schema en opeenvolgende schemawijzigingen |
| `supabase/tests/` | SQL-smoketests voor database en RLS |
| `tests/` | TypeScript-unit-tests |
| `docs/TESTEN.md` | Teststrategie en handmatige controles |
| `agent/` | Windows-agent in Go (`core/` is platformonafhankelijk); bouwen met `sh agent/build.sh` |
| `docs/WINDOWS_AGENT.md` | Installatie, beveiliging en grenzen van de Windows-agent |

## 4. Hoe de applicatie werkt

### Authenticatie en organisatiecontext
1. Supabase Auth beheert de gebruikerssessie.
2. `src/middleware.ts` ververst de sessie, beschermt applicatieroutes (API: 401-JSON), zet per verzoek de CSP met nonce (`src/lib/csp.ts`) en een `x-request-id`. Let op: met een `src/`-map negeert Next.js een `middleware.ts` in de projectroot.
3. `getContextOrNull()` in `src/lib/org.ts` zoekt de ingelogde gebruiker en diens eerste organisatie-lidmaatschap.
4. `getContext()` stuurt niet-ingelogde gebruikers naar `/login` en gebruikers zonder organisatie naar `/onboarding`.
5. De context bevat Supabase-client, gebruiker, organisatie-ID en rol.

Let op: de huidige implementatie kiest het eerste lidmaatschap op basis van `created_at`. Ga er niet vanuit dat er al een organisatiekeuzeschakelaar bestaat.

### Rechten en gegevensisolatie
- Rollen zijn onder meer `admin`, `engineer` en `viewer`.
- Schrijfacties horen via server-side acties te lopen.
- `editor()` in `actions.ts` weigert gebruikers zonder bewerkrechten.
- RLS in PostgreSQL is de uiteindelijke beveiligingsgrens; controle in Server Actions is een extra laag en vervangt RLS niet.
- Iedere nieuwe tabel met organisatiegegevens moet passende RLS-policies krijgen.
- Gebruik nooit een Supabase service-role key in de browser of in een `NEXT_PUBLIC_*`-variabele.
- **Accounts** (ADR 0023): geen openbare registratie (`enable_signup = false`). Een beheerder nodigt uit in Toegang (`src/app/(app)/access/actions.ts`); de persoon activeert op `/welkom`. De beheersleutel staat alleen in `src/lib/supabase/admin.ts` (`SUPABASE_SERVICE_ROLE_KEY`, server) en wordt pas gebruikt na `add_member_by_email` of `org_member_accounts` als de beheerder zelf. Helpers zonder `"use server"` in `src/lib/accounts.ts`. e2e-testgebruikers via `e2e/users.ts`.

### Componenten en topologie
- Componenten worden in de tabel `components` opgeslagen.
- Afhankelijkheden staan in `dependencies`.
- Fysieke/logische verbindingen staan in `topology_connections`.
- Workloads staan in `component_workloads`.
- De topologie gebruikt React Flow (`@xyflow/react`) en slaat posities op bij componenten.
- `src/lib/graph.ts` bevat herbruikbare berekeningen; houd deze functies bij voorkeur zuiver en testbaar.

### Monitoring en risico's
- Monitoringgegevens komen uit onder andere `metric_samples` en infrastructuurevents.
- Het dashboard hoort ontbrekende meetgegevens als niet beschikbaar te tonen, niet als nulmetingen.
- Risico's en bevindingen worden in de database bijgehouden. Controleer bij wijzigingen de bijbehorende migraties, queries en RLS-policies.

### Hardware-inventaris
- Hardware wordt als component in `components` geregistreerd; gedetailleerde specificaties staan in `hardware_inventory`, software in `software_inventory` en scanmomenten in `inventory_scans`.
- Gegevens komen binnen via de Windows-agent of de ingest-API (10g, 10i) of via het handmatige formulier (`create_manual_hardware`, `update_manual_hardware`).
- `hardware_agents`, `save_agent_hardware` en `(de)activate_hardware_agent` horen bij de verwijderde Python-agent en worden niet meer gebruikt; ze verdwijnen in een contractstap.
- Inventarisatietabellen hebben RLS voor organisatieleden; schrijven loopt uitsluitend via security-definer-functies die de rol of het token controleren.

### IT Infrastructure-omgeving
- De hoofdnavigatie heeft één ingang: `/infrastructure`. `src/app/(app)/infrastructure/layout.tsx` en `InfrastructureTabs.tsx` bieden de gedeelde kop en tabnavigatie.
- Secties (sinds Fase 5): `/infrastructure` (overzicht), `/infrastructure/environment` (de ene inventaris: apparaten met hardware, software en verbindingen), `/infrastructure/discovery` (Apparaat aansluiten: methode per soort apparaat, aangesloten apparaten, mogelijke dubbelen en handmatige registratie), `/infrastructure/network-scan` (Netwerkdetectie, 10j), `/software`, `/network`, `/monitoring` en `/history`. De topologie staat los in de hoofdnavigatie op `/topology`.
- Een apparaat bestaat één keer in `components`; `hardware_inventory` is een uitbreiding (ADR 0011). Oude routes (`/components`, `/hardware`, `/infrastructure/hardware`, `/infrastructure/topology`) verwijzen permanent door via `next.config.mjs`. Gebruik voor nieuwe links `src/lib/routes.ts` (`INVENTORY`, `deviceHref`, `deviceHardwareHref`, `TOPOLOGY`).
- Het overzicht gebruikt echte organisatiegegevens en sluit `is_demo = true` uit. Het toont componentstatussen als opgeslagen statusvelden en presenteert die niet als live-connectiviteit. Wat live is, komt uit `monitoring_states`.
- Software in `/infrastructure/software` komt uit `software_inventory`; handmatig geregistreerde services/workloads blijven zichtbaar bij IT Environment en worden niet als agentsoftware voorgesteld. Herhaalde agentscans vervangen de software-inventaris voor hetzelfde apparaat.
- Handmatige hardwareacties staan in `src/app/(app)/hardware/actions.ts` en zijn rolgecontroleerd; database-RPC's controleren ook `admin`/`engineer`. Sleutels van apparaten beheer je op `/integrations`.
- Network, Monitoring en History gebruiken `components`, `hardware_inventory`, `topology_connections`, `metric_samples`, `infrastructure_events`, `inventory_scans` en `audit_log`. Ontbrekende metingen worden niet als nul getoond; de auditsectie blijft beperkt tot admin/engineer.

### AI-assistent
1. De browser stuurt een vraag naar `POST /api/assistant`.
2. De route controleert of de gebruiker een organisatiecontext heeft.
3. De vraag wordt afgekapt op 500 tekens en lege vragen worden geweigerd.
4. De server haalt alleen de noodzakelijke component-, afhankelijkheids- en risicogegevens op voor de huidige `orgId`.
5. IP-adressen, hostnamen en vrije beschrijvingsvelden worden bewust niet naar de AI-aanbieder gestuurd.
6. De server verstuurt de context en vraag naar de OpenAI Chat Completions API.
7. De assistent is adviserend; hij voert zelf geen wijzigingen uit.

De systeeminstructie vraagt de AI uitsluitend de aangeleverde data te gebruiken, ontbrekende informatie expliciet te benoemen en feiten, risico's en aanbevelingen te scheiden. Behoud deze uitgangspunten bij promptwijzigingen.

## 5. Omgevingsvariabelen

Maak lokaal `.env.local` op basis van `.env.example`.

- `NEXT_PUBLIC_SUPABASE_URL`: URL van het Supabase-project
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: publieke anon/publishable key
- `SUPABASE_SERVICE_ROLE_KEY`: beheersleutel, alleen op de server; nodig om accounts uit te nodigen (ADR 0023)
- `SITE_URL`: openbaar adres voor uitnodigingslinks; lokaal optioneel, in productie altijd invullen
- `OPENAI_API_KEY`: optioneel; alleen server-side gebruiken
- `OPENAI_MODEL`: optioneel; standaard `gpt-4o-mini`

Zet nooit echte sleutels in Git, documentatie, screenshots of gedeelde ZIP-bestanden. `.env.local` hoort niet in een distributie-archief.

## 6. Installeren en starten

Vanuit de map `nexora/`:

```bash
npm ci
cp .env.example .env.local
# Vul de Supabase-waarden in .env.local in.
supabase start
supabase db reset
npm run dev
```

De lokale Supabase-omgeving toont URL en anon key. De app is normaal bereikbaar op `http://localhost:3000`. Raadpleeg `README.md` voor aanvullende onboardinginformatie en `docs/TESTEN.md` voor tests.

## 7. Tests en kwaliteitscontroles

Voer na wijzigingen minimaal uit:

```bash
npm run typecheck
npm test
npm run build
```

Voer ook de SQL-smoketests uit zoals beschreven in `docs/TESTEN.md`. Test rechten met minimaal een admin, engineer en viewer, en controleer expliciet dat organisatie A geen gegevens van organisatie B kan lezen of wijzigen.

Een geslaagde TypeScript-controle bewijst niet dat database-RLS, externe API's of de volledige Next.js-build werken. Noteer daarom afzonderlijk welke controles daadwerkelijk zijn uitgevoerd.

## 8. Richtlijnen voor een volgende AI-agent

- Lees eerst dit document, `README.md`, `docs/TESTEN.md`, `src/lib/types.ts` en de relevante migraties.
- Behoud bestaande architectuur en terminologie; voer geen grote herstructurering uit zonder noodzaak.
- Onderzoek een fout in de broncode en herstel de oorzaak; verberg fouten niet met `any`, `@ts-ignore` of brede `try/catch`.
- Houd TypeScript strict. Gebruik bestaande types en valideer invoer op de server.
- Houd databasewijzigingen in nieuwe, opeenvolgende SQL-migraties. Bewerk toegepaste migraties niet stilzwijgend.
- Voeg bij nieuwe databasefunctionaliteit RLS-policies en SQL-smoketests toe.
- Houd queries organisatiegebonden (`org_id`) en stuur alleen minimaal noodzakelijke data naar externe AI-diensten.
- Behandel alle clientinput en AI-output als onbetrouwbaar.
- Laat de AI-assistent geen mutaties uitvoeren tenzij daar later expliciet een beveiligd, geautoriseerd ontwerp voor wordt gemaakt.
- Voeg tests toe voor nieuwe pure logica en regressies.
- Rapporteer duidelijk: gewijzigde bestanden, opgeloste problemen, uitgevoerde tests en resterende onzekerheden.
- Verzin geen Supabase-tabellen, kolommen, environment variables of productfunctionaliteit. Controleer eerst migraties en types.

## Server Action-afspraken

- Formulieracties gebruiken `flashError()` voor Nederlandse gebruikersmeldingen. Technische databasefouten worden alleen met `console.error` gelogd.
- Client-aangeroepen acties retourneren `ActionResult = { ok, error?, id? }` en gooien geen fouten.
- Nieuwe formulieren: gebruik `src/components/ActionForm.tsx` (`ActionForm`, `ActionButton`, `RowAction`) met een actie die `ActionResult` geeft. Na succes laadt de pagina opnieuw. Gebruik geen `revalidatePath` of `router.refresh()` om de pagina bij te werken: dat liet de client-router in de productiebuild hangen (R11, ADR 0013).
- Een knop of veld dat alleen in de browser werkt (onClick, onSubmit met preventDefault, onChange) is uitgeschakeld tot `useHydrated()` uit `src/components/useHydrated.ts` true geeft. `ActionButton` en `RowAction` doen dat al. Anders verstuurt de browser het formulier zelf als GET, met alle velden in de URL.
- Elke update/delete heeft naast RLS een `.eq("org_id", orgId)`-filter.
- IDs, IP/MAC/CIDR, rollen, statussen en andere vaste waarden worden server-side gecontroleerd.

## Thema en prestatieregels

- Eén stijl, drie modi (ADR 0003): Systeem (standaard), Licht, Donker. De server zet `data-mode` (en bij Donker `class="dark"`) uit het cookie `nexora_theme`; het initscript regelt alleen Systeem. Keuze opslaan: `setThemeMode` (`src/app/theme-actions.ts`), ook in `profiles.theme_mode`; na inloggen zet `syncThemeCookieFromProfile` het cookie.
- Alle kleuren, hoeken en lettertypen zijn variabelen in `globals.css` (zie `docs/DESIGN.md`). Geen blur, verlopen of glans.
- Status altijd via `<Status>`/`<ComponentStatus>` (`src/components/Status.tsx`): icoon plus woord. Iconen alleen uit `src/components/Icon.tsx`.
- Grafieken: `MetricChart` met hoogstens 2-3 reeksen; geen punt per meting. Dashboards halen samengevatte reeksen via `loadRollup` (`src/lib/metrics-server.ts`, RPC `metric_series`), niet via ruwe `metric_samples`.
- Ondersteun prefers-reduced-transparency en prefers-reduced-motion. Gebruik `SubmitButton` voor formuliervoortgang.

## Automatisering en demodata

- Admin-only RPC's verversen of laden demo-resources. `seed_demo_telemetry` is idempotent en verwijdert eerst bestaande demo-telemetrie.
- De migratie `20261201000000_demo_telemetry_and_audit.sql` voegt bron `demo` toe en verwijdert telemetrie-auditruis.
- Retentie van `metric_samples`: productie 30 dagen (`app.purge_metric_samples`, pg_cron, 10k); de demo wordt apart uitgedund (10q).
- Afhankelijkheden starten de automatisering één keer per statement en alleen voor de SPOF-regel, voor de apparaten waarvan de impact kan groeien (`app.automation_dependencies_inserted`, ADR 0026). Gebruik voor "haalt de impact de drempel" `app.impact_reaches`, niet `count(*) from impact_of` (die somt alle paden op en is in een verbonden graaf onbruikbaar traag).

## 9. Phase 1-uitbreidingen

- De topologiecreatie gebruikt `public.create_topology_component(jsonb)` (wrapper rond `app.create_topology_component`) voor een database-transactie. Schema `app` is niet via de Data API bereikbaar; roep vanuit de app alleen `public`-functies aan.
- AI-quotering gebruikt `public.consume_ai_quota(org)` met een vast limiet van 30 per uur en geeft HTTP 429 bij overschrijding.
- Playwright en axe zijn beschikbaar via `npm run e2e`; CI bevindt zich in `.github/workflows/ci.yml`.
- De CSP met nonce wordt per verzoek in `src/middleware.ts` gezet (`src/lib/csp.ts`); de overige security headers staan in `next.config.mjs`. Externe redirects worden server-side begrensd.

## 10. Bekende grenzen en aandachtspunten

- De AI-assistent werkt alleen wanneer `OPENAI_API_KEY` is ingesteld.
- De app heeft een Supabase-project nodig; zonder geldige URL/key kan authenticatie en datatoegang niet werken.
- De echte werking van RLS vereist een draaiende PostgreSQL/Supabase-omgeving; TypeScript-tests zijn daarvoor niet voldoende.
- De Windows-agent is nog niet ondertekend en heeft geen automatische updates (ADR 0014).
- De organisatiecontext: zie 10c (productie-organisatie = eerste lidmaatschap; demo via cookie).
- Houd foutafhandeling van Supabase-queries en externe API-calls expliciet; toon geen interne secrets of gevoelige foutdetails aan eindgebruikers.
## 10a. Fase 2a (2026-12-08)

- Zonder keuze is de omgeving **productie** (`src/lib/environment.ts`); `demo` en `test` betekenen allebei demo (ADR 0006). De UI noemt dit "Demo".
- Database-tussenoplossing tot ADR 0001 (demo als sandbox-organisatie, Fase 3): `is_demo` ligt vast na aanmaak; afhankelijkheden en verbindingen mogen demo en productie niet mengen; via de API mag alleen bron `manual` worden geschreven voor metingen, gebeurtenissen en workloads (`supabase/migrations/20261208000000_phase2a_p0_fixes.sql`).
- Het thema wordt alleen door het inline script (`src/lib/theme.ts`) en `ThemeToggle` gezet. Wijzig je het script, werk dan `THEME_SCRIPT_HASH` in `src/lib/csp.ts` bij (`tests/theme.test.ts` bewaakt dit).
- Beslissingen staan in `docs/adr/`; voortgang in `docs/PROGRESS.md`; de audit in `docs/audit/`.

## 10b. Fase 2b (2026-12-08)

- **Types**: `src/lib/database.types.ts` is gegenereerd (`npx supabase gen types typescript --local --schema public`, daarna Prettier). Na elke migratie opnieuw genereren; CI faalt als het bestand afwijkt. `createClient()` geeft een `AppSupabaseClient` (`SupabaseClient<Database>`); de cast daar is tijdelijk (R10).
- **Toegestane waarden**: `ALLOWED` in `src/lib/validate.ts` komt uit de DB-enums (`Constants`). `ALLOWED.x.has(v)` vernauwt het type; gebruik `if (!ALLOWED.x.has(v)) return flashError(...)`. Een `await flashError()` zonder `return` vernauwt niet.
- **Embeds**: een many-to-one-embed (`components!fk(...)`) is één object, geen array. Vertrouw op de gegenereerde types.
- **Rate limiting**: `app.enforce_rate_limit(scope, key, limiet, seconden)` in nieuwe zware RPC's; de melding (P0001) komt via `friendlyDbError` ongewijzigd bij de gebruiker. Inloggen en activeren: `check_auth_rate_limit` in `src/app/login/actions.ts` en `src/app/welkom/actions.ts`, met sleutels uit `authRateLimitKeys`.
- **Redirects**: gebruik altijd `safeNext()` uit `src/lib/security.ts` voor een `next`-parameter.
- **Logging**: `logError(event, error, velden)` uit `src/lib/log.ts`; geen `console.error` met hele objecten. Log nooit invoer, tokens of rijen. Elk verzoek heeft `x-request-id` (middleware).
- **Open paden** zonder sessie: `isOpenPath` in `src/lib/supabase/middleware.ts` (`/login`, `/welkom`, `/auth/*`, `/api/health`). Andere `/api/*` zonder sessie krijgen 401-JSON.
- **Lokaal**: zonder de 2b-migratie faalt inloggen gesloten ("tijdelijk niet beschikbaar"). Draai `npx supabase migration up --local`.

## 10c. Fase 3 (2026-12-09): demo als sandbox-organisatie

- **Model**: demo is een eigen organisatie (`organizations.kind = 'demo'`, `parent_id` → productie). Lidmaatschappen bestaan alleen in productie; `app.membership_org()` vertaalt de sandbox naar de ouder, zodat `is_member`/`has_role` dezelfde rol geven. Filter nooit meer op `is_demo`: de kolom is afgeleid en verdwijnt (contractstap).
- **Context**: `getContext()` (`src/lib/org.ts`) geeft `orgId` (actieve organisatie, demo of productie), `role`, `productionOrg` en `environment`. Ledenbeheer gebruikt altijd `productionOrg.id`. De keuze staat in de httpOnly-cookie `nexora_org` en wordt gecontroleerd met `pickActiveOrg` (`src/lib/environment.ts`) plus RLS; een vervalste waarde valt terug op productie.
- **Wisselen**: `switchEnvironment` in `src/app/(app)/environment-actions.ts`. Een beheerder zonder sandbox krijgt er een via `create_demo_organization(p_org)`.
- **Database**: demofuncties weigeren productie, agentscans weigeren demo (`app.assert_demo_org`/`app.assert_production_org`). `org_id` is na aanmaak onveranderlijk op alle tenanttabellen. Geef `orgId` mee aan `create_topology_component`.
- **Lokaal**: draai `npx supabase migration up --local`; bestaande demodata verhuist naar "<organisatie> (demo)". De oude cookie `nexora_environment` wordt genegeerd.

## 10d. Fase 3b (2026-12-09): demo-dataset en netwerkmodel

- **Demo-dataset**: één bron, `app.demo_catalog()` (+ `demo_locations`, `demo_networks`, `demo_extra_links`). Wijzig de demo alleen daar; `supabase/tests/phase3b_smoke.sql` bewaakt de invarianten en de tellingen in `rls_smoke.sql`/`demo_telemetry_smoke.sql`.
- **Netwerkmodel**: `locations`, `networks`; `components.location_id/network_id/department/purchased_on/warranty_until`. Zie `docs/ERD.md`.
- **Metingen**: query `metric_samples` altijd met `.eq("org_id", orgId)` (de index begint met `org_id`).
- **Lege productie**: gebruik `<EmptyProduction role={role} />` (`src/components/EmptyProduction.tsx`); toon nooit nepcijfers.
- **Wisselen**: `switchDestination` (`src/lib/environment.ts`) bepaalt de bestemming; `SwitchNotice` toont de bevestiging. Demo heeft de oranje indicator.
- **Lektest**: nieuwe pagina's toevoegen aan `ROUTES` in `e2e/leak.spec.ts`.

## 10e. Fase 4 (2026-12-09): ontwerpsysteem en thema
- Ontwerp: `docs/DESIGN.md` §13 en ADR 0018 (Meetstaat, IBM Plex). Elke pagina begint met `PageHeader` (`src/components/PageHeader.tsx`; `sub` binnen tabbladen). Verder: `panel`/`panel-head`, `data-table` met `tr[data-sev]` voor ernst, `feed` met `.node`, `facts`, `kv`, `disclosure` voor bewerken, `filter-bar`, `settings-row`. Geen tellerkaarten als eerste blok. IP-adressen, tijden en waarden in `mono`. Frame en achtergronden: `docs/DESIGN.md` §14 en ADR 0019. Bovenbalk en navigatie gebruiken alleen frametokens (`--frame*`), de achtergrond staat op `body::before` (SVG in `src/app/backdrops/`), en tekst staat altijd op `--sf` of `--band`. `PageHeader` met `section` toont de navigatiegroep boven de titel. Het thema kies je alleen in Instellingen (`ThemeToggle`), niet in de bovenbalk. Vierde thema Windows Vista Aero (ADR 0020, DESIGN §15): `profiles.theme_mode = 'vista'`, klasse `vista` op `<html>` (`themeClass()` in `src/lib/theme.ts`), alle regels onder `:root.vista` aan het eind van `globals.css`. Iconen hebben een Vista-variant in `src/components/aero-icons.tsx` (verlopen in `AeroDefs.tsx`); een nieuw object-icoon krijgt daar ook een variant. De items en de logica van `Nav.tsx` niet aanpassen zonder akkoord; de vormgeving staat in `globals.css`.
- Migratie `20261212000000_phase4_theme_and_metric_series.sql`: `profiles.theme_mode` en `public.metric_series(org, metrics[], from, bucket, component?)` (security definer, controleert `app.is_member` één keer; max. 1000 tijdvakken, 31 dagen, 4 meetwaarden). Test: `supabase/tests/phase4_smoke.sql`.
- UI-teksten Nederlands; navigatie in `src/components/Nav.tsx`, tabbladen infrastructuur in `InfrastructureTabs.tsx`.

## 10f. Fase 5 (2026-12-09): één inventaris en een bruikbare topologie
- Inventaris: `/infrastructure/environment` is server-side gefilterd, gesorteerd en gepagineerd (50 per pagina). Alle keuzes staan in de URL en worden gevalideerd in `src/lib/inventory.ts` (`parseInventoryParams`, alleen bekende waarden; sorteersleutels via `Object.hasOwn`).
- Apparaatdetail: `[id]/layout.tsx` geeft kop en tabbladen (Overzicht, Hardware, In topologie); `[id]/hardware` toont een lege toestand als er geen hardwaregegevens zijn.
- Topologie (sinds 10p opgesplitst; hulpfuncties in `src/lib/topology.ts`): `deleteKeyCode={null}` — de Delete-toets verwijdert nooit iets; verbindingen en afhankelijkheden verwijder je alleen in het detailpaneel, met bevestiging. Groeperen (locatie, type, VLAN uit verbindingen) is alleen weergave totdat iemand "Indeling bewaren" bevestigt. Posities worden na slepen of pijltjestoetsen opgeslagen. Weergavekeuzes staan in de URL (`q`, `type`, `status`, `groep`, `focus`). Onder de kaart staat een tekstoverzicht van afhankelijkheden.
- e2e draait met één worker (`playwright.config.ts`): parallel kan `create_demo_organization` de statement-timeout raken (R13).

## 10g. Fase 6a (2026-12-09): ingest-API en monitoringstatus
- Publieke API zonder sessie: `src/app/api/v1/{enroll,ingest}/route.ts`; contract in `src/lib/ingest.ts`, `docs/INTEGRATIE.md`, `docs/openapi.yaml`. De middleware slaat `/api/v1/*` over (`isTokenApi`).
- Gebruik voor deze routes `createAnonClient()` (`src/lib/supabase/anon.ts`); nooit een service-role-sleutel. De databasefuncties `public.ingest` en `public.enroll_device` controleren het token en geven `{status, …}` terug; `toHttp()` vertaalt naar HTTP.
- Geheimen: `nxk_` (organisatie), `nxe_` (enrollment), `nxd_` (apparaat). Alleen `sha256` in de database; lees nooit `secret_hash` (kolomrechten weigeren dat). Beheer via `create_integration_key`, `create_enrollment_token`, `revoke_*` (alleen admin, alleen productie). UI: `/integrations`.
- Monitoringtoestand: `public.monitoring_states` (lezen voor leden, schrijven alleen door functies). pg_cron-job `nexora_evaluate_monitoring` draait elke minuut `app.evaluate_monitoring(p_now)`; tests roepen die met een eigen tijdstip aan. Weergave: `monitoringView()` in `src/lib/monitoring-status.ts`.
- Schrijf heartbeats nooit naar `components`: die tabel heeft een audit-trigger.

## 10h. Fase 6b (2026-12-09): alerts, onderhoud en meldingen
- Schema: `alert_rules`, `alerts`, `alert_activity`, `maintenance_windows`, `monitoring_state_history`, `notification_policies`, `notification_preferences` en `notification_outbox`. Migratie `20261214000000_phase6b_alerts_maintenance_outbox.sql`, ADR 0013.
- pg_cron-jobs:
  - `nexora_evaluate_alerts` draait elke minuut `app.evaluate_alerts(p_now)`; tests roepen die met een eigen tijdstip aan;
  - `nexora_purge_alerting` draait dagelijks.
- Alerts wijzigen alleen via de RPC's `acknowledge_alert`, `snooze_alert` en `resolve_alert`. Leden hebben geen schrijfrecht op `alerts` en `alert_activity`.
- Onderhoud: één bron, `app.in_maintenance(org, component, now)`, ook voor de monitoringstatus. Tijdzone vast Europe/Amsterdam.
- Beschikbaarheid: `public.availability(p_org, p_from, p_to)` (security invoker, hoogstens 400 dagen).
- Outbox:
  - alleen productie (trigger);
  - de payload bevat `user_id` en alertgegevens, geen e-mailadres;
  - de verzender (Fase 8) gebruikt `app.claim_outbox` en `app.complete_outbox`; beide zijn niet aan gebruikers gegeven.
- UI: `src/app/(app)/alerts/*`, met teksten en invoercontrole in `src/lib/alerts.ts`. Acties staan in `alerts/actions.ts` en geven allemaal `ActionResult`.

## 10i. Fase 7a (2026-12-10): Windows-agent
- Agent: `agent/` (Go, module `nexora/agent`). `core/` bevat payload, wachtrij, client en lus en wordt in Linux getest; `*_windows.go` bevat metingen, PowerShell-inventaris (`collect.ps1`), DPAPI en de service. Enige afhankelijkheid: `golang.org/x/sys`. Versienummer: `core.Version`.
- Geen simulatiestand in de exe. Een nagebootste agent staat alleen in `e2e/agent.spec.ts`.
- Migratie `20261215000000_phase7a_agent.sql`: `public.ingest` is opnieuw gedefinieerd en neemt ook `inventory.hardware` en `agent.version` aan. Wijzig je `ingest`, begin dan bij deze versie en niet bij die van 6a.
- `app.save_reported_hardware` vult alleen lege velden van `components` aan en bewaart handmatige notities, firmwareversie en beheer-IP.
- Nieuwe RPC's: `agent_overview` (alle leden, zonder sleutelgegevens), `device_identity_signals` (alleen signaleren, voegt nooit samen) en `unenroll_device` (route `POST /api/v1/unenroll`).
- Aansluitmethoden en signaalteksten: `src/lib/connect.ts`. Herkomst tonen: `inventorySource()` in `src/lib/hardware.ts`.
- De CSP staat in productie geen verbindingen naar localhost meer toe (`src/lib/csp.ts`).
- Formulieren die een geheim tonen kunnen niet meteen herladen; gebruik het patroon `useSecret` in `integrations/SecretForms.tsx`.

## 10j. Fase 7b (2026-12-11): collector en netwerkdetectie
- ADR 0015. De collector is een rol van de agent, geen apart programma. Scannen mag alleen als het subnet in `discovery_scopes` staat **én** lokaal is toegestaan (`collector enable`). Versoepel geen van beide kanten.
- Tabellen `collectors`, `discovery_scopes`, `discovery_scans` (logboek) en `discovery_candidates`. Leden lezen, beheerders wijzigen collectors en subnetten; scans en vondsten schrijft alleen `collector_report`.
- Een vondst is geen apparaat. Tel `discovery_candidates` nergens mee en koppel nooit automatisch; alleen `accept_candidate` en `link_candidate` maken of vullen een apparaat, voor beheerders en engineers.
- Planning en tijdvensters rekent `collector_config` uit. Routes: `/api/v1/collector/{config,scans}` via `src/lib/api-device.ts`; contract en teksten in `src/lib/discovery.ts`.
- SNMP-geheimen staan alleen op de collector. Voeg er nooit een veld voor toe aan de API of database, en log ze niet.
- Go: `agent/discovery` (platformonafhankelijk, met `Prober` als grens), `agent/probe_windows.go` (ping, ARP), `agent/collector_windows.go` (opdrachten).
- **Geen gedeeld `loading.tsx`** in `src/app/(app)`: dat liet de client-router hangen (R11).

## 10k. Fase 7c (2026-12-11): netwerkapparaten meten en verbindingen
- ADR 0016. `app.collector_targets` is de enige bron voor "wat mag gemeten worden"; herhaal die voorwaarden nergens. Route: `/api/v1/collector/measurements` → `collector_measure`.
- Status van een gemeten apparaat staat in `monitoring_states`, met `collector_checked_at` en `collector_problem`. Een stille collector maakt apparaten **onbekend**, nooit offline. Wijzig je `app.evaluate_monitoring` of `app.alert_signals`, begin dan bij de versie in `20261217000000_phase7c_collector_monitoring.sql`.
- `network_ports` en `network_neighbours` schrijft alleen `collector_measure`. Een buur wordt pas een verbinding via `accept_neighbour`.
- Computers en telefoons filtert de agent al uit LLDP/CDP. Versoepel dat niet (privacy).
- Losse metingen in productie leven 30 dagen (`app.purge_metric_samples`, pg_cron). Bouw geen weergave die verder teruggaat.
- Topologiekaart: geef React Flow stabiele objecten (`useMemo`) en neem `measured` mee bij het vervangen van knooppunten, anders verdwijnen de lijnen.
- Go: `agent/discovery/monitor.go` (ritme en buffer), `snmp_poll.go` (poorten, sensoren, LLDP/CDP).

## 10l. Fase 8a (2026-12-11): één status, live, zoeken, geschiedenis
- ADR 0017. **Status van een apparaat komt alleen uit `public.device_overview`** (`health`, `health_rank`). Lees nooit `components.status` om te zeggen of iets online is; die kolom betekent in productie alleen in gebruik, onderhoud of buiten gebruik. Weergave: `src/lib/health.ts` en `HealthStatus` in `src/components/Status.tsx`.
- In productie is `offline` niet met de hand te kiezen (`canSetStatus`); in de demo wel, want daar zijn geen metingen.
- Live bijwerken: `GET /api/live` → `live_state`, aangeroepen door `src/components/useLive.ts` (in `Nav`). Komt er iets bij dat op schermen moet verschijnen, neem het dan op in de stempel van `live_state`, niet in een eigen timer.
- Zoeken: `GET /api/search` → `search_all` (security invoker). Pagina's en acties staan in `src/lib/search.ts`, per rol.
- Geschiedenis: `infrastructure_history` met cursor (`p_before`, `p_before_key`). Nieuwe tabellen met audittrigger die in de tijdlijn horen, toevoegen aan de lijst in die functie; velden en waarden vertalen in `src/lib/history.ts`.
- Wijzig je `app.alert_signals`, begin dan bij de versie in `20261224010000_alert_signals_org_filter.sql`. Zoek in `metric_samples` altijd met `org_id` erbij: de index begint daarmee.

## 10m. Taal (2026-12-12): Nederlands of English
- ADR 0021. Elke tekst in de interface gaat via `t("Nederlandse tekst")`; de Nederlandse tekst is de sleutel. Engelse vertalingen staan per gebied in `src/lib/i18n/en/*.ts`. Een tekst zonder vertaling is een TypeScript-fout.
- Server: `const t = await getT()` (`@/lib/i18n/server`). Client: `const t = useT()` (`@/components/I18nProvider`). Kleine servercomponenten mogen `async` zijn en zelf `getT()` aanroepen.
- Foutmeldingen: markeer met `m("…")` in `flashError`, `ActionResult.error` en zod; ze worden vertaald waar ze getoond worden (`t.loose`). `flashError(message, vars)` vertaalt zelf.
- Meervoud: `t.plural(n, "1 alert", "{n} alerts")`. Heeft een Nederlandse tekst per plek een andere Engelse vertaling nodig, gebruik dan een contextsleutel (`"Bevestigen§alert"`).
- Tekst uit de database en meldingen van de machine-API's blijven Nederlands (BACKLOG).
- `hardware_inventory` komt via PostgREST als lijst terug (koppeling over twee kolommen). Lees altijd zowel lijst als object.

## 10n. Laadindicator (2026-12-12)
- ADR 0022. `src/lib/activity.ts` houdt navigatie en activiteit bij en zet `data-navigating` / `data-busy` op `<html>`. `RouteLoader` (in de root-layout) toont de sluier en luistert naar kliks op links, GET-formulieren en terug/vooruit.
- Nieuwe client-code die gegevens ophaalt: `activity.track(fetch(…))` of `useActivity(pending)`. Een `router.push` naar een andere pagina: eerst `activity.startNavigation()` (zie `leavesPage`).
- Geen `loading.tsx` toevoegen: streaming maakt van een 404 een 200 en van een redirect een client-redirect.

## 10o. Beveiliging voor online gebruik (2026-12-13)
- ADR 0024, rapport `docs/audit/2026-12-13-beveiliging-en-vercel.md`, handleiding `docs/DEPLOYMENT.md`.
- Sessiecookies zijn `HttpOnly` (opties in `src/lib/supabase/cookies.ts`). Voeg daarom geen Supabase-client in de browser (`createBrowserClient`) toe: die kan de sessie dan niet lezen. Een unittest bewaakt dit.
- Een id uit de URL dat in een PostgREST-filter (`.or(…)`) gaat, eerst met `isUuid` controleren.
- Nieuwe functies in `public` krijgen van Supabase standaard EXECUTE voor `anon`. Trek dat in (`revoke … from anon`) tenzij de functie openbaar hoort te zijn, en zet hem dan op de lijst in `supabase/tests/security_smoke.sql`.
- E-mails van Supabase Auth gebruiken de sjablonen in `supabase/templates/` (link naar `/welkom?token_hash=…`). Online moeten dezelfde sjablonen in het Supabase-project staan.


## 10p. Topologie 2.0 (2026-12-15)
- ADR 0025, verslag `docs/audit/2026-12-15-topologie-2.md`. `Topology.tsx` is opgesplitst: `TopologyWorkspace.tsx` (staat, URL, filters, acties), `TopologyMap.tsx` en `MapParts.tsx` (React Flow, knooppunt- en lijntypes), `NodePanel.tsx`, `WorkspaceParts.tsx`, `TrafficView.tsx`, `Sankey.tsx`, `MetricsView.tsx`.
- Model in `src/lib/topology-model.ts` (soorten, relaties, herkomst, weergaven, filters, impact, inklappen), indelingen in `src/lib/topology-layout.ts` (zuiver, deterministisch, geen bibliotheek), periodes en API-invoer in `src/lib/topology-metrics.ts`, URL-staat in `src/lib/topology-url.ts`. De pagina geeft de ruwe rijen door; het model wordt in de browser gebouwd (een `Map` gaat niet goed over de servergrens).
- Metingen komen los van de kaart via `GET /api/topology?soort=…` met de functies `topology_metric_latest`, `topology_metric_series` en `topology_metric_stats` (security definer, `app.is_member`, begrensd, geen `anon`). Ophalen in de browser via `useTopologyApi` (`activity.track`, afbreken bij een nieuwe vraag).
- Gegevensintegriteit: elk knooppunt en elke lijn heeft een herkomst (gemeten, handmatig, demo, afgeleid; waargenomen of handmatig). Nooit een waarde of verbinding verzinnen. Bestaat er geen bron, dan zegt de pagina dat ("Geen databron", "geen bron" in de legenda). "Verstoord" is online met een open alert; status blijft ADR 0017. Bij impact nooit een oorzaak aanwijzen.
- PostgREST geeft hoogstens 1000 rijen per verzoek (`max_rows`) en kapt stil af, ook bij functies. Een lijst die groter kan worden haal je op met `allPages` (`src/lib/paged.ts`) en een vaste volgorde (`.order(…)` op een unieke sleutel); meld het als de grens bereikt is (RISKS R3).
- `--chart-3` is alleen voor een derde reeks bij vergelijken. Status- en grafiekkleuren niet mengen.
- React Flow: houd `measured` en `selected` vast bij nieuwe knooppunten (`TopologyMap` neemt een nieuwe basis tijdens het renderen over, niet in een effect). Labels van lijnen gaan via de `label`-prop van `BaseEdge`, zodat de tekst in `.react-flow__edge` staat (e2e "verbroken").

## 10q. Demo-simulatie (2026-12-15)
- ADR 0027, verslag `docs/audit/2026-12-15-demo-2.md`. De motor zit in de database
  (`20261225010000_demo_simulation.sql`); de app bedient hem via `/simulation` (`src/app/(app)/simulation/`) en
  `src/lib/demo-simulation.ts`.
- Eén model: `app.demo_values(org, tijdstippen[])` geeft elke demometing.
  - Historie, stappen en terugzetten gebruiken het allemaal. Verander metingen alleen daar, niet in een tweede
    generator.
  - De klasse per soort (`app.demo_class`) en `deviceClass` in TypeScript moeten gelijk blijven; een unittest
    bewaakt dat.
- Schrijf geen per-rij PL/pgSQL-functie in een query over veel rijen. Een functie met `set search_path` wordt niet
  ingelijnd; houd het model set-gebaseerd.
- Elke publieke demofunctie roept eerst `app.assert_demo_org` aan. Vertrouw nooit alleen op de omgeving in de UI;
  de server-acties controleren `environment === "demo"` als tweede slot.
- Een nieuwe demo en "Alles terugzetten" moeten binnen 8 s.
  - Alleen de laatste 3 uur worden synchroon geschreven.
  - `app.demo_backfill` (pg_cron) vult de rest aan.
  - Een SQL-test die de volledige historie nodig heeft, roept eerst `select app.demo_backfill(org)` aan (als
    postgres).
- De demo telt nu 256 apparaten in zes vestigingen. Utrecht heet "Kantoor Utrecht".
  - Nieuwe soorten: `kubernetes`, `load_balancer` en `api_gateway`.
  - Nieuwe meetwaarden: zie `METRICS` in `src/lib/topology-metrics.ts`.
  - Vaste tellingen in tests komen uit de database, niet uit het hoofd.
- `live_state` neemt `demo_simulations` mee in de stempel. In de demo vraagt `/api/live` om een poll per 15 s
  (`pollMs`), en elke poll zet zo nodig een stap (`demo_tick`).
- Opslag: na 2 uur zonder handeling pauzeert de simulatie, en `app.purge_demo_samples` dunt live punten elk uur uit.
  Productieretentie (`purge_metric_samples`) blijft los daarvan.
- Navigatie is niet gewijzigd. De DEMO-markering in de bovenbalk linkt naar `/simulation` en zoeken vindt
  "Simulatie".

## 10r. Alerts voor netwerk en diensten, automatisering bij alerts (2026-12-19)
- ADR 0028. Een nieuwe drempelregel: voeg het type toe aan de check `alert_rules_rule_type_check` en de drempelcheck, aan de drempeltak van `app.alert_signals` (meetwaarde en eenheid), aan `app.add_default_alert_rules` en aan `RULE_TYPES` (`src/lib/alerts.ts`, met `default`, `step` en `unit`).
- Nieuwe standaardregels of automatiseringen komen in productie **uit** (`enabled = false`), tenzij de gebruiker anders vraagt; in de demo aan.
- Automatisering bij alerts: trigger `alert_<regeltype>`, gestart door `app.automation_alert_opened` (na openen, heropenen of opheffen van onderdrukking). Acties leggen alleen een opvolgrisico vast (`rule_key automation_*`); nooit een externe actie.

## 10s. CSV-export en -import (2026-12-19)
- ADR 0029. Export: `src/app/api/export/[kind]/route.ts`; opmaak en injectiebescherming in `src/lib/csv.ts` (altijd `toCsv`, nooit zelf cellen samenvoegen). Een nieuwe lijstexport gebruikt dezelfde zoekvraag als de pagina (`src/lib/list-queries.ts`).
- Import: `planDeviceImport` (`src/lib/device-import.ts`) is puur en bepaalt wat er gebeurt; `public.import_components` (security invoker) voert het in één transactie uit. Lege cellen veranderen niets, nooit verwijderen; bij opslaan wordt het plan opnieuw berekend.

## 10t. Meldingen in de app (2026-12-19)
- ADR 0031. Cursor = laatste `alert_activity.id`; `/api/live?na=<cursor>` geeft nieuwe alerts (`src/lib/live-server.ts`). Pop-ups in `src/components/AlertToasts.tsx` via een portal (niet binnen de zijbalk renderen: Vista heeft daar een backdrop-filter). Instelling per browser in localStorage (`POPUP_KEY`). Nooit iets naar buiten sturen (8b geparkeerd).

## 10u. Werkruimtes Infrastructuur, Alerts, Toegang (Redesign 3.0, 2026-12-19)
- ADR 0030, `docs/DESIGN.md` §19. Selectie via de URL (`?asset=`, `?alert=`, `?lid=`); serveracties herladen de pagina en houden die vast.
- Klassen van apparaten: `ASSET_CLASSES` in `src/lib/explorer.ts`. Een nieuw apparaattype in `TYPES` moet ook in precies één klasse (test in `tests/workspaces.test.ts`).
- Het onderzoek van een alert (`src/app/(app)/alerts/Investigation.tsx`) is één onderdeel voor het paneel en voor `/alerts/[id]`; wijzig het op één plek.
- Rechten op Toegang staan als tabel in `PERMISSIONS` (`src/lib/access.ts`) en moeten overeenkomen met RLS en de serveracties. Geen nieuwe rol of recht zonder migratie en ADR.
- CSS voor deze pagina's staat in het blok "Werkruimtes" achteraan `globals.css`; hergebruik geen klassen van andere pagina's voor een ander uiterlijk.
