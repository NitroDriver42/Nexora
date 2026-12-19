# ADR 0030: Werkruimtes voor Infrastructuur, Alerts en Toegang (Redesign 3.0)

Status: aanvaard (2026-12-19). Geen migratie, geen nieuwe afhankelijkheden, geen API-wijzigingen.

## Context
De overzichten Infrastructuur (`/infrastructure`), Alerts (`/alerts`) en Toegang (`/access`) waren opgebouwd
volgens hetzelfde patroon: titel, een rij tellerkaarten, een zoekbalk en één grote tabel. De gebruiker vond dat
"generiek" en vroeg om drie werkruimtes die elk passen bij hun taak, binnen dezelfde huisstijl (typografie,
kleuren, thema's Licht, Donker en Vista) en zonder functionaliteit, databronnen of rechten te veranderen.

Ter inspiratie bekeken: hoe Datadog, Dynatrace, Grafana, Zabbix, New Relic, SolarWinds, LogicMonitor en
ManageEngine resources, incidenten en gebruikers tonen. Gemeenschappelijk: een lijst met een detailpaneel ernaast
in plaats van een nieuwe pagina, groeperen in plaats van alles in één tabel, en een samenvatting die zelf filtert.
Er is niets overgenomen; het zijn patronen.

## Besluit
1. **Eén gedeeld patroon, drie indelingen.** Alle drie gebruiken een lijst met een paneel ernaast
   (`.split-view` / `.explorer`). De selectie staat in de URL (`?asset=`, `?alert=`, `?lid=`): delen,
   terugknop en herladen werken, en de serveracties (die na succes de pagina herladen, ADR 0013) houden de
   selectie vast. Geen client-state, geen extra API.
2. **Infrastructuur: verkenner.**
   - Strook bovenaan met totaal, een gestapelde statusbalk (legenda filtert op status) en kerngetallen.
   - Links de **klassen** (servers, netwerk, werkplekken, VM's, containers, databases, opslag, cloud, overig).
     De indeling komt uit de bestaande `type` van een apparaat (`src/lib/explorer.ts`); elk type hoort bij
     precies één klasse (getest). Geen nieuw veld in de database.
   - Midden de **lijst**, gegroepeerd per klasse, met zoeken, sorteren (status, naam, belasting, alerts),
     de laatste CPU en geheugen (`topology_metric_latest`, maximaal 2 dagen oud) en open alerts. De lijst
     scrolt in een eigen vlak met een vaste kop; de pagina zelf blijft kort. Ten hoogste 400 rijen, daarna een
     verwijzing naar de inventaris.
   - Rechts de **inspector**: kenmerken, belasting, open alerts, gebeurtenissen, samenhang (verbindingen,
     hardware, software) en acties. Zonder selectie: recente gebeurtenissen en inventarisaties.
   - Een lege productieomgeving toont alleen de bestaande uitleg (`EmptyProduction`), geen lege kolommen.
3. **Alerts: triageconsole.**
   - Tabbladen met aantallen voor elk statusfilter, bij Actief gesplitst in kritiek en waarschuwing.
   - **Wachtrij** gegroepeerd op ernst; Opgelost heet **Geschiedenis** en is gegroepeerd per dag.
   - **Onderzoek** naast de wachtrij (`Investigation.tsx`), hetzelfde onderdeel als de losse pagina
     `/alerts/[id]`: toestand, opvolgen (bevestigen, snoozen, oplossen), geschiedenis, het getroffen apparaat,
     andere open alerts op dat apparaat en zijn gebeurtenissen.
   - Zonder selectie: de oudste alert zonder reactie, meest getroffen apparaten en aantallen per regel.
   - "Opgepakt door" komt uit `acknowledged_by`. Er is geen toewijzing in de database; die is niet verzonnen.
4. **Toegang: werkruimte.**
   - Strook met de rolverdeling (legenda filtert op rol), accounts, open uitnodigingen en je eigen rol.
   - **Ledenlijst** gegroepeerd per rol, met monogram, status (actief of uitgenodigd, met tijd) voor beheerders.
   - **Identiteitskaart** naast de lijst: gegevens, rol kiezen met uitleg per rol, nieuwe link, uitnodiging
     of toegang intrekken. De laatste beheerder en jezelf verwijderen blijven geblokkeerd, zoals in de database.
   - **Rechtenmatrix** met een symbool per niveau (wijzigen, bekijken, geen) en de rol van de geselecteerde
     persoon gemarkeerd. De inhoud is dezelfde als voorheen; er zijn geen rollen of rechten bijgekomen.
   - **Wijzigingen in toegang** uit de bestaande auditlog (rijen van `memberships`), alleen voor beheerders en
     engineers, zoals de auditlog zelf.
5. **Opmaak** alleen via de bestaande tokens. Nieuwe klassen staan in één blok achteraan `globals.css`
   ("Werkruimtes"), met eigen namen (`.ribbon-*`, `.explorer`, `.queue-*`, `.roster-*`, …) zodat bestaande
   pagina's niet veranderen. Vista krijgt de Explorer-selectie en voortgangsbalken; `forced-colors` houdt
   balken en selectie zichtbaar.
6. **Smalle schermen**: onder 1100 px één kolom; een geopende selectie vervangt de lijst, met "Terug naar de
   lijst". Onder 640 px verdwijnen minder belangrijke kolommen.

## Gevolgen
- Geen wijziging aan database, RLS, serveracties of API-contracten. De rechtencontrole blijft op de server en in
  de database; de interface toont alleen wat de rol mag.
- `e2e/invite.spec.ts` opent nu eerst het lid en klikt de knoppen op de identiteitskaart.
- Meer gegevens per pagina: de verkenner leest ook belasting, alerts, tellingen en agents. Alles in één
  parallelle ronde; bij een fout in de metingen blijft de pagina werken zonder belasting.
- Ontwerpregels: `docs/DESIGN.md` §19.
