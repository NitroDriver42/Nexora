# ADR 0031: Meldingen in de app bij een nieuwe alert

Status: aanvaard (2026-12-19). Geen migratie.

## Context
Meldingen naar buiten (e-mail, Slack, Teams; fase 8b) zijn geparkeerd op verzoek van de gebruiker. Meldingen in de
applicatie zelf mogen wel (BACKLOG: "pop-up bij een nieuwe alert"). Een open scherm vraagt al elke 30 seconden
(demo: 15) om de stand via `/api/live` (ADR 0017) en toont het aantal bij Alerts, maar zegt niet wélke alert erbij kwam.

## Besluit
1. **Cursor**: het nummer van de laatste regel in `alert_activity` van de organisatie. De layout geeft het bij het
   laden mee; `useLive` vraagt daarna `/api/live?na=<cursor>`.
2. **Nieuwe alerts**: `/api/live` geeft, als de cursor is opgeschoven, hoogstens vijf alerts die sindsdien zijn
   geopend, heropend of niet meer onderdrukt zijn, en nu nog open en niet onderdrukt zijn. Per alert één keer.
   Met de sessie van de gebruiker (RLS); in de demo dus alleen demo-alerts.
3. **Pop-up** rechtsonder (`AlertToasts`): ernst, titel, apparaat en "Bekijken". Hoogstens drie tegelijk, daarna
   "Nog n nieuwe alerts" naar Alerts. Verdwijnt na 12 seconden, behalve zolang muis of focus erop staat. Het gebied
   is een `aria-live`-regio die al bestaat voordat er een melding is. Via een portal in `<body>`, omdat
   `position: fixed` binnen de Vista-zijbalk (backdrop-filter) niet werkt.
4. **Instelling** per browser (localStorage `nexora_alert_popups`) in Instellingen › Meldingen in NEXORA: alle
   nieuwe alerts, alleen kritiek, of uit. Andere tabbladen volgen direct. Per browser, omdat het om dit scherm gaat;
   e-mailvoorkeuren blijven in het profiel.
5. **Niets naar buiten**: geen e-mail, geen browsermelding van het besturingssysteem (die vraagt toestemming en
   werkt ook als het tabblad dicht is; dat is een aparte keuze).

## Gevolgen
- Een alert die opengaat terwijl het tabblad verborgen is, verschijnt bij terugkomen (de vraag loopt dan direct).
- Titels komen uit de database en zijn Nederlands, ook in de Engelse interface (BACKLOG: tekst uit de database vertalen).
- Eén extra kleine zoekvraag per layout-render en per live-vraag (index `alert_activity_org_idx`).
- Tests: `tests/live.test.ts`, `e2e/alert-popups.spec.ts`.
