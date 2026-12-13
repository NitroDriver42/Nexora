# ADR 0020: Thema Windows Vista Aero

Status: goedgekeurd en gemerged in `main` (2026-12-12). De migratie is op 2026-12-12 uitgevoerd op de lokale ontwikkeldatabase, met een back-up vooraf.

Vervangt uit ADR 0003 de regel dat "een tweede stijl later alleen als pure tokenoverschrijving" mag. De rest van ADR 0003 blijft gelden, net als ADR 0018 en 0019 voor Licht, Donker en Systeem.

## Context
De gebruiker vroeg om een vierde thema, naast Licht en Donker, met de naam **Windows Vista Aero**. Windows Vista Aero (2006–2009) is de belangrijkste referentie; Frutiger Aero dient alleen als aanvulling. Het thema moet gaan over:
- glazen vensters en frames;
- een aurora-achtergrond;
- gekleurde iconen met glans;
- Segoe UI;
- glanzende knoppen, velden en tabbladen.

Bij dit thema moet de hele interface veranderen. NEXORA moet daarbij leesbaar, toegankelijk, snel en responsief blijven. Bestaande thema's en functies blijven ongewijzigd.

Het thema kan niet alleen met tokens: glas, glans en iconen vragen om eigen regels. De gebruiker koos daar uitdrukkelijk voor, en daarmee is de beperking uit ADR 0003 vervallen.

## Keuzes van de gebruiker (2026-12-12)
| Vraag | Keuze |
|---|---|
| Opslag van de keuze | Een nieuwe migratie die `vista` toestaat in `profiles.theme_mode`. De keuze wordt per account bewaard, net als de andere thema's |
| Lettertype | Segoe UI zoals die op de computer staat. Er wordt niets meegeleverd, omdat Segoe UI van Microsoft is. Waar het ontbreekt, valt het terug op IBM Plex Sans |

## Besluit

### Opslag en laden
- Migratie `supabase/migrations/20261219000000_theme_vista_aero.sql` verruimt alleen de check-constraint van `profiles.theme_mode` naar `system`, `light`, `dark` en `vista`. Rijen, kolommen en policies veranderen niet. Hoe je de migratie terugdraait, staat in het bestand.
- `src/lib/theme.ts`:
  - `THEME_MODES` bevat nu ook `vista`, met het label "Windows Vista Aero";
  - `themeClass()` geeft de klasse op `<html>`: `dark` bij Donker, `vista` bij Vista;
  - de server zet die klasse al in de HTML, dus er is geen flits.
- Het initscript maakt Vista nooit donker, ook niet als het systeem donker is. De CSP-hash in `src/lib/csp.ts` is bijgewerkt.
- `ThemeToggle` heeft een vierde keuze met een eigen voorbeeld. Bij het kiezen zet het de klasse `vista` direct op de pagina en slaat het de keuze op zoals bij de andere thema's.

### Vormgeving (`src/app/globals.css`, blok "Thema Windows Vista Aero")
Alle regels staan onder `:root.vista`. Licht, Donker en Systeem raken ze niet.

- **Bureaublad**: `src/app/backdrops/vista-aurora.svg`, een eigen ontwerp in de geest van de Vista-aurora. Diepblauw, met turquoise en groene lichtbanen en een paar zachte lichtpunten. Het bestand is 3 KB en staat op dezelfde vaste laag als de andere achtergronden.
- **Frame**: bovenbalk en navigatie zijn van glas. Dat betekent een donkerblauwe tint, `backdrop-filter: blur(14px)`, een reflectie in de bovenste helft en heldere randen. Tekst op glas heeft een lichte schaduw.
  - Wie in het besturingssysteem minder doorzichtigheid instelt (`prefers-reduced-transparency`), krijgt effen glas.
- **Werkruimte**: een venster op het bureaublad. Wit, met afgeronde hoeken en een glasrand eromheen, gemaakt met box-shadow-ringen.
- **Navigatie**: zoals het startmenu. Bij zweven verschijnt helder glas; het actieve item is blauw glas met een gloed. Tellers zijn amber of rood met glans.
- **Bovenbalk**:
  - het logo heeft een gloed;
  - zoeken is een wit veld met cursieve tekst;
  - knoppen en de omgevingswissel zijn glasknoppen;
  - Demo is amber.
- **Inhoud**:
  - koppen in Segoe UI, Vista-blauw (`#003399`);
  - groepskoppen met een verlopende lijn;
  - labels zonder kapitalen en zonder mono;
  - panelen met een glanzende kop;
  - tabellen met kolomkoppen zoals in Verkenner, en rijen die oplichten bij zweven;
  - selecties zoals in Verkenner (lichtblauw verloop met een rand);
  - echte tabbladen.
- **Bediening**:
  - knoppen met de tweekleurige Vista-glans;
  - de hoofdknop is blauw glas;
  - velden met Vista-randen;
  - keuzelijsten en schakelaars als knoppen;
  - voortgangsbalken met glans.
- **Vensters boven de pagina**: het zoekvenster heeft een glasrand en een glanzende kopbalk.
- **Statusband** van het overzicht: donkerblauw glas met een reflectie.
- **Inloggen en onboarding**: het verhaal staat op de aurora, het formulier in een venster met glasrand.
- **Grafieken**: dezelfde gevalideerde reeksen als Licht (`--chart-1`, `--chart-2`), omdat de vlakken in Vista wit zijn.

### Iconen
- `src/components/aero-icons.tsx` bevat een gekleurde variant met verloop, omtrek en glans voor elk object- en statusicoon. Voorbeelden:
  - overzicht als vier tegels;
  - een monitor;
  - een topologie van bollen;
  - een gouden bel;
  - het vierkleurige schild;
  - groene en blauwe pijlen;
  - een globe;
  - een tandwiel;
  - een server;
  - statusbollen met vinkje, kruis, i en ?;
  - een amber waarschuwingsdriehoek.
- De verlopen staan één keer in de pagina (`src/components/AeroDefs.tsx`).
- `Icon` tekent de lijn en de Vista-variant samen; CSS toont alleen de variant die bij het thema hoort.
- Bedieningstekens (pijlen, plus, menu) blijven lijnen.
- De betekenis staat altijd in tekst ernaast, net als voorheen.

## Gevolgen
- In `e2e/theme.spec.ts` doet axe nu ook Vista op de kernschermen. Er is een nieuw scenario: Vista blijft bewaard, wordt nooit donker op een donker systeem, en terugschakelen naar Licht haalt Vista direct weg.
- In `tests/theme.test.ts` zijn de tests voor `parseThemeMode` en `themeClass` bijgewerkt.
- Nieuwe SQL-test `supabase/tests/vista_theme_smoke.sql`: `vista` mag, andere waarden niet, en alleen het eigen profiel.
- Er zijn geen nieuwe afhankelijkheden. De bundel wordt groter met de iconvarianten (zo'n 11 KB broncode) en één SVG van 3 KB.
- De naam "Windows Vista" is een merk van Microsoft. Voor intern gebruik is dat geen probleem. Wordt NEXORA verkocht of publiek aangeboden, kies dan een neutrale naam; alleen het label in `THEME_LABELS` hoeft dan te veranderen.

## Getest
- tsc, lint en 244 unittests: geslaagd.
- SQL: `phase4_smoke.sql` ('aero' wordt nog steeds geweigerd) en `vista_theme_smoke.sql`: geslaagd in de verify-stack, waar de migratie is toegepast.
- e2e op de dev-server: 16 van 16 geslaagd.
- e2e op een productiebuild (`next build` en `next start`): eerst faalden 5 tests met `statement timeout` (57014) bij het aanmaken van de demo. Dat komt door R39 en heeft niets met dit thema te maken. Met een grens van 20 s, alleen in de verify-stack, slaagden alle 16.
- axe (WCAG 2.1 AA) op alle routes in Vista, en op de kernschermen in Licht en Donker, ook op de productiebuild: geen schendingen.
- Schermafbeeldingen van alle routes in Vista (1440 px en 390 px) bekeken; nergens loopt iets breder dan het scherm. Licht en Donker zijn onveranderd.
- Na akkoord uitgevoerd op de lokale ontwikkeldatabase (2026-12-12), met een back-up vooraf. Daarna toegestaan: `system`, `light`, `dark` en `vista`; bestaande profielen ongewijzigd.
