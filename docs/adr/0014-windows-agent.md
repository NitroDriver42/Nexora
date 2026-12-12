# ADR 0014: Windows-agent (Fase 7a)

Status: aanvaard (2026-12-10), uitgevoerd in Fase 7a. Werkt ADR 0004 uit en wijkt er op twee punten van af.

## Context
Tot Fase 7 las een Python-script op verzoek van de browser de hardware uit. Dat werkte alleen op de pc waarop NEXORA zelf draaide, zonder heartbeat of metingen. De master prompt (§8) vraagt een agent die zelf aansluit, gegevens buffert en zich kan afmelden.

## Keuzes van de gebruiker (2026-12-10)
| Vraag | Keuze |
|---|---|
| Omvang | 7a: Windows-agent. 7b: collector met netwerkdetectie en SNMP |
| Onbekende apparaten | Alleen een token per apparaat |
| Verspreiding | Nu een los exe-bestand zonder certificaat |
| Bouwen | Go in Docker; geen Go op de pc |
| Afhankelijkheid | `golang.org/x/sys`, vaste versie met checksum; verder alleen de standaardbibliotheek |
| Oude Python-agent | Vervangen; opgeslagen gegevens blijven |
| Dubbele apparaten | Alleen signaleren |

## Besluit
- **Afwijking van §8.2 punt 1**: een enrollment-token geldt voor één vooraf geregistreerd apparaat, niet voor de hele organisatie. Een gelekt token raakt zo hoogstens één apparaat, en er ontstaan geen onbekende apparaten. Nadeel: veel apparaten aansluiten is handwerk.
- **Afwijking van ADR 0004 en §8.2 punt 7**: geen handtekening, MSI, winget of automatische updates. Er is een SHA-256-checksum, en `upgrade` vervangt de agent met de hand. Elke payload bevat wel `schema` en `agent.version`.
- **Afwijking van §8.5**: geen samenvoegvoorstel dat iemand kan uitvoeren. NEXORA toont hetzelfde serienummer, dezelfde systeem-UUID, hetzelfde MAC-adres of dezelfde computernaam, en een computernaam die niet bij de inventaris past. Opvulwaarden van fabrikanten en virtuele adapters tellen niet mee.
- **Service** `NexoraAgent` draait als `LocalService`, dus zonder beheerdersrechten. Hij luistert nergens op en voert geen opdrachten van de server uit.
- **Sleutel**: versleuteld met DPAPI op computerniveau. Elk proces op dezelfde pc kan DPAPI aanroepen, dus de echte grens is de datamap in Program Files: alleen SYSTEM, beheerders en de service-id van deze service hebben toegang.
- **Verzenden**: alleen via https (http alleen naar de eigen pc), zonder redirects te volgen. Elke minuut komt er één bericht in een wachtrij op schijf, hoogstens 24 uur. Een vast volgnummer voorkomt dubbele gegevens. De agent verrekent het klokverschil met de `Date`-header, wacht steeds langer bij storingen en respecteert `Retry-After`.
- **Ingetrokken sleutel**: de agent stopt met meten en probeert het één keer per uur, voor het geval een proxy weigerde.
- **Inventaris** elke 24 uur via Windows PowerShell 5.1. Het script staat leesbaar op de opdrachtregel en niet gecodeerd, zodat beheerders en beveiligingssoftware het kunnen beoordelen.
- **Opslag**: hardware komt binnen via `inventory.hardware` in de ingest-API. Lege velden van het apparaat worden aangevuld. Ingevulde velden blijven staan; alleen het besturingssysteem volgt altijd de melding.
- **CSP**: in productie mag de browser geen programma's op `localhost` meer aanspreken (R5 vervalt).

## Gevolgen
- Windows SmartScreen of antivirus kan waarschuwen voor het niet-ondertekende bestand (R25).
- Een gelekte apparaatsleutel blijft bruikbaar tot intrekken; HMAC of mTLS staat nog open (R18).
- De tabel `hardware_agents` en de oude RPC's blijven bestaan maar worden niet meer gebruikt; verwijderen is een contractstap (`docs/BACKLOG.md`).
- Achter een verplichte proxy werkt de agent alleen met `HTTPS_PROXY` in de omgeving van de service; hij leest de proxy-instelling van Windows niet.
- Terugdraaien staat onderaan `supabase/migrations/20261215000000_phase7a_agent.sql`.

Aanvulling Fase 7b: dezelfde agent kan collector zijn, zie [ADR 0015](0015-collector-en-netwerkdetectie.md).
