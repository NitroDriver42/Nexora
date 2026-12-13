# NEXORA: beveiliging voor online gebruik en voorbereiding op Vercel (2026-12-13)

Status: bevindingen hersteld op branch `beveiliging-en-vercel`, wacht op akkoord. Besluit: ADR 0024.
Bewijs staat bij elk punt als `pad:regel`. Proeven op de database zijn gedaan in een tijdelijke verify-database
(eigen Supabase-stack) of, alleen lezend, in een transactie die daarna is teruggedraaid. De lokale
ontwikkeldatabase is niet gewijzigd.

## 1. Samenvatting

| Nr | Prioriteit | Bevinding | Stand |
|---|---|---|---|
| B1 | P1 | Herstelmail van Supabase werkt niet in NEXORA | Hersteld (sjablonen) |
| B2 | P1 | Vijf sleutelbeheerfuncties aanroepbaar zonder inloggen | Hersteld (migratie) |
| B3 | P2 | Sessiecookies zonder `HttpOnly` en `Secure` | Hersteld |
| B4 | P2 | Geen HSTS | Hersteld |
| B5 | P2 | Id uit de URL ongecontroleerd in een PostgREST-filter | Hersteld |
| B6 | P2 | `.gitignore` liet `.env`, back-ups en `.vercel` door | Hersteld |
| B7 | P2 | Kwetsbaarheden in afhankelijkheden (next/postcss, vitest) | Wacht op akkoord (hoofdversie); R44 |
| B8 | P2 | CI op Node 20, geen `engines` | Hersteld |
| B9 | P3 | Rate limit van Supabase Auth ziet online het IP van Vercel | Risico R43, te meten na deployment |
| B10 | P3 | Commits met een persoonlijk e-mailadres | Advies |
| B11 | P3 | `/auth/callback` wordt niet meer gebruikt en had een vaste Nederlandse tekst | Tekst vertaald; opruimen in BACKLOG |
| B12 | P2 | `/auth/callback` stuurde in een productiebuild door naar `localhost` in plaats van het adres van de bezoeker | Hersteld |

Geen P0: er is geen lek gevonden waarmee iemand zonder account gegevens kan lezen of wijzigen.

## 2. Authenticatie

| Controle | Resultaat | Bewijs |
|---|---|---|
| Inloggen | Correct. Algemene foutmelding (geen onderscheid tussen onbekend e-mailadres en fout wachtwoord); invoer gecontroleerd | `src/app/login/actions.ts:33-37` |
| Te vaak proberen | Rate limit per IP en per account, gehasht opgeslagen. Faalt de controle, dan wordt inloggen geweigerd (fail-closed) | `src/app/login/actions.ts:21-24`, `src/lib/security.ts` |
| Doorsturen na inloggen | Alleen interne paden (`safeNext`); 11 aanvalsvormen getest | `tests/security.test.ts` |
| Uitloggen | Server-actie, beëindigt de sessie bij Supabase | `src/app/login/actions.ts:43-45` |
| Wachtwoorden | Alleen bij Supabase Auth (bcrypt); NEXORA slaat ze nergens op. Minimaal 8, hoogstens 72 tekens | `src/lib/invite.ts:10-12`, `supabase/config.toml` |
| Sessie | Elke aanvraag gaat door de middleware, die de sessie bij Supabase controleert (`getUser`, niet alleen de cookie lezen) | `src/lib/supabase/middleware.ts:49` |
| Verlopen sessie | JWT 1 uur, refresh-tokenrotatie aan. Zonder geldige sessie: pagina's naar `/login`, API's een 401 in JSON | `supabase/config.toml`, `src/lib/supabase/middleware.ts:57-59` |
| Openbare paden | Alleen `/login`, `/welkom`, `/auth/*`, `/api/health` en `/api/v1/*` (eigen tokens) | `src/lib/supabase/middleware.ts:12`, `tests/middleware-paths.test.ts` |
| Registratie | Dicht in de app en bij Supabase (`signup_disabled`) | ADR 0023, `e2e/invite.spec.ts` |
| **B3: sessiecookies** | `@supabase/ssr` zet cookies standaard zonder `HttpOnly` en `Secure`. NEXORA heeft geen Supabase-client in de browser, dus `HttpOnly` kan. **Hersteld**: `HttpOnly`, `SameSite=Lax`, `Secure` in productie | `src/lib/supabase/cookies.ts`, `tests/hardening.test.ts` |
| **B1: herstelmail** | De standaardmail van Supabase linkt via de Auth-server, die de sessie in een URL-fragment teruggeeft. Een server ziet dat niet, dus herstel kon niet werken. **Hersteld** met eigen sjablonen naar `/welkom?…&type=recovery` | `supabase/templates/`, `supabase/config.toml:257-265` |

## 3. Autorisatie

| Controle | Resultaat | Bewijs |
|---|---|---|
| Rollen | Uit `memberships` van de ingelogde gebruiker, niet uit een e-mailadres of gebruikersmetadata | `src/lib/org.ts:31-35` |
| Server-acties | Alle acties gecontroleerd op een rolbewaking (`admin`, `editor`, `context`, `run`, `alertAction`); alleen `activateAccount` is bewust openbaar (token uit de link) | script `actions-scan`, `src/app/welkom/actions.ts` |
| Database | RLS op elke tabel, geen policy met `true`, geen tabelrechten voor `anon`, views met `security_invoker`, `search_path` op elke security-definer-functie | `supabase/tests/security_smoke.sql` (nieuw, in CI) |
| Eigen rechten verhogen | `memberships` is alleen door beheerders te wijzigen; de laatste beheerder kan niet worden gedegradeerd | `supabase/tests/invite_smoke.sql`, `supabase/tests/rls_smoke.sql` |
| Andere organisaties | Elke update/delete met `.eq("org_id", orgId)` plus RLS. Een buitenstaander ziet en wijzigt niets, en kan zichzelf niet toevoegen | `supabase/tests/rls_smoke.sql:57-67`, `supabase/tests/invite_smoke.sql:76-97`; demo tegenover productie: `e2e/leak.spec.ts` |
| API's met sessie | `/api/live`, `/api/search`, `/api/assistant`: sessie verplicht, foutmeldingen algemeen, `no-store` | `src/app/api/*/route.ts` |
| API's met token | `/api/v1/*`: bearer-token gehasht en in de database gecontroleerd, maximale body, zod-validatie | `src/app/api/v1/`, `tests/ingest.test.ts` |
| **B2: beheerfuncties voor anon** | Supabase geeft `anon` standaard EXECUTE op nieuwe functies. `create_integration_key`, `revoke_integration_key`, `create_enrollment_token`, `revoke_enrollment_token` en `revoke_device_credential` waren zonder inloggen aanroepbaar. Ze weigerden zelf (42501), maar dat was de enige grens. **Hersteld**: EXECUTE ingetrokken voor `anon` | `supabase/migrations/20261222000000_revoke_anon_key_management.sql` |
| **B5: filter uit de URL** | Het apparaat-id ging ongecontroleerd in `.or(…)`. Gevolg beperkt tot de eigen organisatie (org-filter en RLS). **Hersteld**: eerst `isUuid`, anders 404 | `src/app/(app)/infrastructure/environment/[id]/page.tsx`, `…/hardware/page.tsx` |

## 4. Gevoelige gegevens

| Controle | Resultaat |
|---|---|
| Geheimen in git | Alle 82 commits en 1654 objecten doorzocht op sleutels (JWT, service-role, OpenAI, GitHub, AWS, privésleutels) en wachtwoorden. 17 treffers, alle onschuldig: het bekende lokale `postgres:postgres@127.0.0.1:54322` in documentatie en tests, wegwerpwachtwoorden in e2e-tests en een URL in `research/`. |
| `.env`, back-ups, databases in git | Nooit gecommit. `.env.local` stond al in `.gitignore`. |
| **B6: `.gitignore`** | Liet `.env`, `.env.production`, `*.dump`, `.vercel`, logs en sleutelbestanden door. **Hersteld**; gecontroleerd met `git check-ignore`. Geen bijgehouden bestand valt er nu onder. |
| Service-role-sleutel | Alleen gelezen in `src/lib/supabase/admin.ts`, zonder `NEXT_PUBLIC_`; niet in de code voor de browser (unittest en build-lektest). |
| Foutmeldingen | Gebruikers zien algemene teksten; de foutpagina toont alleen een referentie (`src/app/(app)/error.tsx:10`). |
| Logs | `describeError` logt alleen naam, code, bericht en digest (`src/lib/log.ts:7-13`); rate-limit-sleutels zijn hashes. Geen e-mailadressen of wachtwoorden in logs. |
| Persoonsgegevens in de repository | Geen namen of e-mailadressen van gebruikers in bestanden. Het e-mailadres van het hoofdaccount staat nergens in de code. Ontwerpafbeeldingen bevatten alleen fictieve gegevens. |
| **B10: commit-metadata** | 75 commits hebben een persoonlijk (school)e-mailadres als auteur. De repository is privé. Advies: voortaan het `noreply`-adres van GitHub gebruiken; oude commits herschrijven raadt ik af. |

## 5. Algemene webbeveiliging

| Onderwerp | Resultaat |
|---|---|
| XSS | React escapet alle uitvoer. `dangerouslySetInnerHTML` alleen voor het vaste themascript met nonce (`src/app/layout.tsx:33`), zonder gebruikersinvoer. CSP met nonce per aanvraag, `frame-ancestors 'none'` (`src/lib/csp.ts:21-32`). |
| CSRF | Server-acties controleren de Origin (Next.js); cookies `SameSite=Lax`; token-API's gebruiken geen cookies. |
| SQL-injectie | Alleen via supabase-js en RPC met parameters; geen eigen SQL-strings. Filters met gebruikersinvoer staan tussen aanhalingstekens (`software/page.tsx:39`, `ilikeTerm`). |
| IDOR | Elke opvraging per organisatie plus RLS; SQL-tests met een buitenstaander en een lektest tussen demo en productie (`e2e/leak.spec.ts`). |
| Clickjacking | `X-Frame-Options: DENY` en `frame-ancestors 'none'`. |
| **B4: HSTS** | Ontbrak. **Hersteld**: `max-age=63072000`, zonder `includeSubDomains` en `preload` (`next.config.mjs`). |
| **B7: afhankelijkheden** | `npm audit`: 2 kritiek (`vitest`, `tinypool`, alleen ontwikkeling), 1 hoog (`postcss` binnen `next`), 2 matig (`next`, `@vitest/mocker`). In productie alleen `next` met zijn eigen `postcss` 8.4.31; die verwerkt tijdens de build alleen onze eigen CSS, niet die van gebruikers. Herstel vraagt Next 16 en Vitest 5 (nieuwe hoofdversies). **Wacht op akkoord.** CI blokkeert op kritieke kwetsbaarheden in productie; die zijn er niet. |
| **B9: rate limit online** | Inloggen gebeurt op de server. Supabase Auth ziet online dus het IP van Vercel, niet dat van de bezoeker. De eigen rate limit van NEXORA gebruikt wel het IP van de bezoeker. Na de eerste deployment meten; vastgelegd als R43. |

## 6. Repository en Vercel

| Onderdeel | Resultaat |
|---|---|
| Structuur | Next.js-app in de root van de repository; `agent/` (Go) en `research/` worden niet meegebouwd. Geen `public/`-map nodig: lettertypen komen uit `@fontsource`. |
| `package.json` | Scripts `build`/`start` standaard. **B8**: `engines.node >= 22` toegevoegd. |
| Build | `next build` slaagt (zie §7); output standaard. `outputFileTracingRoot` staat op de projectmap. |
| Omgevingsvariabelen | `.env.example` herschreven: alleen namen en veilige voorbeelden, met uitleg. Komt overeen met alle `process.env`-aanroepen in `src/` (behalve `NODE_ENV`). |
| Database | Supabase (Postgres) via HTTPS: geschikt voor serverless. De lokale Docker-database is niet bereikbaar voor Vercel; online is een gehost project nodig. |
| Auth-adressen | `SITE_URL` en de Site URL van Supabase moeten op het productieadres staan; uitnodigingslinks gebruiken `SITE_URL` (`src/lib/origin.ts`). |
| **B12: callback naar localhost** | `/auth/callback` bouwde zijn doorverwijzing uit `request.url`. Achter `next start` is dat de hostnaam van de server: een verzoek op `http://127.0.0.1:3100` ging door naar `http://localhost:3100/dashboard`. **Hersteld**: de route gebruikt `publicOrigin()` (`SITE_URL`, anders het adres van het verzoek), net als de uitnodigingslinks. De e2e-test controleert nu ook het adres. |
| Routes zonder sessie (productiebuild) | Alle 26 pagina's sturen door naar `/login` met `next`; `/login` en `/welkom` geven 200. `/api/live`, `/api/search` en `/api/assistant` geven 401; de machine-API's 401 zonder token. |
| Redirects | De 7 oude adressen uit `next.config.mjs` geven 308 naar het nieuwe adres, met de query erbij. |
| Statische bestanden | CSS en lettertypen onder `/_next/static` met `Cache-Control: public, max-age=31536000, immutable`. Geen favicon (404, BACKLOG). |
| Localhost | Geen andere afhankelijkheid gevonden (zie `docs/DEPLOYMENT.md` §4). |
| CI | **B8**: Node 20 (einde ondersteuning april 2026) vervangen door 24. De nieuwe SQL-test staat in de lijst. |
| Handleiding | `docs/DEPLOYMENT.md`. |

## 7. Tests van deze wijziging

| Controle | Resultaat |
|---|---|
| `tsc --noEmit`, `eslint .` | Geslaagd |
| Unittests | 311 geslaagd, waaronder 7 nieuwe in `tests/hardening.test.ts` |
| SQL-tests (verify-database, alle migraties) | Alle 19 uit CI geslaagd, ook `security_smoke.sql`. Op een database zonder de nieuwe migratie faalt die test met precies de vijf functies uit B2. |
| Gegenereerde types | Gelijk; de migratie verandert geen types |
| Herstelmail | Van begin tot eind in de verify-stack: mail via Mailpit met het eigen sjabloon, link naar `/welkom?…&type=recovery`, nieuw wachtwoord werkt, oud niet, tweede keer dezelfde link geweigerd. Vastgelegd in `e2e/recovery.spec.ts`. |
| Productiebuild | `next build` slaagt; de beheersleutel staat niet in `/_next/static` (alleen de naam, in een vertaalde foutmelding). |
| e2e op de productiebuild | Alle 21 tests geslaagd op een schone verify-database. Na de herstelling van B12: de 13 tests voor inloggen, uitnodigen, herstel, taal en thema opnieuw geslaagd. Op de dev-server: 19 van 20 in de eerste run; de live-test faalde toen terwijl ik er andere tests naast draaide, en slaagde los. |
| Cookies na inloggen (productiebuild) | `sb-…-auth-token`: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`; `document.cookie` ziet de sessie niet. |
| Headers (productiebuild) | `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy` en CSP aanwezig. |
| Twee mislukkingen die bij de testomgeving horen | Een eerdere run op de productiebuild gaf 4 fouten: "Te veel pogingen" (de rate limit telde alle activeringen van die dag vanaf hetzelfde IP) en time-out 57014 bij het aanmaken van een demo (R39). Na een schone verify-database: alles geslaagd. |
