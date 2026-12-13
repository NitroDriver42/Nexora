# NEXORA Core 1.0

Next.js 15 (App Router) + TypeScript + Tailwind + Supabase (Auth, Postgres, RLS) + React Flow + OpenAI.

## Starten (lokaal)

Vereist: Node 20+, Docker, [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm install
supabase init            # eenmalig; maakt supabase/config.toml (bestaande migratie blijft staan)
supabase start           # start lokale database + auth; toont URL en anon key
supabase db reset        # past supabase/migrations/* toe
cp .env.example .env.local   # vul NEXT_PUBLIC_SUPABASE_URL, _ANON_KEY en SUPABASE_SERVICE_ROLE_KEY in (uit `supabase status -o env`)
npm run dev              # http://localhost:3000
```

Er is geen openbare registratie (ADR 0023). Maak het eerste account aan in Supabase Studio
(http://127.0.0.1:54323, Authentication, Add user, met "Auto Confirm User"), log in, maak een organisatie aan en
laat "fictieve demo-omgeving" aangevinkt. Daarna nodig je anderen uit via Toegang: NEXORA toont een link van 24 uur
die je zelf doorgeeft. Online werkt het eerste account net zo, via het dashboard van je Supabase-project.

## Structuur

```
src/middleware.ts             sessie verversen + routes beschermen + CSP-nonce
src/lib/org.ts                huidige gebruiker, organisatie en rol
src/lib/graph.ts              impactanalyse en standaardposities (unit-getest)
src/app/login, onboarding     inloggen, organisatie aanmaken
src/app/welkom                account activeren met een uitnodigingslink (ADR 0023)
src/app/(app)/                 dashboard, IT Infrastructure, risks, assistant, audit, settings
src/app/(app)/actions.ts      alle schrijfacties (server actions, controleren rol)
src/app/api/assistant         AI-route: stuurt alleen de nodige data naar OpenAI
supabase/migrations           databaseschema met RLS
supabase/tests/rls_smoke.sql  rechtentest op database-niveau
tests/                        unit tests (vitest)
docs/TESTEN.md                testgids
```

## Monitoring en topologie

De aanvullende migratie `20261118000000_monitoring_and_topology.sql` voegt fysieke/logische
verbindingen, workloads, meetwaarden en infrastructuurgebeurtenissen toe. Pas deze toe met
`supabase db reset` voor een lokale omgeving, of via je normale Supabase-migratieproces.

Het dashboard gebruikt uitsluitend records uit `metric_samples`. Zonder aangeleverde metingen
worden grafieken en telemetriestatistieken bewust als niet beschikbaar weergegeven. Een integratie
kan samples met `source = 'integration'` schrijven; via de interface ingevoerde workloads blijven
zichtbaar als handmatig geregistreerd.

## Apparaten aansluiten

Een Windows-computer meldt zich met de NEXORA-agent: elke minuut status en belasting, elke dag hardware en
software. Bouw de agent met `sh agent/build.sh` (vraagt Docker, geen Go) en volg
[`docs/WINDOWS_AGENT.md`](docs/WINDOWS_AGENT.md). Andere systemen leveren gegevens via de API, zie
[`docs/INTEGRATIE.md`](docs/INTEGRATIE.md). Wat er wordt verzameld staat in [`docs/PRIVACY.md`](docs/PRIVACY.md).
Pas nieuwe migraties op een bestaande lokale database veilig toe met `supabase migration up --local`.
`supabase db reset` bouwt de lokale database opnieuw op en verwijdert bestaande lokale gegevens.

De hoofdnavigatie groepeert hardware, agents, software, IT Environment, netwerk, topologie, monitoring
en historie onder **IT Infrastructure**. Bestaande `/hardware`, `/components` en `/topology`-URL's
blijven behouden voor bestaande bookmarks.

## Veiligheid

De rechten worden in de database afgedwongen (RLS). Server actions controleren de rol ook, maar dat is
een extra laag, geen vervanging. Zet de service-role key nooit in de frontend of in `NEXT_PUBLIC_*`.

Zie [`AI_CONTEXT.md`](AI_CONTEXT.md) voor overdracht aan ontwikkelaars en AI-assistenten.
Het uiterlijk heeft twee skins (Frutiger Aero en Console) in licht, donker en automatische modus; kies ze via
de zijbalk of Instellingen. De Aero-skin gebruikt geen continue animaties op de achtergrond.
