# ADR 0024: Beveiliging voor online gebruik en voorbereiding op Vercel

Status: goedgekeurd en gemerged in `main` (2026-12-14). Migratie op de lokale ontwikkeldatabase uitgevoerd (met back-up vooraf) en de lokale Supabase herstart; de e-mailsjablonen zijn actief.

## Context
NEXORA gaat via internet bereikbaar worden, op Vercel met een gehoste Supabase. De gebruiker vroeg om een
beveiligingscontrole van de hele applicatie en om de GitHub-repository klaar te maken voor een import in Vercel.
Daarbij geldt: "Voer geen onnodige wijzigingen door aan de bestaande authenticatiearchitectuur wanneer deze al
correct werkt."

Het volledige rapport met bewijs staat in `docs/audit/2026-12-13-beveiliging-en-vercel.md`. Dit besluit gaat
alleen over de punten die een wijziging nodig hadden.

## Besluit

### 1. Sessiecookies: httpOnly en secure (`src/lib/supabase/cookies.ts`)
`@supabase/ssr` zet zijn cookies standaard zonder `httpOnly` en zonder `secure`, zodat een Supabase-client in de
browser ze kan lezen. NEXORA heeft geen Supabase-client in de browser: elke aanroep gaat via de server. Daarom
krijgen beide clients op de server (`server.ts`, `middleware.ts`) dezelfde opties:

- `httpOnly: true`: JavaScript in de browser kan de sessie niet lezen, ook niet na een XSS-fout.
- `secure` in productie: de cookie gaat alleen over https. Lokaal over http blijft inloggen werken.
- `sameSite: "lax"` en `path: "/"`, zoals voorheen.

Een unittest (`tests/hardening.test.ts`) faalt zodra iemand `createBrowserClient` toevoegt, omdat httpOnly dat
zou breken.

### 2. HSTS (`next.config.mjs`)
`Strict-Transport-Security: max-age=63072000` op elke route. Bewust zonder `includeSubDomains` en `preload`:
die raken ook andere subdomeinen van het domein, en dat is niet aan NEXORA om te bepalen. Browsers negeren de
header over http, dus lokaal verandert er niets.

### 3. Sleutelbeheer niet aanroepbaar voor anon (`20261222000000_revoke_anon_key_management.sql`)
Supabase geeft de rol `anon` standaard EXECUTE op nieuwe functies in `public`. Vijf beheerfuncties voor sleutels
en tokens waren daardoor zonder inloggen aanroepbaar via `/rest/v1/rpc`. Ze weigerden intern (42501, want
`auth.uid()` is leeg), dus er lekte niets. Maar die controle was de enige grens. De migratie trekt EXECUTE voor
`anon` in. `authenticated` houdt het recht; de functies controleren de rol in de organisatie zelf.

Een nieuwe SQL-test (`supabase/tests/security_smoke.sql`, ook in CI) controleert voortaan het hele schema:
RLS op elke tabel, geen policy met `true`, geen tabelrechten voor `anon`, views met `security_invoker`,
`search_path` op elke security-definer-functie, en een vaste lijst functies die `anon` mag aanroepen.

### 4. Id uit de URL controleren voor een PostgREST-filter
De apparaatpagina zette het id uit de URL ongecontroleerd in een `.or(...)`-filter. Daarmee kon iemand de
filter uitbreiden binnen de eigen organisatie (de `org_id`-filter en RLS bleven gelden). Beide apparaatpagina's
controleren het id nu eerst met `isUuid` en geven anders een 404.

### 5. E-mailsjablonen voor uitnodigen en herstel (`supabase/templates/`)
De standaardmails van Supabase linken naar de Auth-server, die de sessie in een URL-fragment (`#access_token=…`)
teruggeeft. Een server ziet dat fragment nooit, dus een herstelmail kon in NEXORA niet werken. De sjablonen
linken nu naar `/welkom?token_hash=…&type=recovery`, net als de uitnodigingslink uit Toegang. De pagina gebruikt
het token pas na een klik op de knop, zodat een linkvoorbeeld in een mailprogramma het niet verbruikt.
`/welkom` toont bij `type=recovery` "Wachtwoord kiezen" in plaats van "Account activeren".

Er komt bewust geen knop "Wachtwoord vergeten" op het inlogscherm: dat valt buiten deze opdracht en staat in
BACKLOG. Een herstelmail sturen gaat via Supabase (Studio of Dashboard: Authentication > Users > Send password
recovery).

### 6. Callback-adres zonder localhost (`src/app/auth/callback/route.ts`)
De route bouwde zijn doorverwijzing uit `request.url`. Achter `next start` is dat de hostnaam van de server
(`localhost`), niet het adres dat de bezoeker opende. De route gebruikt nu `publicOrigin()`: `SITE_URL`, anders het
adres van het verzoek, net als de uitnodigingslinks. De foutmelding gaat via `m()` en heeft een Engelse vertaling.

### 7. Repository en runtime
- `.gitignore` sluit alle `.env*` uit behalve `.env.example`, plus `.vercel`, back-ups (`*.dump`), lokale
  databases, logs en sleutelbestanden.
- `.env.example` bevat alleen namen en veilige voorbeeldwaarden, met uitleg per variabele.
- `package.json` krijgt `engines.node >= 22`; CI draait op Node 24 in plaats van 20 (einde ondersteuning
  april 2026).
- `docs/DEPLOYMENT.md` beschrijft de import in Vercel, de instellingen van het Supabase-project en het overzetten
  van het bestaande hoofdaccount.

## Niet gewijzigd, bewust
- **Inloggen, uitloggen, sessies en rollen**: werken correct (zie het rapport). Geen andere wijziging dan de
  cookie-opties.
- **Afhankelijkheden**: `npm audit` meldt kwetsbaarheden in `next` (via zijn eigen postcss) en in `vitest`
  (alleen ontwikkeling). Herstel vraagt een nieuwe hoofdversie (Next 16, Vitest 5). Dat is een
  afhankelijkheidswijziging en wacht op een apart akkoord.
- **De gehoste Supabase en de deployment zelf**: een externe dienst met mogelijke kosten; wacht op akkoord.

## Gevolgen
- Ingelogde sessies blijven geldig: alleen de cookie-opties veranderen bij de volgende vernieuwing.
- Een productiebuild (`next start`) over gewoon http op een ander adres dan localhost kan niet inloggen: een browser
  bewaart `Secure`-cookies alleen over https (en op localhost). Online is dat altijd https; lokaal werkt `npm run dev`.
- De migratie trekt alleen rechten in; terugdraaien kan met `grant execute … to anon` (staat in de migratie).
- De sjablonen werken pas na een herstart van de lokale Supabase; online moeten ze in het Supabase-project worden
  gezet (docs/DEPLOYMENT.md).
