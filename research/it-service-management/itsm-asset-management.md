# ITSM-, ITAM- en CMDB-platformen: productanalyse voor NEXORA (stand december 2026)

Onderzoeksdatum: 13-12-2026. Alle bronnen zijn geraadpleegd in 2026-12.

**Legenda bij claims**
- **[n]**: bron n uit §6. Die pagina heb ik zelf geopend en gelezen.
- **[Snippet]**: alleen gebaseerd op de samenvatting van een zoekmachine; de pagina zelf heb ik niet geopend of niet kunnen lezen. Niet geverifieerd, dus behandelen als aanwijzing.
- **[Hypothese]**: mijn eigen inferentie of ongeverifieerde achtergrondkennis.
- **[Niet publiek gedocumenteerd]**: niet gevonden in de publieke bronnen die ik raadpleegde.
- **⚠ datum**: informatie ouder dan ongeveer 18 maanden.

**Procesnoot.** Halverwege het onderzoek raakte het zoekbudget (WebSearch) op. Daarna heb ik alleen nog pagina's geopend waarvan de URL al bekend was. Een aantal leverancierspagina's gaf 403 of was niet machinaal leesbaar: de prijspagina van Lansweeper, de prijs- en changepagina's van Atlassian en de CMDB-pagina van Freshservice. Waar dat speelt, staat het in §7.

---

## 1. Kernsamenvatting

1. **Automatisch koppelen bij inname is marktstandaard. De verschillen zitten in hoe een tool omgaat met twijfelgevallen.**
   - Lansweeper voegt records automatisch samen bij "sufficient confidence". De regels zijn niet door de klant aan te passen en terugdraaien kan alleen via Support [1].
   - ServiceNow identificeert inkomende data met identificatieregels en ontdubbelt payloads [16]. Duplicaten die al bestaan, signaleert het via CMDB Health [18].
   - GLPI werkt met deterministische regels waarvan de eerste match wint ("first match wins") [38].
   - JSM Data Manager voegt bronnen samen op een primaire sleutel en gebruikt bronprioriteit om waarden te kiezen [25].
   - NEXORA voegt nooit automatisch samen. Dat is strenger dan de markt en wint vertrouwen. [Hypothese] Maak wel onderscheid tussen *identificatie bij inname* en *samenvoegen van bestaande records*. Identificatie bij inname mag deterministisch gebeuren op sterke sleutels: een waarneming wordt aan een bestaand record gehangen. Samenvoegen van bestaande records blijft altijd mensenwerk, en moet uitlegbaar en omkeerbaar zijn.
2. **Het grootste structurele gat is herkomst per attribuut.** Bedoeld is: bronprioriteit per veld en veroudering (staleness) per bron. ServiceNow kent data refresh rules per bron [17]. JSM laat prioriteit bepalen welke bronwaarde wint [25]. InvGate Atlas "shows the source of every value" [48]. Lansweeper toont per asset de bijdragende bronnen met tijdstempels en confidence [1].
3. **Impactanalyse loopt bij de volwassen tools via een dienstenlaag** boven de devices: CSDM [19], de impacts/depends-on-regels per klasse van iTop [53], de impact- en dependency-pijlen van GLPI [40] en de impactkaart van TOPdesk [43]. NEXORA heeft wel een topologie, maar nog geen dienstobject.
4. **Alerts naar incidents.** Freshservice groepeert alerts per resource en metric en zet ze via workflows om in incidents [34]. ServiceNow bindt alerts aan CI's op naam, FQDN, IP of MAC [21]. NEXORA heeft alerts al, maar mist correlatie en het doorzetten naar ITSM-tools.
5. **Change.** ServiceNow combineert onderhouds- en blackoutvensters met parent/child-CI's voor conflictdetectie [22][23]. De onderhoudsvensters van NEXORA vormen daarvan al de helft.
6. **Bouwen of integreren?** [Hypothese] Bouw géén volledige ITSM. Bouw een CMDB-/ITOM-kern met connectoren. Prioriteit voor TOPdesk vanwege de Nederlandse markt; daarna JSM, Freshservice, Halo en GLPI. Voeg alleen lichte "verstoring"- en "geplande wijziging"-objecten toe. Onderbouwing:
   - ITSM is verzadigd en goedkoop per agent: GLPI Cloud €19 [42], Zammad €7–25 [56], Freshservice $19–99 [32], TOPdesk £51–101 met onbeperkt aantal assets [45], Halo £66 [46].
   - Lansweeper toont aan dat een discovery- en ITAM-leverancier kan floreren als voeder van ITSM-tools [13][14]. JSM Data Manager neemt Lansweeper zelfs als bron op [25].

---

## 2. Platformanalyses

Volgorde: de platforms die voor NEXORA het meest relevant zijn staan eerst en zijn het diepst uitgewerkt.

### 2.1 Lansweeper

1. **Naam:** Lansweeper. Bestaat uit Lansweeper Platform/Sites (cloud) plus de on-premises scancomponenten "Classic" en "Discovery" [1][2].
2. **Website:** lansweeper.com; documentatie op docs.lansweeper.com [14].
3. **Categorie:**
   - Discovery, inventaris en ITAM ("technology asset intelligence").
   - Een helpdesk-agentlicentie bestaat ook ("helpdesk agent licenses do stack") [15]. De kern is geen ITSM [Hypothese].
4. **Doelgroep:** van het kleinste segment (Free tot 100 assets) tot enterprise (Enterprise vanaf 10.000 assets) [15].
5. **Belangrijkste functionaliteiten:**
   - **Scanbronnen** [1]:
     - agent en WMI (Windows);
     - SSH (macOS en Linux);
     - SNMP, OT en passive listening (Asset Radar);
     - Active Directory, SCCM en Hyper-V;
     - VMware ESXi en vCenter, Citrix;
     - Workspace ONE UEM.
   - **Reconciliation engine** vanaf versie 12.6, die automatisch samenvoegt [1].
   - **ML-normalisatie** van softwarenaam, publisher en versie [6], en van fabrikant en model voor hardware [Snippet].
   - **Lifecycle-weergaven** (End of Sale, End of Support, Milestone date) onder Risk insights, alleen in Pro en Enterprise [7].
   - **Garantie-tracking** voor Dell, Fujitsu, IBM, Lenovo, Toshiba/Dynabook en HP. Opgehaalde velden: aankoopdatum, einddatum garantie, verzenddatum, land van aankoop en gekochte garantieproducten [8].
   - **Relaties:** asset↔asset en asset↔user [10]. Ontdekte relaties zijn SNMP-relaties, switchpoort-uplinks en printserver→printer [11].
   - **Vulnerabilities** onder Risk insights [14].
   - **Asset states** met "active" als standaard en eigen states [5].
   - **Opschoonregels** per bron [4].
6. **Onderscheidende eigenschappen:**
   - **Reconciliation-tab per asset** met bijdragende bronnen, tijdstempels en confidence scores [1].
   - **IP-adres is nooit de primaire identiteit.** IP-regels staan standaard uit en worden als laatste geëvalueerd: "The IP address doesn't define a device's identity, its hardware does" [1].
   - **Correlatievelden** [1]:
     - make, model en serienummer (agent/WMI);
     - MAC (de meeste protocollen);
     - domein- en computernaam (agent/WMI).
   - **Custom fields blijven** bij een samengevoegd asset. Een vervangen device met een nieuw MAC- of serienummer wordt een nieuw asset [1].
   - **Unieke sleutel in Classic** [3]:
     - Windows: NetBIOS-domein of -werkgroep plus computernaam. Rename-detectie voorkomt dat een hernoeming een nieuw asset oplevert.
     - Overige devices: MAC → IP ("<IP>\1") → device-ID/UUID → willekeurige string.
     - Risico: devices die een MAC delen "may be merged into a single asset".
   - **Uplink-detectie:** een switchpoort met meer dan 4 verbonden devices geldt als uplink (standaarddrempel) [11].
7. **Technische architectuur:**
   - Hybride opzet: een cloudplatform plus on-premises installaties (Classic scanservers en Discovery) [1][2].
   - De reconciliation correleert assets van Classic en Discovery binnen dezelfde site (pagina bijgewerkt 2026-12-04) [2].
   - Het aantal installaties is per plan begrensd: 1, 3 of meer dan 3 [15].
8. **API en integraties:**
   - GraphQL API en Universal Webhook Connector [14].
   - Connectoren voor ServiceNow, JSM (inclusief Assets) en Freshservice [14], en voor HaloITSM [13].
   - Playbooks voor Intune, Jamf en Defender [14].
   - API en webhooks zijn in Starter en Pro alleen "proof-of-concept"; volledig pas in Enterprise [15].
   - Webhooks bevatten de genormaliseerde data nog niet [6].
9. **Dashboard en UX:**
   - Modules Assets, Software, Risk insights (Hardware lifecycle, OS lifecycle), Reports en Discovery [7][6].
   - De assetpagina heeft de views Reconciliation en Lifecycle [1][7].
   - Diagrammen met relaties. Ontdekte relaties zijn niet te bewerken; handmatig toevoegen kan via "Add new relation" [11].
10. **Automatisering:**
    - Flow Builder en Trigger Workflows [8][14].
    - Workflowlimieten per plan: Starter 3 opgeslagen / 1 actief, Pro 5/3, Enterprise onbeperkt [15].
    - Opschoontaken draaien bij het starten van de service en daarna elke 24 uur [4].
11. **AI-functionaliteiten:**
    - Lens Chat: open beta, betaalde plannen, alleen lezen [12].
    - MCP-server: GA, alleen lezen, OAuth. Assistants zien alleen wat het account mag zien [12].
    - Er is een pagina "Govern your AI tools" [14].
    - ML-normalisatie [6].
12. **Licentie:** commercieel, closed source.
13. **Prijsmodel (gezien 2026-12):**
    - Indeling per asset-band, jaarlijks gefactureerd [15]:
      - Free: tot 100 assets;
      - Starter: 2.000 assets (vast);
      - Pro: 2.000–9.000 assets in banden van 1.000;
      - Enterprise: vanaf 10.000 assets.
    - Telregels: monitors, VM's, OT en cloud-workloads tellen mee. Vanaf 5-11-2026 telt élke monitor mee [15].
    - Bron [15] is een concurrent (InvGate); de officiële pagina gaf 403.
    - Bedragen zijn tegenstrijdig: Starter/Pro $239/$439, $299/$528 of €270/€474 per maand [Snippet].
14. **Sterke punten:**
    - Breedste set discoverybronnen.
    - Conservatieve reconciliation met zichtbare herkomst.
    - Groot integratie-ecosysteem.
15. **Beperkingen:**
    - Klanten kunnen de reconciliation-regels niet beheren.
    - Terugdraaien alleen via Support.
    - Foute samenvoegingen zijn mogelijk, bijvoorbeeld bij VM's met een gedeeld MAC-adres of hergebruikte IP's [1].
    - Garantie-tracking vereist een Classic-scanserver [8].
    - De normalisatiedocumentatie is gemarkeerd als "update" [6].
    - Klachten over prijsstijgingen zijn alleen bekend via een vendor-roundup [Snippet].
16. **Interessant voor NEXORA:**
    - Een reconciliation-tab met bron, tijdstip en confidence.
    - De regel "IP is nooit identiteit".
    - Een uplink-drempel voor LLDP/CDP-loze poorten.
    - Relatietypes met een "reverse name" [10].
    - Opschoonregels per bron [4].
    - De set garantievelden [8].
    - De MCP-server als patroon voor read-only AI-toegang [12].
17. **Bronnen:** [1]–[15].

### 2.2 GLPI

1. **Naam:** GLPI (Teclib').
2. **Website:** glpi-project.org; help.glpi-project.org.
3. **Categorie:** open-source ITSM, ITAM en CMDB.
4. **Doelgroep:** organisaties van elke omvang, met multi-entity-ondersteuning [Hypothese].
5. **Belangrijkste functionaliteiten:**
   - Native inventaris, geïntroduceerd in 10.0 [Snippet].
   - **Regel-engines in vaste volgorde** [38]:
     1. Transform item types;
     2. Entity assignment;
     3. Location rules (subnet, IP, naam);
     4. Equipment import & link rules;
     5. Dictionaries.
   - **Impactanalyse** [39][40].
   - **Nieuw in GLPI 11** (30-9-2025): native custom assets, geïntegreerde formulieren, nieuw self-service portal, 2FA en webhooks [41].
   - Ticketing, problem en change [Hypothese, algemeen bekend].
6. **Onderscheidende eigenschappen:**
   - **Matchcriteria voor koppelen** [38]:
     - serienummer, UUID, agent device ID, inventory tag, OS-serienummer;
     - MAC, IP, poortbeschrijving en poortnummer;
     - naam, model, fabrikant, domein.
   - **Modifiers:** "restrict to a defined entity", "restrict criteria to the same network port" en "only these criteria in data" [38].
   - **Acties:**
     - "Link if possible": bijwerken als er een match is, anders aanmaken.
     - Weigeren, met of zonder registratie in de refused-equipment-historie [38].
   - **Evaluatie:** engines stoppen bij de eerste regel die matcht [38].
   - **Resetknop** herstelt de native regels en overschrijft daarbij ook eigen regels [38].
   - **Dictionaries** normaliseren software, fabrikanten, modellen en typen. De OS-regels staan standaard uit [38].
   - **Impactanalyse:**
     - Aparte pijlen voor impact (rood), dependency (blauw) en wederzijds (paars): "It does not mean that if one fails, the other will fail too" [40] (⚠ maart 2024).
     - Per itemtype in te schakelen: appliances, clusters, computers, datacenters, serverruimtes, domeinen, enclosures, monitors, netwerkapparaten, PDU's, randapparatuur, telefoons, printers, racks, software, database-instances en custom assets [39].
7. **Technische architectuur:**
   - PHP-webapplicatie met MySQL/MariaDB [Hypothese].
   - Self-hosted of GLPI Network Cloud: Public met 97% beschikbaarheid, Private met 99% [42].
8. **API en integraties:**
   - Webhooks [41].
   - SSO (OAuth2/CAS/SCIM) in de cloud [42].
   - REST API en GLPI Agent [Hypothese].
   - OAuth-client voor de Android-inventarisagent (GLPI 12 RC) [Snippet].
9. **Dashboard en UX:**
   - Assets staan in het eerste menu (custom assets) en er is een self-service portal [41].
   - Impactgrafiek per asset, met PNG-export en maximale diepte [Snippet].
10. **Automatisering:** regel-engines [38]; automatische acties elke 5 minuten (public cloud) of elke minuut (private cloud) [42].
11. **AI-functionaliteiten:** niet genoemd in de GLPI 11-aankondiging [41] [Niet publiek gedocumenteerd].
12. **Licentie:**
    - Volgens de GitHub-metadata gpl-3.0; andere bronnen noemen GPL-2.0-or-later [Snippet; tegenstrijdig].
    - De prijspagina spreekt van "free software package that also belongs to you" [42].
13. **Prijsmodel (gezien 2026-12, excl. btw):**
    - Cloud Public: €19 per agent per maand, minimaal 1 agent, onbeperkt aantal assets [42].
    - Cloud Private: €21 per agent per maand, minimaal 25 agents [42].
    - Self-hosted abonnementen [42]:
      - Basic €100 per maand (≤10 agents, 500 assets);
      - Standard €300 (≤50 agents, 5.000 assets);
      - Advanced €1.000;
      - Enterprise €4.500 (onbeperkt aantal assets).
14. **Sterke punten:**
    - Volledig open.
    - Fijnmazige importregels.
    - Impactanalyse ingebouwd.
    - Lage prijs.
15. **Beperkingen:**
    - Regelvolgorde is foutgevoelig. De FusionInventory-documentatie waarschuwt dat misconfiguratie "can seriously hurt your GLPI" [Snippet].
    - Entity-regels gelden alleen bij de eerste import [Snippet].
    - Geen bronprioriteit per attribuut gevonden [Niet publiek gedocumenteerd].
16. **Interessant voor NEXORA:**
    - Regels met testmodus en exporteerbaarheid.
    - De beperking "same network port".
    - Een log van geweigerde apparatuur, vergelijkbaar met afgewezen kandidaten in NEXORA.
    - Dictionaries.
    - Een expliciet onderscheid tussen impact en dependency.
17. **Bronnen:** [38]–[42].

### 2.3 TOPdesk (Nederlandse leverancier)

1. **Naam:** TOPdesk.
2. **Website:** topdesk.com; developers.topdesk.com [Snippet].
3. **Categorie:** ITSM en ESM (IT, facilitair, HR), met asset management.
4. **Doelgroep:**
   - Mid-market en publieke sector (onderwijs, overheid, zorg) in de Benelux, het VK en Duitsland [Hypothese].
   - TOPdesk zegt "local support by real people" te bieden [Snippet].
5. **Belangrijkste functionaliteiten:**
   - **Modules per plan** [45]:
     - Essential: Incident, Asset Management, SSP, Knowledge Base, Dashboards.
     - Engaged: daarnaast Change, Contract & SLA, Operations Management en Problem.
     - Excellent: daarnaast Projects en Webshop.
     - Reserveringen zijn een add-on.
   - **ITAM** [43]:
     - Een template per assettype; elk object is te registreren ("fire trucks or software licences").
     - Sync met Intune, discovery via Lansweeper, koppelingen met DocuSign en TrakaWEB.
     - Offboarding-check op uitgegeven items.
     - Waarschuwingen vóór het verlopen van garanties.
     - Signalering van ongebruikte licenties.
     - Reserveren van gedeelde assets.
     - Een visuele impactkaart, bijvoorbeeld "server → print queue/email/file sharing".
     - Groepsgebaseerde weergaven.
   - **Change** [44]:
     - Eenvoudige en uitgebreide changes.
     - Templates voor standaardchanges ("in seconds").
     - Activiteiten met afhankelijkheden en autorisatiepunten.
     - Change Planner en Change Explorer.
     - De Form Designer maakt vanuit het SSP direct een change aan.
6. **Onderscheidende eigenschappen:**
   - Assets bepalen de prijs niet: "Track 50 assets or 50,000 — same price" [43]. Onbeperkt aantal assets in alle plannen [45].
   - Brede inzet buiten IT, op facilitaire objecten [43].
   - Volgens een klantquote maakt een statuswijziging een ticket aan als een asset niet is ingeleverd [43].
7. **Technische architectuur:**
   - SaaS [Hypothese].
   - 100 GB opslag en uploads tot 2 GB per bestand [45].
8. **API en integraties:**
   - Open API in alle plannen; marketplace met "90+" of "100+" integraties (beide genoemd) [45].
   - REST-authenticatie met application passwords per operator [Snippet].
   - API-endpoints voor assetrelaties niet gevonden [Snippet].
9. **Dashboard en UX:**
   - Change Planner en Change Explorer met persoonlijke takenlijsten [44].
   - "Change Calendar" komt alleen voor in featurelijsten van derden en in universitaire handleidingen [Snippet].
10. **Automatisering:** templates, autorisatiepunten en Form Designer [44]; Operations Management [45].
11. **AI-functionaliteiten:**
    - Engaged: AI Incident Categorization, AI Knowledge Item Generation en AI Search [45].
    - Excellent: AI Triage, samenvatting, schrijf-, antwoord- en vertaalassistenten, en TOPdesk Robin [45].
    - Ebbot virtual agent als add-on [45].
12. **Licentie:** commercieel.
13. **Prijsmodel (gezien 2026-12, GBP excl. btw):**
    - Essential £51, Engaged £72, Excellent £101 per agent per maand. Boven 50 agents op offerte [45].
    - Gebruikers die alleen dashboards bekijken zijn gratis [45].
14. **Sterke punten:**
    - Nederlandse leverancier.
    - Brede ESM.
    - Geen kosten per asset.
    - Integraties met Lansweeper en Intune.
15. **Beperkingen:**
    - Op de ITAM-pagina wordt het CI- en relatiemodel niet beschreven [43].
    - De changepagina noemt geen CAB, geen risicobeoordeling en geen kalender [44].
    - Change zit pas in Engaged [45].
16. **Interessant voor NEXORA:** [Hypothese] waarschijnlijk het belangrijkste integratiedoel in Nederland. NEXORA kan devices, relaties en verstoringen doorzetten naar TOPdesk-assets en -incidents. De topologie van NEXORA kan de impactkaart van TOPdesk voeden.
17. **Bronnen:** [43]–[45].

### 2.4 Jira Service Management (inclusief Assets)

1. **Naam:** Jira Service Management, met Assets en Data Manager (Atlassian Service Collection).
2. **Website:** atlassian.com/software/jira/service-management; support.atlassian.com.
3. **Categorie:** ITSM, CMDB (Assets) en alerting/on-call (voorheen Opsgenie).
4. **Doelgroep:** IT- en devteams in het Atlassian-ecosysteem, van klein tot enterprise [Hypothese].
5. **Belangrijkste functionaliteiten:**
   - **Assets** [27]:
     - object schemas → object types → attributes → objects;
     - referenties (outbound, plus automatisch inbound), zichtbaar in een grafische viewer;
     - AQL;
     - Assets custom fields op issues, bijvoorbeeld "affected business service";
     - workflowcondities, validators en post functions, bijvoorbeeld bij het uit gebruik nemen van een object.
   - **Data Manager** [24][25][26]:
     - bronnen via CSV, database en API;
     - cleansen, reconciliëren en automatisch inplannen;
     - een merge over alle bronnen van een object class, alleen als alle bronnen "Mapped and Cleansed" zijn;
     - de Cleanse & Import-client (`--run "full"`).
   - **Change** [28]:
     - typen Emergency, Standard en Normal;
     - goedkeurders: change managers, CAB en eigenaren van getroffen assets (dynamisch via een Assets-veld);
     - wijzigingskalender met freeze- en onderhoudsvensters;
     - automatisering die het changerisico bepaalt op basis van het belang van de getroffen assets;
     - velden voor implementatie-, test- en backoutplan.
   - **AI Risk Assessment** is GA [29]. Gebruikte signalen: eerdere changes, incidents en deployments [Snippet].
   - **Deployment gating** voor Jenkins, GitLab en GitHub. Een change kan worden tegengehouden bij een actief incident op de getroffen dienst [Snippet].
   - **Opsgenie-functies** in JSM: alerting en on-call, plus AI-alertgroepering, automatische alertresolutie en automatische PIR's [30].
6. **Onderscheidende eigenschappen:**
   - Data Manager als reconciliatielaag boven andere tools. Atlassians eigen voorbeeld: ServiceNow, Lansweeper en Flexera samenvoegen op Serial Number, na de regel "Eliminate duplicate or NULL primary keys". Priority "establish[es] from which data source and attribute the final values are derived" [25].
   - Dynamische goedkeurders op basis van asseteigenaarschap [28].
7. **Technische architectuur:**
   - Cloud (SaaS) en Data Center [27][28].
   - Data Manager is niet beschikbaar op Data Center [Snippet].
   - Opsgenie-migratie kan alleen naar Cloud [Snippet].
8. **API en integraties:**
   - Data Manager-adapters [24].
   - Lansweeper-connectoren voor JSM en voor JSM Assets [14].
   - REST API's [Hypothese].
9. **Dashboard en UX:** Assets-schemaboom met objectviews en grafische viewer [27]; wijzigingskalender [28].
10. **Automatisering:** Jira-automatisering en workflow post functions die objecten bijwerken [27][28].
11. **AI-functionaliteiten:** AI Risk Assessment [29]; AI-alertgroepering en automatische PIR [30]; Rovo-agents in Premium [Snippet].
12. **Licentie:** commercieel.
13. **Prijsmodel:**
    - Volgens een concurrent (InvGate), vastgelegd op 6-11-2026 [31]:
      - Free: tot 3 agents;
      - Standard: $21,50 per agent per maand bij 75 agents;
      - Premium: $55,28;
      - Enterprise: op offerte.
    - Inbegrepen Assets-objecten: 5k (Standard), 50k (Premium), 500k (Enterprise). Daarboven vanaf $0,02 per object per maand [31].
    - Een snippet van Atlassian toont $17,65/$44,27 zonder vermelde termijn [Snippet; tegenstrijdig].
    - Usage-based billing vanaf 3-12-2026 [Snippet].
    - Change management valt sinds 16-10-2024 onder Premium en hoger [Snippet] (⚠ 2024).
    - Data Manager zit in Premium en Enterprise [24].
14. **Sterke punten:**
    - Flexibel objectmodel.
    - Reconciliatie over meerdere tools.
    - Change gekoppeld aan DevOps.
15. **Beperkingen:**
    - Change en Data Manager vereisen Premium.
    - De merge stopt als een primaire sleutel niet te bepalen is [25].
    - Opsgenie stopt per 5-4-2027 en ongemigreerde data wordt dan verwijderd [30] (⚠ aankondiging maart 2025).
16. **Interessant voor NEXORA:**
    - NEXORA kan als bron voor Assets of Data Manager dienen.
    - Dynamische goedkeurders.
    - Freeze-vensters naast onderhoudsvensters.
    - Risico afleiden uit het belang van getroffen CI's.
17. **Bronnen:** [24]–[31].

### 2.5 ServiceNow (ITSM, ITOM, CMDB/CSDM, Service Graph Connectors)

1. **Naam:** ServiceNow Now Platform, met ITSM, ITOM (Discovery en Event Management), CMDB en CSDM.
2. **Website:** servicenow.com; servicenow.com/docs.
3. **Categorie:** enterprise-platform voor ITSM, ITOM en CMDB.
4. **Doelgroep:** grote organisaties [Hypothese].
5. **Belangrijkste functionaliteiten:**
   - **IRE (Identification and Reconciliation Engine)** [16]:
     - identificatieregels voor onafhankelijke en afhankelijke CI's; een Tomcat-applicatie wordt bijvoorbeeld pas geïdentificeerd nadat de Windows-host is geïdentificeerd;
     - **data source rules** die een bron kunnen verbieden CI's van een klasse aan te maken;
     - `last_discovered` wordt alleen bijgewerkt als de payload nieuwer is;
     - payload-ontdubbeling (`deduplicate_payloads`, standaard aan);
     - **partial payloads**: niet-identificeerbare items worden in `cmdb_ire_partial_payloads` bewaard en later samengevoegd. Bij conflicten wint `source_recency_timestamp` of een statische regel. Ze worden na 90 dagen verwijderd; maximaal 1.000 items.
   - **Data refresh rules** [17]:
     - een CI wordt per bron als verouderd (stale) gemarkeerd, waarna "a lower-priority authorized source" mag bijwerken;
     - Effective Duration staat standaard op 0;
     - geen effect zodra dynamische reconciliatieregels actief zijn.
   - **CMDB Health** [18]:
     - Correctness: orphan, staleness en duplicate;
     - Completeness: verplichte en aanbevolen velden;
     - Compliance: audits;
     - relatiegezondheid.
     - Standaard staleness voor `cmdb_ci`: 60 dagen.
   - **CSDM v5** (release Zurich) [19]. De servicetypes staan in §4.2.
   - **Service Graph Connectors** voor o.a. Intune, SCCM, Jamf, Tanium, AWS, Azure en Qualys [20].
   - **Event Management: binden van alerts aan CI's** [21]:
     - implicit node binding op naam, FQDN, IP of MAC;
     - CI field matching via JSON;
     - CI identification;
     - process-level en device-level binding.
   - **Alert management rules** openen een incident of starten remediatie, met standaard 5 seconden vertraging [Snippet].
   - **Change** [22][23]:
     - conflictdetectie: zelfde CI, parent/child-CI, buiten onderhoudsvenster, in blackout, of assignee al ingepland;
     - een conflict calendar en een Scheduling Assistant.
   - **Risico:** risk conditions, een risk assessment-enquête en ML-voorspelling [Snippet].
6. **Onderscheidende eigenschappen:**
   - Het meest complete reconciliatieraamwerk: precedence plus staleness per bron, partial payloads en afhankelijke identificatie [16][17].
   - Conflictdetectie die de CMDB-hiërarchie doorloopt: "evaluates both the parent and child configuration items" [23].
7. **Technische architectuur:**
   - IRE is de centrale schrijfroute, inclusief de API `CreateOrUpdateCIEnhanced()` [16].
   - Service Graph Connectors laden data via RTE en IRE [Snippet].
   - Een aparte instance per klant [Hypothese].
8. **API en integraties:**
   - IRE-API [16] en Service Graph Connectors [20].
   - Schrijvers die IRE omzeilen, omzeilen ook de precedence-regels [Snippet].
9. **Dashboard en UX:** CMDB Health Dashboard [18]; CI Class Manager voor reconciliatie [17]; conflict calendar [22].
10. **Automatisering:**
    - Remediatieregels voor CMDB Health [Snippet].
    - De-duplication tasks na het correctness-job [Snippet; communitybron].
    - Flow-subflows van alert naar incident [Snippet].
11. **AI-functionaliteiten:** Now Assist niet onderzocht in deze sessie; ML-risicovoorspelling voor changes [Snippet].
12. **Licentie:** commercieel.
13. **Prijsmodel:** [Niet publiek gedocumenteerd].
14. **Sterke punten:**
    - Diepgang.
    - Een voorschrijvend datamodel (CSDM).
    - Een groot connector-ecosysteem.
15. **Beperkingen:**
    - Complexiteit.
    - Binding-regels kunnen uitgroeien tot "hundreds of rules" [Snippet].
    - Conflicten passen het risico standaard niet aan [Snippet].
    - De blackout-check vereist een ingevuld CI-veld [Snippet].
16. **Interessant voor NEXORA:** lichte varianten van:
    - afhankelijke identificatie (software of workload binnen een host);
    - partial payloads, toepasbaar op collector-kandidaten;
    - data refresh rules;
    - Health-KPI's;
    - conflictdetectie over parent/child-relaties.
17. **Bronnen:** [16]–[23].

### 2.6 Freshservice (Freshworks, inclusief Device42)

1. **Naam:** Freshservice.
2. **Website:** freshworks.com/freshservice.
3. **Categorie:** ITSM, ITAM/CMDB en lichte ITOM (alert management).
4. **Doelgroep:** van mkb tot enterprise [Hypothese].
5. **Belangrijkste functionaliteiten:**
   - **Plannen** [32]:
     - Starter: incident, knowledge, taken, portal;
     - Growth: daarnaast service catalog, SLA, on-call en cloudbeheer;
     - Pro: daarnaast problem, change, major incident, workload, release en employee journeys;
     - Enterprise: daarnaast sandbox, audit logs, Freddy AI Agent en Insights.
   - **Device42-discovery en dependency mapping** zijn native in Freshservice (aangekondigd 31-3-2026) [33]:
     - incidents en changes "automatically include business services and infrastructure relationships";
     - bestaande klanten gaan "throughout 2026 and early 2027" over.
   - **Alert Management** [34] (pagina gewijzigd op 9-12-2025):
     - notificaties worden gegroepeerd tot alerts op resource name, metric name, message en node; standaard op resource en metric;
     - Freddy hangt alerts aan open incidents op basis van historische patronen;
     - Alert Workflows met geneste if-then-else-regels op create, update, severity of status maken incidents aan en lossen ze op;
     - elke tool met webhooks kan aansluiten.
   - Ingebouwde Nagios XI-integratie; Datadog via webhooks [Snippet].
6. **Onderscheidende eigenschappen:**
   - Strikte scheiding tussen alert en incident: "only when they are required to be actioned upon" [Snippet].
   - ML-groepering die leert van handmatige koppelingen [34].
7. **Technische architectuur:** multi-tenant SaaS [Hypothese]; betaling in USD, EUR of GBP [32].
8. **API en integraties:** Lansweeper-connector [14]; webhooks voor alerts [34].
9. **Dashboard en UX:** alerts op één scherm ("single pane") [34].
10. **Automatisering:** Workflow Automator en Alert Workflows [34].
11. **AI-functionaliteiten:**
    - Freddy AI Copilot: add-on van $29 per agent per maand (Pro en Enterprise) [32].
    - Freddy AI Agent (Classic): 1.200 sessies per licentie per jaar in Enterprise [32].
    - Freddy-alertgroepering [34].
12. **Licentie:** commercieel.
13. **Prijsmodel (gezien 2026-12, USD, jaarlijks):**
    - $19/$49/$99 per agent per maand voor Starter/Growth/Pro; Enterprise op maat [32].
    - Asset Units in pakketten van 500, zonder vermelde eenheidsprijs [32].
14. **Sterke punten:**
    - Goed uitgewerkte alert→incident-keten.
    - Ingebouwde dependency mapping.
15. **Beperkingen:**
    - Change vanaf Pro [32].
    - Geavanceerde ruisreductie pas bij "sufficient number of resources and alerts" [34].
    - Het plan voor Device42-functies is onduidelijk; een derde partij noemt Enterprise [Snippet].
    - De CMDB-pagina gaf 403.
16. **Interessant voor NEXORA:**
    - Groeperingssleutels voor alerts.
    - Een workflow van alert naar incident.
    - Koppelvoorstellen op basis van ML als voorstel, niet als automatische actie.
17. **Bronnen:** [32]–[34].

### 2.7 ManageEngine (ServiceDesk Plus, AssetExplorer, Endpoint Central)

1. **Naam:** ManageEngine ServiceDesk Plus (SDP), AssetExplorer (AE) en Endpoint Central (EC).
2. **Website:** manageengine.com.
3. **Categorie:** ITSM (SDP), ITAM (AE) en UEM (EC).
4. **Doelgroep:** van mkb tot enterprise, kostenbewust, met on-premises behoefte [Hypothese].
5. **Belangrijkste functionaliteiten:**
   - **SDP-edities** [35]:
     - Standard: service desk;
     - Professional: daarnaast asset management;
     - Enterprise: daarnaast change, release, projects en CMDB.
   - **AE-licentiebeheer** [36]:
     - licentietypen: OEM, concurrent, enterprise, free, named user, node-locked, trial, CAL, volume en individual;
     - aangekocht tegenover geïnstalleerd;
     - status under-licensed, over-licensed of compliant;
     - waarschuwing bij ongeautoriseerde installaties, met bulkmail vóór verwijdering;
     - expiry-meldingen.
   - **Softwarecategorieën:** managed, excluded, prohibited, unidentified [Snippet].
   - **EC-edities** [37]:
     - Professional: patching, softwaredistributie, discovery en inventaris, remote troubleshooting;
     - Enterprise: daarnaast self-service, USB-beheer, softwareblokkering, remote control en driver-/BIOS-patching;
     - UEM: daarnaast wipe, imaging en FileVault;
     - Security: daarnaast vulnerabilities, DLP en allowlisting.
   - "Hardware Warranty Management" staat in de featuretabel van EC [Snippet]. Bij welke editie het hoort, bevestigt [37] niet.
6. **Onderscheidende eigenschappen:**
   - Een suite van endpoint-agent plus ITSM.
   - Zia AI in alle SDP-edities zonder meerprijs; Zia Agents alleen in Enterprise [35].
7. **Technische architectuur:** cloud en on-premises [35][37].
8. **API en integraties:** REST en koppelingen tussen de eigen producten [Hypothese].
9. **Dashboard en UX:** compliance-dashboard [Snippet]; verder [Niet publiek gedocumenteerd].
10. **Automatisering:** notificatieregels [Snippet]; patch-automatisering [37].
11. **AI-functionaliteiten:** Zia [35].
12. **Licentie:** commercieel. Gratis edities: SDP Standard tot 5 technici, EC tot 25 endpoints [35][37].
13. **Prijsmodel (gezien 2026-12):**
    - **SDP** [35]:
      - $13/$27/$67 per technicus per maand bij maandfacturering;
      - Professional en Enterprise per technicus plus IT-assets (vanaf 250);
      - add-ons voor Professional: CMDB $1.195 per jaar, change $2.395 per jaar.
    - **EC** [37]:
      - $1,32/$1,57/$1,82/$2,82 per endpoint per maand;
      - minimaal 50 endpoints;
      - boven 10.000 op offerte.
14. **Sterke punten:**
    - Breedte.
    - Volwassen licentiecompliance.
    - On-premises mogelijk.
15. **Beperkingen:**
    - Geen normalisatie of software-dictionary beschreven [36].
    - Veel functies via add-ons [35].
16. **Interessant voor NEXORA:**
    - Compliance-statussen voor licenties.
    - Verboden software als bevinding in het risicoregister van NEXORA.
17. **Bronnen:** [35]–[37].

### 2.8 HaloITSM

1. **Naam:** HaloITSM.
2. **Website:** usehalo.com (haloitsm.com stuurt daarheen door) [46].
3. **Categorie:** ITSM inclusief CMDB.
4. **Doelgroep:** mid-market en enterprise [Hypothese].
5. **Belangrijkste functionaliteiten:**
   - Incidents, requests, change, problem, major incidents, KB, CMDB, automatisering, AI, projects en reporting, "in one price" [46].
   - **Lansweeper-integratie** [13]:
     - twee varianten: cloud (Halo Asset Discovery for Lansweeper Sites) en on-premises (Integrator met read-only DB-toegang en dagelijkse sync);
     - veldmapping en filters, met een keuze tussen aanmaken, bijwerken of beide;
     - incidents, problems en changes worden aan CI's gekoppeld;
     - workflows starten bij assetwijzigingen.
   - Integraties met Datto RMM (assets), Intune en Ninja RMM (assets en alerts) [Snippet].
6. **Onderscheidende eigenschappen:**
   - "No tiers, no bolt-ons".
   - Named en concurrent licenties tegen dezelfde prijs.
   - Enterprise-pakket met onbeperkte licenties voor $1M per jaar [46].
7. **Technische architectuur:** SaaS met een on-premises Integrator voor lokale bronnen [13].
8. **API en integraties:** Lansweeper [13]; REST [Hypothese].
9. **Dashboard en UX:** [Niet publiek gedocumenteerd].
10. **Automatisering:** workflows op assetwijzigingen [13].
11. **AI-functionaliteiten:** AI-agents, voorgestelde antwoorden en AI-triage [46].
12. **Licentie:** commercieel.
13. **Prijsmodel (gezien 2026-12):**
    - £66 per agent per maand, jaarlijks (VK); andere regio's op offerte [46].
    - 15% korting voor goede doelen [46].
    - De pagina is inconsistent over asset management als optie [46].
14. **Sterke punten:**
    - Eén prijs voor alles.
    - Bewezen model voor CMDB-voeding via Lansweeper.
15. **Beperkingen:**
    - Discovery via partners [13].
    - Inconsistente prijspagina [46].
16. **Interessant voor NEXORA:** [Hypothese] NEXORA kan dezelfde rol spelen als Lansweeper: een CMDB-voeder voor Halo.
17. **Bronnen:** [13], [46].

### 2.9 InvGate (Service Management en Asset Management)

1. **Naam:** InvGate Service Management en InvGate Asset Management.
2. **Website:** invgate.com.
3. **Categorie:** ITSM en ITAM/CMDB.
4. **Doelgroep:** van mkb tot enterprise [Hypothese].
5. **Belangrijkste functionaliteiten:**
   - **Asset Management** [48]:
     - de agent verzamelt dagelijks;
     - agentless via de InvGate Proxy (SNMP, WMI, SSH);
     - cloud: AWS, Azure, GCP en vCenter;
     - AI-ondersteunde CMDB-mapping;
     - softwarenormalisatie en -metering, licentie- en contractbeheer;
     - Health Rules;
     - garantie, onderhoudsmeldingen, verlengingen en afvoer.
   - **Service Management:** workflow builder, Virtual Service Agent, Teams en WhatsApp, change (vanaf Pro) [47].
6. **Onderscheidende eigenschappen:**
   - "Software is linked to devices automatically, and infrastructure relationships are suggested for you to approve" [48].
   - **Atlas** vult EOL- en EOS-datums en "shows the source of every value". Het stelt ook eigenaar, locatie en financiële data voor [48].
7. **Technische architectuur:** SaaS; on-premises en data residency in Enterprise [47].
8. **API en integraties:** Analytics API in Enterprise [47].
9. **Dashboard en UX:** Smart Search in natuurlijke taal [48].
10. **Automatisering:** workflow builder [47]; Health Rules [48].
11. **AI-functionaliteiten:**
    - Service Management: "20+ AI capabilities" [47].
    - Asset Management: Atlas, Smart Recommendations, Smart Search en Smart Tags [48].
12. **Licentie:** commercieel.
13. **Prijsmodel (gezien 2026-12, "$"):**
    - **Service Management** [47]:
      - Starter: $1.499 per jaar voor 5 agents;
      - Pro: $500 per agent per jaar (vanaf $2.500);
      - Enterprise: vanaf $12.000 per jaar.
    - **Asset Management** [47]:
      - Starter: $1.499 per jaar voor tot 500 IP-devices, zónder CMDB en licentiebeheer;
      - Pro: $5 per IP-device per jaar (500–5.000);
      - Enterprise: vanaf $12.000.
    - Per IP-device zijn 2 niet-IP-devices gratis inbegrepen [47].
14. **Sterke punten:**
    - AI-verrijking met herkomst.
    - Mens-in-de-lus bij relaties.
    - Transparante prijzen.
15. **Beperkingen:**
    - CMDB pas vanaf Pro [47].
    - Hoe assets aan tickets worden gekoppeld, staat niet op de pagina [48].
    - InvGate publiceert vergelijkingsblogs over concurrenten. Die zijn gebruikt als bron [15][31], dus let op bias.
16. **Interessant voor NEXORA:**
    - Relatievoorstellen met goedkeuring sluiten één-op-één aan bij de filosofie van NEXORA.
    - EOL met bronvermelding.
    - Het prijsconcept "niet-IP-devices inbegrepen".
17. **Bronnen:** [47], [48].

### 2.10 Snipe-IT

1. **Naam:** Snipe-IT (Grokability).
2. **Website:** snipeitapp.com; github.com/grokability/snipe-it.
3. **Categorie:** open-source ITAM, zonder discovery en zonder ITSM.
4. **Doelgroep:** mkb, onderwijs en IT-afdelingen met een uitgifteproces [Hypothese].
5. **Belangrijkste functionaliteiten:**
   - **Uit de documentatie** [50]:
     - een unieke asset tag (auto-increment mogelijk);
     - uitgifte (checkout) aan personen, locaties of andere assets;
     - inname met een conditiestatus;
     - statuslabels Undeployable, Deployable, Pending en Archived, met de meta-status "Deployed";
     - bulk-audit via scannen;
     - accessories, components, consumables en licenses (seats aan users of assets, auto-assign);
     - hiërarchische locaties en onderhoudstypen.
   - **Uit de GitHub-pagina** [51]:
     - afschrijving op basis van aankoopdatum;
     - Slack- en Teams-meldingen bij in- en uitgifte;
     - "kits";
     - digitale handtekening bij acceptatie;
     - SAML-SSO en LDAP/AD-sync;
     - een JSON REST API;
     - 26 sync-adapters, waaronder Intune en Jamf Pro.
   - Garantiesync alleen via een externe tool [51].
6. **Onderscheidende eigenschappen:** een sluitende bewaarketen (custody) met acceptatiehandtekening en kits [51].
7. **Technische architectuur:** PHP met Laravel-tooling (artisan, composer) [51].
8. **API en integraties:** REST. Hosted API-limieten: 120 (Basic), 240 (Small Business) of onbeperkt (Dedicated) calls per minuut [49].
9. **Dashboard en UX:** geavanceerd zoeken, opgeslagen zoekopdrachten, kolomkeuze en kleurtags [50].
10. **Automatisering:** meldingen en LDAP-sync [51].
11. **AI-functionaliteiten:** [Niet publiek gedocumenteerd].
12. **Licentie:** AGPL-3.0 [51]. Self-hosted is gratis [49].
13. **Prijsmodel (gezien 2026-12, USD):**
    - Hosted Basic $39,99 per maand of $399,99 per jaar.
    - Small Business $99,99 / $999,99.
    - Dedicated $249,99 / $2.499,99.
    - Onbeperkt aantal users en assets [49].
14. **Sterke punten:** eenvoudig, goedkoop, sterk in uitgifte.
15. **Beperkingen:** geen discovery, geen relaties, geen ingebouwde garantie-lookup [51].
16. **Interessant voor NEXORA:**
    - Statuslabels, in- en uitgifte, acceptatie en audit-scan.
    - [Hypothese] Neem geen AGPL-code over in NEXORA.
17. **Bronnen:** [49]–[51].

---

## 3. Ontdekte, minder bekende of opkomende tools

### 3.1 iTop (Combodo): open-source CMDB/ITSM

- **Website:** combodo.com; itophub.io.
- **Categorie:** CMDB-gedreven ITSM.
- **Modules** [52]:
  - CMDB-modules: Core, End-User Devices, Virtualization, Advanced Storage en Data Center.
  - Service Management in twee varianten: enterprise of service provider.
  - Ticketing: simple of ITIL (requests en incidents gescheiden).
  - Change: simple of ITIL (Normal/Routine en Emergency).
  - Problem en Known Errors.
  - Obsolescence en archivering sinds versie 2.4.
- **Klassen** [53]:
  - Application Solution, Business Process, DB Server, Database Schema, Middleware (Instance), Network Device, Other/PC Software, Server, Web Application en Web Server;
  - verder Location, OS Licence, Software Licence, VLAN en Physical Interface.
- **Impact per klasse** [53]: elke klasse heeft "Impacts"- en "Depends on"-regels.
  - Een Server hangt af van Logical Volumes, SAN-switches en netwerkapparaten.
  - Een Network Device raakt de devices die erop aangesloten zijn.
- **Data-synchronisatie** [54]:
  - één datasource per klasse;
  - een replica-tabel `synchro_data_xxx` met `primary_key`;
  - meerdere bronnen kunnen "federeren";
  - gesynchroniseerde velden kunnen read-only zijn (slotje);
  - rijen uit de replica verwijderen koppelt het object los, maar verwijdert het niet.
- **Verdere sync-details** volgens een mirror van derden [Snippet]:
  - reconciliatiesleutels;
  - een update-policy per veld;
  - een policy voor ontbrekende rijen: negeren, verwijderen, markeren, of bijwerken en na een retentietermijn verwijderen.
- **Licentie en prijs:**
  - Community: AGPL-3.0.
  - Betaalde edities "Atelier" en "Forge" op offerte; oudere namen zijn Essential en Professional [Snippet].
- **Voor NEXORA:**
  - Een staging- of replica-tabel per bron, met loskoppelen in plaats van verwijderen.
  - Impactregels per klasse.
  - Obsolescence als soft state.

### 3.2 Zammad: open-source helpdesk (EU-hosting)

- **Website:** zammad.com.
- **Hosted plannen** [56]:
  - Starter €7 per agent per maand bij jaarfacturering (€9 per maand), maximaal 5 agents;
  - Professional €16/€18, maximaal 35 agents;
  - Plus €25/€27, onbeperkt aantal agents.
- **Overige prijzen:** AI kost €0,03 per call. Support voor self-hosted €2.999–€9.999 per jaar [56].
- **Hosting:** in een Duits datacenter [56].
- **Integraties** [57]:
  - Checkmk (gedocumenteerd);
  - Icinga, Monit en Nagios (genoemd, maar niet gedocumenteerd);
  - Zabbix via een aparte gids;
  - i-doit (CMDB), GitHub, GitLab, LDAP en Exchange.
- **Licentie:** AGPL [Hypothese; niet geverifieerd].
- **Voor NEXORA:** een lichte, EU-gehoste ticketbestemming via de monitoring-integratiepatronen.

### 3.3 Ralph (Allegro): open-source asset management, DCIM en CMDB

- "Full-featured Asset Management, DCIM and CMDB system for data centers and back offices" [55].
- **Functies:** een lifecycle-flowsysteem en datacentervisualisatie [55].
- **Techniek en populariteit:** Django/Python, Apache-2.0, ongeveer 2,5k sterren [55].
- **Status:** valt nu onder een "source-only" onderhoudsmodel, zonder open contributiemodel [55].
- **Voor NEXORA:** configureerbare lifecycle-transities als idee. Het project zelf is niet geschikt als afhankelijkheid.

### 3.4 Xurrent (voorheen 4me [Snippet])

- **Prijzen:** niet gepubliceerd [58].
- **Tiers:** Starter, Corporate, Enterprise, MSP Corporate en MSP Enterprise, ingedeeld naar "Specialist Users". De pagina is inconsistent over Platform Users [58].
- **AI:** "every plan includes our AI fabric"; ITSM "powered by Sera AI" [58].
- **MSP-functies:** licenties delen over klantomgevingen, branding per tenant [58].
- **Overig:** statuspagina's en on-call/IMR [58].
- **Voor NEXORA:** een multi-tenant MSP-model dat aansluit bij de organisatiescheiding van NEXORA.

### 3.5 Atomicwork: AI-native ITSM, ESM en ITAM

- **Usage-based** [59]:
  - Professional vanaf $25.000 per jaar, met 25.000 credits, 2 "AI Coworkers", tot 250 eindgebruikers, 500 beheerde devices en 50 applicaties;
  - een extra coworker kost $499 per maand.
- **Outcome-based:** $1 (kennis), $2 (toegang), vanaf $3 (resolutie) per uitkomst [59].
- **"Bring your own platform":** draait bovenop ServiceNow of JSM [59].
- **Ontbrekend:** CMDB en change staan niet op de prijspagina [59]. ITAM wordt "basic" genoemd [Snippet].
- **Voor NEXORA:** uitkomstgebaseerde prijsstelling als marktsignaal [Hypothese].

### 3.6 Siit: service desk die native in Slack en Teams draait

- **Prijzen:** Free, Teams $45 en Scale $89 per admin per maand; Enterprise op maat. Aanvragers onbeperkt [60].
- **AI:** prepaid credits [60].
- **Inventaris:** apps en apparatuur. App-discovery via Google, Okta, Entra ID of JumpCloud [60].
- **Integraties:** "500+ integrations (IdP, HRIS, MDM, ticketing)", een publieke API en MCP-connectiviteit [60].
- **Voor NEXORA:** chat-first intake als toekomstig kanaal, en MCP als integratiepatroon.

### 3.7 Databron (geen tool): endoflife.date

- Open-source verzameling van EOL-datums [61].
- **Licenties:** code MIT; productbeschrijvingen CC BY-SA [61].
- **API v1:** "currently in Beta, and breaking changes can happen" [61].
- **Dekking:** opgegeven aantallen lopen uiteen (308, 417 of 600+ producten) [Snippet].
- **Voor NEXORA:** een EOL-bron voor OS en software (zie §5, kandidaat 9).

---

## 4. Patronen

### 4.1 Functionaliteiten die in drie of meer platforms voorkomen

| Patroon | Platforms (bewijs) | Stand van NEXORA |
|---|---|---|
| Automatische discovery die de CMDB voedt | Lansweeper [1], Freshservice/Device42 [33], InvGate [48], ManageEngine EC [37], ServiceNow SGC [20] | Agent en collector aanwezig |
| Identificatie op sterke sleutels (serial, MAC, UUID) | Lansweeper [1][3], GLPI [38], ServiceNow [16], JSM Data Manager [25], iTop [54] | Alleen signalering van duplicaten |
| Bronprioriteit en herkomst | ServiceNow [17], JSM [25], InvGate Atlas [48], Lansweeper (bronnen in de reconciliation-tab) [1] | Ontbreekt |
| Staleness of last-seen-beleid | ServiceNow (60 dagen) [18], Lansweeper (non-active na X dagen) [4], iTop (retentie) [Snippet] | Heartbeat aanwezig, geen CMDB-beleid |
| Impactanalyse via relaties | ServiceNow [23], GLPI [39][40], iTop [53], TOPdesk [43], Freshservice [33] | Aanwezig op device-niveau |
| Getypeerde relaties met richting | Lansweeper (naam en reverse name) [10], JSM (inbound/outbound) [27], iTop [53], GLPI [40] | Afhankelijkheden aanwezig |
| Wijzigingskalender met freeze- of onderhoudsvensters | ServiceNow [23], JSM [28], TOPdesk [Snippet] | Onderhoudsvensters alleen voor alerts |
| Alert → incident met groepering | Freshservice [34], ServiceNow [21], JSM [30] | Alerts zonder incident |
| Softwarenormalisatie | Lansweeper [6], GLPI-dictionaries [38], InvGate [48] | Ontbreekt [Hypothese] |
| EOL/EOS-data | Lansweeper [7], InvGate [48], endoflife.date [61] | Ontbreekt |
| Garantie | Lansweeper [8], TOPdesk [43], InvGate [48] | Veld aanwezig, geen lookup |
| Licentiecompliance | AssetExplorer [36], InvGate Pro [47], Snipe-IT (seats) [50], TOPdesk [43] | Ontbreekt |
| AI-assistent of -agent | TOPdesk [45], Freshservice [32], Lansweeper [12], InvGate [48], ManageEngine [35], Halo [46] | Adviserende AI aanwezig |

### 4.2 CMDB-ontwerp: CI-klassen en relatietypes

| Platform | Klassenmodel | Relatiemodel |
|---|---|---|
| ServiceNow CSDM | Domeinen: Foundation, Ideation & Strategy, Design & Planning, Build & Integration, Service Delivery, Service Consumption, met Manage Portfolio als laag eroverheen. Servicetypes: `cmdb_ci_service_technical` (provider-gericht, gebruikt in Incident, Problem en Change), `cmdb_ci_service_auto` (service instance per regio of omgeving) en `cmdb_ci_service_business` (consument-gericht, voor impact en change-goedkeuring) [19] | Parent/child-relaties die conflictdetectie doorloopt [22][23]. Relatietypes zoals "Depends on::Used by" en "Runs on::Runs" [Hypothese] |
| JSM Assets | Vrij te definiëren object types per schema, met templates [27]. Geen vast klassenmodel | Attribuut van het type Object (outbound) plus automatisch inbound; grafische viewer [27]. Benoemde reference types [Hypothese] |
| GLPI | Vaste itemtypes plus custom assets (GLPI 11) [39][41] | Impact- en dependency-relaties met kleurcodes; wederzijdse afhankelijkheid ≠ gedeeld falen [40] |
| iTop | Vaste klassenboom: Business Process → Application Solution → middleware, servers en netwerk [53] | Impacts- en depends-on-regels per klasse, afgeleid van link-tabs [53] |
| Lansweeper | Assettypes uit scans; geen CSDM-achtige servicelaag gevonden [Niet publiek gedocumenteerd] | Ingebouwde plus eigen relatietypes (naam en reverse name), asset↔user. Ontdekt: SNMP, uplink (>4 devices), printserver [10][11] |

[Hypothese] Voor een mkb-gerichte tool is een **CSDM-light** genoeg, met drie lagen: *Dienst* (zakelijk) → *Technische dienst/applicatie* → *Component/workload*. Een volledig CSDM is voor die doelgroep te zwaar.

### 4.3 Identificatie, reconciliatie, bronprioriteit en staleness

| Platform | Identificatie bij inname | Samenvoegen van bestaande records | Bronprioriteit | Staleness | Terugdraaien |
|---|---|---|---|---|---|
| ServiceNow | Identificatieregels; afhankelijke CI's; partial payloads (90 dagen) [16] | CMDB Health duplicate-KPI [18]; de-dup tasks [Snippet] | Reconciliatieregels plus data refresh rules per bron [17] | 60 dagen standaard, per klasse aan te passen [18] | [Niet publiek gedocumenteerd] |
| Lansweeper | Correlatievelden (make, model en serial; MAC; naam en domein); IP als laatste en standaard uit [1] | Automatisch bij "sufficient confidence" [1] | Niet beschreven bij conflicterende velden [1] | Non-active of verwijderen na X dagen, per bron [4] | Alleen via Support [1] |
| GLPI | Import- en linkregels, eerste match wint [38] | [Niet publiek gedocumenteerd] | [Niet publiek gedocumenteerd] | [Niet publiek gedocumenteerd] | Regel-reset herstelt de regels, niet de data [38] |
| JSM Data Manager | Primaire sleutel per bron (alignment) [25] | Merge van alle bronnen per object class [26] | Prioriteit per bron en attribuut [25] | "last updated"-veld aanbevolen [Snippet] | [Niet publiek gedocumenteerd] |
| iTop | Reconciliatie op primary_key of attributen [54][Snippet] | Federatie van meerdere bronnen [54] | Update-policy per veld [Snippet] | Missing-row-policy met retentie [Snippet] | Loskoppelen bij verwijdering uit de replica [54] |

**Vergelijking met NEXORA** [Hypothese]:
- Alle tools koppelen automatisch op sterke sleutels; de voorzichtigste is Lansweeper ("intentionally conservative") [1]. Geen enkele tool biedt een *self-service, uitlegbare en omkeerbare* samenvoeging met goedkeuring. Dat is een kans.
- Het idee "observaties per bron, los van het golden record" komt overal terug: iTop-replica's [54], ServiceNow partial payloads [16] en JSM Data Manager-bronnen naast de Data Manager-objecten [26].

### 4.4 Monitoring-alerts koppelen aan incidents en CI's/diensten

- **ServiceNow:**
  - het event wordt via event rules aan een CI gebonden; standaard op het Node-veld (naam, FQDN, IP of MAC) [21];
  - een alert management rule maakt het incident aan [Snippet];
  - impact via de CI- en servicerelaties [21].
- **Freshservice:**
  - notificaties worden gegroepeerd tot een alert (resource en metric);
  - een Alert Workflow maakt het incident aan en lost het op;
  - Freddy koppelt nieuwe alerts aan open incidents [34];
  - daarnaast bevatten incidents automatisch businessdiensten en relaties [33].
- **JSM:** alerting en on-call komen uit Opsgenie; AI-alertgroepering en automatische PIR [30].
- **Halo en Lansweeper:** CI's uit Lansweeper zijn koppelbaar aan incidents, problems en changes [13].
- **NEXORA** heeft alert-regels, acknowledge/snooze/resolve, onderhoudsvensters en een outbox [Hypothese]. Wat ontbreekt:
  1. een groeperingssleutel en een object "verstoring";
  2. een dienstimpact afgeleid uit de topologie;
  3. een uitgaande ITSM-ticketconnector.

### 4.5 Change: risicoscoring, kalender, blackouts en conflictdetectie

- **ServiceNow:**
  - blackoutschema's (Hard of Soft Freeze) en onderhoudsschema's (Preventive, Patching of General);
  - van toepassing op een dienst, een change request, een CI-klasse of een dynamische CI-groep, met tijdzone of "Floating" [23];
  - conflictdetectie zodra CI plus gepland begin en eind zijn ingevuld [22];
  - risico via conditions, een enquête en ML [Snippet].
- **JSM:**
  - freeze- en onderhoudsvensters in de wijzigingskalender;
  - risico via automatisering op basis van het belang van getroffen assets [28];
  - AI Risk Assessment [29].
- **TOPdesk:** changes met autorisatiepunten en planner [44]; een kalender alleen volgens bronnen van derden [Snippet].
- **NEXORA-onderhoudsvensters versus ServiceNow** [Hypothese]:
  - In NEXORA onderdrukken onderhoudsvensters alerts.
  - In ServiceNow zijn het juist de *toegestane* vensters voor changes. Blackouts zijn het spiegelbeeld.
  - Advies: één venster-entiteit met het type `maintenance | freeze`. Die gebruik je zowel voor alertonderdrukking als voor wijzigingsplanning, met conflictcheck over topologie-ouders en -kinderen.

### 4.6 Softwarenormalisatie, EOL en licentiecompliance

- **Normalisatie:**
  - Lansweeper: ML op naam, publisher en versie, bijvoorbeeld "Google LLC"/"Google Inc" → "Google". De normalisatie is zichtbaar in de Software-module, Risk insights, rapporten en API, maar niet in webhooks [6]. Er is een gemelde bug (openssl 3.0.10 → 3.0.1) [Snippet].
  - GLPI: regelgebaseerde dictionaries [38].
  - InvGate: normalisatie plus metering [48].
  - ManageEngine AE: categorisatie zonder beschreven normalisatie [36].
  - Snipe-IT: geen normalisatie; licenties zijn seats [50].
- **EOL:**
  - Lansweeper: End of Sale/End of Support (Pro+) [7].
  - InvGate Atlas: EOL/EOS mét bron [48].
  - endoflife.date: open data [61].
  - Flexera noemt een catalogus van "5+ million technology products" [Snippet].
- **Compliance:** AE toont under-licensed, over-licensed en compliant en ondersteunt tien licentietypen [36]. TOPdesk signaleert ongebruikte seats [43].

### 4.7 Asset lifecycle: inkoop, garantie, uitgifte, afschrijving en afvoer

- **Garantie:**
  - Lansweeper haalt aankoopdatum, garantie-einde, verzenddatum, land van aankoop en garantieproducten op bij zes fabrikanten [8].
  - Toegang tot vendor-API's is drempelig. Dell via TechDirect met handmatige goedkeuring en tot 100 Service Tags per request; HP met credentials die 90 dagen geldig zijn; Lenovo met een API-key via de account manager [Snippet].
- **Uitgifte:** Snipe-IT kent checkout/checkin, statuslabels, acceptatiehandtekening en kits [50][51]. TOPdesk kent offboarding en reserveringen [43].
- **Afschrijving:** Snipe-IT [51] en Freshservice/TOPdesk volgens bronnen van derden [Snippet].
- **Afvoer:**
  - InvGate: decommissioning [48].
  - Lansweeper: custom states en opschoning [4][5].
  - JSM: post function bij buitengebruikstelling [27].

### 4.8 Prijsmodellen (gezien 2026-12)

| Platform | Eenheid | Indicatie |
|---|---|---|
| ServiceNow | — | [Niet publiek gedocumenteerd] |
| JSM | Agent, plus objectallowance | $21,50 / $55,28 bij 75 agents; 5k/50k/500k objecten [31] (bron: concurrent) |
| Freshservice | Agent, plus asset units (pakketten van 500) | $19 / $49 / $99 [32] |
| ManageEngine SDP | Technicus, plus assets | $13 / $27 / $67 [35] |
| ManageEngine EC | Endpoint | $1,32–$2,82 per maand [37] |
| GLPI | Agent (cloud) of vast bedrag (self-hosted) | €19–21 per agent; €100–4.500 per maand [42] |
| Lansweeper | Asset-band | Free ≤100; Starter 2k; Pro 2–9k; Ent ≥10k [15]; bedragen tegenstrijdig [Snippet] |
| HaloITSM | Agent, alles inbegrepen | £66 [46] |
| InvGate | Agent (SM) en IP-device (AM) | $500 per agent per jaar; $5 per IP-device per jaar [47] |
| TOPdesk | Agent, onbeperkt aantal assets | £51 / £72 / £101 [45] |
| Snipe-IT | Hosting (self-hosted gratis) | $39,99–$249,99 per maand [49] |
| Zammad | Agent | €7 / €16 / €25 [56] |
| Siit | Admin | $0 / $45 / $89 [60] |
| Atomicwork | Credits of uitkomsten | vanaf $25k per jaar; $1–3 per uitkomst [59] |
| Xurrent | Specialist users | niet gepubliceerd [58] |

**Open-sourcemodellen:**
- GLPI: GPL [Snippet], met betaalde cloud en support [42].
- iTop: AGPL-3.0 Community, met betaalde edities [Snippet].
- Snipe-IT: AGPL-3.0, met betaalde hosting [51][49].
- Zammad: hosting en support betaald [56]; licentie [Hypothese] AGPL.
- Ralph: Apache-2.0, alleen nog source-only onderhoud [55].

### 4.9 Zeldzame of onderscheidende functionaliteiten

- **Confidence-score per bijdragende bron**, zichtbaar per asset: Lansweeper [1].
- **Partial payloads**, waarbij onvolledige observaties wachten op identificeerbare data: ServiceNow [16].
- **Staleness per bron** waardoor een lager geprioriteerde bron mag overnemen: ServiceNow [17].
- **Relatievoorstellen ter goedkeuring** en EOL "with source of every value": InvGate [48].
- **Dynamische goedkeurders** vanuit asseteigenaarschap: JSM [28].
- **Matchbeperking "same network port"** en een log van geweigerde apparatuur: GLPI [38].
- **Loskoppelen in plaats van verwijderen** bij een verdwenen bronrij: iTop [54].
- **Asset-onafhankelijke prijs**: TOPdesk [43][45]. Prijs zonder tiers: Halo [46].
- **Read-only MCP-server**: Lansweeper [12]; MCP-connectiviteit: Siit [60].
- **Prijzen op basis van uitkomsten**: Atomicwork [59].

### 4.10 Kansen om capaciteiten te combineren in één platform

[Hypothese] NEXORA heeft drie bronnen die concurrenten meestal in losse tools hebben:
- **Monitoring** (heartbeat en metrics) als bewijs van "leeft".
- **SNMP/LLDP/CDP-topologie** als bewijs van "is verbonden met".
- **Agent-inventaris** als bewijs van "is wie hij zegt".

Combineren levert op:
1. Staleness gebaseerd op heartbeats in plaats van alleen op scantijd.
2. Relatievoorstellen vanuit LLDP/CDP en uplink-heuristieken.
3. Duplicaatscores die meerdere soorten bewijs combineren.
4. Onderhoudsvensters die tegelijk change-, alert- en impactcontext zijn.
5. EOL- en garantiebevindingen die direct in het risicoregister landen.

Geen van de geanalyseerde mkb-tools combineert monitoring, topologie en CMDB-kwaliteit zo native. Freshservice komt het dichtst bij met Device42 en Alert Management [33][34].

---

## 5. Feature-kandidaten voor NEXORA

### K1. Herkomst per attribuut en bronprioriteit ("golden record") (P0)

- **Wat doet het:** legt per veld van een component vast welke bron het heeft gezet: agent, collector-SNMP, ingest-API, handmatig of import, plus het tijdstip. Configureerbare prioriteit per attribuutgroep bepaalt de getoonde waarde.
- **Probleem:** conflicterende waarden. Een handmatige locatie wordt bijvoorbeeld overschreven door de agent. Daarnaast is onduidelijk welke bron "gelijk" heeft.
- **Hoe het werkt op hoofdlijnen:**
  - Een tabel met observaties per bron, los van het golden record.
  - Precedence-regels per attribuut.
  - Een veroudering per bron zorgt dat een lagere bron het overneemt als een hogere bron stil valt.
- **Platformen:** ServiceNow (reconciliatie en data refresh rules) [17], JSM Data Manager-prioriteit [25], InvGate Atlas [48], Lansweeper Reconciliation-tab [1], iTop update-policy [Snippet].
- **Wat het interessant maakt:** "lower-priority authorized source" mag pas schrijven na een staleness-termijn [17]. Dat voorkomt flip-flop tussen bronnen.
- **Binnen NEXORA** [Hypothese]:
  - `component_observations(org_id, component_id, source, attribute, value, observed_at)` met RLS op `org_id`.
  - Golden-record-berekening via een SQL-functie of trigger.
  - UI: een tab "Herkomst" (`t()`-sleutels NL/EN) met per veld bron en leeftijd.
  - Handmatige waarden kunnen worden vastgezet (lock), vergelijkbaar met de locked fields van Lansweeper [Snippet].
- **Profiterende modules:** Inventaris, ingest-API, historietijdlijn, duplicaatsignalen, audit log, AI-assistent (betere context).
- **Technische afhankelijkheden:**
  - het OpenAPI-contract uitbreiden met `source` en `observed_at`;
  - de agent stuurt tijdstempels mee;
  - pg_cron voor staleness.
- **Complexiteit:** L.
- **Risico's:** opslaggroei (bewaarbeleid nodig), migratie van bestaande records, prestaties van de golden-record-berekening.
- **Prioriteit: P0.** Dit is de basis onder K2, K4, K5 en K8. Elk volwassen platform heeft het.

### K2. Uitlegbare duplicaatscore en omkeerbare samenvoeging met goedkeuring (P0)

- **Wat doet het:**
  - Formaliseert identificatieregels per klasse: serial plus fabrikant, SMBIOS-UUID, MAC (gefilterd op virtuele en gedeelde MAC's), en naam plus domein.
  - Berekent een gewogen score met uitleg.
  - Biedt een "samenvoegvoorstel" in de automatiseringsmodule, dat de admin goedkeurt.
- **Probleem:** NEXORA signaleert alleen. Gebruikers moeten duplicaten met de hand opruimen, zonder richtlijn en zonder undo.
- **Hoe het werkt op hoofdlijnen:**
  - *Bij inname:* deterministische koppeling op sterke sleutels. Er ontstaat geen nieuw record, alleen een observatie.
  - *Bestaande dubbelen:* een voorstel met per-sleutel-bewijs, bijvoorbeeld "serial gelijk, MAC gelijk, naam verschilt".
  - De merge is een soft-merge: het verliezende record wordt een alias en is binnen N dagen terug te draaien.
- **Platformen:** Lansweeper (correlatievelden, confidence, IP als laatste; rollback alleen via Support) [1][3], GLPI-linkregels [38], ServiceNow Health duplicate-KPI [18], JSM "eliminate duplicate/NULL keys" [25].
- **Wat het interessant maakt:**
  - Lansweeper waarschuwt expliciet voor gedeelde MAC's bij VM's en hergebruikte IP's [1].
  - GLPI's "same network port"-beperking voorkomt valse matches [38].
- **Binnen NEXORA:** de bestaande "never auto-merge"-belofte blijft voor samenvoegingen. Alleen identificatie bij inname gaat automatisch [Hypothese].
- **Profiterende modules:** Inventaris, automatisering (voorstellen), audit log, topologie (relaties worden mee-verhangen), monitoring (metrics-historie wordt samengevoegd).
- **Technische afhankelijkheden:** K1; aliastabel; het verhangen van foreign keys over alle modules (alerts, metrics, relaties).
- **Complexiteit:** M.
- **Risico's:** foute merges op mens-niveau, FK-cascades, RLS bij verhangen.
- **Prioriteit: P0.** Dit is de directe tegenhanger van wat elke concurrent automatisch doet, met NEXORA's onderscheid: uitlegbaar en omkeerbaar.

### K3. ITSM-connectoren: TOPdesk eerst, daarna JSM, Freshservice, Halo en GLPI (P0)

- **Wat doet het:**
  - Uitgaand: verstoringen (K7) worden incidents; componenten en relaties worden assets/CI's.
  - Inkomend: ticketstatus en -nummer terug naar NEXORA.
- **Probleem:** organisaties hebben al een ITSM-tool en willen geen tweede ticketsysteem [Hypothese].
- **Hoe het werkt op hoofdlijnen:**
  - Een connector-framework op de bestaande outbox met idempotency-keys.
  - Veldmapping per organisatie.
  - Een generieke webhook als fallback.
- **Platformen:** Lansweeper als CMDB-voeder van ServiceNow, JSM, Freshservice en Halo [13][14]; HaloITSM (aanmaken of bijwerken, filters, dagelijkse sync) [13]; JSM Data Manager neemt externe bronnen op [25]; TOPdesk Open API in alle plannen [45]; GLPI-webhooks [41].
- **Wat het interessant maakt:** Halo kiest per integratie tussen "creates, updates, or both" en filtert op type of site [13]. Dat is een eenvoudig en beproefd mappingmodel.
- **Binnen NEXORA:**
  - de outbox-sender bouwen (staat al gepland);
  - een tabel per org voor connectorconfiguratie, met secrets versleuteld en niet in code;
  - een mapping-UI.
- **Profiterende modules:** alerts, notificaties en outbox, inventaris, topologie, audit log.
- **Technische afhankelijkheden:**
  - de outbox-sender;
  - secret-opslag, bijvoorbeeld Supabase Vault [Hypothese];
  - rate limiting;
  - een TOPdesk API-account (application password) [Snippet].
- **Complexiteit:** L in totaal; M per connector.
- **Risico's:** API-wijzigingen bij leveranciers, plan-gating (JSM change en Data Manager alleen Premium [24]), privacy van doorgezette data.
- **Prioriteit: P0.** Dit is de kern van de integreer-strategie en maakt monitoring "actiegericht" zonder zelf ITSM te bouwen.

### K4. CMDB-gezondheid en staleness-beleid per bron (P1)

- **Wat doet het:**
  - Gezondheidsscores per organisatie en klasse: volledigheid (verplichte en aanbevolen velden), correctheid (duplicaten, verweesd, verouderd) en relatiegezondheid.
  - Beleid "niet gezien sinds X dagen → voorstel non-actief/afvoeren".
- **Probleem:** een vervuilde inventaris ondermijnt impactanalyse en vertrouwen.
- **Hoe het werkt op hoofdlijnen:** een nachtelijk pg_cron-job berekent de KPI's en maakt bevindingen of voorstellen aan, nooit directe verwijderingen.
- **Platformen:**
  - ServiceNow CMDB Health: 60 dagen standaard, per klasse aan te passen; orphan-regels per klasse [18].
  - Lansweeper: non-active of verwijderen na X dagen per bron, plus de vlag "Not Affected By Cleanup Options" [4].
- **Wat het interessant maakt:** de uitzonderingsvlag per asset en de staleness per bron, bijvoorbeeld SCCM-only-data [4].
- **Binnen NEXORA:** heartbeat en last-seen per bron (K1) als input. Health-dashboard met `t()`-teksten. Bevindingen gaan naar het risicoregister.
- **Profiterende modules:** inventaris, risicoregister, automatisering, rapportages.
- **Technische afhankelijkheden:** K1 (aanbevolen), pg_cron.
- **Complexiteit:** M.
- **Risico's:** valse "verouderd"-signalen bij laptops die lang offline zijn. Oplossing: drempel per klasse.
- **Prioriteit: P1.** Hoge waarde en relatief goedkoop, maar het werkt beter na K1.

### K5. Getypeerde relaties en voorstellen voor ontdekte relaties (P1)

- **Wat doet het:**
  - Relatietypes met een naam en een omgekeerde naam, bijvoorbeeld "draait op"/"host van", "verbonden met", "back-up naar", "gebruikt door".
  - Vastgelegd wordt of een relatie handmatig is of ontdekt.
  - Ontdekte kandidaatrelaties (LLDP/CDP, ARP, uplink-heuristiek) verschijnen als voorstel.
- **Probleem:** impactanalyse is maar zo goed als de relaties. Handmatig onderhoud schaalt niet.
- **Hoe het werkt op hoofdlijnen:**
  - De collector levert buren; de engine stelt relaties voor; de admin keurt goed.
  - Ontdekte relaties zijn read-only. Lansweeper: "Discovered relations can't be edited" [11].
- **Platformen:** Lansweeper (relatietypes met reverse name; ontdekte relaties; uplink bij meer dan 4 devices) [10][11], InvGate ("relationships are suggested for you to approve") [48], JSM (inbound/outbound) [27], GLPI (impact tegenover dependency) [40].
- **Wat het interessant maakt:** InvGate maakt goedkeuring van relaties tot een productkenmerk. Dat sluit aan bij NEXORA's acceptatie van kandidaten.
- **Binnen NEXORA:** bestaande afhankelijkheden uitbreiden met `relation_type` en `origin` (`discovered|manual|imported`) plus een voorstelwachtrij in automatisering.
- **Profiterende modules:** topologie, impactanalyse, collector, automatisering.
- **Technische afhankelijkheden:** het LLDP/CDP-datamodel van de collector; K1 voor herkomst.
- **Complexiteit:** M.
- **Risico's:** te veel voorstellen geven ruis. Oplossing: drempels en bulkacties.
- **Prioriteit: P1.**

### K6. Dienstenlaag ("CSDM-light") met impact-rollup (P1)

- **Wat doet het:** voegt objecten toe voor *zakelijke dienst* en *technische dienst/applicatie*, opgebouwd uit componenten en workloads, met eigenaar en kritikaliteit.
- **Probleem:** de impactanalyse stopt nu bij devices. Het management wil weten welke dienst geraakt is.
- **Hoe het werkt op hoofdlijnen:** impact- en dependency-regels per klasse (zoals iTop), een rollup van componentstatus naar dienststatus, en beschikbaarheid per dienst.
- **Platformen:** ServiceNow CSDM (zakelijke dienst en technology management service) [19], iTop (Application Solution "impacting all its related Business Processes") [53], GLPI [40], TOPdesk-impactkaart [43], JSM ("affected business service") [27].
- **Wat het interessant maakt:** CSDM scheidt de consumentdienst (voor impact en goedkeuring) van de providerdienst (voor incident, problem en change) [19]. Dat is ook bruikbaar in een lichte vorm.
- **Binnen NEXORA:** de groepering in de topologie (locatie, type, VLAN) uitbreiden met dienstgroepen. Beschikbaarheidsrapporten per dienst. Diensten als doel voor onderhoudsvensters (K8).
- **Profiterende modules:** topologie, monitoring (beschikbaarheid), alerts (impact), rapportages, ITSM-connectoren (dienst als CI).
- **Technische afhankelijkheden:** K5 (relatietypes).
- **Complexiteit:** L.
- **Risico's:** te zware modellering voor het mkb. Oplossing: templates.
- **Prioriteit: P1.** Grote waarde voor impact, maar het vraagt modelleerwerk van de klant.

### K7. Alertcorrelatie tot een "verstoring", gebonden aan CI/dienst (P1)

- **Wat doet het:**
  - Groepeert alerts met een groeperingssleutel (component, dienst, metric) tot één verstoring.
  - Toont de geraakte diensten via de topologie.
  - Zet de verstoring door naar ITSM (K3).
- **Probleem:** alertstormen. Daarnaast heeft NEXORA geen object dat de levenscyclus van een storing draagt.
- **Hoe het werkt op hoofdlijnen:**
  - Regels: "nieuwe alert op een component met een open verstoring → koppelen".
  - Een venster voor bovenliggende uitval: een uplink-switch down onderdrukt de downstream-alerts.
  - Een voorstelmodus voor twijfelgevallen.
- **Platformen:** Freshservice (groepering op resource, metric, message of node; workflows; ML-koppeling) [34], ServiceNow (CI-binding op Node/FQDN/IP/MAC) [21], JSM (AI-alertgroepering) [30].
- **Wat het interessant maakt:** Freshservice traint de ML op handmatige koppelingen [34]. NEXORA kan regelgebaseerd beginnen en handmatige koppelingen loggen als toekomstige trainingsdata [Hypothese].
- **Binnen NEXORA:** een tabel `incidents_light` (of "verstoringen") met RLS, gekoppeld aan alerts, componenten en diensten. Statussen: open, bevestigd, opgelost. Geen SLA of portal; dat blijft ITSM-terrein.
- **Profiterende modules:** alerts, monitoring, topologie, notificaties, historietijdlijn, AI-assistent (samenvatting zonder IP's of hostnamen).
- **Technische afhankelijkheden:** het alertmodel; K6 voor dienstimpact (optioneel).
- **Complexiteit:** M tot L.
- **Risico's:** scope-creep richting een volledige ITSM.
- **Prioriteit: P1.**

### K8. Wijzigingskalender met freeze-vensters en conflictdetectie (P1)

- **Wat doet het:**
  - Breidt onderhoudsvensters uit met een type `freeze`.
  - Voegt lichte "geplande wijziging"-records toe (wat, wanneer, welke componenten of diensten).
  - Detecteert conflicten.
- **Probleem:** wijzigingen botsen met elkaar of met kritieke periodes. Onderhoudsvensters dienen nu alleen voor alertonderdrukking.
- **Hoe het werkt op hoofdlijnen:** de conflictregels volgen ServiceNow [22]:
  - zelfde component al gepland;
  - een topologie-ouder of -kind al gepland;
  - buiten een onderhoudsvenster;
  - binnen een freeze.
- Een risico-indicatie op basis van het aantal geraakte diensten (via K6), recente verstoringen (K7) en kritikaliteit. Vergelijk JSM, waar automatisering het risico bepaalt uit het belang van de assets [28].
- **Platformen:** ServiceNow (Hard/Soft Freeze, toepasbaar op dienst, CI-klasse of dynamische groep, tijdzone, parent/child) [22][23], JSM (kalender met freeze- en onderhoudsvensters, dynamische goedkeurders) [28], TOPdesk (planner en autorisatiepunten) [44].
- **Wat het interessant maakt:** ServiceNow loopt bij conflicten de CMDB-hiërarchie af [23]. NEXORA heeft die hiërarchie al in de topologie.
- **Binnen NEXORA:** één venster-entiteit voor alerts en wijzigingen. Wijzigingen kunnen ook naar TOPdesk of JSM-change worden doorgezet (K3).
- **Profiterende modules:** alerts (automatische onderdrukking tijdens een geplande wijziging), topologie, risicoregister, audit log.
- **Technische afhankelijkheden:** het onderhoudsvenstermodel, K5 en K6.
- **Complexiteit:** L.
- **Risico's:** overlap met change in ITSM-tools. Positioneer de kalender als "operationele kalender".
- **Prioriteit: P1.** De basis bestaat al; het onderscheid zit in conflictdetectie via de topologie.

### K9. Softwarenormalisatie en EOL/EOS-verrijking (P1)

- **Wat doet het:**
  - Normaliseert publisher, product en versie uit de agent-inventaris via een dictionary met regels.
  - Verrijkt OS en software met EOL- en EOS-datums.
  - Maakt bevindingen aan zoals "Windows Server-versie X is EOL over 90 dagen".
- **Probleem:** ruwe softwarelijsten zijn onbruikbaar voor risico en licenties.
- **Hoe het werkt op hoofdlijnen:**
  - Normalisatieregels per org plus een gedeelde basisset.
  - Een periodieke import van endoflife.date (MIT-code; de API is beta) [61].
  - De herkomst van elke EOL-waarde wordt getoond, zoals bij InvGate Atlas [48].
- **Platformen:** Lansweeper (ML-normalisatie, EOS in Pro+) [6][7], GLPI-dictionaries [38], InvGate Atlas [48].
- **Wat het interessant maakt:** Lansweeper normaliseert wel in de UI en API, maar niet in webhooks [6]. NEXORA kan dat consistent doen.
- **Binnen NEXORA:** de genormaliseerde velden staan naast de ruwe velden (K1-herkomst). Bevindingen gaan naar het risicoregister. De AI-assistent kan EOL-vragen beantwoorden zonder hostnamen.
- **Profiterende modules:** inventaris, risicoregister, zoeken, rapportages.
- **Technische afhankelijkheden:** de PowerShell-inventaris van de agent; een pg_cron-import; een mappingtabel productslug ↔ genormaliseerde naam.
- **Complexiteit:** M.
- **Risico's:**
  - De endoflife.date API is "Beta, breaking changes can happen" [61].
  - De dekking van Windows-desktopsoftware is beperkt [Hypothese].
  - Normalisatiefouten (vergelijk de openssl-bug [Snippet]).
- **Prioriteit: P1.**

### K10. Garantie-lookup via fabrikant-API's (P2)

- **Wat doet het:** vult het garantie-einde, de aankoop- en verzenddatum en het type garantie automatisch in op basis van het serienummer uit de agent.
- **Probleem:** garantievelden worden handmatig ingevuld of blijven leeg.
- **Hoe het werkt op hoofdlijnen:** een server-side job per org met door de klant aangeleverde API-credentials. De resultaten worden een observatie met bron "vendor-API" (K1).
- **Platformen:** Lansweeper (Dell, Fujitsu, IBM, Lenovo, Toshiba/Dynabook, HP; met Flow Builder-template voor de HP Warranty API) [8], TOPdesk (waarschuwingen vóór garantie-einde) [43], InvGate [48].
- **Wat het interessant maakt:** Lansweeper legt ook "purchased warranty products" en het land van aankoop vast [8].
- **Binnen NEXORA:** het bestaande veld `warranty_end` krijgt een bron. Waarschuwing X dagen vooraf via notificatiebeleid. Een bevinding in het risicoregister.
- **Profiterende modules:** inventaris, risicoregister, notificaties.
- **Technische afhankelijkheden:**
  - vendor-API's met goedkeuringsprocessen (Dell TechDirect handmatig; HP-credentials 90 dagen geldig; Lenovo via account manager) [Snippet];
  - opslag van secrets.
- **Complexiteit:** M.
- **Risico's:** toegang en voorwaarden per vendor, API-wijzigingen, rate limits.
- **Prioriteit: P2.** Nuttig, maar de afhankelijkheid van externe goedkeuring maakt het minder voorspelbaar.

### K11. Levenscyclusstatussen, uitgifte/inname en afvoer (P2)

- **Wat doet het:**
  - Statussen zoals besteld, op voorraad, in gebruik, in reparatie, buiten gebruik en afgevoerd.
  - Uitgifte aan persoon, locatie of afdeling, met optionele acceptatie.
  - Een afvoerregistratie met een certificaat of document.
- **Probleem:** NEXORA volgt devices technisch, maar niet de bewaarketen. Dat is relevant bij offboarding en audits.
- **Hoe het werkt op hoofdlijnen:**
  - Een statusmachine met toegestane transities (vergelijk het "flow system" van Ralph [55]).
  - Uitgifte- en innamegebeurtenissen in de historietijdlijn.
- **Platformen:** Snipe-IT (Deployable, Pending, Undeployable, Archived; checkout/checkin; acceptatiehandtekening; kits; bulk-audit) [50][51], TOPdesk (offboarding, reserveringen) [43], Lansweeper (custom states) [5], InvGate (decommissioning) [48].
- **Wat het interessant maakt:** de "Deployed"-meta-status van Snipe-IT [50] scheidt beschikbaarheid van toewijzing.
- **Binnen NEXORA:**
  - bij statussen "op voorraad" of "afgevoerd" stopt de monitoring automatisch (geen valse alerts);
  - kandidaten uit de collector die niet geaccepteerd worden, kunnen als "ongeregistreerd" worden gemarkeerd.
- **Profiterende modules:** inventaris, monitoring, alerts, historietijdlijn, afdelingen.
- **Technische afhankelijkheden:** het rollenmodel (alleen engineers en admins mogen uitgeven).
- **Complexiteit:** M.
- **Risico's:** overlap met ITSM- of HR-processen.
- **Prioriteit: P2.**

### K12. Licentiebeheer-light (P2)

- **Wat doet het:** registreert entitlements (aantal, type, einddatum) tegenover genormaliseerde installaties (K9). Toont de compliance-positie under, over of ok, plus verboden software.
- **Probleem:** auditrisico en verspilling.
- **Hoe het werkt op hoofdlijnen:** het licentietype bepaalt de telregel (per device, per gebruiker, concurrent). Verboden software wordt een bevinding.
- **Platformen:** AssetExplorer (10 licentietypen; under-, over- en compliant; waarschuwingen) [36], Snipe-IT (seats) [50], TOPdesk (ongebruikte seats) [43], InvGate Pro (contracten en metering) [47].
- **Wat het interessant maakt:** AssetExplorer stuurt bulkmail naar gebruikers vóór het verwijderen van verboden software [36].
- **Binnen NEXORA:** begin met device-gebonden licenties en verboden software. Licentiemodellen van Microsoft volgen later of niet.
- **Profiterende modules:** inventaris, risicoregister, rapportages.
- **Technische afhankelijkheden:** K9.
- **Complexiteit:** L.
- **Risico's:** complexiteit van licentiemodellen, aansprakelijkheid voor onjuiste compliance-uitspraken.
- **Prioriteit: P2.**

### K13. Afschrijving en TCO (P3)

- **Wat doet het:** lineaire afschrijving vanaf de aankoopdatum, plus een restwaarde- en vervangingsplanning.
- **Probleem:** budgettering van vervanging.
- **Hoe het werkt op hoofdlijnen:** een afschrijvingsprofiel per categorie, met de boekwaarde berekend in een view.
- **Platformen:** Snipe-IT [51]; Freshservice/TOPdesk volgens bronnen van derden [Snippet].
- **Wat het interessant maakt:** het combineert met EOL (K9) en garantie (K10) tot een vervangingsadvies [Hypothese].
- **Binnen NEXORA:** gebruikt het bestaande veld voor de aankoopdatum. Alleen rapportage.
- **Profiterende modules:** inventaris, rapportages.
- **Technische afhankelijkheden:** een veld voor de aanschafwaarde.
- **Complexiteit:** S.
- **Risico's:** wordt verward met de boekhouding.
- **Prioriteit: P3.**

### K14. Read-only MCP-server voor externe AI-assistenten (P3)

- **Wat doet het:** stelt NEXORA-data read-only beschikbaar aan externe assistants via MCP, met OAuth en de rechten van de gebruiker.
- **Probleem:** klanten willen de data in hun eigen AI-tools gebruiken.
- **Hoe het werkt op hoofdlijnen:** een MCP-server die de RLS-scope van de gebruiker afdwingt, met minimale velden.
- **Platformen:** Lansweeper ("read-only and OAuth-secured", "assistants see only the data your account can already view") [12]; Siit (MCP-connectiviteit) [60].
- **Wat het interessant maakt:** Lansweeper richt zich expliciet op Claude, Cursor en Rovo [12].
- **Binnen NEXORA:** in lijn met de privacyprincipes van de adviserende AI-assistent. Het vereist wel een expliciete keuze over het delen van IP's en hostnamen met externe LLM's.
- **Profiterende modules:** AI-assistent, zoeken, ingest-API (gedeelde authenticatie).
- **Technische afhankelijkheden:** OAuth-provider, SSO/MFA (gepland).
- **Complexiteit:** M.
- **Risico's:** datalekken via derden, spanning met het principe "geen IP's of hostnamen naar de LLM".
- **Prioriteit: P3.**

---

## 6. Bronnen (alle geopend in 2026-12)

1. Lansweeper – Understand the reconciliation engine. https://docs.lansweeper.com/docs/understand-the-reconciliation-engine
2. Lansweeper – Asset deduplication in cloud (beschrijft nu de reconciliation engine; bijgewerkt 2026-12-04). https://docs.lansweeper.com/docs/asset-deduplication-in-cloud
3. Lansweeper Classic – How Lansweeper uniquely identifies assets. https://docs.lansweeper.com/classic/docs/how-lansweeper-uniquely-identifies-assets.md
4. Lansweeper Classic – Perform automated database cleanups. https://docs.lansweeper.com/classic/docs/perform-automated-database-cleanups.md
5. Lansweeper Classic – Create, use and change asset states. https://docs.lansweeper.com/classic/docs/create-use-and-change-asset-states.md
6. Lansweeper – Software data normalization (status "update", 2026-11-19). https://docs.lansweeper.com/docs/software-data-normalization
7. Lansweeper – Manage lifecycles. https://docs.lansweeper.com/docs/manage-lifecycles
8. Lansweeper – Enable warranty tracking. https://docs.lansweeper.com/docs/enable-warranty-tracking.md
9. Lansweeper Classic – Other (warranty-index). https://docs.lansweeper.com/classic/docs/other.md
10. Lansweeper – Manage asset relation types. https://docs.lansweeper.com/docs/asset-relations.md
11. Lansweeper – Discover asset relations. https://docs.lansweeper.com/docs/discover-asset-relations.md
12. Lansweeper – AI in Lansweeper. https://docs.lansweeper.com/docs/ai-in-lansweeper.md
13. Lansweeper – HaloITSM integration. https://docs.lansweeper.com/docs/haloitsm.md
14. Lansweeper – documentatie-index (llms.txt). https://docs.lansweeper.com/llms.txt
15. InvGate blog – Lansweeper pricing (concurrent-bron, nov. 2026). https://blog.invgate.com/lansweeper-pricing
16. ServiceNow – Identification and Reconciliation Engine (IRE). https://www.servicenow.com/docs/r/zS6yb8e~gR8BPjeviYdV9g/Q5J8vrX3tTDtGnnBzK3D5g
17. ServiceNow – Create a data refresh rule. https://www.servicenow.com/docs/r/q4dSP2Icgr1SFv5wanVXvQ/T9X6SeeRMMQ9Z134vetijg
18. ServiceNow – CMDB Health metrics. https://www.servicenow.com/docs/r/servicenow-platform/configuration-management-database-cmdb/r_CMDBHealthMetrics.html
19. ServiceNow – CSDM data domains (Zurich, CSDM v5). https://www.servicenow.com/docs/r/zS6yb8e~gR8BPjeviYdV9g/YO9~nS73A2CUXGgC7Mjz6g
20. ServiceNow – Available Service Graph Connectors. https://www.servicenow.com/docs/r/servicenow-platform/service-graph-connectors/cmdb-sgc-available.html
21. ServiceNow – CI binding for alerts (Yokohama). https://www.servicenow.com/docs/r/yokohama/it-operations-management/event-management/ci-binding-alert.html
22. ServiceNow – Conflict detection. https://www.servicenow.com/docs/r/it-service-management/change-management/c_ConflictDetection.html
23. ServiceNow – Create blackout and maintenance schedules. https://www.servicenow.com/docs/r/it-service-management/change-management/t_CreateBlkoutMaintSched.html
24. Atlassian – What is Data Manager? https://support.atlassian.com/jira-service-management-cloud/docs/what-is-data-manager/
25. Atlassian – Data Manager: Primary key. https://support.atlassian.com/jira-service-management-cloud/docs/data-manager-primary-key
26. Atlassian – Merge your data (Data Manager). https://support.atlassian.com/jira-service-management-cloud/docs/import-your-data/
27. Atlassian – What is Assets? (JSM Data Center 11.0). https://confluence.atlassian.com/servicemanagementserver110/what-is-assets-1627463908.html
28. Atlassian – Managing changes with your IT service project (JSM DC 10.4). https://confluence.atlassian.com/servicemanagementserver104/managing-changes-with-your-it-service-project-1528206690.html
29. Atlassian Community – "AI Risk Assessment is now generally available in Jira Service Management" (alleen de titel was leesbaar). https://community.atlassian.com/forums/discussion/3214684/ai-risk-assessment-is-now-generally-available-in-jira-service-management
30. Atlassian blog – The Evolution of IT Operations and Opsgenie (3-3-2025). https://www.atlassian.com/blog/announcements/evolution-of-it-operations
31. InvGate blog – Jira Service Management pricing (concurrent-bron, vastgelegd op 6-11-2026). https://blog.invgate.com/jira-service-management-pricing
32. Freshservice – Pricing. https://www.freshworks.com/freshservice/pricing/
33. Freshworks – Freshservice IT asset management 2026 (31-3-2026). https://www.freshworks.com/theworks/company-news/freshservice-it-asset-management-2026/
34. Freshservice – Alert Management in Freshservice: an overview (gewijzigd 9-12-2025). https://support.freshservice.com/en/support/solutions/articles/50000002885-alert-management-in-freshservice-an-overview
35. ManageEngine – ServiceDesk Plus pricing. https://www.manageengine.com/products/service-desk/pricing.html
36. ManageEngine – AssetExplorer software license tracking. https://www.manageengine.com/products/asset-explorer/software-license-tracking.html
37. ManageEngine – Endpoint Central pricing. https://www.manageengine.com/products/desktop-central/pricing.html
38. GLPI 12-documentatie – Inventory rules. https://help.glpi-project.org/glpi-12/administration/rules/inventory-rules
39. GLPI-documentatie – Impact analysis (configuratie). https://help.glpi-project.org/documentation/modules/configuration/general/impact_analysis.md
40. GLPI blog – Unlocking the power of impact analysis with GLPI (7-3-2024). https://www.glpi-project.org/en/unlocking-the-power-of-impact-analysis-with-glpi/
41. GLPI – GLPI 11 is out (30-9-2025). https://www.glpi-project.org/en/glpi-11-is-out/
42. GLPI – Pricing. https://glpi-project.org/pricing
43. TOPdesk – IT asset management software. https://www.topdesk.com/en/?p=637
44. TOPdesk – IT change management software. https://topdesk.com/en/?p=563
45. TOPdesk – Pricing. https://topdesk.com/en/pricing
46. HaloITSM – Pricing. https://usehalo.com/haloitsm/pricing
47. InvGate – Pricing. https://invgate.com/pricing
48. InvGate – Asset Management. https://invgate.com/asset-management
49. Snipe-IT – Pricing. https://snipeitapp.com/pricing
50. Snipe-IT – Documentation overview. https://snipe-it.readme.io/docs/overview
51. Snipe-IT – GitHub repository. https://github.com/grokability/snipe-it
52. iTop – Data model overview. https://www.itophub.io/wiki/page?id=latest:datamodel:start
53. iTop – Configuration Management (core). https://www.itophub.io/wiki/page?id=latest:datamodel:itop-config-mgmt
54. iTop – Data synchronization overview. https://www.itophub.io/wiki/page?id=latest:advancedtopics:data_synchro_overview
55. Ralph (Allegro) – GitHub repository. https://github.com/allegro/ralph
56. Zammad – Pricing. https://zammad.com/en/pricing
57. Zammad – Admin docs: integrations. https://admin-docs.zammad.org/en/latest/system/integrations.html
58. Xurrent – Pricing. https://www.xurrent.com/pricing
59. Atomicwork – Pricing. https://atomicwork.com/pricing
60. Siit – Pricing. https://siit.io/pricing
61. endoflife.date – GitHub repository. https://github.com/endoflife-date/endoflife.date

---

## 7. Open vragen en gaten in dit onderzoek

### Onderzoeksbeperkingen

- **Zoekbudget:** het WebSearch-budget raakte op. Claims met [Snippet] zijn niet geverifieerd. De belangrijkste daarvan zijn:
  - dat JSM change sinds 16-10-2024 Premium vereist;
  - de details van JSM AI Risk Assessment en deployment gating;
  - de risk conditions, het risk assessment en de ML van ServiceNow;
  - de ServiceNow-tabel `cmdb_datasource_last_update` en de de-dup tasks;
  - de iTop-reconciliatiesleutels en missing-row-policies (afkomstig van een mirror van derden);
  - de GPL-versie van GLPI;
  - de iTop-edities;
  - de TOPdesk-wijzigingskalender en de API-authenticatie;
  - de voorwaarden van de garantie-API's van Dell, HP en Lenovo.
- **Niet leesbare pagina's:** de officiële prijspagina van Lansweeper gaf 403. Bedragen voor Starter en Pro zijn niet geverifieerd en de bronnen spreken elkaar tegen. Dat gold ook voor de prijs-, change- en Assets-pagina's van Atlassian Cloud (niet machinaal leesbaar) en de Freshservice CMDB-pagina (403). Voor JSM zijn de prijzen van een concurrent [31].
- **Niet onderzocht:** SysAid, Alloy Software en ServiceNow Now Assist. Ook de reference types van JSM Assets en de CSDM-relatietypes van ServiceNow zijn niet in primaire bronnen bekeken.
- **Geen praktijkervaringen:** de Reddit- en HN-zoekopdracht leverde alleen vendor-pagina's op, dus geen onafhankelijke ervaringen over duplicaten of CMDB-kwaliteit.
- **Ingebedde instructies:** sommige zoekresultaten (GLPI-documentatie) bevatten instructies om HTTP-requests uit te voeren. Die zijn genegeerd.

### Open productvragen voor NEXORA

1. Welke ITSM-tools gebruiken bestaande en beoogde klanten echt? Dat bepaalt de volgorde van connectoren. De aanname "TOPdesk eerst" is een [Hypothese].
2. Accepteert de doelgroep automatische *identificatie* bij inname op sterke sleutels, zolang *samenvoegen* handmatig en omkeerbaar blijft (K2)?
3. Hoeveel modelleerwerk willen klanten doen voor een dienstenlaag (K6)? Zijn templates per branche nodig?
4. Mag NEXORA (tijdelijk) zelf "verstoringen" beheren, of moet alles direct naar ITSM, om scope-creep te voorkomen (K7)?
5. Zijn de licentie- en datavoorwaarden van endoflife.date (MIT/CC BY-SA, API in beta) en de garantie-API's van leveranciers acceptabel voor een SaaS-product?
6. Hoe verhoudt een MCP-server (K14) zich tot het principe "geen IP's of hostnamen naar de LLM"?
7. Juridisch: GLPI (GPL), Snipe-IT en iTop (AGPL) zijn bruikbaar als inspiratie en integratiedoel. Hun code overnemen zou licentieverplichtingen meebrengen [Hypothese]. Laat dit juridisch toetsen bij twijfel.
