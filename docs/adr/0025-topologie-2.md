# ADR 0025: Topologie 2.0

Status: voorgesteld (2026-12-15). Migratie op de lokale ontwikkeldatabase uitgevoerd; nog niet online (zie Gevolgen).

## Context
De gebruiker vroeg om een volledige vernieuwing van `/topology`: kerncijfers met trend, een interactieve kaart met
alle soorten knooppunten en relaties, zes indelingen, weergaven per laag (netwerk, infrastructuur, applicaties,
afhankelijkheden, verkeer, problemen, cloud), twaalf grafieken, een detailpaneel, filters, een meetperiode en goede
prestaties bij grote omgevingen. Met als harde regels: geen bestaande functies of pagina's weghalen, geen
database-reset, geen verzonnen meetgegevens en nooit fictieve waarden als live tonen.

De oude pagina (Fase 5, ADR 0011) had een React Flow-kaart met zoeken, filters, groeperen, slepen, een
afhankelijkheid tekenen en een tekstoverzicht. Ze kende geen metingen, geen verkeer per verbinding, geen
contextmenu en geen weergaven. De analyse en het plan staan in `docs/audit/2026-12-15-topologie-2.md`.

## Besluit

### 1. Geen nieuwe gegevens, wel een model erboven
De kaart gebruikt alleen bronnen die al bestaan: `device_overview` (status, ADR 0017), `dependencies`,
`topology_connections`, `network_neighbours` (waargenomen via LLDP/CDP), `network_ports` (verkeer per poort),
`alerts`, `component_workloads`, `locations`, `networks`, `agent_overview` en `collectors`.
`src/lib/topology-model.ts` maakt daar knooppunten en lijnen van:

- **Soort knooppunt** (`NodeKind`): uit het componenttype; services uit workloads; agents uit agents en collectors;
  locaties afgeleid. Kubernetes, externe dienst, API-gateway en load balancer hebben geen bron. Ze staan in de
  legenda als "geen bron", zodat niemand denkt dat ze ontbreken door een fout.
- **Relatie**: netwerk, serviceafhankelijkheid, database, API, gegevensstroom, hiërarchie en cloud. Ze volgen uit het
  verbindingstype en de soort van het doel.
- **Herkomst** van elke lijn: `observed` (een collector zag de buur), `manual` (iemand legde hem vast) of `derived`
  (bijvoorbeeld een workload op zijn host). Afgeleide lijnen en knooppunten worden nooit opgeslagen.
- **Herkomst** van elk knooppunt: `measured`, `manual`, `demo` of `derived`. In de demo-omgeving is alles `demo`.
  Een meting ouder dan 15 minuten heet "Historisch", niet "Gemeten".

De status blijft die van ADR 0017. "Verstoord" in de kerncijfers betekent: online gemeten, met een open alert.
Waarschuwing en kritiek zijn badges op het knooppunt; ze worden geen eigen status.

### 2. Metingen los van de kaart: drie leesfuncties en één API-route
Migratie `20261223000000_topology_metrics.sql` voegt drie `security definer`-functies toe op `metric_samples`.
Ze werken net als `metric_series` (ADR 0010): één lidmaatschapscontrole, alleen lezen, `revoke … from public, anon`.

- `topology_metric_latest`: de laatste waarde per apparaat en meetwaarde, hoogstens 2 dagen terug.
- `topology_metric_series`: reeksen met begin en eind, gemiddelde, minimum, maximum en totaal per tijdvak. Over de
  hele organisatie of voor 1 tot 8 apparaten. Begrensd: tijdvak 1 minuut tot 1 dag, hoogstens 1000 tijdvakken,
  hoogstens 31 dagen terug, 1 tot 4 meetwaarden.
- `topology_metric_stats`: aantal, gemiddelde, minimum, maximum en P50/P90/P95/P99 (`percentile_cont`), voor de
  organisatie of per apparaat.

`GET /api/topology?soort=…` (`src/app/api/topology/route.ts`) roept die functies en een paar bestaande tabellen aan.
De soorten zijn laatste, reeks, statistiek, samenvatting, tijdlijn, beschikbaarheid en apparaat. De invoer wordt
gecontroleerd met zod (`API_QUERY`), elke tabelvraag heeft `.eq("org_id", orgId)`, en een apparaat buiten de actieve
organisatie geeft 404. Elke respons heeft `no-store`. Zo bouwt een andere periode of automatisch verversen de kaart
niet opnieuw op. De kaart zelf komt server-side uit `page.tsx`, zoals voorheen.

Metingen leven 30 dagen. Ligt de vorige periode daarbuiten (zoals bij "30 dagen"), dan is er geen vergelijking
(`previousRange` geeft `null`) in plaats van een trend over half gewiste gegevens.

PostgREST geeft hoogstens 1000 rijen per verzoek, ook bij functies, en kapt zonder foutmelding af (RISKS R3).
`page.tsx` en de API halen daarom op via `allPages` (`src/lib/paged.ts`), in blokken van 1000 met een vaste
volgorde, tot 20.000 rijen per bron op de pagina. Daarboven meldt de pagina dat er niet alles geladen is.

### 3. Werkruimte
`TopologyWorkspace.tsx` combineert de onderdelen: weergaven als tabbladen, één kerncijferstrook (geen tellerkaarten,
DESIGN §13), werkbalk, "Meer filters en periode", de kaart met een detailpaneel ernaast, legenda,
probleemtabel en het bestaande tekstoverzicht. Alle keuzes staan in de URL (`src/lib/topology-url.ts`); oude links
(`q`, `type`, `status`, `groep`, `focus`) blijven werken.

- **Indelingen** (`src/lib/topology-layout.ts`, zonder bibliotheek): eigen (opgeslagen posities), hiërarchisch,
  horizontale stroom, krachtgestuurd, cirkel, raster en geclusterd. Ze zijn zuiver en deterministisch, zodat een
  gedeelde link dezelfde kaart geeft.
- **Kaart** (`TopologyMap.tsx`, `MapParts.tsx`): eigen knooppunt- en lijntypes. De streepjes van een lijn tonen de soort
  relatie, de kleur de status, de dikte het gemeten poortverkeer, een pijl de richting en een stip aan het begin dat de
  lijn waargenomen is. Verder: een tooltip op lijnen, een contextmenu, een minikaart, volledig scherm, Passend maken
  en Indeling herstellen. Delete doet nog steeds niets.
- **Detailpaneel** (`NodePanel.tsx`): Overzicht, Prestaties, Afhankelijkheden, Alerts, Gebeurtenissen en Metadata,
  met links naar het apparaat, hardware, monitoring, geschiedenis en alerts. Verwijderen kan alleen hier, met
  bevestiging, net als voorheen.
- **Verkeer** (`TrafficView.tsx`, `Sankey.tsx`): een Sankey van het gemeten verkeer per verbinding, met een tabel
  eronder, de doorvoer over tijd en verkeer per apparaat.
- **Metingen** (`MetricsView.tsx`): CPU, geheugen, doorvoer, latentie (met percentielen), pakketverlies,
  verbindingsactiviteit, beschikbaarheid (1 uur, 24 uur, 7 dagen, 30 dagen), een warmtekaart, de verdeling van verkeer
  en een tijdlijn. Hier zijn tot drie apparaten te vergelijken. Foutpercentage en verzoeken per seconde staan er als
  "Geen databron".
- **Problemen en impact**: rood is een gemeten probleem. Oranje doorgetrokken is stroomafwaarts én zelf een probleem
  (bevestigd). Oranje gestreept is stroomafwaarts zonder eigen probleem (mogelijk). NEXORA wijst nooit een oorzaak aan.

### 4. Grote omgevingen
Het model, de filters en de indelingen worden in `useMemo` berekend, met een sleutel per invoer. Zoeken wacht
200 ms. Boven de 200 knooppunten tekent React Flow alleen wat in beeld is. Boven de 400 apparaten start de pagina
geclusterd per type, met de groepen ingeklapt; dubbelklik klapt een groep uit. Een ingeklapte groep voegt zijn lijnen
samen en draagt de slechtste status. Gemeten in de unittest: een indeling van 1000 knooppunten en 2000 lijnen
kost 5 ms (hiërarchisch) tot 73 ms (krachtgestuurd). Model, filter, inklappen en impact voor 2000 apparaten en
4500 lijnen kosten samen 83 ms.

### 5. Uiterlijk
Er is één nieuwe kleur, `--chart-3` (licht `#a2378a`, donker `#d46bbd`), alleen voor een derde apparaat bij
vergelijken. Samen met `--chart-1` en `--chart-2` is die gecontroleerd met de dataviz-validator: kleurenblindheid
en contrast slagen in beide modi. Groen viel af omdat het met de status "online" botst. De warmtekaart en de Sankey
gebruiken één tint. Alle nieuwe klassen (`topo-*`, `heat-*`, `sankey-*`) gebruiken alleen tokens. Vista krijgt eigen
regels in het Vista-blok: tabbladen zoals bij Hardware, glanzende koppen, een menu zoals in Verkenner.

## Gevolgen
- **Online**: de migratie moet vóór (of tegelijk met) de code naar het Supabase-project, met `supabase db push`.
  Anders geven de grafieken "Meetgegevens zijn nu niet beschikbaar": de API antwoordt dan 503, maar de kaart werkt.
  De gegenereerde typen (`src/lib/database.types.ts`) staan al in `main`.
- `Topology.tsx` is vervangen door kleinere bestanden. Alle functies van de oude pagina zijn er nog: filters,
  groeperen met "Indeling bewaren", slepen en opslaan, een afhankelijkheid tekenen, verwijderen met bevestiging,
  `?focus=` en het tekstoverzicht.
- **Ontbrekende bronnen** (zichtbaar gemaakt, niet nagebootst): APM en tracing (verzoeken, foutpercentage,
  responstijd per service), Kubernetes en cloud-API's, latentie per verbinding, verkeer per verbinding over tijd (de
  collector bewaart per poort alleen de laatste stand), deployments, racks en datacenters.
