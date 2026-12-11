# NEXORA Windows-agent

De agent is één programma, `nexora-agent.exe`, dat als Windows-service draait. Hij meldt elke minuut status en belasting, en elke 24 uur de hardware en geïnstalleerde software. Hij leest alleen: hij luistert nergens op en voert geen opdrachten van NEXORA uit.

Dezelfde agent kan ook apparaten in het netwerk zoeken, als collector. Dat staat uit tot u het aanzet; zie [Netwerkdetectie](#netwerkdetectie-collector).

Achtergrond en keuzes: [ADR 0014](adr/0014-windows-agent.md) en [ADR 0015](adr/0015-collector-en-netwerkdetectie.md).

## Vereisten
- Windows 10, Windows 11 of Windows Server 2016 en nieuwer, 64-bit (x64).
- Beheerdersrechten om te installeren. De service zelf draait zonder beheerdersrechten.
- NEXORA bereikbaar via **https**. Alleen op de pc waarop NEXORA zelf draait mag `http://localhost:3000`.

## Bouwen
Nodig: Docker Desktop. Go hoeft niet op de pc te staan.

```bash
sh agent/build.sh
```
Het script test de code en maakt in `agent/dist/`:
- `nexora-agent.exe`;
- `nexora-agent.exe.sha256`, de controlewaarde;
- `agent-tests.exe`, tests die alleen op Windows draaien.

## Installeren
1. Zorg dat het apparaat in NEXORA staat: **Infrastructuur › Apparaat aansluiten**. Een naam is genoeg.
2. Laat een beheerder bij **Integraties** een enrollment-token voor dat apparaat maken. Het token werkt één keer.
3. Kopieer `nexora-agent.exe` naar de computer en controleer het bestand. De uitkomst moet gelijk zijn aan de waarde in `nexora-agent.exe.sha256`:
   ```powershell
   Get-FileHash .\nexora-agent.exe -Algorithm SHA256
   ```
4. Open PowerShell **als administrator** en start de installatie. De agent vraagt daarna om het token.
   ```powershell
   .\nexora-agent.exe install --server https://nexora.example.nl
   ```
5. Binnen ongeveer een minuut staat het apparaat in NEXORA op Online.

Het bestand is nog niet ondertekend. Windows SmartScreen of antivirus kan daarom waarschuwen. Vergelijk dan eerst de controlewaarde.

## Opdrachten
Alle opdrachten hieronder vragen een PowerShell-venster als administrator, behalve `version`.

| Opdracht | Doet |
|---|---|
| `install --server <adres>` | Installeren, aansluiten en de service starten |
| `status` | Koppeling, laatste verzending, wachtrij en laatste fout |
| `enroll --server <adres>` | Opnieuw aansluiten met een nieuw token; de vorige sleutel wordt ingetrokken |
| `upgrade` | De geïnstalleerde versie vervangen; start dit vanuit het nieuwe bestand |
| `unenroll` | Afmelden bij NEXORA; de service blijft geïnstalleerd |
| `uninstall` | Afmelden en alles verwijderen |
| `version` | Versienummer |

Na installatie staat het programma in `C:\Program Files\NEXORA Agent\`.

## Wat de agent verzamelt
| Wat | Wanneer |
|---|---|
| CPU-belasting, geheugen, netwerkverkeer, uptime | Elke minuut |
| Gebruikte ruimte van het **volste** vaste volume en de totale capaciteit | Elke minuut |
| Computer, BIOS, moederbord, processor, geheugen, schijven, volumes, netwerkadapters, grafische kaart, Windows-versie | Elke 24 uur |
| Software die voor de hele computer is geïnstalleerd (naam, versie, leverancier) | Elke 24 uur |

Niet verzameld: gebruikersnamen, documenten, browsergegevens, processen, en software die alleen voor één gebruiker is geïnstalleerd. Waarom elk gegeven nodig is, staat in [`PRIVACY.md`](PRIVACY.md).

## Netwerkdetectie (collector)
Een collector zoekt apparaten in subnetten die u toestaat. Hij scant alleen wat **in NEXORA én op de computer** is toegestaan. Scan alleen netwerken waarvoor u toestemming hebt.

Nodig: agent 1.1.0 of nieuwer, op een computer die altijd aanstaat en bij het netwerk kan. Voor het MAC-adres moet de computer zelf in dat subnet zitten.

1. Wijs de computer aan bij **Infrastructuur › Netwerkdetectie › Collectors** (beheerder).
2. Voeg bij **Subnetten** een subnet toe, bijvoorbeeld `192.168.1.0/24`.
3. Open op de computer PowerShell **als administrator** en sta hetzelfde subnet toe. De opdracht staat kant-en-klaar bij de collector.
   ```powershell
   & "$env:ProgramFiles\NEXORA Agent\nexora-agent.exe" collector enable --subnet 192.168.1.0/24
   ```
4. Binnen enkele minuten begint de eerste scan. Beoordeel daarna de gevonden apparaten: toevoegen, koppelen of negeren.

### Uitlezen met SNMP
Zonder SNMP ziet u alleen adressen en soms een naam. Met SNMP ook fabrikant, model en serienummer. Maak op het netwerkapparaat een SNMPv3-gebruiker die **alleen mag lezen**, en bewaar die op de collector:
```powershell
& "$env:ProgramFiles\NEXORA Agent\nexora-agent.exe" snmp add --subnet 192.168.1.0/24 --user nexora
```
De agent vraagt om de twee wachtwoorden en toont ze niet. Ze staan versleuteld op deze computer en gaan niet naar NEXORA. Standaard is SHA-256 met AES-128; kies anders `--auth sha|sha256|sha512` en `--priv aes|aes256|aes256c`.

Kan een apparaat alleen SNMPv2c, gebruik dan `--v2c`. De community gaat dan leesbaar over het netwerk naar elk gevonden apparaat in dat subnet. Kies daarom het kleinst mogelijke subnet, en een community die nergens anders wordt gebruikt.

| Opdracht | Doet |
|---|---|
| `collector enable --subnet a,b` | Deze subnetten toestaan; vervangt de vorige lijst |
| `collector show` | Toegestane subnetten tonen |
| `collector disable` | Netwerkdetectie uitzetten en SNMP-gegevens wissen |
| `snmp add --subnet a --user naam` | Aanmelding bewaren; één per subnet |
| `snmp list` | Aanmeldingen tonen, zonder wachtwoorden |
| `snmp remove --subnet a` | Aanmelding verwijderen |

### Wat er over het netwerk gaat
- ARP-vragen in het eigen netwerk van de computer, en ping daarbuiten;
- naamvragen aan uw eigen DNS-server;
- SNMP-leesvragen (UDP 161), alleen aan apparaten die al antwoordden.

Geen poortscan en geen inlogpogingen. Beveiligingssoftware kan een scan toch melden; stem tempo en tijdvenster daarom af met wie het netwerk bewaakt.

## Beveiliging
- De sleutel staat versleuteld (DPAPI) in een map waar alleen Windows, beheerders en deze service bij kunnen. Een beheerder van de pc kan de sleutel dus wel lezen.
- De sleutel gaat alleen naar het adres dat bij de installatie is opgegeven. De agent volgt geen doorverwijzingen.
- Token en sleutel komen niet in het logboek of op de opdrachtregel.
- Intrekken kan altijd bij **Integraties**; het volgende bericht wordt dan geweigerd.

## Geen verbinding
De agent bewaart metingen tot 24 uur op schijf en stuurt ze later in kleine porties na. Er gaat niets dubbel. Metingen ouder dan 24 uur vervallen, want de API neemt die niet aan.

## Problemen oplossen
Begin met `nexora-agent.exe status` en het logboek `C:\Program Files\NEXORA Agent\data\agent.log`.

| Melding | Oorzaak en oplossing |
|---|---|
| Open PowerShell als administrator | Start PowerShell met rechtermuisknop › Als administrator uitvoeren |
| De server moet https gebruiken | Gebruik het https-adres van NEXORA |
| Enrollment-token is ongeldig, verlopen of al gebruikt | Maak een nieuw token bij Integraties |
| Toegang geweigerd | De sleutel is ingetrokken; sluit opnieuw aan met `enroll` |
| Versturen mislukt | NEXORA of het netwerk is niet bereikbaar; metingen blijven bewaard |
| Staat in NEXORA maar is op deze computer niet toegestaan | Voer `collector enable` uit met alle subnetten uit NEXORA |
| Apparaat gevonden, maar zonder fabrikant of model | SNMP staat uit op het apparaat, de aanmelding klopt niet, of het apparaat laat de collector niet toe |
| Inventaris mislukt | PowerShell of WMI gaf een fout; de agent probeert het na een uur opnieuw |

## Testen zonder installatie
Met `--data-dir` (ook bij `collector` en `snmp`) werkt de agent in een eigen map, zonder service en zonder beheerdersrechten:

```powershell
.\nexora-agent.exe enroll --server http://localhost:3000 --data-dir C:\Temp\nexora-agent
.\nexora-agent.exe run --data-dir C:\Temp\nexora-agent
```
Stop met `Ctrl+C` en ruim op met `unenroll --data-dir C:\Temp\nexora-agent`.

## Nog niet beschikbaar
Ondertekend installatiebestand (MSI), winget, automatische updates, proxy-instellingen van Windows, Linux en macOS. De collector meet gevonden apparaten nog niet doorlopend en leest geen verbindingen tussen switches; dat is gepland voor Fase 7c.
