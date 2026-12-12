# Privacy: verzamelde gegevens per methode

Master prompt §8.3: alleen verzamelen wat nodig is. NEXORA verzamelt nooit schermafbeeldingen, bestandsinhoud, browsegeschiedenis of toetsenbordgegevens. De ingest-API kan die ook niet ontvangen: onbekende velden worden weggegooid voordat er iets wordt opgeslagen (`src/lib/ingest.ts`).

## Ingest-API en apparaatsleutels (Fase 6a)

| Gegeven | Waarom nodig | Bewaartermijn | Kan persoonsgegevens bevatten |
|---|---|---|---|
| Hostname, serienummer, MAC-adressen, agent-id (`device`) | Het juiste apparaat vinden; wordt alleen gebruikt om te zoeken en niet opgeslagen | Niet bewaard | Ja: een hostname kan een naam bevatten (bijv. `LT-JANSEN`) |
| Heartbeat (tijdstip, interval, uptime) | Status online/onbekend/offline en "laatst gezien" | Laatste waarde per apparaat; vervalt met het apparaat | Nee |
| Metingen (CPU, geheugen, opslag, netwerk, latentie, temperatuur, verbindingen) | Monitoring en grafieken | 30 dagen in productie (opruimjob `app.purge_metric_samples`, elke nacht) | Nee |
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
| CPU, geheugen, opslag, netwerkverkeer in Mbps, uptime | Monitoring en alerts | 30 dagen | Nee: alleen totalen, geen bestemmingen of programma's |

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

## Collector en netwerkdetectie (Fase 7b)
Een scan vindt **alle** apparaten in het subnet, dus ook telefoons en privéapparaten van medewerkers en bezoekers. Scan daarom geen gastnetwerk, en vertel gebruikers dat het netwerk wordt geïnventariseerd.

| Gegeven | Waarom nodig | Bewaartermijn | Kan persoonsgegevens bevatten |
|---|---|---|---|
| IP-adres, MAC-adres | Het apparaat vinden en bij een volgende scan herkennen | Niet toegevoegd: 90 dagen na de laatste keer gezien. Toegevoegd: tot het apparaat wordt verwijderd en daarna nog die 90 dagen | Ja: herleidbaar tot een persoonlijk apparaat |
| Naam (DNS, `sysName`) | Herkennen en voorstellen voor koppelen | Idem | Ja: kan een naam bevatten (`iPhone-van-Jan`) |
| Fabrikant, model, serienummer, omschrijving (`sysDescr`) | Inventaris en garantie | Idem | Nee |
| Eerst en laatst gezien, gevonden via | Beoordelen of de vondst nog klopt | Idem | Indirect: aanwezigheid van een apparaat |
| Wie een vondst toevoegde, koppelde of negeerde | Verantwoording | Bij de vondst en in de auditlog | Ja (gebruiker) |
| Scanlogboek: subnet, tijd, aantallen, fout | Controleren wat er gescand is | 90 dagen | Nee |

Bewust **niet** verzameld: open poorten, netwerkverkeer, ingelogde gebruikers en inhoud van apparaten. SNMP-wachtwoorden en communities staan alleen versleuteld op de collector; de API kent er geen veld voor.

## Netwerkapparaten meten en verbindingen (Fase 7c)
Alleen apparaten die iemand heeft toegevoegd of gekoppeld, worden gemeten.

| Gegeven | Waarom nodig | Bewaartermijn | Kan persoonsgegevens bevatten |
|---|---|---|---|
| Bereikbaar of niet, en waarom niet | Status en alerts | Laatste waarde per apparaat; statusgeschiedenis 400 dagen | Alleen bij een apparaat dat bij één persoon hoort: dan zegt het iets over aanwezigheid. Voeg zulke apparaten niet toe, of zet meten uit |
| Reactietijd, pakketverlies, CPU, temperatuur | Storingen herkennen | 30 dagen | Nee |
| Poorten naar andere netwerkapparaten: naam, omschrijving, stand, snelheid, hoeveelheid verkeer | Uitval en drukte op verbindingen zien | Laatste waarde; 7 dagen nadat de poort niet meer wordt gemeten | Zelden: een omschrijving kan een naam bevatten |
| Buren via LLDP/CDP: naam, MAC-adres, poort | Verbindingen voorstellen | Niet bevestigd: 90 dagen na de laatste keer gezien. Bevestigd: tot het apparaat wordt verwijderd | Nee: alleen netwerkapparaten |

Bewust **niet** verzameld: poorten van werkplekken, buren die een computer of telefoon zijn (de collector laat die al weg), welke apparaten met elkaar praten, en de inhoud van verkeer.
