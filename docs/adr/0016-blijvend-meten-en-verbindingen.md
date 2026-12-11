# ADR 0016: Netwerkapparaten blijvend meten, en verbindingen via LLDP/CDP (Fase 7c)

Status: voorgesteld (2026-12-11), uitgevoerd in Fase 7c. Werkt §8.4 en §9 van de master prompt uit en bouwt voort op ADR 0015.

## Context
Sinds 7b vindt de collector switches, firewalls en printers, maar na het toevoegen gebeurde er niets meer. NEXORA wist niet of zo'n apparaat nog aanstond, en verbindingen moest iemand met de hand invoeren.

## Keuzes van de gebruiker (2026-12-11)
| Vraag | Keuze |
|---|---|
| Wat meten | Automatisch na toevoegen; per apparaat uit te zetten. Apparaten met een eigen agent worden overgeslagen |
| Diepte | Het apparaat zelf en de poorten waarop een ander netwerkapparaat zit; geen poorten van werkplekken |
| Verbindingen | NEXORA stelt voor, iemand bevestigt |
| Bewaren | Losse metingen 30 dagen in productie. Statusgeschiedenis en alerts blijven 400 dagen |

## Besluit
- **Eén lijst bepaalt wat gemeten mag worden**: de view `app.collector_targets`. Een apparaat staat erop als iemand het heeft toegevoegd of gekoppeld, de collector en het subnet aanstaan, het adres binnen dat subnet ligt, meten niet is uitgezet en geen agent of andere bron het al meet. De collector haalt de lijst elke minuut op en meet alleen adressen die ook op de computer zelf zijn toegestaan.
- **Eén nieuw adres**, `POST /api/v1/collector/measurements`: haalt de lijst op en levert status, poorten, buren en metingen. Alles wat niet op de lijst staat, wordt geweigerd.
- **Ritme**: elke minuut drie pings, elke vijf minuten gemiddelden en sensoren, elke tien minuten LLDP en CDP. Hoogstens 500 apparaten per collector.
- **Eerlijke status**:
  - valt de collector stil, dan worden zijn apparaten *onbekend*, niet offline. Er komt één alert, bij de collector;
  - in het eigen netwerk moet bij het adres het verwachte MAC-adres horen. Antwoordt er iets anders, dan is het apparaat offline met de reden "op dit adres antwoordt een ander apparaat";
  - een apparaat dat ping blokkeert maar wel op ARP antwoordt, is online. De reactietijd blijft dan leeg.
- **Doormeten bij een storing**: is NEXORA onbereikbaar, dan meet de collector tot 24 uur door met de laatst ontvangen lijst. Hij bewaart hoogstens 50.000 metingen in het geheugen en stuurt ze na met het echte tijdstip. De status wordt niet met terugwerkende kracht aangepast. Uitzetten in NEXORA werkt dus pas als de collector weer contact heeft; `collector disable` op de computer werkt altijd binnen een minuut.
- **SNMP**: alleen standaard-MIB's (`sysUpTime`, `ifXTable`, `hrProcessorLoad`, `entPhySensorTable`). Merkeigen waarden volgen later, apart per merk en alleen als we ze kunnen testen.
- **Alleen netwerkapparaten als buur.** Een buur telt mee als hij zich meldt als switch, router, access point of repeater. Computers en telefoons worden op de collector al weggelaten en gaan niet naar NEXORA.
- **Beide kanten van één kabel zijn één voorstel.** NEXORA herkent de andere kant op MAC-adres, anders op naam, en zegt erbij waaraan. Bevestigen hergebruikt een bestaande verbinding en vult alleen lege poortvelden.
- **Een bevestigde verbinding volgt de poort**, maar alleen als de poort van stand verandert. Een status die iemand met de hand zette, blijft tot dat moment staan.

## Kaart zonder lijnen (bestaande fout)
De topologiekaart toonde soms geen enkele verbinding. `Topology.tsx` gaf React Flow bij elke render nieuwe knooppunten zonder afmetingen. Viel zo'n render net na het meten, dan raakte de kaart de aansluitpunten kwijt en kwamen de lijnen niet meer terug. Gemeten in de productiebuild, 80 keer laden per ronde:

| | Zonder lijnen |
|---|---|
| Vóór de reparatie | 4 van 80 |
| Erna | 0 van 160 |

De lijsten met knooppunten en lijnen houden nu dezelfde objecten tussen twee renders. De e2e-test laadt de kaart acht keer en telt de lijnen.

## Gevolgen
- Bestaande, al toegevoegde vondsten worden vanzelf gemeten zodra de migratie draait en de collector versie 1.2.0 heeft.
- Metingen ouder dan 30 dagen in productie worden elke nacht om 03:41 (UTC) **definitief** verwijderd, ook die van agents en API-sleutels. De demo blijft ongemoeid.
- Buiten het eigen netwerk van de collector is geen MAC-controle mogelijk. Krijgt een ander apparaat daar hetzelfde adres, dan lijkt het oude online (R33).
- Verbindingen verschijnen alleen als LLDP of CDP aanstaat en het apparaat uitleesbaar is met SNMP. Buren die hun soort niet melden, worden overgeslagen.
- De inventarislijst en de apparaten op de kaart tonen nog de ingevulde status, niet de gemeten (R20).
- Terugdraaien staat onderaan `20261217000000_phase7c_collector_monitoring.sql`. Verwijderde metingen komen niet terug.
