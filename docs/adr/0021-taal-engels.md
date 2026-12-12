# ADR 0021: Taal van de interface, Nederlands of Engels

Status: goedgekeurd en gemerged in `main` (2026-12-12). De migratie is op 2026-12-12 uitgevoerd op de lokale ontwikkeldatabase, met een back-up vooraf.

Verruimt de regel "Bewaar Nederlandse UI-teksten" uit `CLAUDE.md`: Nederlands blijft de brontaal en de standaard, Engels is een keuze per account.

## Context
De gebruiker vroeg om een taaloptie in Instellingen voor Engels. Tot nu toe stond elke tekst rechtstreeks in het Nederlands in de code. Er was geen vertaallaag, en datums en getallen gebruikten vast `nl-NL`.

## Keuzes van de gebruiker (2026-12-12)
| Vraag | Keuze |
|---|---|
| Opslag van de keuze | Per account: een nieuwe kolom `profiles.locale` (standaard `nl`), plus een cookie zodat een pagina direct in de juiste taal laadt |
| Omvang | De interface: schermen, knoppen, labels, meldingen, foutteksten, datums en getallen, en tekst die NEXORA bij het tonen maakt (zoals antwoorden van de assistent). Tekst die al in de database staat, blijft zoals hij is opgeslagen |
| Techniek | Een eigen getypt woordenboek, zonder nieuwe afhankelijkheid en zonder andere URL's |

## Besluit

### Opslag en laden
- Migratie `supabase/migrations/20261220000000_profile_locale.sql` voegt alleen de kolom `profiles.locale` toe (`nl` of `en`, standaard `nl`). Bestaande profielen krijgen `nl` en zien niets veranderen. Policies veranderen niet: `profiles_update` staat alleen het eigen profiel toe. Hoe je terugdraait, staat in het bestand.
- Cookie `nexora_locale` bevat alleen de taalcode. De root-layout leest het (`currentLocale`) en zet `<html lang>`, dus de eerste render is al in de juiste taal.
- `src/app/locale-actions.ts`: `setLocale` schrijft het cookie en, als iemand is ingelogd, het profiel. Lukt het profiel niet, dan meldt de actie dat de taal alleen op dit apparaat is bewaard. Bij het inloggen neemt `syncLocaleCookieFromProfile` de opgeslagen taal over.
- Instellingen → Weergave → Taal (`src/components/LanguageChoice.tsx`): twee keuzes, elk in de eigen taal ("Nederlands", "English").
- De inlogpagina heeft geen eigen taalkeuze; zonder cookie is ze Nederlands. Na het inloggen geldt de taal van het profiel.

### Woordenboek
- `src/lib/i18n/index.ts`. De Nederlandse tekst is zelf de sleutel. Het Engelse woordenboek staat per gebied in `src/lib/i18n/en/*.ts` (ongeveer 1.660 teksten).
  - `t("…")` accepteert alleen sleutels uit het woordenboek. Een nieuwe Nederlandse tekst zonder vertaling is dus een TypeScript-fout.
  - `t.loose` vertaalt tekst die een sleutel kan zijn (foutmeldingen uit de URL of uit een actie); onbekende tekst blijft staan.
  - `t.plural(n, één, meer)`, `t.num`, `t.date`, `t.time` en `t.dateTime` via `Intl` (`nl-NL` of `en-GB`).
  - `m("…")` markeert een sleutel zonder hem te vertalen: constanten, zod-meldingen, `flashError` en `ActionResult`-fouten. Die worden vertaald waar ze getoond worden.
  - **Contextsleutels**: heeft één Nederlandse tekst op verschillende plekken een andere Engelse vertaling nodig, dan krijgt de sleutel een achtervoegsel, bijvoorbeeld `"Bevestigen§alert"` (Acknowledge). Het Nederlands toont alles vóór het §-teken.
- Server: `getT()` uit `src/lib/i18n/server.ts`. Client: `useT()` uit `src/components/I18nProvider.tsx`.
- Ernst en status hebben één bron voor de labels (`src/lib/severity.ts`).

### Wat Nederlands blijft
- Tekst die al in de database staat: titels en details van alerts, gebeurtenissen, bevindingen bij risico's, automatiseringstaken, de namen van standaard alertregels en de demodata. Vertalen daarvan staat in BACKLOG; het raakt triggers en monitoring.
- Meldingen van de machine-API's (ingest, enrollment, collector). Die leest een agent, geen mens in de interface.
- Technische namen zoals de scanmethoden (ICMP, SNMP, LLDP).

### Assistent
De systeemprompt kiest de taal van het antwoord en de labels (Feit/Risico/Aanbeveling of Fact/Risk/Recommendation). De chat herkent beide sets.

### Reparaties onderweg
Door de Engelse test kwam een bestaande fout aan het licht: PostgREST geeft `hardware_inventory` terug als lijst, omdat de koppeling over twee kolommen loopt. Daardoor:
- was de kolom Hardware in de inventaris altijd leeg;
- stond het tabblad op de apparaatpagina altijd op "Hardware", ook zonder gegevens.

Beide lezen nu zowel een lijst als een enkel object (`infrastructure/environment/page.tsx`, `infrastructure/environment/[id]/layout.tsx`).

## Gevolgen
- Een nieuwe tekst in de interface vraagt ook een Engelse regel in het woordenboek; TypeScript en `tests/i18n.test.ts` dwingen dat af.
- `toLocale*("nl-NL")` mag niet meer in de interface. Alleen `src/lib/history.ts` en `src/lib/monitoring.ts` houden een Nederlandse standaard voor code die buiten een verzoek draait.
- Wie Engels kiest, ziet in tabellen nog Nederlandse tekst die uit de database komt. Dat is een bewuste keuze van de gebruiker.

## Getest
- `tests/i18n.test.ts` (14 tests):
  - elke sleutel heeft één vertaling met dezelfde plaatshouders;
  - elke `t("…")` en `m("…")` in de code bestaat in het woordenboek;
  - geen `t("…{x}…")` zonder waarden;
  - meervoud, getallen en contextsleutels werken;
  - geen vaste `nl-NL` in de interface.
- `supabase/tests/locale_smoke.sql`: standaard `nl`; alleen `nl` en `en` toegestaan; alleen het eigen profiel aan te passen.
- `e2e/locale.spec.ts`:
  - Engels kiezen in Instellingen, met `<html lang="en">`, cookie en profiel;
  - na opnieuw inloggen nog steeds Engels;
  - axe op twintig routes in het Engels;
  - terug naar Nederlands.
- Schermafdrukken van alle routes in het Engels (Licht 1440 px, Donker 390 px) en in het Nederlands bekeken. Nergens valt iets buiten het scherm.
- Volledige e2e-suite (17 tests): geslaagd op de dev-server en op een productiebuild (`next build` en `next start`) in de verify-kopie. Bij de productiebuild stond `statement_timeout` voor `authenticated` alleen in de tijdelijke testdatabase op 20 s, vanwege R39 (het aanmaken van een demo); dat staat los van de taal.
- TypeScript, lint en 258 unittests slagen.
