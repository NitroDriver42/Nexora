# NEXORA Core 1.0

Next.js 15 (App Router) + TypeScript + Tailwind + Supabase (Auth, Postgres, RLS) + React Flow + OpenAI.

## Starten (lokaal)

Vereist: Node 22+, Docker, [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm install
supabase init            # eenmalig; maakt supabase/config.toml (bestaande migratie blijft staan)
supabase start           # start lokale database + auth; toont URL en anon key
supabase db reset        # past supabase/migrations/* toe
cp .env.example .env.local   # vul NEXT_PUBLIC_SUPABASE_URL en _ANON_KEY in
npm run dev              # http://localhost:3000
```

Registreer een account, maak een organisatie aan en laat "fictieve demo-omgeving" aangevinkt.
Lokale e-mails (bevestigingen) lees je op http://127.0.0.1:54324 (Mailpit).

## Structuur

```
src/middleware.ts             sessie verversen + routes beschermen + CSP-nonce
src/lib/org.ts                huidige gebruiker, organisatie en rol
src/lib/graph.ts              impactanalyse en standaardposities (unit-getest)
src/app/login, onboarding     inloggen, registreren, organisatie aanmaken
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

## Hardware-inventaris (fase 1)

Hardwarebeheer gebruikt de bestaande componenten plus aparte hardware-, software-, agent- en scanrecords.
Pas nieuwe migraties op een bestaande lokale database veilig toe met `supabase migration up --local`.
`supabase db reset` bouwt de lokale database opnieuw op en verwijdert bestaande lokale gegevens.
Voor een echte Windows-scan op dezelfde pc als NEXORA: pas de migraties toe, start `npm run dev`, voer
`py -3 agent\nexora_agent.py --origin http://localhost:3000` uit en open **Hardwarebeheer**.
De scan wordt eerst getoond; opslag gebeurt pas na expliciete bevestiging. Zie
[`docs/WINDOWS_AGENT.md`](docs/WINDOWS_AGENT.md) voor de gegevenslijst en beveiligingsgrenzen.

De hoofdnavigatie groepeert hardware, agents, software, IT Environment, netwerk, topologie, monitoring
en historie onder **IT Infrastructure**. Bestaande `/hardware`, `/components` en `/topology`-URL's
blijven behouden voor bestaande bookmarks.

## Veiligheid

De rechten worden in de database afgedwongen (RLS). Server actions controleren de rol ook, maar dat is
een extra laag, geen vervanging. Zet de service-role key nooit in de frontend of in `NEXT_PUBLIC_*`.

Zie [`AI_CONTEXT.md`](AI_CONTEXT.md) voor overdracht aan ontwikkelaars en AI-assistenten.
Het uiterlijk heeft twee skins (Frutiger Aero en Console) in licht, donker en automatische modus; kies ze via
de zijbalk of Instellingen. De Aero-skin gebruikt geen continue animaties op de achtergrond.
