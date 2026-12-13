# RMM, netwerkdiscovery en source-of-truth/CMDB: concurrentieanalyse voor NEXORA (stand december 2026)

**Legenda bewijsvoering**
- `[n]` = bron n in §6; die pagina heb ik zelf geopend (2026-12).
- `[Z]` = alleen gezien in een samenvatting van de zoekmachine. De pagina zelf heb ik niet geopend, vaak omdat de site een 403 gaf. Behandel dit als minder zeker en verifieer het vóór gebruik. Volgens de opdracht staan die URL's niet in §6.
- `[Hypothese]` = mijn eigen afleiding.
- `[NPD]` = niet publiek gedocumenteerd, of niet aangetroffen in de bronnen die ik geopend heb. Het kan dus wel bestaan.
- Alle prijzen zijn **gezien in 2026-12**, tenzij anders vermeld. Informatie van vóór ~juni 2025 is gemarkeerd als **(ouder dan 18 mnd)**.
- Beperkingen van dit onderzoek: Reddit was niet bereikbaar voor onze fetch-agent (geblokkeerd). G2 en Capterra gaven 403. Het zoekbudget raakte op voordat ik Nederlandse/Europese leveranciers breed kon verkennen (zie §7).

---

## 1. Kernsamenvatting

1. **De markt is in 2026 nog steeds versnipperd in vier kampen. Niemand combineert alle lagen voor SMB/mid-market.**
   - **RMM's** (NinjaOne, Atera, N-able, Datto, Tactical, Level, Syncro) zijn endpoint-gericht. Hun netwerktopologie is zwak:
     - NinjaOne-discovery documenteert geen topologie [12].
     - Datto noemt zijn eigen kaart "visual aid, not a network mapping tool" [15].
     - Atera verkoopt Network Discovery als add-on van $29 per technicus [51].
     - Atera en Syncro integreren Domotz voor netwerkdiepte [41][51].
   - **Netwerk-NMS'en** (Auvik, Domotz, LibreNMS, Netdisco) bouwen L2-topologie uit LLDP/CDP, bridge-MIB en ARP en doen config-back-up. Ze hebben weinig workload/applicatie-context [35][27][56].
   - **Source-of-truth/CMDB/DCIM-tools** (NetBox, Nautobot, Infrahub, i-doit, Device42) hebben rijke datamodellen. Discovery en drift zijn daar een (betaalde) aanbouw: NetBox Assurance is een add-on [7].
   - **ADM-tools** (Faddom, Device42) leiden afhankelijkheden af uit flows en vCenter-data [23][48].
2. **"Intended vs observed" met menselijke goedkeuring is de nieuwe norm aan de bovenkant.**
   - NetBox Assurance (sept 2026) zet afwijkingen in een wachtrij met een before/after-diff. Er wordt niets naar NetBox geschreven zonder reviewer [3].
   - Infrahub gebruikt branches met proposed changes en CI-checks [26].
   - NEXORA's regel "nooit auto-merge, kandidaten pas na acceptatie" zit precies op die lijn. Bij SMB-tools is het zeldzaam: Datto onboardt standaard automatisch [15] en LibreNMS voegt automatisch toe binnen toegestane netten [17]. [Hypothese]
3. **AI en MCP zijn tafelinzet geworden.** Katana AI plus MCP (NinjaOne, okt 2026) [10], Aurora (Auvik, apr 2026) [11], Domotz MCP [2], N-able N-zo plus MCP [34], i-doit ChatCMDB MCP (gratis) [22], Infrahub MCP [26] en Docusnap365 MCP [42]. Het onderscheid zit in governance: RBAC, goedkeuring en kill switch [31][10].
4. **Waar NEXORA zich kan positioneren [Hypothese]:** als "governed infrastructure graph" voor SMB/mid-market. Eén plek voor geaccepteerde inventaris, L2/L3-topologie, workload-afhankelijkheden, impact, risico en monitoring. Daarbij:
   - drift als werkvoorraad;
   - topologie-bewuste alertonderdrukking;
   - NL-first, EU-georiënteerd (NIS2-bewijs zoals Docusnap365 [42]).

   NEXORA kan RMM-remote-acties voorlopig bewust níet doen, en daarmee concurreren op vertrouwen en overzicht in plaats van op "scripts afvuren".
5. **Snelle P0-gaten:**
   - outbound notificaties/PSA-webhooks (Domotz, Auvik en NinjaOne hebben ze standaard [1][35][31]);
   - code-signing en auto-update van de agent (Tactical maakt code-signing zelfs tot sponsor-feature [13]);
   - topologie-bewuste alertonderdrukking (alert-ruis is een terugkerende klacht bij Auvik [Z: G2/Capterra]);
   - een drift/afwijkingen-wachtrij bovenop de bestaande kandidaten-acceptatie.

---

## 2. Platformanalyses

### 2.1 Auvik (diepgaand)

1. **Naam:** Auvik (Auvik Networks, Waterloo, Ontario) [11].
2. **Website:** https://www.auvik.com
3. **Productcategorie:** Cloud-NMS met automatische discovery en topologie, inventaris, config-back-up en lifecycle-data. Daarnaast NetFlow ("Advanced NetFlow"/TrafficInsights), path analysis, server monitoring, syslog en SaaS management (shadow IT/AI) [11][35].
4. **Doelgroep:** MSP's (eigen prijspakketten) en interne IT-teams [6].
5. **Belangrijkste functionaliteiten:**
   - Topologie uit CDP, LLDP, forwarding tables, ARP, IP-toewijzingen en VLAN's, tot op endpoints [35].
   - Inventaris: serienummers, switchpoorten, firmware, VLAN-ID's, IP's, devicetype en hardware-lifecycle (support-contract, beschikbare updates, EoL, garantie) [35].
   - Change history met tijdstempels voor audit [35].
   - Config-back-up met kleurgecodeerde diff en change alerts [36].
6. **Onderscheidende eigenschappen:**
   - Topologie wordt automatisch opgebouwd uit één collector, over meerdere lagen [35].
   - Grote dataset als AI-fundament. Claims: 12M devices, 30k+ modellen, 350M configs en 3,5 mld CLI-commando's [11].
   - AP's, printers, UPS en NAS worden gratis gemonitord en tellen niet mee als billable [6].
7. **Technische architectuur:**
   - Een lichtgewicht lokale collector (SNMP, CDP, LLDP, ARP, vendorprotocollen) stuurt data naar de cloud [35]. Hij is te installeren als Windows-service, OVA, Docker of bash, met uitgaande versleutelde verbindingen [Z: auvik.com discovery-pagina].
   - Discovery-governance:
     - elk nieuw gevonden netwerk geeft een prompt om goedkeuring voor scannen;
     - standaard worden alleen RFC1918-ranges gescand;
     - netwerken worden intern in /24-blokken gescand;
     - met "Don't Scan" stopt nieuwe discovery, maar bestaande devices blijven gemonitord [Z: Auvik support-artikelen].
   - Collector-uitval betekent handmatig terugvallen [Z: Capterra-review].
8. **API en integraties:** Inventaris-sync met ServiceNow, ConnectWise en interne CMDB's, plus export van documentatie [35]. API-details [NPD in geopende bronnen].
9. **Dashboard en UX:** Gekoppelde views (documentatie ↔ topologiekaart ↔ device-dashboard ↔ alerts ↔ config-historie) met zoeken en filteren [35]. In feb 2026 kwam export van TrafficInsights-grafieken naar PDF/SVG [Z: release notes].
10. **Automatisering:**
    - Polling detecteert config-wijzigingen en maakt dan automatisch een back-up. De standaardinterval is 60 minuten, instelbaar [36].
    - Restore is bewust handmatig ("human-in-the-loop"): de admin exporteert de oude versie en past die zelf toe [36].
    - "See, Tell, Do"-framework: "Do" stuurt automatisering aan, maar de safeguards zijn niet beschreven [11].
11. **AI:** Auvik Aurora (29-04-2026) [11]:
    - contextbewuste troubleshooting;
    - alert-prioritering;
    - alert-creatie in natuurlijke taal;
    - vendor-specifieke CLI- en scripthulp;
    - EOL/EOS-signalering;
    - patch- en vervangadvies.

    Volgens de release notes geeft Aurora "troubleshooting guidance… but does not perform automated remediation". NL-alertcreatie is GA sinds sept 2026 en TrafficInsights-flowcorrelatie sinds juli/aug 2026 [Z: Auvik release notes].
12. **Licentie:** Commercieel SaaS.
13. **Prijsmodel (gezien 2026-12):**
    - Per billable device (netwerk-, infrastructuur- en edge-devices), met volumekorting.
    - Onbeperkte gebruikers.
    - Trial van 14 dagen (Basic- en Core-features).
    - Geen publieke bedragen [6].
    - Domotz (concurrent) bevestigt quote-only [43].
14. **Sterke punten:** Snelle, automatische multi-layer kaart [35]. Config-back-up met diff tussen twee willekeurige versies [36]. Lifecycle-data [35]. G2 4,5/5 bij ~380 reviews [Z: G2].
15. **Beperkingen:**
    - Prijs per device is lastig voor kleine MSP's [Z: G2/Capterra-reviews].
    - Valse alerts en misidentificatie. Alerts blijven doorlopen na hergebruik van een IP [Z: G2/Capterra].
    - Geen push-restore [36].
    - Geen endpoint-scripting of patching [Hypothese].
16. **Interessant voor NEXORA:**
    - Goedkeuring per ontdekt netwerk vóór scannen. Dat is vergelijkbaar met NEXORA's admin-goedgekeurde subnetten; NEXORA kan dit uitbreiden naar "nieuw subnet gevonden via ARP/route-tabel → voorstel".
    - Change-getriggerde config-back-up met diff en handmatige restore.
    - "Gratis" devicecategorieën als prijsidee.
    - Lifecycle/EOL als risicobron.
    - Kruisgelinkte views; NEXORA heeft al een tijdlijn en zoekfunctie.
17. **Bronnen:** [6][11][35][36][43]; [Z] zoals vermeld.

### 2.2 Domotz (diepgaand)

1. **Naam:** Domotz (Domotz Pro).
2. **Website:** https://www.domotz.com
3. **Productcategorie:** Cloud-netwerkmonitoring en -beheer met discovery, L2-topologie, remote access, config-back-up en power management [2].
4. **Doelgroep:** MSP's en commerciële integrators (per collector), IT-teams (per site) en residentiële integrators (per huis) [1].
5. **Belangrijkste functionaliteiten:**
   - Automatische discovery met make/model/type.
   - Detectie van devices achter managed switches.
   - Portscans en alerts bij nieuwe devices [2].
   - SNMP v1/v2/v3 OID-monitoring met drempels, TCP-servicechecks, ping RTT/loss, switch-interface-monitoring en monitoring van externe hosts/webapps [2].
   - Config-back-up en -restore voor switches, firewalls en AP's [2].
   - Remote power voor PoE-poorten, UPS, PDU en smart plugs [2].
   - SSH/RDP/VNC remote access en "VPN on demand" [1][2].
6. **Onderscheidende eigenschappen:**
   - **Per-site prijs met onbeperkt aantal devices en gebruikers, zonder feature-gating** [1][43].
   - 16 collector-deploymentopties: Domotz Box, VM, Windows, Linux, NAS, Docker, Raspberry Pi [2].
   - Handmatige topologielinks die automatische detectie overschrijven en persistent blijven [27].
   - Een vendor-gebouwde MCP-server in elk plan [2].
7. **Technische architectuur:**
   - Collector per site of netwerk [1][2].
   - Continue L2/L3-scan met identiteit op MAC-adres, zodat devices "niet verdwijnen of dupliceren bij DHCP-churn" [54].
   - Discovery via SNMP, ICMP en TCP-probes [2].
   - Topologie-eisen: managed switches conform RFC 4188 (bridge-MIB), SNMP en LLDP aan, community string ingesteld in Domotz, switch als Managed Device met SNMP-read [27].
   - Vóór de mapping hangen alle devices onder de gateway, met een "Unknown"-knoop als verdeelpunt [27].
   - Ongemanagede switches/hubs zijn handmatig toe te voegen als entiteit [27].
   - Een volledige refresh duurt 5–30 minuten [27].
   - Hoe met onbekende devices wordt omgegaan (auto-add of goedkeuring) staat niet expliciet beschreven [54]. Afgeleid: auto-add met "new device alert" [2][54]. [Hypothese]
8. **API en integraties:** Publieke API en developer portal. PSA/ticketing, documentatie, switching, firewalls, hypervisors, camera's, UPS en NAS. Het aantal is onduidelijk ("1000+" en "100+") [2]. Webhooks [2]. Domotz zit ingebouwd in Atera ($1,50/device [51]) en Syncro [41].
9. **Dashboard en UX:**
   - Eén dashboard over klanten, sites en agents heen [2].
   - De topologiekaart heeft zoekbalk, minimap, uitklapbare takken, Wi-Fi-links en export naar PNG/SVG/Excel (plus een Visio-instructie) [27].
   - Mobiele app inbegrepen [1].
   - Reviews (deels ouder): kaartlayout niet aanpasbaar, "topology not accurate", lastig overzicht bij ~100 devices, wens tot meer rolgranulariteit [Z: GetApp/Capterra/G2]. De exportfunctie [27] lijkt een oudere klacht over "niet exporteerbaar" te weerleggen.
10. **Automatisering:**
    - Een "Custom Scripting Framework" voor monitoring.
    - Webhooks.
    - **Templates om netwerk- en deviceconfiguraties over sites uit te rollen** [2].
    - Gedeelde alert-routing naar PSA en messaging [2].
11. **AI:** MCP-server in elk plan, met OAuth-consent en RBAC, op dezelfde inventaris als het dashboard [2][54].
12. **Licentie:** Commercieel SaaS.
13. **Prijsmodel (gezien 2026-12):**
    - MSP/integrator: €35 per collector per maand. Bij een termijn van 12 maanden dalen de staffels: €31,50 (5 sites), €28 (10), €25 (50), €22,50 (100), €20 (250) en €17,50 (500+).
    - IT-teams: vanaf €35 per site per maand, 10% korting bij jaarbetaling. Er zijn vijf site-plannen naar aantal netwerkdevices.
    - Residentieel: €20 → €8 per huis.
    - Overige voorwaarden: trial van 14 dagen, geen per-user- of setupfees, alle features in elk plan [1].
    - De Domotz-blog (bijgewerkt sept 2026) noemt $35/site en meldt dat per-device-licenties via sales lopen [43].
    - De help-pagina zegt dat het gratis plan "slechts één managed device" omvat [27].
    - Let op: de pricing-pagina gebruikt door elkaar "per site" en "per collector" [1].
14. **Sterke punten:** Voorspelbare prijs. Brede collector-opties. Combinatie van monitoring, remote access, power cycling en config-back-up. Hoge reviewscores (G2 ~4,8) [Z: G2].
15. **Beperkingen:**
    - Topologie vereist LLDP en bridge-MIB op managed switches [27].
    - Kaartaccuraatheid en -bewerkbaarheid worden bekritiseerd [Z].
    - Geen endpoint-patching of scripting op OS-niveau [Hypothese].
    - VLAN-views op de kaart worden niet genoemd [27].
16. **Interessant voor NEXORA:**
    - **Handmatige link-override die persistent is.** NEXORA's verbindingen worden al na acceptatie vastgelegd. Voeg toe "handmatig vastgezet, niet overschrijven door discovery" en "verouderde link"-status [27].
    - Een "Unknown"-knoop of ongemanagede-switch-entiteit voor gaten in L2-data.
    - MAC-gebaseerde identiteit tegen DHCP-duplicaten (sluit aan op NEXORA's duplicate-signalen).
    - Kaartexport naar PNG/SVG/Excel.
    - Per-site prijsmodel.
    - Power cycling van PoE-poorten als latere, gecontroleerde actie.
17. **Bronnen:** [1][2][27][43][54][41][51]; [Z].

### 2.3 NinjaOne (diepgaand)

1. **Naam:** NinjaOne (voorheen NinjaRMM).
2. **Website:** https://www.ninjaone.com
3. **Productcategorie:** RMM/UEM-platform. Onderdelen: endpointbeheer, patching, remote access, back-up, MDM, documentatie, ticketing, vulnerability management, plus een NMS-uitbreiding voor SNMP/NetFlow [31][39][12].
4. **Doelgroep:** MSP's en interne IT-teams [31][50].
5. **Belangrijkste functionaliteiten:**
   - Agent voor Windows, macOS en Linux [31].
   - Patching van OS's en 14.000+ third-party apps [31].
   - Conditiegebaseerde scripts en automatische remediatie (bijv. gestopte services) [31].
   - Vier remote-access-oplossingen en achtergrond-terminal [31].
   - Network Discovery via een NMS Delegate [12].
   - Vulnerability Management zonder periodieke scans [39].
6. **Onderscheidende eigenschappen:**
   - **Patch Intelligence AI** (alleen Windows) kan auto-goedgekeurde patches terugzetten naar handmatig of afwijzen. Basis: bekende Microsoft-issues of "major reason for concern" (meer failures/rollbacks). Evaluatie elke 6 uur; werkt bij de volgende scan [52].
   - **Server-side vulnerability-detectie** op bestaande telemetrie, zonder scan-load op endpoints (16-03-2026) [39].
   - De mobiele app "NinjaOne Assist" heeft bijna volledige pariteit met de webapp [31].
7. **Technische architectuur:**
   - Agent op endpoints. Discovery draait vanaf een Windows-device met de "NMS Delegate" (service `nmsmanager.exe`), per klant apart [12].
   - Scanbereik: IP's, ranges of subnets, maximaal /20 (4.094 adressen) [12].
   - ICMP-tuning plus SNMP-profilering (twee SNMP-credentialslots), en credentials voor Windows, Telnet en SSH [12].
   - **Toevoegen gebeurt handmatig:** kies "Deployable" devices en converteer naar NMS of unmanaged (dat laatste vereist ITAM). Duplicaten worden gesignaleerd op serienummer en MAC. Een devicerol is verplicht [12].
   - Discovery-jobs worden ingepland (uurlijks t/m maandelijks), met 90 dagen historie [12].
   - Topologie en LLDP worden niet genoemd in de discovery-documentatie [12].
   - NetFlow/sFlow/jFlow/IPFIX-rapportage [Z: NinjaOne marketing].
8. **API en integraties:** Developer API. MCP-connector met OAuth 2.0 [31]. Integraties: CrowdStrike, Intune, SentinelOne, ServiceNow, Splashtop, Azure, Slack, Okta, ConnectWise, Passportal en IT Glue. PSA's: Autotask, ConnectWise, Accelo, SherpaDesk [31].
9. **Dashboard en UX:** Eén console voor de modules [31]. Veel geprezen om gebruiksgemak; minpunten zijn opzegfrictie en support (Trustpilot 2,9/5, n=28) [Z]. MSP-klachten over facturatie bij exit komen van een concurrent (Flamingo) [Z]; behandel ze als bevooroordeeld.
10. **Automatisering:**
    - Policies met condities en automatische remediatie [31].
    - Patch-goedkeuring auto, handmatig of afwijzen, op globaal-, policy- en deviceniveau. Globaal mag alleen de systeembeheerder. NinjaOne zelf adviseert auto-approve te beperken tot kritieke updates of testgroepen [Z: NinjaOne docs-samenvatting]; zie ook [52].
    - "Autonomous Patch Management" (gepatenteerd) [10].
11. **AI:**
    - **Katana AI** (13-10-2026): agentische "AI-technicus". Analyseert telemetrie, historie en alerts, stelt oorzaken en remediatiescripts voor. Klanten keuren acties goed. RBAC is hergebruikt [10].
    - Een **MCP-server** laat externe agents data lezen en acties uitvoeren, onder hetzelfde governance-model [10].
    - Per-AI-controls en een globale **kill switch** [31].
    - AI-samenvattingen van remote-sessie-opnames; browser-extensie-risico [10].
    - Een audit-log voor AI-acties wordt niet expliciet beschreven [10].
12. **Licentie:** Commercieel SaaS (ook een FedRAMP-instantie) [50].
13. **Prijsmodel (gezien 2026-12):**
    - Per device, van **$3,75/maand (≤50 endpoints) tot $1,50/maand (10.000 endpoints)**. De tussenstaffels zijn niet publiek.
    - Geen per-technicusprijs genoemd. Varieert per regio en module.
    - Implementatie, training en support inbegrepen. Trial van 14 dagen. Opzegtermijn 60 dagen [50].
14. **Sterke punten:** Brede RMM-dekking (3 OS'en) [31]. Volwassen patch-governance (approval-niveaus, AI-override) [52]. Mobiele app [31]. Duidelijke AI-governance-taal (RBAC, approval, kill switch) [10][31].
15. **Beperkingen:**
    - Netwerkdiscovery is een scanner met handmatige conversie en documenteert geen topologie [12].
    - Max /20 per job [12].
    - Prijs is niet transparant boven 50 devices [50].
    - Klachten over contract en exit [Z].
16. **Interessant voor NEXORA:**
    - Duplicaatsignalering op serienummer en MAC bij conversie. NEXORA doet dit al en kan het als vertrouwensargument gebruiken.
    - **Patch-intelligence-patroon:** externe signalen kunnen een geplande actie automatisch "terugzetten naar handmatig". Dat past bij NEXORA's automation-voorstellen.
    - Server-side vulnerability-matching op inventaris, zonder scan-load. NEXORA heeft al software-inventaris van de agent.
    - AI-governance met RBAC, approval per actie en kill switch.
17. **Bronnen:** [10][12][31][39][50][52]; [Z].

### 2.4 NetBox (incl. NetBox Labs Cloud/Enterprise, Discovery, Assurance) (diepgaand)

1. **Naam:** NetBox (community) / NetBox Labs (Cloud, Enterprise, Discovery, Assurance, Copilot).
2. **Website:** https://netboxlabs.com · https://github.com/netbox-community/netbox
3. **Productcategorie:** Network source of truth (DCIM + IPAM). Daarnaast commerciële discovery- en drift-producten [44][3].
4. **Doelgroep:** Netwerk- en infrastructuurteams die automatiseren (mid-market tot enterprise) [44].
5. **Belangrijkste functionaliteiten:**
   - DCIM: racks, devices, kabels, stroom, koeling. IPAM: IP's, VLAN's. Ook circuits en VPN's [44].
   - Custom fields en tags, custom scripts, event rules en webhooks, REST API, Jinja2-configrendering, plugins (Branching, Custom Objects) en change logging per request-ID [44].
6. **Onderscheidende eigenschappen:** Het **datamodel** is de feitelijke standaard [Hypothese]. Belangrijkste onderdelen:
   - **Interface** [8]:
     - fysiek of virtueel; alleen fysieke interfaces kunnen bekabeld worden;
     - parent/child (sub-interfaces);
     - bridge (symmetrisch, traceerbaar);
     - LAG (nestbaar, niet direct bekabelbaar);
     - channelization;
     - 802.1Q-modi access, tagged, tagged-all en Q-in-Q, met untagged/tagged VLAN's;
     - VRF, MAC-objecten, PoE (PD/PSE + type), wireless-rol/kanaal/WLAN;
     - "mark connected".
   - **Cable** [9]:
     - A/B-terminatiesets op interfaces, console(server)-poorten, front/rear pass-through-poorten, circuit-terminaties en stroompoorten/outlets/feeds;
     - status Active, Planned of Decommissioning;
     - profielen voor breakout/MPO-shuffle;
     - **cable tracing** volgt het pad door pass-through-poorten tot het eindpunt en toont het hele pad.
   - **Service** [46]: hangt aan een Device, VM of FHRP-group. Heeft port mappings (sinds v4.7; legacy-velden vervallen in v5.0) en optioneel gebonden IP's van de parent.
   - Prefix↔VLAN↔VRF-relaties heb ik in deze sessie niet geopend [Hypothese: prefix koppelbaar aan VLAN/VRF/scope].
7. **Technische architectuur:**
   - Python/Django [44].
   - **Discovery:** orb-agent, een gecontaineriseerde Go-app. Probes via ICMP, TCP, UDP en SSH. YAML-config lokaal of in Git, secrets uit Vault [53].
   - Data → **Diode** (ingest-service) → matching/reconciliatie tegen NetBox [53].
   - **SNMP-backend** [37]:
     - v1, v2c en v3 (authPriv);
     - emit van Device, Interface (incl. LAG-lidmaatschap, switchport-modus, VLAN), IP, MAC, Platform, Manufacturer, Site, VLAN, VirtualChassis, Module/ModuleBay, VRF en Prefix;
     - device-matching op `netbox_id`, asset_tag, serial of naam;
     - **geen LLDP-buren of kabels genoemd**;
     - waarschuwt dat v1/v2c de community naar elk gescand adres stuurt;
     - publieke preview en gNMI-backend in bèta [Z: NetBox-blog].
   - **Assurance** (blog 10-09-2026) [3]:
     - afwijkingen in een wachtrij met before/after-vergelijking;
     - **niets wordt naar NetBox geschreven tot een reviewer goedkeurt**;
     - elke write is auditeerbaar.
   - **Fleet Management** (public preview, SaaS eerst) [3]:
     - agents centraal uitrollen, credentials toekennen en monitoren;
     - wizard voor jobs (type, agents, schema, scope, credential);
     - credentials uit de bestaande vault, pas geleverd bij jobstart;
     - agentstatus **online/offline/stale**; per run status, resultaat en foutreden;
     - agents verbinden uitgaand.
8. **API en integraties:** REST API, webhooks, plugins [44]. Diode als generieke ingest. Ook third-party bronnen kunnen Assurance voeden (2024-aankondiging) [29] **(ouder dan 18 mnd)**.
9. **Dashboard en UX:** Klassieke Django-CRUD-UI met trace-knop voor kabels [9]. De Assurance-console bundelt deviation-review, Discovery-jobs, run-historie en agentvloot [Z: NetBox-docs].
10. **Automatisering:** Custom scripts, event rules en webhooks, configrendering [44]. In Assurance "clear sets of proposed changes" [30]. De oorspronkelijke visie noemt ook getriggerde automatische remediatie [29].
11. **AI:** NetBox Copilot. Cloud-plannen noemen "AI Data Governance": bring-your-own-model, data-soevereiniteit en retentie. Write-tools zijn "coming soon" [7].
12. **Licentie:** NetBox Apache-2.0 (22,1k sterren) [44]. Orb-agent Apache-2.0 [3]. Assurance, Fleet en Cloud zijn commercieel [3][7].
13. **Prijsmodel (gezien 2026-12):**
    - Cloud Starter, Professional en Premium: allemaal "Contact Sales", single-tenant.
    - **Assurance is een add-on op alle plannen**, met retentie van 90 dagen/1 GB (Starter) tot 1 jaar/10 GB (Premium) [7].
    - Of er een gratis cloud-tier is, is onduidelijk ("Start for free"-knop zonder details) [7].
14. **Sterke punten:** Diep en bewezen datamodel [8][9][46]. Kabeltracing [9]. Een open ecosysteem. Assurance is het helderste "intent vs observed"-product met reviewer-gate [3].
15. **Beperkingen:**
    - Discovery en Assurance zijn betaald of in preview [3][7].
    - De SNMP-backend levert (nog) geen topologie/kabels [37].
    - Geen monitoring/alerting van prestaties [Hypothese].
    - UI is data-entry-zwaar [Hypothese].
16. **Interessant voor NEXORA:**
    - **Kopieer het deviation-queue-patroon:** before/after-diff per attribuut, een reviewer-gate en een audit van elke write. NEXORA's kandidaten-acceptatie kan uitgroeien tot attribuut-drift (firmware, VLAN op poort, nieuwe of verdwenen buur).
    - **Agentstatus "stale"** is vergelijkbaar met NEXORA's "unknown bij stille collector".
    - Credentials pas bij jobstart leveren.
    - Interface- en Cable-modellering (LAG, sub-interfaces, VLAN-modus, pass-through/patchpanelen) als referentie voor NEXORA's fysieke verbindingen.
    - Service-model (poort/protocol + IP-binding) voor NEXORA's workloads en afhankelijkheden.
17. **Bronnen:** [3][7][8][9][29][30][37][44][46][53]; [Z].

### 2.5 Device42 (Freshworks) (diepgaand)

1. **Naam:** Device42, "a Freshworks company". De capabilities zijn nu ook native in Freshservice ITAM [4][48].
2. **Website:** https://www.device42.com
3. **Productcategorie:** Discovery, CMDB, ADM, DCIM, IPAM, softwarelicenties en cloud-migratie [48].
4. **Doelgroep:** Datacenter- en hybride-IT-organisaties (mid-market/enterprise). Steeds meer Freshservice-klanten [4][48].
5. **Belangrijkste functionaliteiten:**
   - Agentless discovery, van mainframe tot containers. Cloud-inventaris (AWS, Azure).
   - Storage, software-licenties (gevonden vs gekocht), SSL-certificaten, password management.
   - DCIM: serverruimte-lay-outs, rackdiagrammen, **patchpanel-kabelbeheer**, spare parts, stroom/thermiek en CO₂ [48].
6. **Onderscheidende eigenschappen:**
   - Ingebouwde ADM en "Affinity Automatic Move Groups" voor migratieplanning [48].
   - DCIM tot op stroom en CO₂ [48].
   - Zeer brede discovery-matrix [28].
7. **Technische architectuur:**
   - Main Appliance plus **Remote Collector** (lichte VM in een afgeschermd segment, per job te kiezen) plus Windows Discovery Service voor WMI (met retries) [28].
   - Discoverytypes [28]:
     - SNMP v1/v2c/v3: devices, subnets/VLAN's, IP↔MAC, **MAC↔switchpoort**, poortstatus;
     - UPS/PDU/sensoren, blades/UCS;
     - cloud (AWS, Azure, GCP, Alibaba, DigitalOcean, Linode, OpenStack);
     - DNS-zone-transfer;
     - Windows via WMI, Linux/UNIX via SSH, Hyper-V via WinRM; VMware, Xen, oVirt, RHV, KVM;
     - IPMI/BMC; IBM i en z/OS;
     - ping sweep (ook een Nmap-tool); agent- en offline-agent-discovery; Chef/Puppet-sync.
   - Sidebar noemt ook NetFlow, certificaten, storage, load balancers, databases, SaaS en SCCM [28].
   - **Hoe deduplicatie en merge werken staat niet op de pagina** [28] [NPD].
8. **API en integraties:** Open REST API. 30+ integraties, o.a. Freshservice, ServiceNow, Jira/JSM, PagerDuty, Splunk, Zendesk, SCCM, LAPS en Intune [48].
9. **Dashboard en UX:** "Insights+"-dashboards en real-time rapportage [48]. Reviews zijn wisselend: certificaten en discovery verbeterd, ADM "still needs work" (PeerSpot, feb 2026); G2 4,7 [Z].
10. **Automatisering:** Continue discovery die de CMDB voedt. In Freshservice zijn afhankelijkheden zichtbaar in incident- en change-workflows ("welke services kunnen geraakt worden") [4].
11. **AI:** **InsightsAI** (natuurlijke taal → SQL) en **EnrichAI** (CI-data normaliseren en verrijken met AI en externe bronnen) [48]. Freshworks positioneert de discovery-data als fundament voor "agentic AI IT workflows", zonder details [4].
12. **Licentie:** Commercieel; on-prem appliance en SaaS [Z: Virima-vergelijking].
13. **Prijsmodel:**
    - Geen officiële prijs gevonden.
    - Aggregators noemen $20/$36 "per user per year, billed per device" (inconsistent) [Z: Capterra].
    - Een concurrent schat ~$1.449/jr (1–100 devices) tot ~$9.999/jr (1.001–2.500) [Z: Virima, bevooroordeeld].
    - Freshservice ITAM-prijzen zijn niet gepubliceerd [Z].
14. **Sterke punten:** Breedste discovery en DCIM in dit veld [28][48]. MAC↔switchpoort-mapping [28]. Migratie- en affinity-groepen [48].
15. **Beperkingen:**
    - Standalone toekomst onzeker: bestaande klanten migreren "phased" in 2026 en begin 2027 naar de Freshservice-oplossing [4].
    - ADM-kwaliteit wisselend [Z].
    - Zwaar, enterprise-gericht [Hypothese].
16. **Interessant voor NEXORA:**
    - "Affinity groups" (automatisch samenhangende servers en services groeperen) als voorstel-mechanisme bovenop NEXORA's afhankelijkheden.
    - Impact in change-workflows.
    - MAC↔switchpoort uit SNMP-FDB als L2-bron.
    - Certificaten-discovery als risicobron.
    - De Remote-Collector-per-segment-architectuur is vergelijkbaar met NEXORA's collector-rol.
17. **Bronnen:** [4][28][48]; [Z].

### 2.6 Faddom (diepgaand)

1. **Naam:** Faddom (voorheen VNT).
2. **Website:** https://faddom.com
3. **Productcategorie:** Agentless application dependency mapping (ADM) [23].
4. **Doelgroep:** Infra- en cloud-teams die migratie, security-segmentatie of documentatie doen [Hypothese op basis van [23]].
5. **Belangrijkste functionaliteiten:**
   - Mapt servers, VM's, cloud-resources, Kubernetes-services en "elke applicatie met een IPv4-adres" [23].
   - Service Discovery: lijst van draaiende processen [23].
   - Configuratie-, CVE- en software-inventaris via de API [23].
   - Rightsizing (VMware via 30 dagen vCenter-data; elders ~2 weken data nodig) [23].
6. **Onderscheidende eigenschappen:**
   - **Geen credentials of agents nodig.** Passief uit verkeersdata, read-only, geen firewallwijzigingen [23].
   - Kan offline en in air-gapped omgevingen draaien [23].
   - Data blijft bij de klant [23].
7. **Technische architectuur:**
   - OVA op basis van Oracle Linux 9 [23].
   - Bronnen: NetFlow (v5/6/7/9), IPFIX, sFlow, cloud flow logs (Azure NSG flow logs vereist) of packet capture via de "Faddom Sensor". vCenter-API's, Hyper-V via sFlow, SNMPv3 voor netwerkapparaten en load balancers, Nutanix AHV-API [23].
   - Agent alleen als fallback voor fysieke servers [23].
   - Beperkingen [23]:
     - geen drill-down in processen per VM;
     - geen zicht op databases die op andere servers draaien;
     - SSL-certificaten alleen met full capture;
     - DB-encryptie AES-128 t/m 2025.1, AES-256 vanaf 2025.2 **(versiehistorie 2025)**.
8. **API en integraties:** REST API voor kaarten, afhankelijkheden, config/CVE en software-export, en voor het triggeren van taken. "Particularly suited" voor ServiceNow en CMDB's. Notificaties via SMTP [23].
9. **Dashboard en UX:** Kaartgericht. Reviewers melden dat kaarten met duizenden services moeilijk navigeerbaar blijven, en dat NetFlow/sFlow-configuratie niet overal wordt geaccepteerd [Z: G2/AWS-reviews].
10. **Automatisering:** Taken triggeren via API [23]. Verder [NPD].
11. **AI:** "Compass AI": queries gaan naar Faddom-servers, die DB-queries teruggeven die lokaal draaien. "Lighthouse" obfusceert data; verwerking op GCP [23]. Volgens een concurrent een betaalde add-on [Z].
12. **Licentie:** Commercieel; Community-editie gratis [Z].
13. **Prijsmodel:**
    - Configurator, quote via een call [5].
    - Licentie per server. Servers boven de limiet verschijnen op de kaart met beperkte info; VDI telt als server [23].
    - Aggregators: Community gratis (≤50 servers); Standard ~$20k/jr en Pro ~$36k/jr (G2). Andere listings geven tegenstrijdige maandbedragen [Z].
    - Trial van 14 dagen [5].
14. **Sterke punten:** Snel inzicht zonder credentials. Veilig verkoopbaar aan security-teams. Hybride (on-prem, cloud, K8s) [23].
15. **Beperkingen:**
    - Ziet alleen wat in flows zichtbaar is.
    - Granulariteit lager bij versleuteld verkeer [Z].
    - Geen L2-topologie, monitoring of patching [Hypothese].
    - Prijs hoog voor SMB [Z].
16. **Interessant voor NEXORA:**
    - **Flow-gebaseerde afhankelijkheidskandidaten.** NEXORA heeft al afhankelijkheden en impactanalyse maar vult die handmatig. De collector kan NetFlow/sFlow ontvangen en "voorgestelde afhankelijkheid (server A → B:5432, 3.214 flows/7d)" aanmaken die pas na acceptatie telt, net als nu bij buren.
    - "Servers boven de limiet blijven zichtbaar met beperkte info" als licentie-UX.
    - De dataresidency- en air-gap-boodschap.
17. **Bronnen:** [5][23]; [Z].

### 2.7 Atera

1. **Naam:** Atera.
2. **Website:** https://www.atera.com (403 voor fetch).
3. **Productcategorie:** RMM + PSA/ticketing + AI ("agentic AI platform") [51].
4. **Doelgroep:** MSP's en interne IT-afdelingen (aparte prijskaarten) [51].
5. **Belangrijkste functionaliteiten:** RMM, patching en remote access (Splashtop/AnyDesk), ticketing en serviceportaal [51]. Network Discovery als add-on [51].
6. **Onderscheidende eigenschappen:** **Per technicus met onbeperkt aantal endpoints** [51]. AI Copilot zit sinds 1 juni 2026 standaard in elk plan [51].
7. **Technische architectuur:**
   - Windows-agent. Mac/Linux pas vanaf het MSP-plan "Growth" [51].
   - Network Discovery draait op Nmap, alleen vanaf een Windows-agent en alleen on-prem [Z: Atera-productpagina/support].
   - SNMP-devices die niet v1/"public" gebruiken verschijnen als werkstation [Z: Atera support].
   - Optie om SNMP-devices automatisch te monitoren met templates op basis van model [Z].
   - AI Copilot genereert OID's [Z].
8. **API en integraties:** Marketplace van add-ons, o.a. Domotz $1,50/device, Acronis, Emsisoft, Bitdefender, Splashtop en Keeper [51].
9. **Dashboard en UX:** G2 ~4,6 bij ~1.200 reviews. Terugkerende klachten: betrouwbaarheid van remote access, traagheid bij grote aantallen devices, agents ten onrechte offline [Z: G2/Capterra].
10. **Automatisering:** Scripts en IT-automatiseringsprofielen [NPD in geopende bronnen].
11. **AI:** Copilot (technicusassistent, gebundeld). **Robin** is een autonome eindgebruikersagent, betaalde add-on per eindgebruiker, alleen jaarcontract; community noemt ~$20/user/mnd, niet bevestigd [51].
12. **Licentie:** Commercieel SaaS.
13. **Prijsmodel (gezien 2026-12; bron is een Atera-concurrent [51]):**
    - MSP: Pro $129/$139, Growth $159/$189, Power $209/$249 (jaar/maand per technicus); Superpower op offerte.
    - IT: Professional $149/$169, Expert $189/$229, Master $219/$269; Enterprise op offerte.
    - Network Discovery **+$29/technicus/mnd**, gebundeld alleen in de top-tiers.
    - Prijswijziging aangekondigd 28-04-2026, effectief 01-06 (maandelijks) en 28-07-2026 (jaarlijks) [51].
14. **Sterke punten:** Voorspelbare kosten bij veel endpoints. All-in-one RMM+PSA. Lage instap [51].
15. **Beperkingen:**
    - Discovery is zwak: Nmap, SNMP v1, alleen Windows [Z].
    - Geen topologie [NPD].
    - Klachten over remote access en agents [Z].
    - Prijsverhogingen voor legacy-accounts [51].
16. **Interessant voor NEXORA:**
    - Bewijs dat RMM's netwerkdiepte uitbesteden (Domotz-add-on) [51]. NEXORA kan juist dat gat vullen.
    - "Copilot gratis, autonome agent betaald" als AI-monetisatiepatroon.
17. **Bronnen:** [51]; [Z].

### 2.8 N-able N-central / N-sight

1. **Naam:** N-able N-central (UEM/RMM, voor grotere MSP's) en N-sight (lichtere variant) [14][34].
2. **Website:** https://www.n-able.com
3. **Productcategorie:** RMM/UEM plus security (EDR/XDR/MDR, Cove-back-up) [34].
4. **Doelgroep:** MSP's en IT-afdelingen. N-central voor complexe omgevingen, N-sight voor snel starten [14][Z].
5. **Belangrijkste functionaliteiten:**
   - AI-versnelde patching en vulnerability management.
   - Drag-and-drop Automation Manager met "honderden templates en monitors".
   - Geautomatiseerde onboarding en discovery.
   - Shadow-AI-zichtbaarheid. Audit logging. CMMC 2.0-controls [34].
   - Remote control via het aparte product Take Control [34].
6. **Onderscheidende eigenschappen:** Topologiekaarten in drie soorten: **fysiek** (kabels, hardware), **logisch** (subnets, routing) en **functioneel** (applicatieverkeer), met geplande herscans [14].
7. **Technische architectuur:** Agent plus probe [Hypothese]. Discoveryprotocollen staan niet op de mapping-pagina [14] [NPD]. Cloud of on-prem [NPD in geopende bronnen].
8. **API en integraties:** "Deep integrations" en een MCP-server die AI-tools met live N-central-data verbindt [34].
9. **Dashboard en UX:** [NPD in geopende bronnen].
10. **Automatisering:**
    - Automation Manager [34].
    - Patch "Automatic Approval Rules" met volgorde-precedentie: een decline-regel vóór approve-all [Z: N-able docs].
11. **AI:** **N-zo**: beantwoordt vragen en signaleert risico's. Prioriteert vulnerabilities naar "verified remediation". MCP-server [34].
12. **Licentie:** Commercieel.
13. **Prijsmodel:** Op offerte. Varieert naar product, technici, endpoints en modules [Z]. Geen publieke prijzen gevonden (gezien 2026-12).
14. **Sterke punten:** Volwassen MSP-RMM met security-stack en compliance (CMMC) [34]. Drie kaarttypes [14].
15. **Beperkingen:** Topologie-documentatie is marketingniveau [14]. Complexiteit [Hypothese]. Geen transparante prijs [Z].
16. **Interessant voor NEXORA:**
    - Het onderscheid fysieke, logische en functionele kaart sluit aan op NEXORA's fysieke/logische verbindingen plus afhankelijkheden. Maak er drie expliciete kaart-presets van.
    - Patch-goedkeuringsregels met precedentie als model voor NEXORA-automatiseringsregels.
17. **Bronnen:** [14][34]; [Z].

### 2.9 Datto RMM (Kaseya)

1. **Naam:** Datto RMM (Kaseya). Ook onderdeel van Kaseya 365 Endpoint [16][38].
2. **Website:** https://www.datto.com / https://www.kaseya.com
3. **Productcategorie:** Cloud-RMM [15].
4. **Doelgroep:** MSP's [Hypothese].
5. **Belangrijkste functionaliteiten:** Agentbeheer, netwerkdiscovery via "Network Node", SNMP-monitoring, onboarding van gevonden devices en een topologiekaart [15].
6. **Onderscheidende eigenschappen:**
   - Device-identificatie via **DHCP-fingerprinting** [15].
   - Sinds mei 2026 meerdere network nodes per site en een apart beheer van custom subnets met validatie [16].
7. **Technische architectuur** [15]:
   - De **network node** is een gemanaged Windows-, macOS- of Linux-device.
   - **Linux-nodes kunnen niet scannen.**
   - Eigen subnet: alleen RFC1918, device moet IP+MAC hebben en op ping reageren.
   - Extra subnets: TCP 22/80/8080/443 moet lukken, en er moet al een SNMP-router/switch in dat subnet ontdekt zijn.
   - **Topologie vereist RFC 1493 en RFC 4363 (bridge-MIB / Q-BRIDGE)**. De kaart is "solely a visual representation… not to be taken as a network mapping tool".
   - Devices met dubbele MAC verschijnen maar één keer.
   - Een DHCP-server is geen geschikte node (UDP 67).
   - Na een wijziging van de encryptiesleutel wachten nodes op goedkeuring.
8. **API en integraties:** Onderdeel van het Kaseya-ecosysteem (Autotask PSA, IT Glue) [Hypothese]. Help-pagina's op een Autotask-domein [15].
9. **Dashboard en UX:** De pagina "Network Discovery" heet nu "Network", met een tab "Network Nodes" voor status en toewijzing (18-05-2026) [16]. CSV-export max 500 rijen [15].
10. **Automatisering:**
    - **Sites onboarden standaard automatisch** Windows-, macOS- en SNMP-devices. Dat is uit te zetten [15].
    - Windows-deploy via admin-share vereist tijdelijk afgezwakte security [15].
    - Checks op nieuwe devices 3× per dag, met e-mail [15].
11. **AI:** [NPD in geopende bronnen].
12. **Licentie:** Commercieel.
13. **Prijsmodel:**
    - Op offerte.
    - Kaseya 365-klanten mogen sinds 09-04-2026 onbeperkt devices toevoegen; overschrijding wordt automatisch gefactureerd [38].
    - Schattingen $1,25–$5 per endpoint per maand [Z: SuperOps-blog, concurrent].
14. **Sterke punten:** Brede onboarding-flow [15]. DHCP-fingerprinting [15]. Node-beheer [16].
15. **Beperkingen:**
    - De topologie is door de vendor zelf gediskwalificeerd als mappingtool [15].
    - Afhankelijk van bridge-MIB.
    - Auto-onboarding staat standaard aan, wat governance-risico geeft [Hypothese].
    - Linux-nodes scannen niet [15].
16. **Interessant voor NEXORA:**
    - DHCP-fingerprinting als extra classificatiesignaal.
    - "Key change → node moet opnieuw goedgekeurd worden" als agent-veiligheidsmechanisme. Relevant voor NEXORA's enrollment tokens.
    - Expliciete eisen per subnet: voorkomt "lege" discovery.
    - Contrast met auto-onboarding als verkoopargument.
17. **Bronnen:** [15][16][38]; [Z].

### 2.10 Tactical RMM (source-available)

1. **Naam:** Tactical RMM (AmidaWare LLC) [33].
2. **Website:** https://docs.tacticalrmm.com
3. **Productcategorie:** Self-hosted RMM [32].
4. **Doelgroep:** Kleine MSP's en IT-teams die zelf hosten [Hypothese].
5. **Belangrijkste functionaliteiten** [32]:
   - Remote desktop (MeshCentral), real-time remote shell, bestandsbrowser, registry-editor, event logs, services.
   - Scripts in bash, batch, PowerShell, Python, Nushell en Deno.
   - Windows-patchbeheer.
   - Checks (CPU, disk, geheugen, services, scripts, event logs) met e-mail-, sms- en webhook-alerts.
   - Software via Chocolatey. Inventaris. Automation policies. SNMP-checks. API.
6. **Onderscheidende eigenschappen:** Gratis en self-hosted. Brede scripttaalsupport [32].
7. **Technische architectuur:** Django-server, Vue-frontend, **Go-agent** en MeshCentral-integratie [32]. Agent-OS [32]:
   - Windows 7 t/m 11 en Server 2008 R2 t/m 2025;
   - Linux met systemd;
   - macOS (Intel en Apple Silicon).
8. **API en integraties:** API, webhooks [32]. MeshCentral [13].
9. **Dashboard en UX:** [NPD].
10. **Automatisering:** Automation policies en een task runner (Windows Task Scheduler) [13][32].
11. **AI:** [NPD].
12. **Licentie:** **Tactical RMM License 1.0 (2022), uitdrukkelijk "not an open-source software license"** **(ouder dan 18 mnd)** [33].
    - Toegestaan: gebruik voor eigen netwerken en die van klanten.
    - Verboden zonder toestemming: als SaaS of managed hosting aanbieden, of installatiediensten verkopen.
    - Afgeleide werken die je verspreidt moeten hun broncode publiceren [33].
13. **Prijsmodel:**
    - Software gratis.
    - **Code-signed agents, Mac/Linux-agents, rapportage en SSO alleen voor sponsors** (minimaal Tier 1, één token per self-hosted instance) [13][32].
    - In 2021 was het minimum $50/mnd [Z] **(ouder dan 18 mnd)**.
14. **Sterke punten:** Rijke remote-toolset. Go-agent. Self-hosted controle [32].
15. **Beperkingen:**
    - Geen discovery of topologie [NPD].
    - Licentiebeperkingen voor MSP-dienstverlening [33].
    - Zonder sponsoring geen code-signing, met AV-false-positives als gevolg [13].
16. **Interessant voor NEXORA:**
    - **Bevestigt dat code-signing van een Go-agent een kern-vertrouwensfeature is.** Zelfs een open project maakt het tot betaalde feature, omdat OV-signing "duizenden dollars per jaar" kost [13]. NEXORA's unsigned Go-agent is een adoptierisico.
    - De agent-OS-matrix als benchmark.
17. **Bronnen:** [13][32][33]; [Z].

### 2.11 Nautobot

1. **Naam:** Nautobot (gestuurd door Network to Code) [20].
2. **Website:** https://docs.nautobot.com · https://github.com/nautobot/nautobot
3. **Productcategorie:** Network source of truth plus automatiseringsplatform [20][47].
4. **Doelgroep:** Enterprises met complexe netwerken [47].
5. **Belangrijkste functionaliteiten:**
   - Locaties en racks, devices en interfaces, IP-ruimte, VLAN's, circuits en kabels [20].
   - Custom fields, **user-defined relationships** en data-validatieregels [47].
   - Jobs (on-demand of gepland, met permissies, logging en goedkeuring) [20].
   - REST, GraphQL, webhooks en native Git [47].
6. **Onderscheidende eigenschappen (Nautobot 3.0, dec 2025)** [21]:
   - UI op Bootstrap 5, Ctrl+K-zoeken met filters en Saved Views.
   - **Data Validation Engine in core** plus een Data Compliance-job op bestaande objecten.
   - **Approval Workflows (multi-stage) voor jobs.**
   - Load-balancer- en VPN-modellen.
   - Commerciële "Version Control" (Dolt, Git-achtig branchen), Early Access en alleen in Nautobot Cloud.
   - ECharts-dashboards en een Ansible Automation-app.
7. **Technische architectuur:** Django-gebaseerd (fork-lineage van NetBox) [Hypothese]. Apps-framework [20].
8. **API en integraties:** REST, GraphQL, Python SDK (pynautobot) en Ansible [20].
9. **Dashboard en UX:** Zie 6 [21].
10. **Automatisering:** Apps zoals Golden Config (config-back-up, compliance, intended configs), Device Onboarding, SSoT, Device Lifecycle en Firewall Models [47]. Releases t/m mei 2026 [Z: NTC-maandoverzichten].
11. **AI:** "NautobotAI" in de site-navigatie; niet beschreven in 3.0-release [21] [NPD].
12. **Licentie:** Apache-2.0 (1,7k sterren) [47]. Cloud en Version Control zijn commercieel [21].
13. **Prijsmodel:** Core gratis. Nautobot Cloud op offerte [21] [NPD-bedragen].
14. **Sterke punten:** Governance (validatie, job-goedkeuringen). App-ecosysteem met Golden Config [21][47].
15. **Beperkingen:** Vereist automatiseringsvaardigheden [Hypothese]. Geen monitoring.
16. **Interessant voor NEXORA:**
    - **Data-validatieregels plus een compliance-job op bestaande records.** Voorbeelden: "elke server moet een locatie hebben", "hostname volgt patroon". Dat zijn direct bronnen voor NEXORA's risk/findings-register.
    - Multi-stage approvals voor automatisering.
    - User-defined relationships als flexibel relatiemodel.
17. **Bronnen:** [20][21][47]; [Z].

### 2.12 i-doit

1. **Naam:** i-doit (DE; prijzen excl. 19% btw) [22].
2. **Website:** https://www.i-doit.com
3. **Productcategorie:** CMDB / IT-documentatie, met cloud-ITAM-variant "i-doit up" [22].
4. **Doelgroep:** Mid-market en publieke sector in DACH [Hypothese].
5. **Belangrijkste functionaliteiten:** Objectgebaseerde documentatie (computers, monitoren, telefoons…). Add-ons. Document management. Multi-tenant (extra tenants betaald) [22].
6. **Onderscheidende eigenschappen:** **ChatCMDB-add-on (MCP-server) gratis** [22]. Koppeling met JDisc Discovery en een eigen PATCH MANAGER-product [22]. Vaak gecombineerd met JDisc voor import [Z].
7. **Technische architectuur:** On-prem en cloud [22]. Discovery via partner/JDisc [22].
8. **API en integraties:** API [Z]. Partner-add-ons op offerte [22].
9. **Dashboard en UX:** [NPD].
10. **Automatisering:** [NPD].
11. **AI:** ChatCMDB via MCP [22].
12. **Licentie:** Commercieel. De open edition wordt niet genoemd op de licentiepagina [22].
13. **Prijsmodel (gezien 2026-12; de pagina toont twee tabellen met verschillende bedragen):**
    - Small (<1.000 objecten) €619 of €989/jr.
    - Medium (≤5.000) €1.254 of €2.004.
    - Large (≤10.000) €2.285 of €3.655.
    - Flex op aanvraag.
    - Add-ons €301–€1.852/jr. Extra tenant €14,40–€104.
    - Onbeperkte gebruikers. Trial van 30 dagen [22].
14. **Sterke punten:** Lage, voorspelbare prijs per objectaantal. EU-leverancier. Gratis MCP [22].
15. **Beperkingen:** Geen eigen discovery of monitoring [22]. Prijspagina inconsistent [22].
16. **Interessant voor NEXORA:**
    - Prijs per objectaantal met onbeperkte gebruikers.
    - Gratis MCP als adoptiehefboom.
    - EU/DACH-positionering als referentie voor NL-first.
17. **Bronnen:** [22]; [Z].

### 2.13 LibreNMS

1. **Naam:** LibreNMS.
2. **Website:** https://www.librenms.org · https://github.com/librenms/librenms
3. **Productcategorie:** Open-source auto-discovering NMS (PHP/MySQL/SNMP) [49].
4. **Doelgroep:** Netwerkbeheerders, ISP's, homelab [Hypothese].
5. **Belangrijkste functionaliteiten:** SNMP-polling, alerting, billing-scripts [49]. Netwerkkaarten [56]. Device-afhankelijkheden [57].
6. **Onderscheidende eigenschappen:**
   - **Auto-discovery via xDP (CDP/LLDP/FDP), OSPF/OSPFv3 en BGP-peers (standaard aan), ARP (standaard uit) en SNMP-netwerkscan** [17].
   - **Alertonderdrukking via parent-afhankelijkheden** [57].
7. **Technische architectuur** [17]:
   - Discovery elke 6 uur; nieuwe devices binnen 5 minuten.
   - Alleen auto-add binnen toegestane `nets`, met uitsluitingen.
   - Devices worden op reverse-DNS-naam toegevoegd (op IP alleen als dat aan staat).
   - **Uniciteit op sysName, standaard** (`allow_duplicate_sysName` optioneel).
   - SNMP v1, v2c en v3 gemengd, credentials als secrets.
   - Over een handmatige goedkeuringsstap zegt de pagina niets.
8. **API en integraties:** [NPD in geopende bronnen; API bestaat waarschijnlijk, Hypothese].
9. **Dashboard en UX:** Globale kaart, device-group-kaarten en een buren-kaart per device. Bronnen voor de kaart zijn xDP en MAC/ARP-matching. De globale kaart wordt traag bij grote netwerken [56].
10. **Automatisering:** Dependencies worden **handmatig** ingesteld: per device, via een overzichtspagina of in bulk. Als alle parents down zijn, worden er geen alerts voor de kinderen verstuurd: "één alert per parent in plaats van honderden" [57].
11. **AI:** [NPD].
12. **Licentie:** GPL-3.0 met een uitzondering voor gebundelde software. 5,1k sterren [49].
13. **Prijsmodel:** Gratis.
14. **Sterke punten:** Brede vendorsupport [49]. L3-discovery via routingprotocollen [17]. Alertonderdrukking [57].
15. **Beperkingen:** Grote kaarten traag [56]. Dependencies niet automatisch uit topologie [57]. Geen endpoint-agent [Hypothese].
16. **Interessant voor NEXORA:**
    - **Automatiseer wat LibreNMS handmatig doet.** NEXORA heeft geaccepteerde fysieke verbindingen en afhankelijkheden, dus parent/child kan daaruit afgeleid worden. Dan volgt "één root-alert plus onderdrukte kinderen", gekoppeld aan de impactanalyse.
    - OSPF/BGP-buren als L3-discoverybron.
    - sysName-uniciteit als extra duplicaatsignaal.
17. **Bronnen:** [17][49][56][57].

### 2.14 Netdisco

1. **Naam:** Netdisco.
2. **Website:** https://netdisco.org · https://github.com/netdisco/netdisco
3. **Productcategorie:** Open-source netwerkbeheertool voor L2-inventaris en -lokalisatie [18].
4. **Doelgroep:** Campus- en enterprise-netwerkteams, "small to very large" [18].
5. **Belangrijkste functionaliteiten:**
   - **Machine vinden op MAC of IP en zien op welke switchpoort hij hangt.**
   - **Historie van IP's en locaties.**
   - **Poortbeheer: poort uitzetten, VLAN of PoE wijzigen** [18][19].
   - Inventaris op model, vendor en software. Netwerkdiagrammen. API [18][19].
6. **Onderscheidende eigenschappen:** Node-historie (waar zat dit MAC-adres wanneer) en actieve switchpoortcontrole [18][19].
7. **Technische architectuur:** Perl/Python, PostgreSQL, ingebouwde webserver, backend-daemon, CLI en YAML-config. Verzamelt via SNMP, CLI of device-API's [18]. LLDP/CDP niet expliciet genoemd op de geopende pagina's [NPD; Hypothese: wel gebruikt voor topologie].
8. **API en integraties:** API voor zoeken en ophalen [19].
9. **Dashboard en UX:** [NPD].
10. **Automatisering:** Poortacties [18].
11. **AI:** Geen.
12. **Licentie:** BSD-3-Clause [18]. Laatste release-datum niet zichtbaar [18].
13. **Prijsmodel:** Gratis.
14. **Sterke punten:** Snelle "waar zit dit apparaat"-zoekfunctie. Historie [19].
15. **Beperkingen:** Smalle scope. Geen monitoring of alerting [Hypothese].
16. **Interessant voor NEXORA:**
    - **"Waar hangt dit apparaat"-zoekfunctie plus MAC/IP-historie**, voor incidentonderzoek en security.
    - Past bij NEXORA's globale zoekfunctie en tijdlijn.
    - Poortacties pas veel later en alleen met goedkeuring.
17. **Bronnen:** [18][19].

---

## 3. Ontdekte minder bekende en opkomende tools

**Infrahub (OpsMill)**, https://github.com/opsmill/infrahub

- **Categorie:** Schema-first source of truth op een **Neo4j-graph** [26].
- **Kenmerken:**
  - **branches, diff, proposed changes met peer review en CI-checks die een merge kunnen blokkeren** [26];
  - generators en transforms (Jinja2/Python) die artefacten zoals configs versioneren [26];
  - GraphQL en REST, Git, Ansible en Nornir [26];
  - **Infrahub Sync** voor federatie met NetBox, Nautobot en IP Fabric [26];
  - **MCP-server en "Infrahub Skills"** voor AI-agents [26].
- **Licentie:** Apache-2.0. Enterprise voegt HA, geavanceerde RBAC en SLA toe [26].
- **Adoptie:** 558 sterren [26]. Laatste versie die ik zag: 1.11 [Z].
- **Interessant voor NEXORA:** "Proposed change met diff en checks" als UX voor geplande wijzigingen, en de graph als natuurlijk model voor impact [Hypothese].

**NetAlertX**, https://github.com/jokob-sk/NetAlertX

- **Categorie:** Self-hosted asset discovery en "unauthorized device"-detectie voor homelab, IT en MSP [24].
- **Discovery-bronnen:** arp-scan, Pi-hole, DHCP-leases, UniFi en SNMP-router-imports via plugins [24].
- **Overig:**
  - **workflows** voor categorisering en opschoning;
  - IPAM-drift;
  - Sync Nodes voor multi-site;
  - 80+ notificatiekanalen via Apprise, webhooks, Home Assistant en Prometheus-export [24].
- **Licentie en adoptie:** GPL-3.0, ~7,5k sterren [24].
- **Interessant voor NEXORA:** DHCP-lease- en UniFi-import als extra kandidaatbronnen. Apprise-achtige brede notificatie.

**Level**, https://level.io

- **Categorie:** Moderne RMM [25].
- **Prijs:** **$2/device/mnd, eerste 10 devices gratis**, maandelijks op piekaantal, enterprise >2.000 [25]. Over een gratis plan zijn er tegenstrijdige claims [Z].
- **Kenmerken:**
  - automations, scripting met live output, patching per groep, browser-remote control;
  - **CLI `lvl` die ook door een coding agent te gebruiken is**;
  - SSO, MFA, rollen en activity trail;
  - integraties met PSA en documentatie [25].
- **Wat ontbreekt:** Netwerkdiscovery wordt niet genoemd [25]. Kritiek (van een concurrent): geen PSA en beperkte geavanceerde features [Z].
- **Interessant voor NEXORA:** Transparante per-device-prijs. CLI als agent-interface.

**Docusnap (DE)**, https://www.docusnap.com/en/

- **Leverancier:** Docusnap GmbH, Kiefersfelden, opgericht 2004 [42].
- **Inventaris:** **Agentless** gepland inventariseren van Windows, Linux, macOS, VMware, Hyper-V, AD, M365 en SNMP [42].
- **Documentatie:**
  - IP-referentiekaarten en topologieoverzichten die bij elke run bijwerken;
  - SmartDocs met draft→approval-documentbeheer;
  - noodplannen/handboeken;
  - NTFS-permissieanalyse;
  - 200+ rapporten [42].
- **Docusnap365 (SaaS):** AI-assistent, REST, **MCP**, ISMS, CVE-analyse en **auditbewijs voor ISO 27001, NIS2, AVG en DORA** [42].
- **Prijs:** Docusnap365 Pro **€199/mnd** en Business **€699/mnd** (jaarlijks). On-prem Docusnap 15 vanaf **€1.499/jr** [42].
- **Interessant voor NEXORA:** De dichtstbijzijnde EU-"documentatie plus compliance"-concurrent. NIS2-bewijs als verkoopargument [Hypothese].

**JDisc Discovery**, https://www.jdisc.com

- **Kenmerken:** Agentless discovery (o.a. SNMP, SSH, UPnP, mDNS), topologievisualisatie, communicatierelaties naar CMDB/ITSM, GraphQL-API, AD/Entra en cloud (Azure, AWS, GCP) [55].
- **Licenties:** Projectlicentie per maand, jaarabonnement en lifetime [55]. Land niet vermeld op de pagina [55] [Hypothese: Duits]. Wordt vaak met i-doit gecombineerd [Z].
- **Interessant voor NEXORA:** Een projectlicentie per maand voor eenmalige inventarisatie-opdrachten is een interessant prijsmodel.

**Action1**

- **Categorie:** Cloud-native patchbeheer en RMM.
- **Prijs:** **Eerste 200 endpoints gratis, onbeperkt in tijd** (sinds feb 2025 verhoogd van 100) [Z: Action1-site, Channel Insider]. Daarna per endpoint op offerte [Z]. De site gaf 403.
- **Interessant voor NEXORA:** Een royale free tier als land-and-expand.

**Syncro**, https://syncrosecure.com/pricing

- **Categorie:** RMM+PSA per technicus, **onbeperkt endpoints** [41].
- **Prijs:** Core $129 (jaar) / $159 (maand), Team $179/$209 [41].
- **Team-plan voegt toe:** **netwerkdiscovery**, sessie-opnames, M365-beheer (Entra-sync, CIS-baselines, **drift-alerts**) en AI-triage [41].
- **AI:** MCP-server. AI gratis tot jan 2027, daarna credits [41].
- **Integraties:** Domotz en Hudu [41].
- **Interessant voor NEXORA:** Ook hier netwerkdiscovery pas in een duurder plan, en Domotz voor diepte.

**SuperOps**

- **Categorie:** PSA+RMM met AI-"ladder" van assist tot autonome agents (AI Patch Manager) [Z].
- **Prijs:** $79–$159/technicus/mnd, 150 endpoints per technicus op RMM-plannen [Z: G2/eesel].
- **Discovery:** Netwerkdiscovery geprezen door een G2-reviewer [Z].
- **Status:** Niet zelf geopend; alleen indicatief.

**Hudu (+ Radar)**, https://www.hudu.com/pricing

- **Categorie:** IT-documentatie. Asset management, gelinkte relaties, password vault, **IPAM en rackbeheer**, 60+ integraties (PSA/RMM/M365), REST en webhooks, AI-assistent "Hudini". Cloud of self-hosted [45].
- **Prijs:** $27/gebruiker/mnd (jaarlijks) [45].
- **Hudu Radar:** discovery-add-on **per collector**: $44/mnd (5), $89 (25), $269 (150), $449 (500) [45].
- **Interessant voor NEXORA:** Documentatietools bouwen nu zelf discovery-collectors. De grens tussen "documentatie" en "discovery" vervaagt.

**phpIPAM**, https://github.com/phpipam/phpipam

- **Categorie:** Lichte open-source IPAM (PHP), met topics als network-discovery en -visualisatie [58].
- **Licentie en adoptie:** GPL-3, ~2,8k sterren [58].
- **Activiteit:** ~1,8k open issues [58], wat op beperkte maintainercapaciteit wijst [Hypothese].
- **Interessant voor NEXORA:** Laat zien dat "subnet-gebruik plus vrije IP's" al waarde heeft voor SMB.

**MeshCentral**, https://github.com/Ylianst/MeshCentral

- **Categorie:** Self-hosted webgebaseerde remote desktop, terminal en bestandsbeheer, Intel AMT [40].
- **Licentie en adoptie:** Apache-2.0, ~7,9k sterren [40]. Gebruikt door Tactical RMM [13].
- **Interessant voor NEXORA:** Als NEXORA ooit remote access wil, bestaat er een Apache-2.0-bouwsteen [Hypothese].

**Lansweeper (kruisverwijzing)**

- **Kenmerken:** Free tier tot 100 assets met volledige details. "Diagrams" met onder meer netwerktopologieën. Starter/Pro met 2.000 assets [Z: Lansweeper-pricingpagina].
- **Prijs:** ~$239 en $439 per maand volgens aggregators (tegenstrijdig) [Z]. De site gaf 403.
- **Status:** Een andere onderzoeker behandelt Lansweeper diepgaand.

---

## 4. Patronen

### 4.1 Features die bij ≥3 platforms voorkomen

| Patroon | Platforms (bewijs) | NEXORA-status |
|---|---|---|
| On-prem collector/probe die uitgaand met de cloud praat | Auvik [35], Domotz [2], NinjaOne NMS Delegate [12], Datto network node [15], Device42 RC [28], NetBox orb-agent [3][53], Hudu Radar [45] | Aanwezig (collector-rol) |
| SNMP v1/v2c/v3-discovery en -polling | Domotz [2], NinjaOne [12], Device42 [28], NetBox Discovery [37], LibreNMS [17], Datto [15], Docusnap [42] | Aanwezig |
| L2-topologie uit LLDP/CDP en/of bridge-MIB/FDB + ARP | Auvik [35], Domotz (LLDP + RFC 4188) [27], Datto (RFC 1493/4363) [15], LibreNMS (xDP + MAC/ARP) [56] | Deels (LLDP/CDP; geen FDB/ARP-afleiding) |
| Handmatige of geplande scope en goedkeuring van scanbereik | Auvik (goedkeuring per netwerk) [Z], NinjaOne (/20-targets) [12], Datto (custom subnets) [16], LibreNMS (`nets`) [17] | Aanwezig (admin-goedgekeurde subnetten) |
| Duplicaatsignalering op MAC/serial/naam | NinjaOne [12], Datto (dubbele MAC) [15], LibreNMS (sysName) [17], Domotz (MAC-identiteit) [54], NetBox Diode (serial/asset_tag/naam) [37] | Aanwezig (nooit auto-merge) |
| Config-back-up van netwerkapparaten met diff | Auvik [36], Domotz [2], Nautobot Golden Config [47] | Afwezig |
| Patchbeheer met goedkeuringsregels | NinjaOne [52], N-able [Z], Atera [51], Level [25], Tactical [32], Syncro [41] | Afwezig (bewust) |
| Remote access/shell | NinjaOne [31], Tactical/MeshCentral [32], Level [25], Syncro [41], Domotz (SSH/RDP/VNC) [1] | Afwezig |
| AI-assistent en/of MCP-server | NinjaOne [10], Auvik [11], Domotz [2], N-able [34], i-doit [22], Infrahub [26], Docusnap365 [42], Syncro [41], Device42 [48] | Deels (adviserende read-only AI; geen MCP) |
| PSA/ticketing-integratie of ingebouwd | NinjaOne [31], Domotz [1], Auvik (ConnectWise/ServiceNow) [35], Atera [51], Syncro [41], Hudu [45] | Afwezig (outbox zonder sender) |
| Lifecycle/EOL/garantie in inventaris | Auvik [35][11], Docusnap365 [42], Syncro (warranty) [41] | Afwezig [Hypothese] |
| Vulnerability/CVE-koppeling aan inventaris | NinjaOne [39], Docusnap365 [42], Faddom (CVE-export) [23], N-able [34] | Afwezig |
| Multi-tenant (klant → site) | Domotz [2], NinjaOne [31], Datto (sites) [15], i-doit (tenants) [22], Auvik (MSP-pakketten) [6] | Afwezig (org-niveau) |
| Kaart- en inventarisexport (PNG/SVG/Excel/PDF/CSV) | Domotz [27], Datto CSV [15], Auvik PDF/SVG [Z], Docusnap 200+ rapporten [42] | Deels [Hypothese] |
| Mobiele app | NinjaOne Assist [31], Domotz [1], Syncro [41] | Afwezig |

### 4.2 Zeldzame en onderscheidende features (1–2 platforms)

- **Intent vs observed als review-wachtrij** met before/after-diff en reviewer-gate (NetBox Assurance [3]). Proposed changes met CI-checks (Infrahub [26]). Data-compliance-job op bestaande records (Nautobot [21]).
- **Flow-gebaseerde afhankelijkheden** zonder credentials (Faddom [23]). ADM met affinity/move groups (Device42 [48]).
- **Topologie-afgeleide alertonderdrukking**: alleen LibreNMS, en daar handmatig [57].
- **Persistente handmatige link-override** op de topologiekaart (Domotz [27]).
- **AI die geplande automatische acties terugzet naar handmatig** (NinjaOne Patch Intelligence [52]).
- **Server-side vulnerability-detectie zonder scanlast** (NinjaOne [39]).
- **Agent-fleetbeheer met online/offline/stale en credentials pas bij jobstart** (NetBox [3]).
- **Kabeltracing door patchpanelen en pass-through-poorten** (NetBox [9]). Patchpanel-kabelbeheer (Device42 [48]).
- **Poortacties** (shut, VLAN, PoE) (Netdisco [18]). PoE/UPS-power cycling (Domotz [2]).
- **MAC/IP-locatiehistorie** ("waar zat dit device wanneer") (Netdisco [19]).
- **Drie kaarttypes**: fysiek, logisch en functioneel (N-able [14]).
- **Per-site prijs met onbeperkt devices** (Domotz [1]). Niet-billable devicecategorieën (Auvik [6]).
- **NIS2/DORA-auditbewijs** uit inventaris en documentatie (Docusnap365 [42]).
- **Privacyfilter**: computers en telefoons uit LLDP/CDP-buren halen. Bij geen enkel onderzocht platform gevonden. Mogelijk uniek voor NEXORA [Hypothese/NPD].
- **"Stille collector = unknown, niet offline"**: expliciet alleen vergelijkbaar met NetBox' "stale" agent [3]. Datto toont devices als offline bij een node-probleem [15]. Uniek in monitoring-semantiek [Hypothese].

### 4.3 Whitespace en combinatiekansen [Hypothese, tenzij geciteerd]

1. **Eén geïntegreerde laag voor "wat staat er, hoe hangt het samen, wat raakt het, hoe gezond is het, wat is het risico".**
   - SMB/mid-market moet nu combineren:
     - RMM (NinjaOne/Atera);
     - netwerk-NMS (Auvik/Domotz; Atera en Syncro verkopen Domotz zelfs door [51][41]);
     - documentatie (Hudu/IT Glue/Docusnap);
     - eventueel SoT (NetBox) en ADM (Faddom, ~$20k+/jr [Z]).
   - Vier tot vijf tools betekent vier tot vijf inventarissen zonder gedeeld relatiemodel. NEXORA heeft inventaris, topologie, afhankelijkheden, impact, risico's en monitoring al in één Postgres-model.
2. **Governance-first discovery voor gereguleerde EU-organisaties.**
   - Datto onboardt standaard automatisch [15] en LibreNMS voegt automatisch toe [17].
   - Alleen enterprise-SoT (NetBox Assurance, betaalde add-on [7]) heeft een reviewer-gate.
   - Een SMB-product met reviewer-gate, audit van elke acceptatie en NIS2-rapportage is ondervertegenwoordigd. Docusnap365 komt het dichtst bij, maar heeft geen monitoring of topologie-impact [42].
3. **Impact-bewuste alerting.** Topologie en afhankelijkheden zijn bij bijna iedereen "plaatjes". Ze worden nergens automatisch gebruikt om alerts te onderdrukken of te groeperen (LibreNMS doet het handmatig [57]). Alert-ruis is een gedocumenteerde klacht [Z: Auvik-reviews].
4. **Drift als werkvoorraad, niet als rapport.** Attribuutdrift (firmware, VLAN, nieuwe buur, verdwenen device) die als risico of finding in een wachtrij landt, is alleen in NetBox Assurance product geworden [3].
5. **NL-first plus EU-dataresidentie plus transparante prijs** (per site/org) tegenover quote-only per device (Auvik [6], N-able [Z], Datto [Z]).

---

## 5. Feature-kandidaten voor NEXORA

### F1. Afwijkingen-wachtrij "Verwacht vs Waargenomen" (drift)

- **Wat:** Bij elke discovery- of inventarisrun vergelijkt NEXORA geaccepteerde records en verbindingen met nieuwe waarnemingen. Het resultaat zijn afwijkingen per attribuut: firmware gewijzigd, IP/MAC gewijzigd, poort-VLAN anders, buur verdwenen of nieuw, device niet meer gezien. Elke afwijking toont een before/after-diff.
- **Probleem:** Inventaris en topologie verouderen stil. Nu bestaan alleen "nieuwe kandidaten", geen "afwijkingen op bestaande records".
- **Hoe:** Waarnemingen gaan naar een staging-tabel, een diff-job (pg_cron) maakt deviations, en een reviewer kiest "accepteer in inventaris", "markeer als risico/finding" of "negeer (met reden)". Elke keuze komt in de audit-log.
- **Platform:** NetBox Assurance [3]. Verwant: Infrahub proposed changes [26].
- **Waarom interessant:** Er wordt niets geschreven zonder reviewer, alles is auditeerbaar [3]. Precies NEXORA's DNA.
- **Binnen NEXORA:** Uitbreiding van de kandidaten-acceptatie naar attribuutniveau. Hergebruik van tijdlijn en live updates.
- **Modules:** Inventaris, collector, topologie, risico's, automatisering (voorstellen), audit.
- **Afhankelijkheden:** Waarnemingshistorie per bron, een normalisatielaag en RLS op de deviation-tabellen.
- **Complexiteit:** L.
- **Risico's:** Ruis door flappende attributen (debounce nodig). Volume bij grote netwerken.
- **Prioriteit:** **P0.** Het bouwt direct voort op bestaande principes en is NEXORA's scherpste differentiator tegenover SMB-tools [Hypothese].

### F2. Outbound notificaties en PSA/ticket-webhooks (sender voor de outbox)

- **Wat:** E-mail, Teams/Slack, generieke webhooks en ticket-creatie (o.a. HaloPSA, Autotask, ConnectWise, TOPdesk [Hypothese]) vanuit notificatiepolicies.
- **Probleem:** Alerts zonder bezorging hebben geen operationele waarde. Concurrenten hebben dit standaard.
- **Hoe:** Een worker leest de outbox, voert per kanaal retries met backoff uit, garandeert idempotency per alert-event en houdt status in de outbox bij.
- **Platform:** Domotz (PSA-routing, webhooks) [1][2], Auvik (ConnectWise/ServiceNow) [35], NinjaOne (PSA's) [31], NetAlertX (80+ kanalen via Apprise) [24].
- **Waarom interessant:** Gedeelde routing naar PSA plus messaging [2]. Bij NetAlertX een breed kanaalbereik met weinig code [24].
- **Binnen NEXORA:** De outbox-tabel bestaat al. Maintenance windows en snooze worden vóór verzending gerespecteerd.
- **Modules:** Alerts, notificatiepolicies, monitoring, audit.
- **Afhankelijkheden:** Secret-opslag voor webhooks en tokens (geen secrets in code), een queue en rate limiting.
- **Complexiteit:** M.
- **Risico's:** Spam bij alertstormen. Daarom samen met F3 bouwen.
- **Prioriteit:** **P0.** Zonder dit is monitoring niet productierijp.

### F3. Topologie-bewuste alertonderdrukking en root-cause-groepering

- **Wat:** Als een upstream device (switch, router, firewall, hypervisor) down is, worden alerts van afhankelijke devices onderdrukt of gegroepeerd onder één root-alert, met een impactlijst.
- **Probleem:** Alertstormen en ruis (klachten bij Auvik [Z]). Honderden alerts bij één uitval [57].
- **Hoe:** Parent/child wordt afgeleid uit geaccepteerde fysieke verbindingen (pad naar de collector of gateway) en afhankelijkheden. De alert-engine evalueert of de parent down is. Een stille collector geeft "unknown" en onderdrukt (bestaande semantiek).
- **Platform:** LibreNMS (handmatige parents, "één alert per parent") [57].
- **Waarom interessant:** Bewezen effect, maar overal handmatig. NEXORA kan het automatisch afleiden uit data die al geaccepteerd is.
- **Binnen NEXORA:** Hergebruik van de impactanalyse. De root-alert toont "geraakte workloads/services".
- **Modules:** Alerts, topologie, impactanalyse, monitoring, notificaties (F2).
- **Afhankelijkheden:** Een betrouwbaar verbindingsgraaf (F4 verbetert dit) en een cyclusvrije padbepaling.
- **Complexiteit:** M.
- **Risico's:** Een verkeerde topologie kan echte alerts maskeren. Daarom altijd zichtbaar "onderdrukt door X" en een override.
- **Prioriteit:** **P0.** Grote waarde en uniek in het SMB-segment [Hypothese].

### F4. L2-verbindingsafleiding uit bridge-MIB/FDB en ARP, plus handmatige link-pinning

- **Wat:** Naast LLDP/CDP ook MAC-adrestabellen (RFC 4188/4363) en ARP gebruiken om voorgestelde verbindingen "device X op switchpoort Y" te maken, ook voor devices zonder LLDP. Verder handmatige links vastzetten zodat discovery ze niet overschrijft, met een "verouderd"-status.
- **Probleem:** LLDP/CDP dekt geen printers, IoT, ongemanagede switches of devices achter een AP. Gaten in de kaart.
- **Hoe:**
  - De collector pollt FDB en ARP.
  - Heuristiek: een poort met één MAC is een edge-poort, een poort met veel MAC's een uplink.
  - Er ontstaat een kandidaat-verbinding, die na acceptatie een verbinding wordt.
  - Een "Unknown/ongemanagede switch"-knoop vult gaten.
  - Het privacyfilter (computers en telefoons) blijft gelden, of wordt per org instelbaar.
- **Platform:** Domotz (RFC 4188 + LLDP; persistente manual links) [27], Datto (RFC 1493/4363) [15], LibreNMS (xDP + MAC/ARP) [56], Device42 (MAC↔switchpoort) [28], Netdisco [18].
- **Waarom interessant:** Domotz' override-model lost de onvermijdelijke onnauwkeurigheid op die reviewers aankaarten [27][Z].
- **Binnen NEXORA:** Past in de bestaande buren-acceptatieflow.
- **Modules:** Collector, topologie, inventaris, F1, F3.
- **Afhankelijkheden:** SNMP-MIB-ondersteuning in de Go-collector en VLAN-aware FDB (Q-BRIDGE).
- **Complexiteit:** M–L.
- **Risico's:** Privacy (MAC-tracking van personen, AVG). Daarom expliciete org-instelling en retentie. Onjuiste heuristiek bij trunks of stacks.
- **Prioriteit:** **P1.** Kernwaarde voor nauwkeurigheid, maar F1–F3 eerst.

### F5. Agent code-signing, auto-update met ringen en key-rotatie

- **Wat:** Getekende Windows-binaries/MSI en een auto-update via kanalen (pilot → breed) met rollback. Bij agent-key-rotatie moet een admin het device opnieuw goedkeuren.
- **Probleem:** Een unsigned agent geeft AV- en SmartScreen-blokkades en wantrouwen. Handmatig updaten schaalt niet.
- **Hoe:** OV/EV-certificaat in een HSM of cloud-signing. Een update-manifest dat ondertekend is (agent verifieert de signature). Ringen per org of tag. Gezondheidscheck na update.
- **Platform:** Tactical RMM (code-signing als sponsor-feature; helpt tegen AV-false-positives) [13]. Datto (goedkeuring na encryptiesleutelwijziging) [15]. NetBox Fleet (centrale agentstatus) [3].
- **Waarom interessant:** Zelfs open-source RMM's ervaren signing als drempel voor adoptie [13].
- **Binnen NEXORA:** Enrollment tokens bestaan al. Voeg agentversie, kanaal en status toe aan de inventaris.
- **Modules:** Agent, ingest-API, inventaris, monitoring (heartbeat), audit.
- **Afhankelijkheden:** Certificaat, build-pipeline en een veilige distributie-endpoint.
- **Complexiteit:** M.
- **Risico's:** Supply-chain-aanval via het update-kanaal. Daarom signature-verificatie en gefaseerde uitrol verplicht.
- **Prioriteit:** **P0.** Een adoptie- en vertrouwensvoorwaarde.

### F6. Collector-fleetbeheer met centrale jobs en credential-levering bij jobstart

- **Wat:** Eén scherm voor alle collectors: status online/offline/stale, versie, laatst uitgevoerde jobs met resultaat en foutreden. Jobs (scope, schema, credential) worden centraal gedefinieerd.
- **Probleem:** Collectors moeten nu lokaal ingeschakeld en geconfigureerd worden. Zonder overzicht ontstaan stille gaten.
- **Hoe:** De collector haalt jobs op via de bestaande ingest-API. Credentials staan versleuteld (Supabase Vault of KMS) en worden alleen per run vrijgegeven. Run-records komen in de database.
- **Platform:** NetBox Fleet Management (wizard, vault, online/offline/stale, run-status) [3]. Datto Network Nodes-tab [16].
- **Waarom interessant:** Credentials worden "pas geleverd bij jobstart" [3]. Dat beperkt de blootstelling.
- **Binnen NEXORA:** Bovenop de admin-goedgekeurde subnetten. Het principe "lokaal inschakelen" blijft als extra veiligheidsslot.
- **Modules:** Collector, ingest-API, monitoring, audit, F1.
- **Afhankelijkheden:** Secret management en job-protocol.
- **Complexiteit:** M.
- **Risico's:** Een centrale credential-store is een aantrekkelijk doelwit. Daarom encryptie, scoping per org en audit.
- **Prioriteit:** **P1.**

### F7. Configuratieback-up van netwerkapparaten met diff en change-alerts

- **Wat:** Periodiek of bij een gedetecteerde wijziging de running config ophalen (SSH/API), geversioneerd opslaan, diff tussen twee willekeurige versies tonen, alert bij wijziging en restore handmatig houden.
- **Probleem:** Bij uitval of misconfiguratie is er geen goede config en geen bewijs van "wie wijzigde wat".
- **Hoe:** De collector voert vendor-specifieke commando's uit (Cisco, HPE/Aruba, Fortinet, MikroTik, UniFi [Hypothese]). Configs gaan versleuteld naar storage, met secret-redactie. De diff verschijnt in de tijdlijn. Een wijziging buiten een onderhoudsvenster levert een finding op.
- **Platform:** Auvik (change-detectie, interval standaard 60 min, diff, handmatige restore) [36]. Domotz [2]. Nautobot Golden Config [47].
- **Waarom interessant:** Bij Auvik is restore bewust human-in-the-loop [36], wat bij NEXORA's filosofie past.
- **Binnen NEXORA:** Koppeling met onderhoudsvensters ("wijziging buiten venster → risico"). Een unieke combinatie [Hypothese].
- **Modules:** Collector, inventaris, tijdlijn, risico's, alerts, F1.
- **Afhankelijkheden:** SSH-client in Go, vendorprofielen, credentials (F6) en versleutelde opslag.
- **Complexiteit:** L.
- **Risico's:** Configs bevatten secrets (hashes, PSK's). Daarom redactie plus encryptie. Opslag- en retentiekosten. Vendorvariatie.
- **Prioriteit:** **P1.** Hoge waarde en standaard bij netwerk-NMS'en.

### F8. Lifecycle (EOL/EOS/garantie) en kwetsbaarheden als risico's

- **Wat:** Inventarisgegevens (OS-versie, firmware, model, software) worden gematcht met EOL- en CVE-bronnen. De resultaten worden automatisch voorgestelde risico's of findings met prioriteit.
- **Probleem:** SMB's weten niet welke apparaten onveilig of verouderd zijn. Dat is ook relevant voor NIS2.
- **Hoe:** Server-side matching op bestaande inventaris (geen scanlast). Bronnen zijn NVD/CPE, endoflife.date [Hypothese] en vendor-advisories. Een voorstel wordt na goedkeuring een risico.
- **Platform:** NinjaOne Vulnerability Management (server-side, geen scans) [39]. Auvik lifecycle/EOL [35][11]. Docusnap365 CVE [42].
- **Waarom interessant:** De server-side aanpak gebruikt bestaande telemetrie [39]. NEXORA heeft al PowerShell-inventaris.
- **Binnen NEXORA:** Voedt het risk/findings-register en de impact ("kwetsbare switch raakt 14 workloads").
- **Modules:** Inventaris, risico's, impactanalyse, rapportage, AI-assistent.
- **Afhankelijkheden:** Externe datafeeds en CPE-normalisatie van software- en firmwarenamen.
- **Complexiteit:** M–L.
- **Risico's:** False positives door slechte CPE-matching. Licentievoorwaarden van feeds.
- **Prioriteit:** **P1.**

### F9. Topologie-, inventaris- en compliance-export (PNG/SVG/Excel/PDF) en "NIS2-bewijsrapport"

- **Wat:** Kaartexport, inventarislijsten en een periodiek rapport (assets, wijzigingen, open risico's, beschikbaarheid, geaccepteerde afwijkingen met audit-trail).
- **Probleem:** Auditors en management willen documenten. Concurrenten bieden exports en 200+ rapporten.
- **Hoe:** Server-side rendering van React Flow naar SVG/PNG, Excel via CSV/XLSX, en PDF-templates.
- **Platform:** Domotz (PNG/SVG/Excel, Visio-instructie) [27]. Docusnap (200+ rapporten; NIS2/DORA-bewijs) [42]. Auvik (Device Inventory Report, PDF/SVG) [Z].
- **Waarom interessant:** Docusnap verkoopt compliance-bewijs expliciet [42].
- **Binnen NEXORA:** Combineer met de audit-log en availability-rapporten die al bestaan.
- **Modules:** Topologie, inventaris, monitoring, audit, risico's.
- **Afhankelijkheden:** Rendering-service en NL/EN-templates (i18n via `t()`).
- **Complexiteit:** S–M.
- **Risico's:** Juridische claims rond "NIS2-compliant". Formuleer het als "bewijs-ondersteuning".
- **Prioriteit:** **P1.** Lage kosten en hoge verkoopwaarde.

### F10. Flow-gebaseerde afhankelijkheidskandidaten (NetFlow/sFlow/IPFIX)

- **Wat:** De collector ontvangt flows en aggregeert server↔server-communicatie (poort/protocol, volume). Dat levert voorgestelde afhankelijkheden op, die na acceptatie meetellen in de impactanalyse.
- **Probleem:** Afhankelijkheden zijn nu handmatig, dus de impactanalyse is incompleet.
- **Hoe:** Een UDP-listener in de Go-collector, aggregatie per 5 minuten en alleen samenvattingen uploaden. Er wordt een drempel gezet (bijv. ≥N flows over 7 dagen), en bekende poorten worden aan een service gekoppeld (NetBox Service-model als referentie [46]).
- **Platform:** Faddom (NetFlow/sFlow/IPFIX, agentless, geen credentials) [23]. Device42 ADM/affinity groups [48].
- **Waarom interessant:** Faddom levert ADM zonder credentials en verkoopt dat voor ~$20k+/jr [Z]. NEXORA kan een SMB-variant leveren die geïntegreerd is met topologie.
- **Binnen NEXORA:** Kandidaat-afhankelijkheden in dezelfde acceptatieflow als buren. Affinity-groepen worden voorstellen.
- **Modules:** Collector, topologie, impactanalyse, inventaris (workloads), F1.
- **Afhankelijkheden:** Flow-export op routers en firewalls van de klant, en opslag voor aggregaten.
- **Complexiteit:** L–XL.
- **Risico's:**
  - Privacy en volume.
  - Versleuteld verkeer of NAT vertroebelt [Z].
  - Klanten weigeren soms flow-configuratie [Z].
- **Prioriteit:** **P2.** Hoge differentiatie, maar eerst F1–F4.

### F11. Read-only MCP-server en governed AI-contextlaag

- **Wat:** Een MCP-server die AI-clients (Claude, Copilot, enz.) laat lezen over inventaris, topologie, impact, alerts en risico's binnen de RBAC-rol van de gebruiker. Geen schrijfacties, of alleen "voorstel aanmaken".
- **Probleem:** Klanten willen hun eigen AI-tools gebruiken. Concurrenten bieden dit standaard.
- **Hoe:** OAuth-scoped tokens per gebruiker. Tools zoals `search_assets`, `get_impact`, `list_open_alerts`. Elke aanroep komt in de audit-log. RLS is de eindgrens.
- **Platform:** NinjaOne MCP (zelfde RBAC) [10][31], Domotz MCP (OAuth-consent + RBAC, elk plan) [2], i-doit ChatCMDB (gratis) [22], Infrahub MCP [26], N-able MCP [34].
- **Waarom interessant:** i-doit geeft MCP gratis weg als adoptiehefboom [22]. NinjaOne combineert het met een kill switch [31].
- **Binnen NEXORA:** Verlengstuk van de adviserende AI-assistent. "Voorstel aanmaken" landt in de bestaande automatiserings-approvals.
- **Modules:** AI-assistent, zoeken, impact, audit, rollen.
- **Afhankelijkheden:** OAuth-provider en SSO/MFA (al gepland).
- **Complexiteit:** M.
- **Risico's:** Datalekken via prompt-injectie in AI-clients. Daarom scope-minimalisatie, rate limits en audit.
- **Prioriteit:** **P2.** Tafelinzet in 2026, maar niet de reden dat een SMB koopt [Hypothese].

### F12. Data-validatieregels en compliance-scan op inventaris

- **Wat:** Een admin definieert regels zoals "elke server heeft een locatie en eigenaar", "hostname volgt patroon", "netwerkdevice heeft een config-back-up < 7 dagen". Een periodieke job maakt findings voor schendingen.
- **Probleem:** Datakwaliteit verwatert. Risico's blijven onzichtbaar.
- **Hoe:** Een regel-DSL (regex, min/max, verplicht, relatie aanwezig). Een pg_cron-job. Findings in het register, met dedup.
- **Platform:** Nautobot 3.0 Data Validation Engine plus een Data Compliance-job [21].
- **Waarom interessant:** Validatie bij het aanmaken én retro-actieve compliance-check [21].
- **Binnen NEXORA:** Past op de bestaande "automatisering = alleen voorstellen/risico's".
- **Modules:** Inventaris, risico's, automatisering, rapportage (F9).
- **Afhankelijkheden:** Een regelmodel en UI.
- **Complexiteit:** M.
- **Risico's:** Te veel findings, dus ernstniveaus en snooze nodig.
- **Prioriteit:** **P1.** Goedkoop en versterkt de risicopositionering.

### F13. "Waar hangt dit apparaat?" plus MAC/IP-locatiehistorie

- **Wat:** Zoeken op MAC, IP of hostname geeft de huidige switchpoort, VLAN, AP en historie ("dit MAC-adres zat op 3 maart op poort Gi1/0/12, locatie Utrecht").
- **Probleem:** Incident- en security-onderzoek, verloren apparaten, rogue devices.
- **Hoe:** FDB- en ARP-snapshots uit F4 worden opgeslagen als tijdreeks van (MAC, IP, switch, poort, VLAN), met een retentiebeleid.
- **Platform:** Netdisco (lokaliseren plus historie) [18][19]. NetAlertX (unauthorized devices) [24].
- **Waarom interessant:** Eenvoudig, met een directe "aha" voor beheerders [Hypothese].
- **Binnen NEXORA:** Integreert in de globale zoekfunctie en de infrastructuurtijdlijn.
- **Modules:** Zoeken, tijdlijn, topologie, collector.
- **Afhankelijkheden:** F4.
- **Complexiteit:** S–M (na F4).
- **Risico's:** AVG en het volgen van personen via hun devices. Daarom org-instelling, retentie en privacyfilter.
- **Prioriteit:** **P2.**

### F14. MSP-modus: klant → site-hiërarchie en per-site-prijs

- **Wat:** Eén MSP-tenant beheert meerdere klantorganisaties, met cross-klant-dashboard, rechten per klant en een collector per site.
- **Probleem:** MSP's zijn een groot kanaal voor alle onderzochte concurrenten.
- **Hoe:** Een parent-org-relatie. RLS-policies met delegatie. Geaggregeerde views.
- **Platform:** Domotz (één dashboard voor klanten en sites; prijs per collector) [1][2]. i-doit (betaalde tenants) [22]. Datto (sites) [15].
- **Waarom interessant:** Per-site met onbeperkt devices is aantrekkelijk tegenover per-device-klachten [1][Z].
- **Binnen NEXORA:** Multi-tenant RLS bestaat. Delegatie over tenants heen is de grote stap.
- **Modules:** Alle modules (RLS, rollen, rapportage).
- **Afhankelijkheden:** Een RLS-redesign en facturering.
- **Complexiteit:** XL.
- **Risico's:** Tenant-isolatielekken. Dit is een go-to-market-keuze, geen featurekeuze.
- **Prioriteit:** **P2.** Afhankelijk van de strategie; niet nodig voor de SMB-direct-propositie.

### F15. Gecontroleerde remote acties met vier-ogen-goedkeuring (experimenteel)

- **Wat:** Een kleine set laag-risico-acties (service herstarten, getekend script uit een bibliotheek uitvoeren, later PoE-poort power-cyclen). Altijd: voorstel → goedkeuring door een tweede admin → uitvoering → audit en resultaat.
- **Probleem:** Een "laatste mijl" die klanten nu in een RMM doen.
- **Hoe:** De agent voert alleen getekende scripts met hash-allowlist uit. Approval-workflow, tijdslot en audit.
- **Platform:** NinjaOne (approvals, RBAC, kill switch) [10][31]. Nautobot (multi-stage job-approvals) [21]. Infrahub (proposed changes) [26]. Domotz (PoE/UPS power cycling) [2]. Netdisco (poortacties) [18].
- **Waarom interessant:** De markt beweegt naar "governed actions" in plaats van vrij scripten [10].
- **Binnen NEXORA:** Een logische vervolgstap op automatisering-voorstellen. Volg de NEXORA-regel dat er geen acties op systemen zijn zonder expliciete keuze.
- **Modules:** Automatisering, agent, audit, rollen.
- **Afhankelijkheden:** F5 (signing), een script-signingketen en juridische voorwaarden.
- **Complexiteit:** XL.
- **Risico's:** Security en aansprakelijkheid. Het ondermijnt mogelijk de "read-only, veilig"-positionering.
- **Prioriteit:** **P3.** Alleen valideren met klantinterviews. Eerst differentiëren op inzicht.

---

## 6. Bronnen (zelf geopend; toegangsmaand 2026-12)

1. https://domotz.com/pricing.php
2. https://www.domotz.com/features.php
3. https://netboxlabs.com/blog/netbox-assurance-adds-fleet-management-and-a-new-way-to-clear-drift/
4. https://www.freshworks.com/theworks/company-news/freshservice-it-asset-management-2026/
5. https://faddom.com/pricing/
6. https://www.auvik.com/pricing/
7. https://netboxlabs.com/pricing/
8. https://netboxlabs.com/docs/netbox/models/dcim/interface/
9. https://netboxlabs.com/docs/netbox/models/dcim/cable/
10. https://www.ninjaone.com/press/katana-ai-and-mcp/
11. https://www.auvik.com/media-room/media-releases/auvik-launches-ai-agents-for-it-operations-grounded-in-real-time-network-data/
12. https://www.ninjaone.com/docs/network-management-system/network-discovery-managed-devices/
13. https://docs.tacticalrmm.com/faq/
14. https://www.n-able.com/features/network-mapping-software
15. https://rmm.datto.com/help/en/Content/3NEWUI/Sites/NetworkDiscovery.htm
16. https://www.kaseya.com/de/innovations/network-page-redesign
17. https://docs.librenms.org/Extensions/Auto-Discovery/
18. https://github.com/netdisco/netdisco
19. https://netdisco.org/
20. https://docs.nautobot.com/projects/core/en/stable/
21. https://networktocode.com/?p=11765 (What's New in Nautobot 3.0)
22. https://www.i-doit.com/en/i-doit/licence-model/
23. https://support.faddom.com/en/articles/9059543-faq
24. https://github.com/jokob-sk/NetAlertX
25. https://level.io/pricing
26. https://github.com/opsmill/infrahub
27. https://help.domotz.com/user-guide/network-topology/
28. https://docs.device42.com/auto-discovery/
29. https://netboxlabs.com/blog/announcing-netbox-discovery-netbox-assurance/
30. https://netboxlabs.com/products/netbox-assurance/
31. https://www.ninjaone.com/rmm/
32. https://docs.tacticalrmm.com/
33. https://docs.tacticalrmm.com/license/
34. https://www.n-able.com/products/n-central-rmm
35. https://www.auvik.com/network-management-software/network-visibility-and-documentation/
36. https://www.auvik.com/network-management-software/use-case/network-configuration-backup/
37. https://netboxlabs.com/docs/discovery/agent/backends/snmp_discovery/
38. https://www.kaseya.com/platform/innovations/dattormm-licenses-billing-updates-14-9/
39. https://www.ninjaone.com/press/vulnerability-management/
40. https://github.com/Ylianst/MeshCentral
41. https://syncrosecure.com/pricing
42. https://www.docusnap.com/en/
43. https://blog.domotz.com/all/domotz-vs-auvik-pricing-2/
44. https://github.com/netbox-community/netbox
45. https://www.hudu.com/pricing
46. https://netboxlabs.com/docs/netbox/models/ipam/service/
47. https://github.com/nautobot/nautobot
48. https://device42.com/
49. https://github.com/librenms/librenms
50. https://www.ninjaone.com/pricing/
51. https://www.eesel.ai/blog/atera-pricing (concurrent van Atera; bevooroordeeld)
52. https://www.ninjaone.com/docs/patch-management/windows-patch-intelligence-ai-approval-overrides/
53. https://netboxlabs.com/docs/discovery
54. https://www.domotz.com/features/discovery.php
55. https://www.jdisc.com/
56. https://docs.librenms.org/Extensions/Network-Map/
57. https://docs.librenms.org/Alerting/Device-Dependencies/
58. https://github.com/phpipam/phpipam

Geprobeerd maar niet gelukt (dus niet als bron gebruikt):

- 403: support.auvik.com, atera.com (pricing en product), capterra.com (reviews), action1.com, lansweeper.com/pricing en support.atera.com.
- 404: i-doit.com/en/pricing/.
- Binaire inhoud: device42.com/features/application-mapping/.
- Reddit is geblokkeerd voor onze user agent.

---

## 7. Open vragen en gaten in dit onderzoek

1. **Klantensentiment is zwak onderbouwd.** Reddit (r/msp, r/sysadmin, r/networking, r/homelab) was technisch niet toegankelijk. G2 en Capterra gaven 403. Alle review-thema's zijn [Z]-samenvattingen met kleine n. Aanbeveling: een handmatige Reddit-review door het productteam of klantinterviews.
2. **Nederlandse en Europese leveranciers zijn onvoldoende verkend.** Het zoekbudget raakte op vóór een gerichte NL-zoektocht. Docusnap (DE), i-doit (DE) en JDisc zijn gedekt. Nog te onderzoeken:
   - Paessler PRTG, Checkmk, NetCrunch/AdRem, Centreon en Zabbix (EU-monitoring met discovery en maps);
   - Pulseway (IE);
   - baramundi (DE);
   - TOPdesk-asset-integratie (NL), relevant voor PSA-koppeling in F2.
3. **Prijzen zijn grotendeels quote-only** (Auvik, N-able, Datto, Device42, Faddom, NetBox Cloud). Aggregator-bedragen zijn tegenstrijdig. Domotz toonde € op de pricingpagina en $ op de blog (vermoedelijk geo-lokalisatie).
4. **Details van het datamodel ontbreken deels.**
   - NetBox Prefix↔VLAN↔VRF-relaties niet geopend.
   - Nautobot Dynamic Groups en Relationships-semantiek niet in detail.
   - Device42-deduplicatie/merge niet gedocumenteerd op de geopende pagina [28].
   - Infrahub-releasehistorie 2026 onbekend.
5. **Hoe accuraat topologie is, is niet onafhankelijk getoetst.** Er zijn geen benchmarks of hands-on trials (opdrachtregel: geen sign-ups). Vendorclaims ("topologie in 30 min") zijn niet geverifieerd.
6. **Veiligheidscontroles voor remote acties zijn per RMM niet volledig in kaart.**
   - Script-signing en approval bij Datto, N-able, Atera en Level niet gevonden [NPD].
   - Code-signing en auto-update-praktijken van de commerciële agents niet onderzocht.
   - Audit-logging van Katana AI- en MCP-acties niet expliciet beschreven [10].
7. **Mobiele apps** van Auvik en N-able, en de API-details van Auvik, niet gevonden in de geopende bronnen.
8. **NetBox Labs:** Is er een gratis cloud-tier? Wanneer worden Discovery/Assurance GA voor self-managed? Is SNMP-backend-topologie (LLDP/kabels) op de roadmap? [37] noemt alleen vendor-MIB-extensies als "coming soon" [Z].
9. **Freshworks/Device42:** Wordt de standalone-versie uitgefaseerd? Alleen "phased transition 2026–begin 2027" is bevestigd [4].
10. **Privacy en AVG:** Hoe gaan EU-concurrenten om met MAC-tracking en LLDP-buren van eindgebruikers? Niet onderzocht. Dit is relevant voor F4, F13 en NEXORA's bestaande privacyfilter.
11. **[Hypothese] te valideren met klanten:** Willen SMB/mid-market-kopers NEXORA als "governed graph zonder remote acties" naast hun RMM, of verwachten ze RMM-functionaliteit in hetzelfde product? Dit bepaalt de prioriteit van F14 en F15.
