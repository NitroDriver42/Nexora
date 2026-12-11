# ADR 0017: Eén gemeten status, live bijwerken, zoeken en geschiedenis (Fase 8a)

Status: voorgesteld (2026-12-11), uitgevoerd in Fase 8a. Werkt §7, §9.1, §10 en §21.2 van de master prompt uit.

## Context
NEXORA toonde twee statussen naast elkaar: de status die iemand invulde ("Online") en de gemeten status ("Niet gekoppeld"). Het dashboard, de inventaris en de kaart telden de ingevulde status, dus een apparaat dat nooit gemeten was, telde als online (R20). Verder moest je een pagina verversen om nieuwe alerts te zien, was er geen zoekfunctie over de hele applicatie, en toonde de geschiedenis drie losse lijsten zonder filters en met korte gebruikers-id's.

## Keuzes van de gebruiker (2026-12-11)
| Vraag | Keuze |
|---|---|
| Indeling Fase 8 | Drie delen, elk apart goedgekeurd: 8a status, live, zoeken en geschiedenis; 8b meldingen versturen; 8c export en import |
| Status | Alleen gemeten status. Online, Offline en Onbekend komen uit metingen; zonder meting "Niet gemeten". Met de hand alleen In gebruik, Onderhoud of Buiten gebruik. Het getal "Online" op het dashboard mag dalen; de demo blijft zoals ze is |
| Nieuwe alertregel | Alleen "Verbinding weggevallen" |

## Besluit

### Eén status
- **De view `public.device_overview` beslist**, overal: `health` is `offline`, `unknown`, `maintenance`, `online`, `unmeasured` of `retired`, met `health_rank` om op te sorteren (wat aandacht vraagt eerst). Volgorde: buiten gebruik, dan onderhoud (ook een lopend onderhoudsvenster), dan de meting, anders niet gemeten.
- **De demo heeft geen metingen** en houdt haar fictieve status uit de dataset. Daar blijft "Offline" kiesbaar.
- **Geen bestaande rij verandert.** Een oude ingevulde `offline` in productie geldt als "In gebruik" en is bij opslaan niet meer te kiezen. De server weigert het ook.
- **Een view, geen functie op een rij.** Een functie met een rij als argument is via de API aan te roepen met een zelfgemaakte rij. De view gebruikt `security_invoker`, dus RLS van `components` en `monitoring_states` geldt gewoon.

### Live bijwerken: vragen in plaats van Realtime
De master prompt noemt Realtime. Wij kiezen voor **een korte vraag elke 30 seconden** (`GET /api/live`), omdat:
- de detectie (status en alerts) elke minuut draait; sneller dan dat valt er niets nieuws te zien;
- er geen Supabase-client in de browser is en geen sessietoken in browser-JavaScript. Realtime zou dat wel nodig hebben, met een extra websocketadres in de CSP;
- een vraag via de eigen server dezelfde sessie, organisatie en RLS gebruikt als elke pagina.

Werking:
- De database geeft `live_state`: het aantal actieve, niet-onderdrukte alerts, hoeveel kritiek, en een stempel die verandert bij nieuwe alertactiviteit, gebeurtenissen, statuswissels en automatiseringstaken.
- Alleen in een zichtbaar tabblad. Komt het tabblad terug in beeld, dan wordt direct gevraagd.
- Is de stempel anders, dan rendert de server de pagina opnieuw (`router.refresh()`). Dat wacht zolang iemand sleept, een venster open heeft of in de afgelopen minuut in een veld typte. Ingevulde tekst blijft staan.
- De teller bij Alerts loopt direct mee, met een gesproken melding voor schermlezers.
- Is in een ander tabblad van omgeving gewisseld, dan laadt de pagina volledig opnieuw. Zo blijft er niets van de vorige omgeving staan.
- Bij fouten wordt steeds langer gewacht, tot vijf minuten. Zonder sessie stopt het.
- De kaart zet een apparaat dat net is versleept niet terug zolang de nieuwe plek nog wordt opgeslagen.

### Zoeken
- Een knop in de bovenbalk en **Ctrl+K**. Het venster is volledig met het toetsenbord te bedienen: pijltjes, Enter en Escape.
- `GET /api/search?q=` roept `search_all` aan, met `security_invoker`. Gezocht wordt op naam, hostname, IP-adres, MAC-adres (elke schrijfwijze), serienummer en IP- of MAC-adressen van netwerkadapters. Software verschijnt één keer, met het aantal apparaten. Jokertekens in de zoekterm zijn gewone tekens. Er wordt pas gezocht vanaf twee tekens, met hoogstens 100 tekens, 10 apparaten en 5 softwarenamen.
- Pagina's en snelle acties staan in de app zelf en volgen de rol: een viewer ziet geen "Apparaat registreren".

### Geschiedenis
- Eén tijdlijn uit `infrastructure_history`: gebeurtenissen, inventarisaties en wijzigingen. Filters staan in de URL: soort, apparaat, tekst en periode (in Nederlandse tijd, de einddatum telt mee).
- Bladeren gaat met een cursor (tijd en sleutel van de laatste rij), niet met een paginanummer. Elke rij komt precies één keer langs, ook als er intussen iets bijkomt.
- Een wijziging toont oud en nieuw per veld, met namen in plaats van id's. Wie het deed, staat erbij, of "NEXORA". Verslepen op de kaart telt niet als wijziging.
- Wijzigingen zijn alleen zichtbaar voor beheerders en engineers. Dat regelt de RLS op `audit_log`, niet de pagina.

### Alertregel "Verbinding weggevallen"
- Geldt voor bevestigde verbindingen (Fase 7c) waarvan de poort gemeten wordt. Standaard: waarschuwing na 10 minuten.
- Valt één kant weg, dan is de verbinding weg. Per apparaat is er één alert met de weggevallen poorten erin. De alert hoort bij de bronkant als die meet, anders bij de kant die nog meet.
- Geen besluit als er geen verse meting is (ouder dan 3 minuten), of als het apparaat aan de andere kant zelf offline of onbekend is. Dat meldt de offline-regel al; anders kwamen er twee alerts voor één storing.
- Elke organisatie krijgt de regel erbij. Eerder verwijderde standaardregels komen niet terug.

## Gevolgen
- Het getal "Online" op het overzicht daalt voor organisaties met apparaten die niemand meet. De samenvatting zegt nooit meer "alles in orde" over apparaten zonder meting.
- `components.status` betekent in productie alleen nog "in gebruik, onderhoud of buiten gebruik". De kolom zelf blijft; een contractstap kan later `offline` uit de toegestane waarden halen.
- Een stempel die verandert, laat de server de pagina opnieuw renderen. Dat kost één paginalading per wijziging per open tabblad; de vraag zelf is klein.
- Grafieken worden niet live bijgewerkt: nieuwe metingen veranderen de stempel niet. Dat zou elke minuut een volledige verversing geven.
- Terugdraaien staat onderaan `20261218000000_phase8a_status_search_history.sql`.
