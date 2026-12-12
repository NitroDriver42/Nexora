# ADR 0013: alerts, onderhoudsvensters en de meldingen-outbox

Status: aanvaard (2026-12-09), uitgevoerd in Fase 6b.

## Context
Fase 6a meet of een apparaat online is. Fase 6b moet daar opvolging van maken (master prompt §9.2-9.4): alertregels, een levenscyclus met wie-wat-wanneer, onderdrukking bij onderhoud of een uitgevallen bovenliggend apparaat, gemeten beschikbaarheid en meldingen. Er wordt nog niets verzonden.

Keuzes van de gebruiker (2026-12-09):
- vaste regeltypen met instelbare drempels;
- onderhoud eenmalig, dagelijks of wekelijks;
- een outbox met voorkeuren per gebruiker (alleen e-mail; webhooks met HMAC in Fase 8);
- een eigen pagina Alerts onder Opvolging.

## Besluit
- **Zeven vaste regeltypen**: offline, heartbeat ontbreekt, CPU, geheugen, schijf, certificaat en verouderd besturingssysteem. Per regel stel je in:
  - ernst;
  - drempel (alleen bij typen die er een hebben);
  - minimale duur;
  - scope: alle apparaten, een type of een locatie;
  - aan/uit.

  Elke organisatie krijgt de zeven als standaardregels (trigger en backfill). Het type van een regel kan niet veranderen (kolomrecht).
- **Evaluatie** in `app.evaluate_alerts(p_now)` via pg_cron, elke minuut:
  - "Geen data is geen besluit": zonder meting verandert een alert niet.
  - Per regel en apparaat is er hoogstens één actieve alert (unieke index).
  - Komt een probleem binnen een uur na oplossen terug, dan gaat dezelfde alert weer open en telt `occurrences` op.
- **Onderdrukken in plaats van weglaten.** Tijdens onderhoud, of als een bovenliggend apparaat (afhankelijkheden, tot 6 niveaus) offline is, blijft de alert bestaan met een reden. Er gaat dan geen melding uit.
- **Levenscyclus** open → bevestigd → opgelost, plus snooze (tijdelijk geen melding) en onderdrukt. Elke stap staat in `alert_activity` met de gebruiker; een lege gebruiker betekent NEXORA zelf. Wijzigen gaat alleen via de RPC's `acknowledge_alert`, `snooze_alert` en `resolve_alert` (editor of hoger); leden hebben alleen leesrechten op de tabellen.
- **Onderhoudsvensters**:
  - tijdzone vast Europe/Amsterdam, zomertijd correct;
  - een terugkerend venster duurt hoogstens 24 uur;
  - een eenmalig venster duurt hoogstens 31 dagen.

  Monitoring (6a) en alerts gebruiken dezelfde functie `app.in_maintenance`.
- **Beschikbaarheid** komt uit `monitoring_state_history` (gevuld door een trigger op `monitoring_states`). Ze is `online / (online + offline)`, met onderhoud eraf gehaald; "onbekend" staat er apart naast. Zonder heartbeats toont NEXORA "Niet gemeten", geen 100 %.
- **Outbox** `notification_outbox`:
  - een rij per ontvanger en gebeurtenis (geopend, opgelost);
  - idempotent via een sleutel;
  - hoogstens 20 per ontvanger per uur (daarboven `skipped`);
  - stille uren stellen waarschuwingen uit, kritieke alerts niet;
  - verzenden later via `app.claim_outbox` en `app.complete_outbox`, met backoff, maximaal 5 pogingen; niet aanroepbaar door gebruikers.

  De demo maakt nooit outbox-rijen (trigger `outbox_production_only`).
- **Acties in de UI zijn client-acties met `ActionResult`** (`src/components/ActionForm.tsx`). Een fout verschijnt bij het formulier; na succes laadt de pagina volledig opnieuw.

## Waarom volledig herladen
In de productiebuild (Next 15.5.29) bleef de client-router na een server-actie met `revalidatePath` vaak hangen. De knop bleef op "Bezig…" staan en de nieuwe gegevens kwamen pas na herladen. In de database was alles wel opgeslagen.

Gemeten met Playwright tegen `next start`:
- Hoe vaak het hing:
  - wijzigen van een alertregel met `revalidatePath`: 2 van 5 en 2 van 3 keer goed;
  - hetzelfde in testvarianten zonder `revalidatePath`, met `router.refresh()` of navigeren: 0 van 6 goed per variant;
  - "Regel toevoegen" (gewone formulieractie, in uitgeklede testvarianten van de pagina): 0 van 4 goed;
  - het bestaande organisatieformulier op Instellingen: 1 van 3 keer vast.
- Wat het niet was:
  - `.bind` en `searchParams`;
  - prefetch;
  - de CSP-nonce;
  - de omvang van `revalidatePath`;
  - het laden van JavaScript-chunks;
  - stylesheets.
- `next dev` gaf 3 van 3 goed.
- Wat React op dat moment liet zien: de transitie-lane staat op "suspended", zonder lopend netwerkverzoek. Daarna blijven ook `router.refresh()` en navigeren hangen.
- Met volledig herladen: 8 van 8 goed, en de hele e2e-suite groen.

**Aanvulling Fase 7b:** het gedeelde `loading.tsx` bleek de aanleiding; zonder dat bestand trad het hangen in metingen niet meer op (ADR 0015).

Dit is waarschijnlijk dezelfde oorzaak als R11 ("apparaat toevoegen" uit Fase 3). Een upgrade naar Next 16 kan het oplossen, maar vraagt een eigen akkoord (R7, BACKLOG).

## Gevolgen
- Na een actie op de alertpagina's en bij Meldingen op Instellingen herlaadt de pagina volledig (de extra laadtijd is niet gemeten). Fouten tonen zonder herladen, en de invoer blijft staan.
- Alerts hangen af van pg_cron (R21): een melding komt hoogstens ongeveer een minuut na de meting.
- `app.purge_alerting` ruimt dagelijks op: verzonden, mislukte en overgeslagen outbox-rijen na 30 dagen, opgeloste alerts en statusgeschiedenis na 400 dagen. Rijen met status `pending` blijven staan tot er een verzender is. De rate limit begrenst ze op 20 per ontvanger per uur (R23).
- Terugdraaien staat onderaan de migratie `20261214000000_phase6b_alerts_maintenance_outbox.sql`.
