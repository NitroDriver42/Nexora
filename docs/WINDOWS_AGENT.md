# NEXORA Windows-agent (fase 1)

De agent leest een beperkte hardware- en software-inventaris van de Windows-pc waarop hij draait. De agent heeft geen Python-pakketten nodig; hij gebruikt Windows PowerShell en CIM.

## Vereisten

- Windows 10/11 of Windows Server met Windows PowerShell 5.1.
- Python 3.10 of hoger, beschikbaar via `py`.
- NEXORA lokaal gestart op `http://localhost:3000` of `http://127.0.0.1:3000`.
- Een NEXORA-account met de rol Beheerder of Engineer.
- De database-migratie voor hardware-inventaris is toegepast.

## Installeren en starten

1. Start Supabase en pas nieuwe migraties toe met `supabase migration up --local` (bestaande lokale database).
   Gebruik voor een gekoppelde cloud-database je normale migratieproces, bijvoorbeeld `supabase db push`.
   `supabase db reset` bouwt de lokale database opnieuw op en verwijdert bestaande lokale gegevens.
2. Start NEXORA met `npm run dev`.
3. Open een tweede PowerShell-venster in de projectmap.
4. Start de agent met dezelfde lokale origin als de browser:

   ```powershell
   py -3 agent\nexora_agent.py --origin http://localhost:3000
   ```

   Als NEXORA geopend is via `http://127.0.0.1:3000`, gebruik dan:

   ```powershell
   py -3 agent\nexora_agent.py --origin http://127.0.0.1:3000
   ```

5. Ga in NEXORA naar **Hardwarebeheer** en kies **Detecteer mijn laptop**.
6. Controleer de gevonden gegevens en bevestig expliciet voordat ze naar de organisatie worden opgeslagen.
7. Stop de agent met `Ctrl+C` wanneer je klaar bent.

De agent-ID wordt lokaal bewaard onder `%LOCALAPPDATA%\NEXORA\agent-id`. Deze ID is geen geheim en geeft op zichzelf geen toegang tot NEXORA.

## Gegevens en beveiliging

De scan leest computer-, BIOS-, moederbord-, CPU-, RAM-, fysieke schijf-, volume-, netwerk-, GPU-, OS- en geïnstalleerde softwaregegevens. De softwarelijst komt uit Windows uninstall-registersleutels. Wachtwoorden, browserdata, documenten, processen en willekeurige bestanden worden niet verzameld.

De agent:

- bindt uitsluitend aan `127.0.0.1:43127`; hij is niet bereikbaar vanaf andere machines;
- accepteert alleen aanvragen met de exact ingestelde lokale NEXORA-origin;
- heeft alleen een read-only scan-endpoint en voert geen commando's uit die via HTTP zijn aangeleverd;
- stuurt niets zelfstandig naar internet of Supabase;
- heeft geen API-sleutel of geheim in de frontend nodig.

Opslaan gebeurt pas na bevestiging via een ingelogde NEXORA-serveractie. De server controleert de rol, valideert de payload, gebruikt de bestaande organisatiecontext en schrijft via beperkte databasefuncties met RLS-/rolcontroles. De agent zelf kan niet zelfstandig synchroniseren als de browser/app gesloten is.

Serienummer, systeem-UUID, MAC-/IP-adressen en softwarelijst kunnen gevoelig zijn. Controleer de preview en sla deze gegevens alleen op als je toestemming hebt.

## Problemen oplossen

- **Agent niet bereikbaar:** controleer of het PowerShell-venster nog draait en of de origin exact overeenkomt met de URL in de adresbalk.
- **CORS-/originfout:** stop de agent en start opnieuw met de juiste `--origin`; gebruik geen publiek domein.
- **PowerShell-scanfout:** controleer Windows PowerShell 5.1 en CIM/WMI-beschikbaarheid. Optionele velden kunnen ontbreken; de scan toont dan waarschuwingen.
- **Hardware kan niet worden opgeslagen:** controleer de rol Beheerder/Engineer en dat de migraties zijn toegepast.
- **Agent uitgeschakeld:** een beheerder of engineer kan de agenttoegang intrekken op de hardwaredetailpagina. De ingetrokken agent-ID kan daarna niet meer synchroniseren.

## Grenzen van fase 1

Deze lokale agent werkt alleen voor een lokale NEXORA-app en vereist een handmatige start en expliciete scan. Gehoste NEXORA-installaties kunnen niet rechtstreeks de localhost-agent bereiken. Automatische planning, periodieke achtergrondscans, live online/offline-status, wijzigingsdiffs, installatie als Windows-service en Linux/macOS zijn niet opgenomen in deze fase.
