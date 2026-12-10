# Privacy: verzamelde gegevens per methode

Master prompt §8.3: alleen verzamelen wat nodig is. NEXORA verzamelt nooit schermafbeeldingen, bestandsinhoud, browsegeschiedenis of toetsenbordgegevens. De ingest-API kan die ook niet ontvangen: onbekende velden worden weggegooid voordat er iets wordt opgeslagen (`src/lib/ingest.ts`).

## Ingest-API en apparaatsleutels (Fase 6a)

| Gegeven | Waarom nodig | Bewaartermijn | Kan persoonsgegevens bevatten |
|---|---|---|---|
| Hostname, serienummer, MAC-adressen, agent-id (`device`) | Het juiste apparaat vinden; wordt alleen gebruikt om te zoeken en niet opgeslagen | Niet bewaard | Ja: een hostname kan een naam bevatten (bijv. `LT-JANSEN`) |
| Heartbeat (tijdstip, interval, uptime) | Status online/onbekend/offline en "laatst gezien" | Laatste waarde per apparaat; vervalt met het apparaat | Nee |
| Metingen (CPU, geheugen, opslag, netwerk, latentie, temperatuur, verbindingen) | Monitoring en grafieken | Zoals alle metingen (opruimjob `app.purge_old_metrics`) | Nee |
| Besturingssysteem en versie | Inventaris, verouderde software herkennen | Tot het apparaat wordt verwijderd | Nee |
| Software (naam, versie, leverancier) | Inventaris en risico's | Tot de volgende inventaris (vervangen) of verwijdering | Zelden: softwarenamen kunnen een gebruikersnaam bevatten |
| Agentversie | Ondersteuning en updates | Bij de apparaatsleutel | Nee |
| Volgnummer en resultaat per verzoek | Idempotentie: dubbele verzoeken herkennen | 7 dagen (`app.ingest_receipts`) | Nee |
| IP-adres van de afzender | Rate limiting | Alleen als SHA-256-hash, 1 dag (`app.rate_limits`) | Ja (IP-adres), daarom alleen gehasht |
| Sleutels en tokens | Toegang | Alleen SHA-256-hash; tot verwijdering van de organisatie | Nee |

Beheerhandelingen op sleutels (maken, intrekken, aansluiten) staan in de auditlog zonder het geheim.

## Windows-agent (Fase 7a)
De agent stuurt via dezelfde ingest-API. De tabel hierboven geldt ook; dit komt erbij.

| Gegeven | Waarom nodig | Bewaartermijn | Kan persoonsgegevens bevatten |
|---|---|---|---|
| Computernaam | Apparaat herkennen; een verwisseld token opmerken | Laatste inventaris; vervalt met het apparaat | Ja: kan een naam bevatten |
| Serienummer, systeem-UUID, MAC-adressen | Garantie en inventaris; dubbele registraties signaleren | Idem | Indirect: herleidbaar tot een vast toegewezen apparaat |
| IP-adressen van de netwerkadapters | Netwerkoverzicht en storingen zoeken | Idem | Ja, net als elk IP-adres |
| Fabrikant, model, BIOS, moederbord, processor, geheugen, schijven, volumes (letter, bestandssysteem, grootte), grafische kaart | Inventaris, capaciteit, verouderde hardware en firmware | Idem | Nee |
| Windows-versie en installatiedatum | Verouderde systemen herkennen | Idem | Nee |
| Software voor de hele computer (naam, versie, leverancier) | Inventaris en risico's | Tot de volgende inventaris | Zelden |
| CPU, geheugen, opslag, netwerkverkeer in Mbps, uptime | Monitoring en alerts | Zoals alle metingen | Nee: alleen totalen, geen bestemmingen of programma's |

Bewust **niet** verzameld: gebruikersnamen, namen van volumes, installatiemappen, software uit gebruikersprofielen, processen en documenten. Op de computer zelf staan metingen hoogstens 24 uur in een wachtrij, in een afgeschermde map. `uninstall` verwijdert die.

Hardwaregegevens zijn zichtbaar voor alle leden van de organisatie.

## Meldingen-outbox (Fase 6b)
| Gegeven | Waar | Waarom | Bewaartermijn |
|---|---|---|---|
| Meldvoorkeur per gebruiker (aan/uit, ernst, stille uren) | `notification_preferences` | Bepalen wie een melding krijgt | Tot het account of de organisatie wordt verwijderd (cascade); blijft staan als iemand alleen als lid wordt verwijderd |
| Melding per ontvanger: `user_id`, alerttitel, apparaatnaam, meetwaarde, tijdstip | `notification_outbox` | Later verzenden (Fase 8) | Verzonden, mislukt of overgeslagen: 30 dagen. Nog niet verzonden: tot de verzender ze afhandelt (R23) |

Het e-mailadres staat niet in de outbox; de verzender zoekt het pas op bij verzenden. Er wordt nog niets verzonden. Een gebruiker ziet alleen de eigen rijen, een beheerder alle rijen van de organisatie. De demo maakt geen meldingen.

## Eindgebruikers
Wie een agent of script op werkplekken van medewerkers zet, moet die medewerkers informeren (AVG, en waar van toepassing instemming van de ondernemingsraad). NEXORA verzamelt geen gegevens over gebruik door de medewerker, maar een hostname of softwarelijst kan herleidbaar zijn tot een persoon.

## Nog te beschrijven
De collector en netwerkdetectie (Fase 7b) krijgen hier een eigen tabel.
