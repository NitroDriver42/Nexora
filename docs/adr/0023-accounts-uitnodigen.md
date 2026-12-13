# ADR 0023: Accounts uitnodigen zonder openbare registratie

Status: goedgekeurd en gemerged in `main` (2026-12-13). Migratie op de lokale ontwikkeldatabase uitgevoerd en de lokale Supabase herstart, met back-up vooraf.

## Context
Een account toevoegen in Toegang faalde met:

```
GET /access?fout=Geen+gebruiker+met+dit+e-mailadres.+Laat+de+persoon+zich+eerst+registreren.
```

Dit was geen storing maar het ontwerp. NEXORA had nooit uitnodigingen:
- **De actie** `addMember` (`src/app/(app)/actions.ts:196` op `main`) riep `public.add_member_by_email` aan.
- **Die functie** zocht alleen een bestaand account op. Bestond dat niet, dan gaf ze precies deze melding
  (`supabase/migrations/20260101000000_nexora_schema.sql:323-332`).
- **Een account maken** kon alleen via openbare registratie: de knop "Registreren" op het inlogscherm
  (`src/app/login/page.tsx:27` op `main`) en de actie `signUp` (`src/app/login/actions.ts:43` op `main`).
- **De beheersleutel van Supabase** had de app niet, alleen de anon-sleutel. De app kon dus geen account voor
  iemand anders aanmaken.

Bij het onderzoek vielen nog drie dingen op:
1. Iemand nog een keer toevoegen overschreef stil de rol (`on conflict … do update set role`).
2. Toegang liet geen e-mailadressen zien. Een beheerder kon dus niet zien wie een lid was.
3. Supabase stond registratie open (`enable_signup = true`). Ook zonder de knop kon iedereen met de anon-sleutel
   via `POST /auth/v1/signup` een account maken.

De gebruiker wil dat een beheerder mensen kan uitnodigen zonder openbare registratie. De keuzes van de gebruiker (2026-12-13):

| Vraag | Keuze |
|---|---|
| Hoe komt de uitnodiging bij de persoon? | Een link die NEXORA de beheerder één keer toont, geen e-mail |
| Registratie dicht? | Ja, meteen |
| Beheersleutel lokaal | Ik zet hem in `.env.local` |
| E-mailadressen in Toegang | Ja, alleen voor beheerders |

## Besluit

### Uitnodigen (`src/app/(app)/access/actions.ts`)
`inviteMember` doet deze stappen:
1. **Controleren**: alleen een beheerder (`getContext`). Het e-mailadres wordt genormaliseerd en gecontroleerd
   met `normalizeEmail` (zonder spaties, kleine letters, `z.email()`, hoogstens 254 tekens). De rol moet uit `ALLOWED.memberRole` komen.
2. **Eerst de database**: `add_member_by_email`, als de beheerder zelf, onder RLS.
   - Bestaat het account al, dan wordt het meteen lid en verschijnt er geen link.
   - Is het al lid, dan volgt een melding en blijft de rol gelijk.
3. **Nog geen account**: `auth.admin.generateLink({ type: "invite" })` maakt het account aan en geeft het token.
   Dat gebeurt met de beheersleutel, alleen op de server (`src/lib/supabase/admin.ts`).
4. **Lid maken**: `add_member_by_email` opnieuw, met de gekozen rol. Lukt dat niet, dan wordt het net gemaakte account
   verwijderd. Er blijft dus geen los account achter.
5. **De link**: `/welkom?token_hash=…`, die de beheerder één keer ziet en zelf doorgeeft. Hij is 24 uur geldig
   (`otp_expiry = 86400`, het maximum van Supabase).

De beheersleutel wordt pas gebruikt nadat de database de beheerder heeft geaccepteerd. Hij komt nooit in de browser
en heeft geen `NEXT_PUBLIC_`-voorvoegsel. `src/lib/accounts.ts` heeft bewust geen `"use server"`: de functie daarin
mag niet vanuit de browser aanroepbaar zijn.

### Activeren (`src/app/welkom`)
- **Openbare pagina** (`isOpenPath`). Zonder geldig token toont hij alleen een verwijzing naar inloggen.
- **Token pas bij versturen**: het token wordt pas gebruikt als de persoon het formulier verstuurt
  (`verifyOtp({ token_hash })`), niet bij het openen. Een linkvoorbeeld in een chatprogramma verbruikt het dus niet.
- **Volgorde bij versturen**:
  1. de wachtwoordregels (8 tot 72 bytes, twee keer gelijk);
  2. de bestaande limiet tegen te veel pogingen (`check_auth_rate_limit`);
  3. `verifyOtp`;
  4. `updateUser({ password })`;
  5. naar het dashboard.
- **Ongeldige link**: een gebruikte, verlopen of ongeldige link gaat naar `/login` met een melding.

### Nieuwe link en intrekken
- **Nieuwe link**: in de ledenlijst, voor iemand die nog nooit heeft ingelogd.
  - Bij een onbevestigd account is dat een nieuwe uitnodiging; de oude link vervalt dan.
  - Bij een bevestigd maar nooit gebruikt account is het een herstellink, want daar weigert Supabase een
    uitnodiging (`email_exists`, gemeten in de verify-stack).
- **Uitnodiging intrekken**: verwijdert het lidmaatschap. Is het account nooit gebruikt en nergens anders lid, dan
  verdwijnt ook het account (`removeUnusedAccount`). Een gebruikt account blijft altijd bestaan.

### Database (`supabase/migrations/20261221000000_member_invitations.sql`)
Alleen functies; geen tabellen, kolommen of gegevens gewijzigd.
- **`add_member_by_email` vervangen**:
  - Vergelijkt het e-mailadres zonder spaties en hoofdletters.
  - Geeft `P0002` als er geen account is en `23505` als het account al lid is.
  - Overschrijft geen rol meer.
  - De beheerderscontrole is gelijk gebleven.
- **`org_member_accounts(p_org)` is nieuw**: leden met e-mailadres, naam, rol en de tijd van de laatste keer
  inloggen. Het is een `security definer`-functie die alleen een beheerder van die organisatie mag aanroepen; anon
  heeft geen rechten. Engineers en lezers zien geen e-mailadressen.

### Registratie dicht
- **Inlogscherm**: de knop "Registreren" en de actie `signUp` zijn weg. In plaats daarvan staat er: "Nog geen
  account? Een beheerder van je organisatie nodigt je uit."
- **Supabase**: `enable_signup = false` in `supabase/config.toml`. Daardoor weigert Supabase ook directe
  API-aanroepen: `422 signup_disabled`. Inloggen, uitnodigen en accounts maken met de beheersleutel werken gewoon.
- **Het allereerste account**: dat maak je in Supabase Studio (lokaal) of in het dashboard van het Supabase-project (online).
  Studio is een beheerinstrument en geen openbare pagina.

Alle wegen naar een nieuw account zijn nagelopen als anonieme bezoeker in de verify-stack (2026-12-13). Er ontstond
geen enkel account.

| Poging | Uitkomst |
|---|---|
| Registreren met e-mail of telefoon (`/auth/v1/signup`) | 422 `signup_disabled` |
| Magic link of OTP met `shouldCreateUser` | 422 `signup_disabled` |
| Anoniem inloggen | 422 `anonymous_provider_disabled` |
| OAuth (GitHub, Google, Azure) | 400, provider staat uit |
| Uitnodigen of `admin/users` met de anon-sleutel | 403 `not_admin` |
| `add_member_by_email`, `org_member_accounts` of een rij in `memberships` als anon | 42501 |
| `/register`, `/registreren`, `/signup`, `/aanmelden` in de app | Doorgestuurd naar `/login` (zo'n pagina bestaat niet) |
| Beveiligde pagina's zonder sessie | Doorgestuurd naar `/login` |
| `/api/live`, `/api/search`, `/api/assistant` zonder sessie | 401 |
| Machine-API's (`/api/v1/*`) zonder token | 401 (of 400 bij `enroll` zonder geldig verzoek) |

Ook een lid kan zichzelf geen hogere rechten geven. Lidmaatschappen toevoegen, wijzigen en verwijderen mag alleen
een beheerder van die organisatie (RLS `members_insert` en `members_update`,
`supabase/migrations/20260101000000_nexora_schema.sql:230-233`). Een lezer die zijn eigen rol op `admin` zet,
verandert niets. Wie zelf een organisatie maakt, is daar beheerder, maar krijgt daarmee niets in een andere
organisatie. Gebruikersmetadata (die iemand zelf kan aanpassen) wordt alleen voor de weergavenaam gebruikt, nooit
voor rechten.

### Bestaande accounts
Er is niets aan bestaande accounts, wachtwoorden, rollen of lidmaatschappen veranderd. Beheerdersrechten blijven
uit `memberships` komen (`app.has_role`). Een e-mailadres invullen maakt niemand beheerder.

## Alternatieven
- **E-mail via Supabase**: vraagt online een SMTP-dienst, een externe dienst die eerst ingesteld moet worden. Dat staat in BACKLOG.
- **Een tijdelijk wachtwoord dat de beheerder kiest**: de beheerder kent dan het wachtwoord van een ander. Dat is afgewezen.
- **Een eigen tabel met uitnodigingen**: dubbel werk, want Supabase Auth heeft uitnodigingen en tokens met een
  vervaltijd al. Afgewezen.

## Gevolgen
- **Nieuwe omgevingsvariabelen**: `SUPABASE_SERVICE_ROLE_KEY` (verplicht voor uitnodigen) en `SITE_URL` (optioneel, het
  openbare adres voor links). Zonder sleutel meldt Toegang dat uitnodigen nog niet is ingesteld; toevoegen van
  bestaande accounts werkt dan nog wel.
- **e2e-tests** maken testgebruikers nu met de beheersleutel (`e2e/users.ts`), en CI geeft die sleutel door.
- **Een lokale Supabase** moet na het bijwerken van `config.toml` opnieuw starten. Daarbij blijven de gegevens bewaard.
- **Online**: in het Supabase-project moeten registratie uit en de OTP-vervaltijd op 24 uur. Dat staat niet in `config.toml`
  van de app, en staat in BACKLOG.

## Tests
- `tests/invite.test.ts`: e-mail normaliseren, link, token, vervaltijd, status, wachtwoordregels en `siteOrigin`
  (geen vreemde host of protocol in de link).
- `tests/middleware-paths.test.ts`: `/welkom` is open, `/welkom/x` niet.
- `supabase/tests/invite_smoke.sql`:
  - onbekend adres geeft P0002;
  - hoofdletters en spaties maken niet uit;
  - een tweede keer geeft 23505 en de rol blijft gelijk;
  - lezers, buitenstaanders en anon worden geweigerd;
  - een lezer kan zichzelf geen beheerder maken en geen tweede lidmaatschap invoegen; een eigen organisatie geeft
    geen rechten in een andere. Met een open RLS-regel faalt deze test (gecontroleerd).
- `e2e/invite.spec.ts`:
  - registratie is dicht: e-mail, OTP, anoniem, OAuth en uitnodigen met de anon-sleutel worden geweigerd, er
    ontstaat geen account, registratie-URL's en beveiligde pagina's gaan naar inloggen en de API's geven 401;
  - uitnodigen, activeren en inloggen werken, en de persoon krijgt de juiste rol;
  - een gebruikte link werkt niet nog een keer;
  - een tweede uitnodiging maakt geen tweede account;
  - een bestaand account wordt meteen lid;
  - een nieuwe link maakt de oude ongeldig;
  - intrekken ruimt een ongebruikt account op en laat een gebruikt account staan;
  - axe vindt geen schendingen op Toegang, het venster en `/welkom`.

## Terugdraaien
Zet de oude `add_member_by_email` terug met een nieuwe migratie (de tekst staat in het schema van 2026-01-01) en
verwijder `org_member_accounts`. Zet `enable_signup` en `otp_expiry` terug en draai de branch terug. Accounts die via
een uitnodiging zijn gemaakt, blijven gewone accounts.
