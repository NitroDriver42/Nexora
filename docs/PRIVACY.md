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

## Eindgebruikers
Wie een agent of script op werkplekken van medewerkers zet, moet die medewerkers informeren (AVG, en waar van toepassing instemming van de ondernemingsraad). NEXORA verzamelt geen gegevens over gebruik door de medewerker, maar een hostname of softwarelijst kan herleidbaar zijn tot een persoon.

## Nog te beschrijven
De Windows-agent, de collector en netwerkdetectie (Fase 7) krijgen hier elk een eigen tabel.
