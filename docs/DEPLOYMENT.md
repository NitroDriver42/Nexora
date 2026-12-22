# NEXORA online zetten: GitHub, Vercel en Supabase

Deze handleiding beschrijft hoe NEXORA vanuit GitHub op Vercel komt, met een gehoste Supabase als database.
NEXORA staat sinds 2026-12-15 online; de huidige stand staat in §7. Elke nieuwe stap die een externe dienst aanmaakt
of kosten kan hebben, gebeurt pas na akkoord. Achtergrond: ADR 0005 (omgevingen), ADR 0023 (uitnodigen) en ADR 0024 (beveiliging).

## 1. Hoe NEXORA in elkaar zit

| Onderdeel | Waar | Opmerking |
|---|---|---|
| App | Next.js 15 (App Router), Node 22 of hoger | Vercel herkent het framework zelf |
| Database en Auth | Supabase (Postgres 17, GoTrue) | De app praat alleen via HTTPS met Supabase (supabase-js), zonder directe databaseverbinding. Geen pool nodig voor serverless functies. |
| Geplande taken | `pg_cron` in de database | Opruimen en samenvatten van meetreeksen; staat in de migraties |
| Agent en collector | `/api/v1/*` | Werken met eigen tokens; na de overstap het nieuwe adres in de agent zetten |

**Niet geschikt voor Vercel**: de lokale Supabase in Docker (`127.0.0.1:54321`). Vercel kan die niet bereiken.
Online is dus een gehost Supabase-project nodig. Er is geen SQLite of ander lokaal databasebestand.

## 2. Omgevingen

Volgens ADR 0005 zijn er drie omgevingen, elk met een eigen database:

| Omgeving | App | Database | Gegevens |
|---|---|---|---|
| Ontwikkeling | `npm run dev` op je eigen computer | Lokale Supabase (Docker) | Wat je zelf invoert |
| Test (staging) | Vercel Preview-deployments | Apart Supabase-project | Alleen fictieve gegevens |
| Productie | Vercel Production | Apart Supabase-project | Echte gegevens |

Zo komen testgegevens nooit in productie: de Preview-omgeving van Vercel krijgt de sleutels van het testproject,
Production die van het productieproject. De demo-omgeving binnen een organisatie (ADR 0001) blijft gescheiden
van de echte gegevens: het is een eigen sandbox-organisatie.

## 3. Supabase-project instellen

Doe dit per project (test en productie).

1. **Project aanmaken** in een EU-regio, bijvoorbeeld Frankfurt. Kies in Vercel later dezelfde regio voor de
   functies (`fra1`), zodat elke aanvraag kort onderweg is.
2. **Migraties uitvoeren.** Volgens ADR 0005 gaan migraties via CI. Die job bestaat nog niet (BACKLOG). Tot dan,
   na akkoord en vanaf je eigen computer:
   ```bash
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   ```
   `pg_cron` wordt door de migraties zelf aangezet.
3. **Authentication** (in het Supabase-dashboard), gelijk aan `supabase/config.toml`:
   - Nieuwe registraties **uit** (`enable_signup = false`). Accounts ontstaan alleen via een uitnodiging.
   - Anonieme aanmelding uit, telefoon en externe providers uit.
   - Geldigheid van e-mailcodes en links: **86400 seconden** (24 uur, gelijk aan `INVITE_VALID_HOURS`).
   - Minimale wachtwoordlengte 8. Zet ook "leaked password protection" aan als je abonnement dat heeft.
   - **Site URL**: het productieadres, bijvoorbeeld `https://nexora.example.nl`.
   - **Redirect URLs**: hetzelfde adres. Voor het testproject: het Preview-adres van Vercel.
4. **E-mailsjablonen**: kopieer `supabase/templates/invite.html` en `supabase/templates/recovery.html` naar
   de sjablonen "Invite user" en "Reset password", met de onderwerpen uit `supabase/config.toml`. Zonder deze
   sjablonen werkt een herstelmail niet in NEXORA (ADR 0024 §5).
5. **E-mail versturen**: de ingebouwde mailserver van Supabase is alleen voor proberen en heeft een lage limiet.
   NEXORA heeft voor uitnodigen geen mail nodig (de beheerder krijgt de link). Voor herstelmails in productie is
   een eigen SMTP-dienst nodig; dat is een externe dienst en een aparte keuze.
6. **Sleutels opzoeken** onder Settings > API: de project-URL, de anon-sleutel en de service-role-sleutel.

## 4. Vercel-project instellen

1. **Importeren**: New Project > de GitHub-repository `nexora`. De map met `package.json` is de root van de
   repository, dus Root Directory blijft leeg.
2. **Build**: Framework Preset Next.js, Build Command `npm run build`, Output Directory de standaard. Vercel
   installeert met `npm ci` omdat `package-lock.json` bestaat.
3. **Node-versie**: `package.json` vraagt Node 22 of hoger (`engines`). Vercel kiest dan de nieuwste versie die
   het ondersteunt; CI test op Node 24.
4. **Omgevingsvariabelen** (Settings > Environment Variables). Zet ze vóór de eerste build: `NEXT_PUBLIC_`-waarden
   worden tijdens de build in de code voor de browser gezet.

   | Variabele | Production | Preview | Gevoelig | Toelichting |
   |---|---|---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | productieproject | testproject | nee | `https://<ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | productieproject | testproject | nee | Openbaar; RLS is de grens |
   | `SUPABASE_SERVICE_ROLE_KEY` | productieproject | testproject | **ja** (Sensitive) | Alleen op de server; omzeilt RLS. Nodig voor uitnodigen. |
   | `SITE_URL` | `https://<productieadres>` | leeg | nee | Uitnodigingslinks wijzen naar dit adres. Leeg in Preview: dan het adres van de deployment zelf. |
   | `OPENAI_API_KEY` | optioneel | optioneel | **ja** | Zonder sleutel meldt de assistent dat hij niet is ingesteld |
   | `OPENAI_MODEL` | optioneel | optioneel | nee | Standaard `gpt-4o-mini` |

   Zet nooit een sleutel met `NEXT_PUBLIC_` ervoor als hij geheim is. Een unittest bewaakt dat alleen de twee
   Supabase-waarden hierboven openbaar zijn (`tests/hardening.test.ts`).
5. **Functieregio**: Settings > Functions > Region, dezelfde regio als Supabase (bijvoorbeeld `fra1`).
6. **Domein**: koppel het eigen domein en zet het in `SITE_URL` en in de Site URL van Supabase.
7. **Functieduur**: laat Fluid compute aan (standaard voor nieuwe projecten) en zet Settings > Functions > Max
   Duration op minstens 60 seconden. Een vraag aan de AI-assistent en het aanmaken van een demo (R39) kunnen
   langer duren dan een paar seconden.

### Wat er níet in Vercel hoeft

- **Geen databaseverbinding** (`DATABASE_URL`): de app gebruikt alleen de HTTPS-API van Supabase. Het
  databasewachtwoord is alleen nodig op je eigen computer, voor `supabase db push`.
- **Geen auth-secret of JWT-sleutel**: Supabase ondertekent de sessies zelf; de app controleert ze bij Supabase.
- **Geen e-mailinstellingen**: e-mail verstuurt Supabase Auth. De SMTP-dienst stel je in het Supabase-project in
  (§3, stap 5), niet in Vercel.

### Gecontroleerd op geschiktheid voor Vercel (2026-12-13)

| Onderdeel | Uitkomst |
|---|---|
| Build | `next build` slaagt met alleen de afhankelijkheden uit `package-lock.json`; geen globale tools nodig |
| Middleware | Draait als Edge-middleware; gebruikt alleen `@supabase/ssr`, `next/server` en Web Crypto |
| Bestanden op de server | Geen: de app schrijft en leest niets van schijf tijdens het draaien, en heeft geen achtergrondprocessen. Geplande taken draaien in de database (`pg_cron`). |
| Statische bestanden | Alleen `/_next/static` (JavaScript, CSS en de meegebundelde lettertypen); geen `public/`-map. Er is nog geen favicon (BACKLOG). |
| Localhost | Niets in de code hangt af van localhost. Uitzonderingen zijn bewust: de CSP staat lokale adressen alleen in ontwikkeling toe, en de agent accepteert http alleen naar de eigen computer. |
| Callback-URL's | Uitnodigen en herstel gaan via `/welkom?token_hash=…` met `SITE_URL` (app) en de Site URL (Supabase). `/auth/callback` gebruikt `SITE_URL`, anders het adres van het verzoek; nooit de hostnaam van de server. Er zijn geen OAuth-providers, dus geen extra callback-adressen. |
| Redirects | De oude adressen in `next.config.mjs` (`/components`, `/hardware`, `/infrastructure/topology` …) zijn gewone Next.js-redirects en werken op Vercel zonder extra instellingen |
| Migraties | Alle 25 migraties draaien op een lege database (getest in een aparte Supabase-stack). Ze vragen geen superuser-rechten; alleen `pg_cron`, en dat staat Supabase toe. |
| Agent en collector | Verbinden via `https://<adres>/api/v1/*` met hun eigen tokens. Na de overstap het nieuwe adres in de agent zetten. |

## 5. Na de eerste deployment controleren

- `https://<adres>/api/health` geeft `"status":"ok"` en `"database":"ok"`, met de laatste migratie als `schema_version`.
- `https://<adres>/login` toont het inlogscherm zonder knop "Registreren".
- Registreren via de API wordt geweigerd:
  `curl -s -X POST https://<ref>.supabase.co/auth/v1/signup -H "apikey: <anon>" -H "Content-Type: application/json" -d '{"email":"x@example.test","password":"test12345"}'`
  geeft `signup_disabled`.
- De response-headers bevatten `Strict-Transport-Security`, `Content-Security-Policy` en `X-Frame-Options: DENY`.
- De sessiecookies (`sb-…`) zijn `HttpOnly`, `Secure` en `SameSite=Lax`. Daarom werkt inloggen in een productiebuild
  alleen over https (of op localhost), niet over gewoon http op een ander adres.

## 6. Het bestaande hoofdaccount overzetten

Het hoofdaccount staat nu alleen in de lokale Supabase. Het moet **overgezet** worden, niet opnieuw aangemaakt:
dan blijven het account-ID, het wachtwoord, de rol en de organisatie gelijk. Dit gebeurt pas na akkoord, en pas
nadat de migraties in het productieproject staan.

1. **Back-up** van de lokale database (`pg_dump -Fc`), zoals bij elke migratie.
2. **Exporteren** uit de lokale database, alleen de rijen van dit account en de productie-organisatie:
   `auth.users` (met de versleutelde wachtwoordcode), `auth.identities`, `public.profiles`, `public.organizations`,
   `public.memberships` en de gegevens van de organisatie die je online wilt hebben.
3. **Importeren** in het productieproject met `psql` en het databasewachtwoord van dat project, in één transactie.
   Omdat de wachtwoordcode (bcrypt) meegaat, werkt hetzelfde wachtwoord online.
4. **Controleren**: inloggen, Toegang openen en zien dat je Beheerder bent. Sessies van lokaal gaan niet mee; je
   logt online één keer opnieuw in.

Welke gegevens van de organisatie meegaan (apparaten, metingen, alerts, auditlog) is een aparte keuze. De demo-
organisatie gaat niet mee; die maakt NEXORA online zelf opnieuw aan.

## 7. Huidige online omgeving (2026-12-15)

| Onderdeel | Stand |
|---|---|
| Adres | https://nexora-lilac-six-65.vercel.app |
| Vercel | Project `nexora`, Hobby, productie = `main` op GitHub, functies in `fra1` |
| Supabase | Project `nexora` in organisatie NEXORA, Free, `eu-central-1` |
| Variabelen (Production) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (geheim), `SITE_URL` (geheim). Geen `OPENAI_API_KEY`: de assistent meldt online dat hij niet is ingesteld |
| Preview | Uit: Ignored Build Step `if [ "$VERCEL_ENV" = "production" ]; then exit 1; else exit 0; fi` (2026-12-15; de kortere vorm `[ "$VERCEL_ENV" != "production" ]` sloeg ook productie over), zodat alleen `main` gebouwd wordt. Weer aanzetten kan pas met een eigen testproject (BACKLOG) |
| Gegevens | Hoofdaccount en productie-organisatie met alert- en automatiseringsregels; verder leeg |

Zo is het gedaan, voor een volgende keer:
- **Auth-instellingen**: `supabase config push` vanuit een kopie van `supabase/config.toml` buiten de repository, met het productieadres als `site_url` en zonder de sjablonen. Push nooit de lokale `config.toml` zelf: daarin staat `127.0.0.1`.
- **Migraties**: `supabase db push --remote`. Let op: zonder `--remote` kiest deze CLI-versie de lokale database.
- **Psql naar het project**: via de session pooler (`aws-0-eu-central-1.pooler.supabase.com:5432`, gebruiker `postgres.<project-ref>`); het directe adres is alleen IPv6.
- **Het databasewachtwoord** staat niet in de repository; de eigenaar bewaart het in een wachtwoordbeheerder.

## 8. Wat er nog niet is

- Een CI-job die migraties naar test en productie uitvoert (ADR 0005).
- Een eigen SMTP-dienst voor herstelmails.
- Een knop "Wachtwoord vergeten" op het inlogscherm (nu via Supabase).
- Deze punten staan in `docs/BACKLOG.md`.
