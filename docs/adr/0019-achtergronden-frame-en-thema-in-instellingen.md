# ADR 0019: Achtergronden, frame en thema in Instellingen (Layout Update 2.0)

Status: uitgevoerd (2026-12-12) op branch `layout-update-2`. Bouwt voort op ADR 0018 (Meetstaat). ADR 0003 (één stijl, drie modi) blijft gelden.

## Context
Na de Layout Update bestond NEXORA vooral uit panelen op een vlakke achtergrond. De gebruiker vroeg om meer diepte en een herkenbare identiteit:
- een nieuw inlogscherm;
- twee afzonderlijk ontworpen achtergronden, één voor Licht en één voor Donker, die door de hele applicatie gebruikt worden;
- een vernieuwde linkernavigatie en bovenbalk;
- de themakeuze alleen nog in Instellingen.

Monitoring, automatisering, data, API, database en rechten blijven ongewijzigd.

## Keuzes van de gebruiker (2026-12-12)
| Vraag | Keuze |
|---|---|
| Waar komt het logo? | Eén doorlopende bovenbalk over de volle breedte, met logo, organisatie, zoeken en acties. De navigatie staat eronder |
| Welke themakeuzes? | Systeem, Licht en Donker blijven alle drie, maar alleen in Instellingen |

## Besluit

### Frame
- Bovenbalk en navigatie vormen samen één donker L-vormig frame, in beide thema's. Daardoor is NEXORA in Licht en Donker direct als hetzelfde product te herkennen.
- De werkruimte rechtsonder volgt het thema.
- Het frame heeft eigen tokens in `src/app/globals.css`, per thema verschillend:
  - `--frame`, `--frame-2` en `--frame-3` voor de vlakken;
  - `--frame-ln` voor de lijnen;
  - `--frame-ink`, `--frame-mu` en `--frame-ac` voor tekst, gedempte tekst en accent;
  - `--topbar-h` (52 px) en `--sidebar-w` (232 px) voor de maten.
- In Licht is het frame grafiet `#131a23`. In Donker is het `#11161c`, iets lichter dan de werkruimte (`#0a0c0f`), zodat het frame zich er toch van onderscheidt.
- De oude `--nav-*`-tokens zijn vervangen door de frametokens.
- `.shell` is een grid met de vlakken `top top` / `side main`. De bovenbalk blijft bovenaan staan bij scrollen (sticky). De navigatie staat er direct onder en scrolt zelf als ze langer is dan het scherm.

### Bovenbalk
De bovenbalk bevat, van links naar rechts:
- het logo, in een vak zo breed als de navigatie. Het logo is een link naar het overzicht;
- de organisatie met het demolabel;
- de zoekknop (Ctrl K), op een iets lichter vlak;
- de omgevingswissel (Demo of Productie), het account en Uitloggen.

De themawisselaar is uit de bovenbalk verwijderd. De demostreep bovenaan en de omgevingswissel gebruiken de waarschuwingskleur van de console.

### Navigatie
De items, groepen, links en de logica in `src/components/Nav.tsx` zijn niet gewijzigd. Alleen de vormgeving is aangepast:
- groepskoppen in mono, kleine hoofdletters;
- een haarlijn tussen groepen;
- regels van 2 rem hoog;
- het actieve item op een lichter vlak, met een accentbalk van 3 px links en een accentkleurig icoon;
- tellers in mono, in de consolekleuren.

Op schermen tot 860 px wordt de navigatie een horizontale strook onder de bovenbalk. De accentbalk staat dan onder het actieve item.

### Achtergronden
De achtergronden zijn twee afzonderlijke ontwerpen. Ze delen dezelfde bouwstenen (rastermaat, haarlijnen, knopen), maar elk heeft een eigen karakter.

**Licht: tekentafel**
- Puntraster van 12 px met hoofdlijnen per 96 px en kleine kruisjes (`light-grid.svg`).
- Hoogtelijnen rechtsboven en linksonder (`light-contours.svg`).
- Een zachte koelere band bovenaan.

**Donker: printplaat en scoop**
- Lijnraster van 24 px met hoofdlijnen per 120 px en knooppunten (`dark-grid.svg`).
- Sporen met knopen langs de randen (`dark-traces.svg`).
- Een zeer zwakke blauwe gloed linksboven, onder de 5 % dekking.

**Toepassing**
- De bestanden staan in `src/app/backdrops/`, samen 3,8 KB. Webpack voorziet ze van een hash, en de CSP (`img-src 'self'`) blijft gelijk.
- Ze staan op één vaste laag, `body::before` met `position:fixed` en `z-index:-1`. De laag wordt niet opnieuw getekend bij scrollen, en er is geen animatie of JavaScript.
- `:root.dark` kiest de donkere set. Omdat de server en `themeInitScript` de klasse vóór de eerste weergave zetten, is er geen flits en geen verkeerd thema bij het laden.
- Panelen, tabellen en formulieren houden een dicht vlak (`--sf`), zodat het patroon nooit achter tekst staat.
- Stroken met kerngegevens die direct op de pagina staan (`.facts`, `.stat-grid`) krijgen `--band`, een half doorzichtig vlak. Het raster loopt daardoor niet door de cijfers.

### Inlogscherm en onboarding
- Een gedeelde opbouw (`.login-shell`) met twee delen:
  - links `AuthStage` (`src/components/AuthStage.tsx`) met logo, een korte omschrijving en vier echte functies van NEXORA, plus een illustratie (`LoginScene.tsx`);
  - rechts het formulier op een dicht vlak.
- De illustratie heeft per thema een eigen inline SVG:
  - Licht: topologie op hoogtelijnen;
  - Donker: scoopringen met sporen;
  - beide met dezelfde meetlijn onderaan.
- De illustratie is decoratief (`aria-hidden`) en bevat geen getallen, namen of verzonnen meetwaarden.
- De formulieren, velden en acties (`signIn`, `signUp`, `createOrg`) zijn gelijk gebleven.
- Tot 1024 px komt de omschrijving boven het formulier en vervalt de illustratie.

### Thema in Instellingen
- `ThemeToggle` staat alleen nog in Instellingen, in de rij Weergave. Je kiest uit drie radioknoppen met een voorbeeldje: Systeem, Licht en Donker.
- De logica is gelijk gebleven:
  - het thema wordt direct toegepast;
  - de keuze wordt opgeslagen via `setThemeMode` (`profiles.theme_mode` en de cookie `nexora_theme`);
  - `themeInitScript` en de CSP-hash zijn ongewijzigd.
- De knoppen zijn uitgeschakeld totdat de pagina geladen is (`useHydrated`).

### Paginakoppen
`PageHeader` heeft een optionele `section`. Daarmee staat de navigatiegroep (Opvolging, Inzicht, Beheer, Infrastructuur) als kleine mono-kicker boven de titel. Zo zie je ook in de inhoud waar je bent. Het overzicht en de infrastructuurtabbladen hebben er geen, omdat hun titel al de groep is.

## Gevolgen
- In `e2e/theme.spec.ts` kiest de test het thema nu in Instellingen. De test controleert ook dat de bovenbalk geen themaknoppen meer heeft.
- Er zijn geen nieuwe afhankelijkheden, geen migraties en geen wijzigingen in acties, API of rechten.
- `docs/DESIGN.md` §14 beschrijft frame en achtergronden. §13 blijft gelden voor de inhoud.

## Getest
- tsc, lint en 242 unittests: geslaagd.
- e2e: alle 15 tests geslaagd op de dev-server, en alle 15 op een productiebuild (`next build` en `next start`) in de verify-stack.
- axe (WCAG 2.1 AA) op alle routes in Licht en Donker, ook op de productiebuild: geen schendingen.
- Schermafbeeldingen van alle routes, waaronder inloggen, onboarding, de zoekdialoog, een alertdetail en de 404-pagina, bekeken in Licht, Donker en op 390 px. Op 390 px loopt geen pagina breder dan het scherm.
- De themakeuze is getest in Instellingen. Na het kiezen van Donker in een nieuwe browser blijven het thema en de bijbehorende achtergrond staan (`e2e/theme.spec.ts`). Licht en Donker staan al in de server-HTML, dus het scherm flitst niet (`e2e/phase1.spec.ts`).
