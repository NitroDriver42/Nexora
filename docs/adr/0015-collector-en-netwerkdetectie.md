# ADR 0015: Collector en netwerkdetectie (Fase 7b)

Status: aanvaard (2026-12-10), uitgevoerd in Fase 7b. Werkt §8.4 en §8.5 van de master prompt uit en bouwt voort op ADR 0014.

## Context
Switches, routers, firewalls en printers kunnen geen agent draaien. NEXORA moet ze vinden zonder zelf het netwerk van de klant in te gaan, en zonder apparaten te verzinnen of dubbel te tellen.

## Keuzes van de gebruiker (2026-12-10)
| Vraag | Keuze |
|---|---|
| Omvang | 7b: zoeken, uitlezen en bevestigen. 7c: bevestigde apparaten blijvend meten, en verbindingen via LLDP/CDP |
| SNMP-geheimen | Alleen op de collector, versleuteld; NEXORA krijgt ze nooit |
| SNMP-bibliotheek | `github.com/gosnmp/gosnmp` v1.47.0 (BSD), vaste versie met checksum |
| Gevonden apparaten | Een aparte lijst, los van de inventaris |

## Besluit
- **De collector is een rol van de bestaande agent**, geen tweede programma. Zelfde exe, zelfde service, zelfde sleutel. Een agent zonder die rol gedraagt zich precies als voorheen.
- **Twee keer toestemming.** Een beheerder wijst de computer in NEXORA aan en kiest de subnetten. Een beheerder van de computer zelf staat dezelfde subnetten toe met `collector enable`. De collector scant alleen wat op beide plekken staat. Wie NEXORA overneemt, kan dus geen ander netwerk laten scannen.
- **Vaste grenzen**, gecontroleerd in de database, in de route en in de agent: alleen privé-IPv4 (10/8, 172.16/12, 192.168/16), hoogstens 4096 adressen per subnet, 1 tot 100 adressen per seconde, en een optioneel tijdvenster in Nederlandse tijd. De planning rekent de database uit; het venster gaat als aantal seconden naar de collector, zodat een verkeerde klok niet uitmaakt.
- **Geen scan zonder logboek.** De collector meldt een scan eerst aan. Lukt dat niet, dan gaat er geen verkeer het netwerk op. Uitzetten in NEXORA of op de computer stopt een lopende scan, uiterlijk bij het volgende tussenbericht (20 seconden).
- **Zoeken**: ARP in het eigen netwerk (vindt ook pc's die ping blokkeren), ping daarbuiten, en reverse DNS. Geen poortscan. Alles werkt zonder beheerdersrechten en zonder extra stuurprogramma.
- **SNMP** alleen naar adressen die al antwoordden en waarvoor op de computer een aanmelding staat. Alleen lezen. SNMPv3 met authPriv (SHA, SHA-256 of SHA-512 en AES) is de standaard. SNMPv2c kan alleen met een uitdrukkelijke optie en een waarschuwing. MD5, DES en SNMPv1 worden niet ondersteund.
- **Fabrikant** komt uit het IANA-nummer in `sysObjectID`, model en serienummer uit ENTITY-MIB. De soort is een voorstel en blijft bij twijfel leeg.
- **Afwijking van het bestaande `components.discovered`**: vondsten staan in `discovery_candidates` en tellen nergens mee tot iemand ze toevoegt of koppelt. Het oude veld zet onbevestigde apparaten tussen de echte en blijft alleen bestaan voor de demo-automatisering.
- **Herkennen** (§8.5) in de volgorde MAC-adres, serienummer, IP-adres; dat laatste alleen als niets sterkers tegenspreekt. NEXORA stelt een bekend apparaat voor (ook op naam), maar koppelt nooit zelf. Koppelen vult alleen lege velden.
- **Rollen**: beheerders bepalen collectors en subnetten. Beheerders en engineers beoordelen vondsten. Alle leden lezen mee.

## `loading.tsx` verwijderd (R11)
De nieuwe pagina bleef bij elke klik op een filter hangen, en "Apparaat aansluiten" in 5 van de 10 keer. Gemeten met Playwright tegen `next start` (Next 15.5.29):

| Variant | Navigeren hangt | Opslaan bij Instellingen hangt |
|---|---|---|
| Met `src/app/(app)/loading.tsx` | 25 van 30 | 2 van 12 |
| Zonder | 0 van 60 | 0 van 12 |

De navigatiecijfers gaan over drie plekken met elk evenveel klikken. Bij opslaan is het verschil klein en kan het toeval zijn. De server antwoordde in de bekeken gevallen binnen 100 ms; de pagina toonde het antwoord niet. Zonder het gedeelde laadscherm blijft de vorige pagina staan tot de nieuwe klaar is, lokaal na ongeveer 60 ms. Een onbekend apparaat geeft nu ook een echte 404 in plaats van 200. De diepere oorzaak in Next of React is niet vastgesteld. Het herladen na acties (ADR 0013) blijft voorlopig staan.

## Gevolgen
- Een toegevoegd apparaat krijgt nog geen status of metingen. Dat volgt in 7c; zie [ADR 0016](0016-blijvend-meten-en-verbindingen.md).
- Zonder SNMP is van een apparaat buiten het eigen netwerk van de collector alleen het IP-adres bekend, en soms de naam. Wisselt het van adres, dan verschijnt het als nieuwe vondst.
- SNMPv2c stuurt de community leesbaar naar elk gevonden apparaat in het subnet (R29).
- Het scanlogboek en vondsten die niet zijn toegevoegd, verdwijnen na 90 dagen.
- Terugdraaien staat onderaan de migratie `20261216000000_phase7b_discovery.sql`.
