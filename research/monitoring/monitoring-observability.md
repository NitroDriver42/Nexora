# IT-monitoring & observability-platformen — productanalyse voor NEXORA (stand december 2026)

Onderzoeksdatum: 13-12-2026. Alle prijzen "gezien 2026-12" tenzij anders vermeld. Notatie: [n] = bron in §6; **[Hypothese]** = eigen afleiding; **[Niet publiek gedocumenteerd]** = niet te vinden in geopende bronnen; **[Niet geverifieerd]** = alleen gezien in een zoekresultaat-snippet of algemeen bekend, maar de pagina is in deze ronde niet geopend (dus niet als bron opgenomen).

Methodische kanttekening: het zoekbudget van deze sessie raakte halverwege op. Daardoor zijn community-bronnen (Hacker News, Reddit, G2/Capterra) niet geraadpleegd en zijn enkele docs-pagina's (Splunk detectors, Zabbix trigger dependencies, Datadog Event Management correlation) niet bereikt (403/404). Zie §7.

---

## 1. Kernsamenvatting

- **Topologie-gestuurde ruisonderdrukking is hét gedeelde kenmerk van volwassen infra-monitoring.** Checkmk (parents → UNREACH, standaard geen notificatie) [1], PRTG (dependency pauzeert sensoren, ook geen onterechte downtime-registratie) [14], LogicMonitor (Dependent Alert Mapping met routeringsvertraging en originating/dependent-labels) [28], Zabbix (trigger dependencies + 8.0 cause/symptom-CEP) [8][9], Dynatrace (problems via Smartscape) [32], New Relic ("Topologically Dependent") [35] en Alertmanager (inhibition) [42]. NEXORA heeft de topologiegraaf met afhankelijkheden al; de koppeling met alert-evaluatie en notificatie ontbreekt nog. Dat is de goedkoopste winst met de meeste waarde.
- **De nuances van alert-states zijn basisvereisten.** Denk aan soft/hard states, pending periods, keep-firing, recovery thresholds (hysterese), flapping en expliciete "no data"-semantiek (Datadog kent vijf opties, New Relic loss-of-signal en gap filling, Grafana NoData/Error-states) [1][9][20][34][37].
- **Notificatieverzending met groepering, bundeling en escalatie is het grootste functionele gat van NEXORA** (de outbox heeft nog geen sender). Bewezen eenvoudige modellen zijn de Alertmanager-defaults (30s/5m/4h) [42] en de bulk- en notificatienummer-escalatie van Checkmk [6].
- **AI is in 2026 overal "agentic", maar het datagebruik is zelden gedocumenteerd.** Datadog Bits AI SRE is GA sinds 2-12-2025 [24]; Grafana Assistant Investigations is GA sinds eind juli 2026 [38]; Dynatrace Intelligence is aangekondigd op 28-01-2026, zonder GA-uitspraak [31]. Zabbix 8.0 heeft een MCP-server die aan API-tokenrechten gebonden is [8]. Checkmk "Explain with AI" is alleen beschikbaar in Cloud en het datagebruik is niet beschreven [3]. Het privacy-first, adviserende model van NEXORA is voor EU-MKB een onderscheidend vermogen.
- **OpenTelemetry is nu ook bij de klassieke tools de standaard-ingest:** Zabbix 8.0 via OTLP/gRPC op proxies [8], Checkmk 2.5 OTLP plus Prometheus-scrape [3], Elastic EDOT in Elastic Agent [45]. Voor NEXORA kan OTLP-ingest een brug naar Linux/macOS zijn zonder dat er eigen agents gebouwd hoeven te worden.
- **Er zijn sterk uiteenlopende prijsmodellen:** per host (Datadog $15–23, Splunk $15, Netdata $7), per netwerkapparaat (Datadog NDM $7, Netdata $2), per sensor (PRTG $200/mnd voor 500), per service (Checkmk vanaf €190/mnd), per Hybrid Unit (LogicMonitor $19–50) en per CPU-core (Coroot $1) [2][15][21][27][43][47][50].
- **Combinaties die NEXORA kan maken en die bij geen enkel platform geïntegreerd zijn** [Hypothese]: (a) een capaciteitsvoorspelling die een voorstel in het risicoregister oplevert; (b) gelijkaardige-sensor-detectie (PRTG [17]) gekoppeld aan de bestaande duplicaatdetectie; (c) alerts correleren met de infra-historietijdlijn, zoals Datadog Device Health dat doet met config-wijzigingen [25].

---

## 2. Platformanalyses

### 2.1 Checkmk (diepgaand)
1. **Naam:** Checkmk (voorheen Check_MK) [2]. Versie 2.5.0, aangekondigd 28-04-2026 [3]. De docs ("latest") zijn voor 2.5.0, laatst gewijzigd op 24-02-2026 [1].
2. **Website:** checkmk.com
3. **Categorie:** infra-, server-, netwerk- en applicatiemonitoring. Synthetic monitoring is een add-on; OTel-observability zit in Ultimate/Cloud [2][3].
4. **Doelgroep:** MKB tot enterprise en MSP's. Er is een aparte multi-tenancy-build (Ultimate MT) "voor MSP's en organisaties met strikte tenant-scheiding" [2]. Community schaalt tot circa 100 hosts [2].
5. **Belangrijkste functionaliteiten:**
   - Host-states UP/DOWN/UNREACH/PEND en service-states OK/WARN/CRIT/UNKNOWN/PEND. Services worden alleen geëvalueerd als de host UP is [1].
   - Parents. Flapping. Scheduled downtimes, die worden meegenomen in availability-rapportages. Acknowledgements (unhandled → handled) [1].
   - Check-interval standaard 1 min voor services en 6 s voor hosts (Smart Ping). Staleness treedt op na een veelvoud n van het interval (voorbeeld 1,5×) [1].
   - Soft/hard states via "Maximum number of check attempts" (voorbeeld 3) [1][5].
   - Rule-based notificaties, bulk, escalatie, vertraagde en periodieke notificaties en throttling [5][6].
   - Distributed monitoring (Pro/Ultimate) [2]. 2.000+ integraties [2].
   - Nieuw in 2.5: Synthetic add-on, OTel (Ultimate/Cloud), Relay, responsive dashboards, global search, Windows-eventlog-filtering op de agent [2][3].
6. **Onderscheidende eigenschappen:**
   - **UNREACH-state:** een host achter een uitgevallen parent wordt UNREACH in plaats van DOWN en notificeert standaard niet. Checkmk noemt dit "the most important task of the parents concept" [1].
   - Bij meerdere parents is een host bereikbaar zolang er minstens één parent UP is [1].
   - De commerciële Micro Core (CMC) houdt een state-wijziging even vast totdat de parent-status bevestigd is [1].
   - Escalatie via notificatienummer-bereiken: voorbeeld "3 tot 99999". Notificaties 1–5 gaan naar twee beheerders, 6–10 ook naar de teamleider, vanaf 11 gaat er dagelijks een e-mail naar management. De "all clear" gaat naar de laatst genotificeerde groep [6].
   - Bulk-notificaties per contact, met een wachttijd, groepering (bijv. per host) en "Max. notifications per bulk" [6].
   - Traceerbare aflevering met exit-codes: 0 = ok, 1 = tijdelijk (retry), ≥2 = definitief [5].
7. **Technische architectuur:**
   - Agent Controller (`cmk-agent-ctl`) → Agent Receiver over TLS. Pull is de standaard. Push (alleen Ultimate) betekent "No IP" en schakelt Smart Ping uit [4].
   - Notificatie-spooler `mknotifyd` met spool/deferred/corrupted-mappen [5].
   - Distributed sites: notificaties lokaal of centraal (commercieel) [5].
   - **Relay** (Ultimate/Cloud): "lightweight, system-agnostic container" die zichzelf updatet en uitgaand over mTLS verbindt met de centrale site. Cloud kan zo SNMP-apparaten op remote locaties monitoren [3].
   - Nieuwe metric-backend "voor high-cardinality data", zonder technische details [3].
8. **API & integraties:**
   - Meegeleverde notificatiescripts voor Teams, Slack, PagerDuty, Opsgenie, ServiceNow, Jira, ilert, SIGNL4, Mattermost, Pushover en Splunk On-Call [5].
   - OTLP-ingest, Prometheus-scrape en OTel auto-instrumentatie voor Java/.NET [3].
   - REST API: **[Niet geverifieerd]** in deze ronde.
9. **Dashboard & UX:**
   - Overview-snap-in met de scheiding handled/unhandled [1].
   - 2.5: responsive layouts, vernieuwde widget-wizard, **tijdgebonden uitnodigingen waarmee mensen zonder account dashboards kunnen bekijken**, structurele previews tijdens het laden, en RED-dashboards voor OTel [3].
   - Notificatieregels in een "Guided mode" en een "Overview mode" [6].
10. **Automatisering:**
    - Auto-registratie (Ultimate): labels die door de agent worden meegestuurd, matchen een siteregel. Daarop volgen host-aanmaak in een map, service discovery en activatie, binnen circa 5 min [4].
    - Een afgewezen registratie kan **gesimuleerd** worden om te zien waarom ze geweigerd werd [4].
    - Automatisch verwijderen van hosts (alle edities) [4]. "Automated mass rollouts" (Ultimate/Cloud) [2].
11. **AI:** "Explain with AI" (alleen Cloud) maakt van alert-output een root-cause-uitleg in gewone taal, ook bruikbaar als incidentrapport voor niet-technische stakeholders. Welke data wordt verstuurd en welk LLM wordt gebruikt, is niet beschreven [3]. Status: onderdeel van release 2.5 → GA in Cloud [3].
12. **Licentie:** Community is open source. Pro, Ultimate en Cloud zijn commerciële abonnementen [2].
13. **Prijsmodel** (gezien 2026-12; per service) [2]:
    - Community: €0.
    - Pro: vanaf €190/mnd bij jaarbetaling (circa 3.000 services, ≈ €1,90/host/mnd).
    - Ultimate: vanaf €275/mnd (≈ €2,75/host/mnd).
    - Cloud (SaaS op AWS, Frankfurt of N-Virginia, 99,5% beschikbaarheid): "€240 / month / year", omgerekend ≈ €7,20/host/mnd bij 30 services per host. Deze notatie is ambigu.
    - Synthetic: per test, 3 gratis.
    - Na de trial terugval naar Free-modus (750 services, 1 site).
14. **Sterke punten:** volwassen ruisonderdrukking (parents, soft/hard, flapping, delay), een fijnmazig notificatiemodel, on-prem plus EU-hosting, en auto-registratie.
15. **Beperkingen:**
    - Flapping-drempels staan niet in de basisdocs [1].
    - Push en auto-registratie alleen in Ultimate [4]; Relay en OTel alleen in Ultimate/Cloud [3].
    - AI alleen in Cloud, zonder documentatie over datagebruik [3].
    - Inconsistente prijs-eenheden op de prijspagina [2].
16. **Interessant voor NEXORA:**
    - UNREACH als aparte state.
    - Staleness als n × interval, wat past bij de heartbeat-evaluatie van NEXORA.
    - Bulk per host.
    - Escalatie via notificatienummer.
    - Auto-registratie via labels naar map/locatie, inclusief een "waarom afgewezen"-simulatie.
    - Tijdgebonden dashboard-uitnodigingen voor externen.
    - Het Relay-concept is vergelijkbaar met de NEXORA-collector (uitgaand, mTLS, zelf-updatend).
17. **Bronnen:** [1]–[6]

### 2.2 Zabbix (diepgaand)
1. **Naam:** Zabbix 8.0 LTS, uitgebracht op 08-11-2026 volgens Linuxiac [8]. "Current" in de docs is 8.0 [7][11].
2. **Website:** zabbix.com
3. **Categorie:** open-source enterprise-monitoring (servers, netwerk, applicaties, cloud). Sinds 8.0 ook APM via OpenTelemetry [7][8].
4. **Doelgroep:** breed, van MKB tot grote organisaties met eigen beheer **[Hypothese]**.
5. **Belangrijkste functionaliteiten:**
   - **Triggers:** expressies zoals `min(/host/net.if.in[eth0,bytes],5m)>100K` [10].
   - OK-eventgeneratie: Expression, Recovery expression of None [9].
   - PROBLEM-eventgeneratie: Single (één event bij overgang) of Multiple (event bij elke Problem-evaluatie) [9].
   - "OK event closes": alle problemen, of alleen als tag-waarden matchen [9]. "Allow manual close" en een Dependencies-tab [9].
   - Event-correlatie op triggerniveau en via globale correlatieregels [12].
   - 8.0: complex event processing (CEP) [7][8], on-demand maintenance per trigger, en trigger-tags die behouden blijven na handmatig sluiten [7].
   - APM/OTel met het item-type "Telemetry query" en een APM-menu [7].
   - Dashboards: export/import (YAML/JSON/XML), scatter-plot-widget, out-of-the-box dashboards, host-clustering in Geomap [7][8].
   - Templates voor Proxmox VE, Hyper-V, Kubernetes, AWS/Azure/GCP/OCI en voor OpenAI-/Claude-API-gebruik [8].
   - SNMP: configureerbare retries en macro's, gelijktijdige SNMPv1/v2-verwerking, netwerkinterface-discovery op Linux [7].
6. **Onderscheidende eigenschappen:**
   - **Hysterese via een recovery expression:** een probleem sluit pas als de probleem-expressie FALSE is én de recovery-expressie TRUE. Zabbix: "Recovery expression is useful for trigger hysteresis" [9].
   - Tag-gebaseerd sluiten van problemen [9].
   - **CEP in 8.0:** groepeert issues in causes en symptoms, ontdubbelt alerts, met JavaScript-regels en tijdvensters [8].
   - **MCP-server:** AI-agents kunnen data en probleemhistorie lezen, alerts acknowledgen, de severity wijzigen en maintenance beheren, maar alleen binnen de rechten van hun API-token. API-toegang staat standaard uit per gebruikersrol [8].
7. **Technische architectuur:**
   - Server, proxies en agents. Passieve checks: server/proxy vraagt, agent antwoordt. Actieve checks: de agent haalt zijn itemlijst op en pusht waarden [11].
   - De agent draait als Windows-service of Unix-daemon; er zijn binaries voor macOS, AIX, FreeBSD, OpenBSD en Solaris [11].
   - Proxies ontvangen OTLP/gRPC [8].
   - Opslag: meerdere PostgreSQL-backendnodes, ClickHouse voor historie en telemetrie (de "tot 10×"-prestatieclaim komt van de leverancier zelf), Elasticsearch 8/9 [7][8].
   - HashiCorp Vault AppRole. Agent item-key-restricties [8].
8. **API & integraties:**
   - API die per rol vrijgegeven moet worden; MCP [8].
   - Audit-log-export [8]; templates; OTLP [8].
9. **Dashboard & UX:**
   - Aanpasbare tabel-layouts voor hosts, templates en problems. Dark-blue thema. Inline-formuliervalidatie [8].
   - Mobiele app aangekondigd, maar niet beschikbaar bij de release [8].
10. **Automatisering:**
    - Autoregistratie van actieve agents (sectie bestaat; inhoud niet geopend) [11].
    - Low-level discovery (o.a. interfaces) [7].
    - Maintenance-beheer via MCP [8].
11. **AI:** geen ingebouwd LLM gevonden. Wel de MCP-server, zodat externe AI-agents kunnen werken binnen Zabbix-rechten [8]. Anomaliedetectie: **[Niet geverifieerd]**.
12. **Licentie:** AGPLv3 vanaf 7.0 (t/m 6.4 GPLv2). Commerciële gebruikers wordt gevraagd support af te nemen [13].
13. **Prijsmodel:** de software is gratis [13]. Prijzen voor supportabonnementen en Zabbix Cloud zijn **niet opgehaald** (de cloud-prijspagina gaf een 404) → zie §7.
14. **Sterke punten:**
    - Zeer expressieve trigger-taal, gratis, breed platformbereik.
    - LTS-lifecycle: volledige support tot 30-11-2029, beperkte support tot 30-11-2031 [8].
15. **Beperkingen:**
    - De pagina over het dependency-mechanisme gaf een 404, dus de details zijn niet geverifieerd.
    - De steile leercurve **[Hypothese]**.
    - De 10×-claim is niet onafhankelijk getoetst [8].
16. **Interessant voor NEXORA:**
    - Een recovery-conditie per regel.
    - "Single vs. multiple" problem-events.
    - Sluiten op tag-match (bijv. per interface).
    - Een rechtenbit voor handmatig sluiten.
    - Onderhoud per individuele trigger.
    - Cause/symptom-markering.
    - Het MCP-rechtenmodel (API standaard uit per rol) sluit aan op de admin/engineer/viewer-rollen van NEXORA.
17. **Bronnen:** [7]–[13]

### 2.3 Paessler PRTG (diepgaand)
1. **Naam:** PRTG Network Monitor / PRTG Enterprise Monitor / PRTG Hosted Monitor [15]. Recente builds:
   - 26.2.120: blog bijgewerkt op 16-07-2026 [19].
   - 26.3.122: blog bijgewerkt op 19-08-2026 [18].
2. **Website:** paessler.com/prtg
3. **Categorie:** sensor-gebaseerde netwerk- en infrastructuurmonitoring.
4. **Doelgroep:** MKB tot middelgroot. Enterprise Monitor wordt aanbevolen boven 1.000 devices [15].
5. **Belangrijkste functionaliteiten:**
   - Sensoren op devices; probes voeren ze uit [16].
   - Dependencies, maintenance windows en een dependencies-graaf [14].
   - Rapporten, waaronder het nieuwe Installation Report (licentie, systeemgezondheid, optimalisatieadvies; PDF/CSV/HTML, ook gepland) [19].
   - v2-sensoren: SNMP Custom v2, SNMP Traffic v2, SSH Script v2, WMI Volume v2, Ping Jitter v2, Traceroute Hop Count v2, SNMP Printer v2, SNMP RMON v2 [18][19].
   - Geo Map [19]. API v2 (metascan-endpoint, aanmaak van alle sensortypes) [19].
6. **Onderscheidende eigenschappen:**
   - **Dependency-pauze:** zodra de parent-sensor Down is, stopt de monitoring van afhankelijke sensoren. Dat voorkomt "false alarms and incorrect downtime recording" [14].
   - Na auto-discovery wordt de **Ping-sensor standaard master** van het device [14].
   - Handmatig of via schema pauzeren triggert géén dependency-statuswijziging [14].
   - **Similar sensor detection** (fuzzy math, voorbeeld ≥85% gelijkenis) [17].
   - **Smart sensor recommendations**: ontbrekende sensoren voor interfaces, volumes, services en processen [17].
   - SNMP Traffic v2 toont nu "Unknown" voor onbeschikbare poorten in plaats van 4 GBit/s [19].
7. **Technische architectuur:**
   - Een core server (Windows-service: configuratie, resultaten-DB, notificaties, rapportage, web/API), een local probe en remote probes ("SSL/TLS-secured connections to the PRTG core server") [16].
   - **Multi-Platform Probe** op Linux, die resultaten via een NATS-server naar de core stuurt [16].
   - Cluster met een cluster probe op alle nodes voor failover [16].
   - WSMAN is standaard voor nieuwe installaties [18].
8. **API & integraties:** API v2 [19], notificaties via de core [16]. Integratiecatalogus: **[Niet geverifieerd]**.
9. **Dashboard & UX:**
   - Classic UI naast een New UI. De New UI heeft een device tree met drag/reorder en copy/paste [19].
   - Desktop- en mobiele apps (gelinkt) [16].
   - MAX-chatbot op de Welcome Page [19].
10. **Automatisering:**
    - Auto-discovery, en in 26.3.122 "auto-discovery tasks". De inhoud daarvan stond niet op de geopende pagina [18].
    - Automatische migratie van custom templates naar v2-sensoren, met backup [18].
11. **AI:**
    - "AI-powered anomaly detection" met "Artificial Intelligence baselines" en "Proactive anomaly insights", plus sensoraanbevelingen en similar-sensor-detectie. Volgens Paessler "available to all PRTG users, on-premises and cloud"; geen statuslabel [17].
    - **MAX**: ingebouwde chatbot met PRTG-kennis voor vragen en troubleshooting. Datagebruik en hostinglocatie zijn niet beschreven [19].
12. **Licentie:** commercieel, proprietary. Freeware tot 100 sensoren [15].
13. **Prijsmodel** (abonnement per sensor-tier, jaarbetaling; gezien 2026-12, zonder ingangsdatum op de pagina) [15]:

    | Tier | Prijs | Indicatie |
    |---|---|---|
    | PRTG 500 | $200/mnd | ≈ 50 devices |
    | PRTG 1000 | $358/mnd | |
    | PRTG 2500 | $742/mnd | |
    | PRTG 5000 | $1.300/mnd | |
    | PRTG 10000 | $1.642/mnd | ≈ 1.000 devices |

    Eén licentiesleutel per server; licenties zijn niet combineerbaar. Trial 30 dagen zonder limiet.
14. **Sterke punten:** snel resultaat voor MKB, brede SNMP-dekking, een helder sensormodel en een eenvoudig dependency-model.
15. **Beperkingen:**
    - De core is Windows-only [16].
    - Sensortelling stijgt hard met veel interfaces **[Hypothese]**.
    - De dependency-docs zeggen niets over het effect op notificaties [14].
    - AI-status en datagebruik zijn ongedocumenteerd [17][19].
16. **Interessant voor NEXORA:**
    - Een automatische default-dependency (ping/heartbeat als master).
    - Een aparte status "Paused (dependency)" die uit availability-rapporten blijft.
    - Similar-sensor-detectie, die overlapt met de duplicaatdetectie van NEXORA.
    - Dekkingsaanbevelingen ("dit device heeft volumes zonder monitoring").
    - Een periodiek gezondheids- en installatierapport.
    - Een dependency-graafweergave. NEXORA heeft al een topologiekaart, dus dit is alleen een filter.
17. **Bronnen:** [14]–[19]

### 2.4 LogicMonitor (diepgaand)
1. **Naam:** LogicMonitor (LM Envision), met Edwin AI [27][29].
2. **Website:** logicmonitor.com
3. **Categorie:** SaaS "hybrid observability" (infra, netwerk, cloud, logs, synthetics/Internet) met AIOps [27].
4. **Doelgroep:** mid-market en enterprise. Dependent Alert Mapping (DAM) is "only for LogicMonitor Enterprise" [28].
5. **Belangrijkste functionaliteiten:** Automated Infrastructure Discovery, Resource Explorer, Topology, Config Monitoring, NetFlow, SMS Alerting, Dashboards & Reporting, 3.000+ integraties, Dynamic Thresholds, Automated Anomaly Detection, Dependency Mapping, Data Forecast Visualizations, Sandbox Portal (tot 10% van de capaciteit), Remote Sessions, Log Inspector, Dynamic Service Insights en Synthetics/Internet Sonar [27].
6. **Onderscheidende eigenschappen — DAM** [28]:
   - Gebruikt automatisch ontdekte topologie (alleen Network-, Routing- en Compute-edges; Interface-, Endpoint- en VMInstance-resources uitgesloten).
   - Je definieert **entry points** (typisch de collector-host of een firewall).
   - Triggers zijn alerts van elke severity op `PingLossPercent` of `idleInterval`; een interface-down triggert niets.
   - **Routering wordt vertraagd** "so the incident can fully appear", met een "Max Alert Routing Delay Time". Na het opheffen blijft de keten nog 5 minuten vertraagd.
   - Alerts krijgen het label **originating** of **dependent**. Dependent alerts blijven zichtbaar in de portal, maar worden niet gerouteerd.
   - Twee onafhankelijke schakelaars: (a) dependent reachability-alerts onderdrukken, (b) alle overige dependent alerts onderdrukken.
   - Advies: eerst valideren met beide schakelaars uit.
   - Maximaal 10.000 resources per keten; entry points worden nooit onderdrukt; een prioriteitsveld bij overlappende configuraties.
7. **Technische architectuur:** agentloze collectors (de eenheid is "on-prem collector-monitored resource") [27]. De collector-host is het typische DAM-entry point [28]. Collector-internals (enrolment, updates): **[Niet geverifieerd]**.
8. **API & integraties:**
   - 3.000+ integraties. Add-ons: ServiceNow CMDB Integration, Data Publisher, RUM met session replay, Endpoint Monitoring, Cost Optimization [27].
   - "MCP" wordt als capability genoemd [29]. Dat dit MCP read-only is, staat alleen in een snippet → **[Niet geverifieerd]**.
9. **Dashboard & UX:** dashboards, topologie en Resource Explorer [27]. Op de alerts-pagina blijven dependent alerts zichtbaar [28].
10. **Automatisering:** "AI Automation" en "governed automation" (Advanced-tier), plus "Automated Diagnostics and Remediation" [27][29].
11. **AI:**
    - Edwin AI met AI Agent, Event Intelligence, AI Automation, ITOps Context Graph, MCP en AI Agent Studio. Er staan geen GA- of previewlabels bij [29]. AI-credits in tiers Introductory, Standard en Enterprise Scale, zonder prijs [27].
    - Claims als "90% minder ruis" (maart 2025, ouder dan 18 maanden) en "313% ROI" (een Forrester-studie in opdracht van LM) staan alleen in snippets → **[Niet geverifieerd]**, en behandelen als marketing.
12. **Licentie:** commercieel SaaS.
13. **Prijsmodel** (lijstprijs per Hybrid Unit per maand; gezien 2026-12) [27]:
    - Essentials $19, Advanced $37, Signature $50.
    - 1 HU = 1 on-prem resource, 1 IaaS-instance, 7 PaaS, 5 wireless AP's, 100 GB OTel-metrics of $6.000 geanalyseerde cloudkosten.
    - Trial 14 dagen.
14. **Sterke punten:** de best gedocumenteerde topologie-gebaseerde onderdrukking. Brede discovery en config monitoring.
15. **Beperkingen:**
    - DAM alleen in Enterprise; interface-alerts tellen niet mee [28].
    - Edwin AI-prijzen zijn niet publiek [27].
    - Veel marketingtaal zonder statuslabels [29].
16. **Interessant voor NEXORA:**
    - De **NEXORA-collector als entry point**.
    - Een routeringsvertraging zodat de root cause eerst zichtbaar wordt.
    - Een hold-time na herstel.
    - Een "validatiemodus" die annoteert maar niet onderdrukt.
    - Afzonderlijke schakelaars voor reachability- en overige alerts.
    - HU-achtige gewichten per resourcetype als prijsinspiratie.
17. **Bronnen:** [27]–[29]

### 2.5 Datadog (diepgaand)
1. **Naam:** Datadog.
2. **Website:** datadoghq.com
3. **Categorie:** SaaS-observability en -security: infra, APM, logs, NDM, synthetics, RUM, incident management en on-call [21].
4. **Doelgroep:** cloud-native dev/SRE-teams, van middelgroot tot enterprise **[Hypothese]**.
5. **Belangrijkste functionaliteiten:**
   - **Monitors:** rolling windows (5 min / 15 min / 1 u / custom tot 1 maand) en cumulatieve windows. Evaluatie elke minuut bij windows korter dan 24 u [20].
   - Recovery thresholds. "On missing data" met de opties *Evaluate as zero / Show last known status / Show NO DATA / Show NO DATA and notify / Show OK*. `default_zero()` [20].
   - Multi-alert per group, group retention (24–72 u), **New group delay** (standaard 60 s; voor nieuwe groups die de afgelopen 24 u niet gezien zijn), evaluation delay (tot 24 u; 15 min aanbevolen voor cloudmetrics), auto-resolve (advies: "Never") [20].
   - **Downtimes:** scope op monitornaam of tags (max. 32), group-scope, terugkerend via RRULE [22].
   - Bij het einde van een downtime volgt een nieuwe notificatie voor monitors die in ALERT/WARNING/NO DATA staan. Handmatig annuleren notificeert niet. Optie "mute first recovery" [22].
   - **Automatisch muten** van beëindigde AWS-, GCE- en Azure-VM's [22].
   - NDM: SNMP, profielen, Device Health, Configuration Management, Device Maps [25][26].
6. **Onderscheidende eigenschappen:**
   - De meest uitgewerkte no-data-semantiek [20].
   - De new group delay, nuttig bij uitrol en enrolment [20].
   - Expliciet gedrag rond het einde van een downtime [22].
   - **Device Health correleert device-problemen met configuratiewijzigingen** [25].
7. **Technische architectuur:**
   - De Agent pusht via HTTPS/443.
   - SNMP-polling door de Agent: handmatige IP's of **autodiscovery per CIDR-subnet**. Een device telt als gevonden als het op SNMP antwoordt. Daarna volgt een `sysObjectID` → device-profiel met vooraf gedefinieerde metrics [26].
   - Ondersteunt SNMP v1/v2c/v3. Parameters `workers` en `discovery_interval`. `use_deduplication` (uit; Agent ≥7.67) [26].
8. **API & integraties:** MCP-server, waarlangs Bits ook bereikbaar is voor coding-agents, en Slack [23]. Integratie-aantallen: **[Niet geverifieerd]**.
9. **Dashboard & UX:** Device Maps (fysiek en geografisch) [25]. Per-entity auto-dashboards en SLO-UI: **[Niet geverifieerd]**.
10. **Automatisering:** Bits "autonomous detection, investigation, and remediation", met guardrails en centraal beheer (aankondiging van 30-11-2026; geen statuslabel) [23].
11. **AI:**
    - **Bits AI SRE is GA sinds 02-12-2025.** Het onderzoekt alerts autonoom, stelt hypotheses op en verifieert die, en levert het resultaat aan in collaboration-tools [24].
    - 30-11-2026: onderzoeken op het eigen model "Scout 1.0", volgens Datadog "10x cheaper" dan bij de lancering. Bereikbaar via Slack en MCP. **Geen GA- of previewstatus vermeld** [23].
    - Watchdog: **[Niet geverifieerd]** in deze ronde.
12. **Licentie:** commercieel SaaS.
13. **Prijsmodel** (lijstprijs; jaar / maand / on-demand; gezien 2026-12, zonder ingangsdatum) [21]:

    | Product | Eenheid | Prijs |
    |---|---|---|
    | Infra Pro | per host/mnd | $15 / $18 / $18 |
    | Infra Enterprise | per host/mnd | $23 / $27 / $27 |
    | APM | per host/mnd | $31–48 |
    | Logs ingest | per GB | $0,10 |
    | Logs indexing | per 1M events | $1,06–3,75 (afhankelijk van retentie 3–30 d) |
    | NDM | per device/mnd | $7 / $8,50 / $10,20 |
    | Synthetic API | per 10k runs | $5 |
    | Synthetic browser | per 1k runs | $12 |
    | Incident Management | per seat | $30 |
    | On-Call | per seat | $20 |
    | Incident Response | per seat | $40 |
    | Custom metrics | per 100 | $5 |

    Bits AI SRE heeft geen prijs op de lijst.
14. **Sterke punten:** veel functionaliteit, volwassen semantiek voor monitors en downtimes, en sterke NDM-autodiscovery.
15. **Beperkingen:**
    - Veel afzonderlijke meters, wat de kosten moeilijk voorspelbaar maakt **[Hypothese]**.
    - Alleen SaaS.
    - De AI-status van features uit 2026 is onduidelijk [23].
16. **Interessant voor NEXORA:**
    - De vijf no-data-opties als enum per regel.
    - New group delay voor net-enrollde devices.
    - Semantiek rond het einde van onderhoud plus "mute first recovery".
    - SNMP-profielen op `sysObjectID`.
    - Device Health ↔ config-wijziging, wat overeenkomt met de infra-historietijdlijn van NEXORA.
    - Auto-mute bij verwachte uitschakeling.
17. **Bronnen:** [20]–[26]

### 2.6 Dynatrace
1. **Naam:** Dynatrace; "Dynatrace Intelligence", aangekondigd op 28-01-2026 (Perform) [31].
2. **Website:** dynatrace.com
3. **Categorie:** full-stack observability, AIOps en application security [30].
4. **Doelgroep:** enterprise **[Hypothese]**.
5. **Belangrijkste functionaliteiten:**
   - Grail (een uniforme datastore voor metrics, logs, traces, events, sessies en business-/securitydata) en Smartscape (een realtime dependency-graaf) [31].
   - Problems-correlatie [32].
   - RUM, synthetics en application security [30].
6. **Onderscheidende eigenschappen:**
   - "Dynatrace correlates all Davis events with the same root cause into a single problem", context-aware over processen en hosts: "time correlation alone is not sufficient" [32].
   - Rangschikt root-cause-contributors (fault-tree-analyse) [32].
   - Merge-regels: na 90 min open worden er geen events meer toegevoegd. Een gat van meer dan 5 min (classic) of circa 15 min (nieuwste engine) levert een apart probleem op [32].
   - Een **Processing-state** van tot 3 min om duplicaten te voorkomen [32].
7. **Technische architectuur:** OneAgent, Smartscape en cloud-integraties als context-model [32]; Grail [31].
8. **API & integraties:** "ecosystem agents" naar partnerplatforms [31]. MCP-server: alleen in een snippet → **[Niet geverifieerd]**.
9. **Dashboard & UX:** **[Niet geverifieerd]**.
10. **Automatisering:** agentic workflows met policy-gestuurde goedkeuringen; een gefaseerd pad naar "auto-prevention, auto-remediation, auto-optimization" met menselijk toezicht [31].
11. **AI:**
    - "Deterministic AI" gefuseerd met agentic AI [31]. Het persbericht bevat **geen GA-uitspraak** [31].
    - Prijs: "AI Exploration" is inbegrepen. "Agentic Operations" kost $0,10 per AI-unit (NL→DQL ≈ 8 units, een autonoom onderzoek ≈ 30 units). In Dynatrace Assist tijdelijk gratis, als promotie [30].
12. **Licentie:** commercieel.
13. **Prijsmodel** (DPS-rate card; gezien 2026-12, zonder datum) [30]:
    - Foundation & Discovery $7/host/mnd; Infrastructure $29/host/mnd; Full-Stack $58/mnd per 8 GiB-host.
    - Logs: ingest $0,20/GiB, retain $0,0007/GiB-dag, query $0,0035/GiB gescand.
    - Metrics: $0,15 per 100k datapoints.
    - RUM $2,25 per 1k sessies; HTTP-monitor $1 per 1k requests.
14. **Sterke punten:** de diepste topologie-causale correlatie.
15. **Beperkingen:** complexe verbruiksprijzen. Agentic features hebben geen GA-label [31].
16. **Interessant voor NEXORA:**
    - Een **Processing/hold-state** vóór notificatie.
    - Merge-vensters voor incidenten.
    - "Rank contributors" binnen de impactanalyse.
17. **Bronnen:** [30]–[32]

### 2.7 New Relic
1. **Naam:** New Relic.
2. **Website:** newrelic.com
3. **Categorie:** SaaS-observability (APM, infra, logs, alerts) [33].
4. **Doelgroep:** dev- en ops-teams van alle groottes; er is een gratis tier [33].
5. **Belangrijkste functionaliteiten:**
   - **NRQL-alertcondities** [34]:
     - **Loss of signal**: expiratie 30 s–48 u, met de opties *close open events / open lost-signal event / skip bij verwachte beëindiging* (tag `termination: expected` of `hostStatus: shutdown`).
     - **Gap filling**: None, static value (standaard 0) of last known value (minimaal 2 u bewaard).
     - Sliding windows, streaming-methoden (event flow, event timer, cadence) en anomaly thresholds.
   - **Issues-correlatie** [35]:
     - Globale beslissingen, o.a. "Same Condition", "Similar Alert Message" en "**Topologically Dependent**".
     - Suggested en custom decisions met correlatievenster (standaard 20 min, 1–120).
     - Similarity-algoritmen: Levenshtein als standaard (drempel 3), Jaro-Winkler, cosine en andere.
     - **Simulatie op 7 dagen historie** voordat een beslissing actief wordt.
     - Topologie via NerdGraph, "path within five hops".
6. **Onderscheidend:** gap-filling-strategieën; "expected termination" voorkomt valse loss-of-signal-alerts; correlatiesimulatie [34][35].
7. **Technische architectuur:** agents plus telemetrie die automatisch topologie oplevert [35]. Verdere details: **[Niet geverifieerd]**.
8. **API:** NerdGraph (GraphQL) voor topologie [35].
9. **UX:** Decisions-UI met een basic builder (preview, "only available to some customers") en een advanced builder [35].
10. **Automatisering:** suggested decisions [35].
11. **AI:** anomaly thresholds; bij wijziging van de richting gaat de geleerde historie verloren [34]. "New Relic AI" zit in Advanced Compute, zonder aparte prijs [33].
12. **Licentie:** commercieel.
13. **Prijsmodel** (gezien 2026-12) [33]:
    - Gratis: 100 GB/mnd en 1 full-platform-gebruiker.
    - Ingest: $0,40/GB (original) of $0,60/GB (Data Plus); EU-opslag +$0,05/GB.
    - Core-gebruiker $49.
    - Full platform: Standard $10 voor de eerste, daarna $99 (max. 5); Pro $349 bij jaarbetaling.
    - Er is ook een compute-model (CCU).
    - De vermelding "Standard edition per 5-9-2023" is ouder dan 18 maanden.
14. **Sterk:** correlatie-engine met simulatie; no-data-tooling.
15. **Beperkingen:** het prijsmodel per gebruiker kan duur uitpakken bij brede teams **[Hypothese]**. De CCU-tabel was niet leesbaar [33].
16. **Interessant voor NEXORA:**
    - "Expected termination"-tag, te koppelen aan inventaris-lifecycle (afgevoerd/gepland uit).
    - Gap filling.
    - **Simulatie van nieuwe regels op historie** (dry-run), past bij de goedkeuringsfilosofie van NEXORA.
17. **Bronnen:** [33]–[35]

### 2.8 Grafana (Grafana Cloud, Alloy, Mimir/Loki/Tempo, Alerting/IRM)
1. **Naam:** Grafana Labs-stack.
2. **Website:** grafana.com
3. **Categorie:** visualisatie en een LGTM-observability-stack, plus IRM, synthetics, k6 en AI-assistent [36].
4. **Doelgroep:** van hobby tot enterprise; open-source-first.
5. **Belangrijkste functionaliteiten:**
   - **Alerting:** states Normal, Pending, Alerting, **Recovering**, NoData en Error.
   - "Pending period" en "**Keep firing for**". Opnieuw triggeren tijdens Recovering gaat terug naar Alerting zonder nieuwe notificatie.
   - "Missing series evaluations to resolve".
   - Wijzigingen aan drempels resetten de state niet; verplaatsen naar een andere map wel [37].
   - IRM [36]. Adaptive Metrics/Logs/Traces [36][38]. Knowledge Graph [38].
6. **Onderscheidend:** Adaptive Telemetry voor kosten- en cardinaliteitsbeheer. Adaptive Metrics auto-apply is GA; Adaptive Logs Archive staat in public preview [38]. Knowledge Graph als runtime-context voor AI-agents (GA) [38].
7. **Technische architectuur:**
   - **Alloy** is "an OpenTelemetry Collector distribution" met ingebouwde Prometheus-pipelines, Loki- en Pyroscope-ondersteuning, opgebouwd uit componenten. Verzamelt metrics, logs, traces en profiles [40].
   - Mimir/Loki/Tempo-internals (downsampling e.d.): **[Niet geverifieerd]**.
8. **API & integraties:** Grafana MCP-server, `gcx` CLI en Slack [39]. Grafana Marketplace is GA [38].
9. **Dashboard & UX:** templating en variabelen zijn algemeen bekend → **[Niet geverifieerd]** in deze ronde. Grafana Pages en Workflows staan in public preview [38].
10. **Automatisering:** Assistant Automations, Workflows (public preview) [38].
11. **AI:**
    - **Assistant Investigations is GA sinds eind juli 2026** (de URL dateert 29-07-2026). Het analyseert metrics, logs, traces en profiles, stelt hypotheses op en herziet ze, en levert een gestructureerd rapport. Het kan automatisch starten vanuit alert-enrichment of IRM-webhooks [38][39].
    - Watchers is GA. Managed Sandboxes staat in public preview [38].
12. **Licentie:** Grafana, Loki, Mimir en Tempo zijn open source (AGPL; **[Niet geverifieerd]** in deze ronde). Cloud is commercieel.
    - **Grafana OnCall OSS** zou op 24-03-2026 gearchiveerd zijn, met IRM als opvolger. Dit staat alleen in snippets → **[Niet geverifieerd]**.
13. **Prijsmodel** (gezien 2026-12) [36]:
    - Free: 10k series, 50 GB logs/traces, 14 d retentie, 3 gebruikers, 3 IRM-gebruikers, 100k API-checks.
    - Pro: $19/mnd platformfee plus metrics vanaf $6,50 per 1k active series (13 mnd retentie). Logs: $0,05 processing + $0,40 write + $0,10 retentie per GB. IRM $20 per gebruiker.
    - Assistant: $20 per actieve AI-gebruiker (40M tokens; daarna $2 per 1M).
    - Enterprise: minimaal $25k/jaar.
14. **Sterk:** open standaarden, de duidelijkste alert-state-machine en kosten-tooling.
15. **Beperkingen:** de onzekerheid rond de OSS-on-call-oplossing **[Niet geverifieerd]**; veel features staan in preview [38].
16. **Interessant voor NEXORA:**
    - De **Recovering/keep-firing-state** (anti-flap zonder extra notificatie).
    - Expliciete NoData- en Error-states.
    - Kosten per active series als denkmodel voor cardinaliteitslimieten per tenant.
17. **Bronnen:** [36]–[40]

### 2.9 Prometheus (+ Alertmanager)
1. **Naam:** Prometheus / Alertmanager (CNCF).
2. **Website:** prometheus.io
3. **Categorie:** open-source metrics-TSDB met alerting.
4. **Doelgroep:** cloud-native teams, en als bouwsteen voor anderen (Coroot vereist bijvoorbeeld Prometheus [51]).
5. **Belangrijkste functionaliteiten:** Alertmanager doet "deduplicating, grouping, and routing", silences en inhibition [41].
   - Routing-tree met `group_by`, `group_wait` (standaard **30 s**), `group_interval` (standaard **5 m**; een notificatie alleen als er iets veranderd is) en `repeat_interval` (standaard **4 u**; bij voorkeur een veelvoud van group_interval) [42].
   - Inhibition met `source_matchers`, `target_matchers` en `equal` (labels moeten gelijk zijn; een ontbrekend en een leeg label tellen als gelijk) [42].
   - `time_intervals`, `mute_time_intervals` en `active_time_intervals`, niet erfelijk [42].
6. **Onderscheidend:** het de-facto referentiemodel voor groepering en inhibition. Een HA-cluster repliceert silences en notificatiestate; elke instantie ontvangt alerts zelfstandig. Optionele limiet per alertname [41].
7. **Architectuur:** HA via `--cluster-*`-flags; Prometheus moet naar álle Alertmanagers wijzen, niet via een load balancer [41]. Pull-scraping: algemeen bekend → **[Niet geverifieerd]** in deze ronde.
8–10. **API, UX en automatisering:** silences via de web-UI [41]. De rest: **[Niet geverifieerd]**.
11. **AI:** geen.
12. **Licentie:** open source (Apache-2.0 → **[Niet geverifieerd]**).
13. **Prijs:** gratis.
14. **Sterk:** een eenvoudig, bewezen notificatiemodel.
15. **Beperkingen:** geen ingebouwde on-call, escalatie of topologie. Inhibition is label-gebaseerd en niet graaf-gebaseerd **[Hypothese]**.
16. **Interessant voor NEXORA:** neem de defaults 30s/5m/4h letterlijk over als startwaarden van de outbox-sender. De `equal`-semantiek is een eenvoudige vorm van "zelfde site/VLAN"-onderdrukking.
17. **Bronnen:** [41][42]

### 2.10 Splunk Observability Cloud (beperkt onderzocht)
1–4. **Profiel:** Splunk Observability Cloud (Cisco). Splunk.com. SaaS voor infra, APM, logs en DEM. Mid-market tot enterprise **[Hypothese]**.
5. **Functionaliteiten:** Infrastructure Monitoring, APM, Observability Logs, Digital Experience Monitoring (RUM, Synthetics, Analytics), Agent Observability, App Security en Database Monitoring [43].
6. **Onderscheidend:** **"AI SRE" is in elke editie zonder meerprijs inbegrepen**, met een Troubleshooting Agent en een **Remediation Agent "built with Anthropic"** [43].
7–10. **Architectuur, API, UX en automatisering:** de detector-docs gaven een 403 → **[Niet geverifieerd]**. Detectortypes (static, sudden change, historical anomaly, resource running out) zijn algemeen bekend, maar in deze ronde niet bevestigd.
11. **AI:** zie punt 6. AI Agent Evaluation alleen in Premier; de token-allowance wordt op de pagina inconsistent vermeld [43].
12. **Licentie:** commercieel.
13. **Prijsmodel** (gezien 2026-12) [43]:
    - Free tot 15 hosts.
    - Infra $15 en APM $40 per host/mnd.
    - Logs $0,60 per GB/dag.
    - DEM $30 per 10k sessies.
    - Essentials $95 per host (inclusief APM, infra, AI SRE en 0,5 GB/dag logs per host); Premier $150 per host.
    - Edities vanaf 30 hosts.
    - Andere Splunk-pagina's (in zoekresultaten) noemden APM $55/$60 → prijzen conflicteren.
14–15. **Sterk en beperkingen:** gebundelde AI zonder meerprijs. Docs zijn deels moeilijk bereikbaar; prijspagina's spreken elkaar tegen.
16. **Interessant voor NEXORA:** AI als inbegrepen basisfunctie in plaats van een add-on, als prijs- en positioneringskeuze.
17. **Bronnen:** [43]

### 2.11 Elastic Observability
1–4. **Profiel:** Elastic Observability (9.6.0 is de nieuwste in de release notes) [45]. elastic.co. Logs-first observability met APM, infra, synthetics en SLO's. Van mid-market tot enterprise.
5. **Functionaliteiten:** Streams, Significant Events (9.4.0: "Knowledge Indicator extraction workflow") [45]. Unified Rules werd standaard in 9.4.0 [45]. SLO's, ML en workflows zitten in de tier "Complete" [44].
6. **Onderscheidend:** de AI Agent werd de standaardchat in 9.4.0; de AI Assistant is deprecated; betalabels verdwenen in 9.5.0 [45]. De EDOT Collector is in 9.5.0 opgenomen in de OTel-modus van Elastic Agent [45].
7. **Architectuur:** Elastic Agent met OTel-modus [45]. Serverless projecten met cross-project search [44].
8. **API:** Workflows (Kubernetes-connector in 9.6.0) [45]. Agent Builder [44].
9–10. **UX en automatisering:** Metrics-exploratie in Discover is GA (9.4.0) [45]. Workflows: 10k uitvoeringen gratis, daarna $0,0108 per stuk [44].
11. **AI:** AI Agent (standaard) en Managed LLM ($4,50 per 1M input-tokens, $21 per 1M output-tokens) [44][45]. De APM GenAI-tab is technical preview (9.6.0) [45]. Significant Events als "tech preview" staat alleen in een snippet → **[Niet geverifieerd]**.
12. **Licentie:** commercieel/source-available. De precieze licentie is **[Niet geverifieerd]**.
13. **Prijsmodel** (Serverless; gezien 2026-12) [44]:
    - Logs Essentials / Complete: ingest vanaf $0,07 / $0,09 per GB.
    - Metrics $0,07 / $0,023 per GB (ingang 01-07-2026).
    - Retentie $0,017 / $0,019 per GB-maand.
    - Synthetic browser $0,0123 per run (alleen Complete).
    - Egress: 50 GB gratis.
14–15. **Sterk en beperkingen:** sterke logs en zoekfunctie, en een open OTel-koers. Er was veel churn in de AI-naamgeving tussen releases [45].
16. **Interessant voor NEXORA:** gedifferentieerde prijzen voor metrics en logs per GB-maand. "Significant events" uit logs is pas relevant als NEXORA logbeheer krijgt.
17. **Bronnen:** [44][45]

---

## 3. Ontdekte minder bekende / opkomende tools

Gevonden via GitHub-repodata (stars en activiteit opgevraagd via de GitHub API op 13-12-2026) en prijspagina's. Community-signalen (HN, Reddit, AlternativeTo, G2) zijn **niet** geraadpleegd (zoekbudget op). Niet geverifieerd en dus niet opgenomen: VictoriaMetrics, OpenObserve, Gatus en HyperDX/ClickStack.

### 3.1 Netdata
- **Profiel:** netdata.cloud. Full-stack observability met "2000+ integrations".
  - GitHub 81.888★, GPL-3.0 (agent), laatste push 13-12-2026 [46].
  - Doelgroep: van homelab tot enterprise [47].
- **Architectuur:** de agent draait per node en de data blijft lokaal. Er geldt geen retentietoeslag, omdat "your data stays on your infrastructure" [47].
- **Onderscheidend — ML aan de rand** [48]:
  - Per metric 18 k-means-modellen (k=2). Elk model traint op 6 u data en elke 3 u komt er een nieuw model bij (≈ 54 u gedrag).
  - Een punt geldt alleen als anomalie als **alle 18 modellen het eens zijn**. Netdata claimt "99% minder false positives", zonder meetmethode.
  - Het anomaly-bit wordt in het bestaande opslagformaat bewaard, zonder extra opslag.
  - Overhead: ≈ 18 KB RAM per metric, en de CPU stijgt van circa 2% naar 4% van één core bij 10k metrics.
  - Node Anomaly Rate en Anomaly Advisor voor RCA. Anomaly-bits kunnen health-alerts voeden, maar ML wijzigt alert-states niet automatisch.
- **AI:** AI-conversaties (fair use), een MCP-server, en AI Investigations als add-on ($300/mnd voor 100) [47].
- **Prijs** (gezien 2026-12) [47]:
  - Community gratis tot 5 nodes. Homelab $90/jaar.
  - Business: $7 per node/mnd (jaar) en **$2 per netwerkdevice/mnd**; APM-node $15.
  - Enterprise en on-prem (air-gapped) op aanvraag.
- **Beperkingen:** de UI- en cloudlaag valt buiten de GPL **[Hypothese]**. De claims over ML-nauwkeurigheid zijn theoretisch [48].
- **Voor NEXORA:** anomaliedetectie lokaal in de Go-agent, waarbij alleen het anomaly-bit en de anomaly-rate meegaan. Dat is privacyvriendelijk en goedkoop. Ook een prijsanker per netwerkdevice.

### 3.2 Coroot
- **Profiel:** coroot.com. "Open-source observability and APM tool with AI-powered Root Cause Analysis".
  - GitHub 8.050★, Apache-2.0, laatste push 08-12-2026 [49].
- **Architectuur:** `coroot-node-agent` per node (privileged, kernel-tracing/eBPF-mounts) → Coroot. Vereist Prometheus (remote-write receiver) en ClickHouse. Installatie via Kubernetes-operator, Docker of pakketten [51].
- **Functionaliteiten:** volgens de prijspagina eBPF-monitoring, SLO-tracking, "smart alerting", deployment tracking, kostenmonitoring, continuous profiling, AI-RCA, SSO/RBAC [50].
  - De docs-navigatie toont ook Incidents, Inspections en **Risk Monitoring** [51][52].
  - Notificaties naar Slack, Teams, PagerDuty, Opsgenie en webhooks [52].
- **Prijs** (gezien 2026-12): Standard **$1 per gemonitorde CPU-core per maand**, uitdrukkelijk niet per datavolume. Premium op aanvraag. Community gratis [50].
- **Beperkingen:** inhoud van Alerting, SLO en Risk Monitoring niet geopend (alleen inhoudsopgave) [52]. Linux/Kubernetes-georiënteerd (eBPF) **[Hypothese]**.
- **Voor NEXORA:** een SLO-gerichte alert-filosofie, "Risk Monitoring" als concept naast de risico-/findingsregister van NEXORA, en een eenvoudig core-gebaseerd prijsmodel.

### 3.3 Beszel
- **Profiel:** beszel.dev. "Lightweight server monitoring with historical data, docker stats, and alerts".
  - GitHub **28.082★** in circa 2,5 jaar (aangemaakt 07-2024), MIT [53]. Een snelle stijger.
- **Architectuur:** een hub (webapp op PocketBase) en agents die metrics naar de hub sturen. De verbindingsrichting staat niet op de geopende pagina [54].
- **Functionaliteiten:** Docker/Podman-stats per container; alerts voor de meeste metrics; netwerk-responstijd; **S.M.A.R.T.-schijfgezondheid met notificatie bij falende schijf**; GPU (Nvidia/AMD/Intel); multi-user met delen door admins; OAuth/OIDC (wachtwoord uit te schakelen); back-ups naar S3; een REST API [54].
- **Prijs:** gratis (MIT) [53].
- **Beperkingen:** de alerttypes en retentie of rollups zijn niet gedocumenteerd op de geopende pagina [54].
- **Voor NEXORA:** S.M.A.R.T.-gezondheid als inventaris- en risicosignaal. De Go-agent kan dit op Windows meenemen **[Hypothese]**. Het succes laat zien hoeveel vraag er is naar "licht en eenvoudig".

### 3.4 Uptime Kuma
- **Profiel:** "A fancy self-hosted monitoring tool". GitHub **95.495★**, MIT [55].
  - Laatste stabiele versie 2.5.13 (01-12). 3.0.0-beta.4 bevat een "alpha API and MCP skeleton", een SFTP-monitor en ~14 nieuwe notificatieproviders [57].
- **Functionaliteiten:** HTTP(s), keyword, JSON-query, TCP, WebSocket, ping, DNS, **Push** (heartbeat), Docker; 90+ notificatiediensten; **meerdere statuspagina's met eigen domein**; interval 20 s; certificaatinfo; 2FA; proxy; meertalig [56].
- **Prijs:** gratis [55].
- **Beperkingen:** geen NFS-opslag; tot en met 2.x geen publieke API (de API zit in de 3.0-beta) [56][57].
- **Voor NEXORA:** de populairste referentie voor uptime-checks plus statuspagina's. Het push/heartbeat-monitortype is vergelijkbaar met de heartbeat-states van NEXORA.

### 3.5 SigNoz
- **Profiel:** OpenTelemetry-native (logs, metrics, traces, APM). GitHub 32.840★, licentie "Other" [58].
- **Prijs** (gezien 2026-12) [59]:
  - Teams vanaf $49/mnd (inclusief $49 verbruik), zonder kosten per gebruiker of host.
  - Logs en traces $0,30/GB bij 15 d tot $1,40/GB bij 1 jaar.
  - Metrics $0,10–0,18 per miljoen samples, afhankelijk van retentie.
  - Enterprise vanaf $4.000/mnd (dedicated, BYOC of self-hosted).
- **AI:** MCP-server en "Noz" AI-teammate (Teams) [59].
- **Voor NEXORA:** een prijs die expliciet aan de retentieduur hangt, als model voor tiers in de metric-retentie (nu 30 d).

### 3.6 OneUptime
- **Profiel:** "Complete open-source monitoring and observability platform". GitHub 7.888★, laatste push 13-12-2026 [60].
  - Licentie: Apache-2.0 behalve de `ee/`-map (Enterprise License) [61].
- **Functionaliteiten:** website-, API-, poort-, DNS- en certificaatchecks vanaf globale probes of **binnen je eigen netwerk**; servers, Kubernetes, VMware, databases en netwerkdevices; incidenttijdlijn; **on-call met escalatie via telefoon, SMS, e-mail, push, Slack en Teams**; publieke en private statuspagina's met onderhoudsaankondigingen; OTel-logs, -metrics en -traces; workflows en runbooks (Jira, ServiceNow); OneUptime AI (RCA met citaties, optionele PR); API, CLI en Terraform; MCP. De Community-editie bevat SAML/OIDC-SSO [61].
- **Voor NEXORA:** het referentiemodel voor "alles in één" bij status, incident en on-call. SSO in de gratis editie zet de verwachtingen.

### 3.7 Better Stack
- **Profiel:** betterstack.com. Uptime, incidentbeheer, on-call, statuspagina's en telemetrie [62].
- **Prijs** (gezien 2026-12) [62]:
  - Free: 10 monitors en heartbeats, 1 statuspagina, 3 GB logs (3 d).
  - Responder-licentie $29/mnd (jaar), inclusief onbeperkt bellen en SMS.
  - +50 monitors $21/mnd.
  - Statuspagina: extra $12/mnd; wachtwoordbeveiliging $42; SSO of white-label $208 per pagina.
  - Logs ingest $0,10/GB (EU).
- **AI:** een "Slack-native AI SRE agent", per token gefactureerd met een vrije modelkeuze (o.a. Claude-, Gemini- en DeepSeek-modellen), plus een MCP-server [62].
- **Voor NEXORA:** statuspagina-features (wachtwoord, SSO, abonnees) als duidelijk afgebakende upsell. Transparante doorbelasting van AI-tokens.

---

## 4. Patronen

### 4.1 Features in ≥3 platforms

| Patroon | Platforms (bron) | Relevantie NEXORA |
|---|---|---|
| Afhankelijkheids-/topologie-gebaseerde onderdrukking | Checkmk parents/UNREACH [1]; PRTG dependencies [14]; LogicMonitor DAM [28]; Zabbix dependencies-tab [9] en cause/symptom [8]; Dynatrace problems [32]; New Relic "Topologically Dependent" [35]; Alertmanager inhibition [42] | Topologie bestaat al → hoogste ROI |
| Soft/hard-, pending- en hysterese-logica | Checkmk soft/hard [1]; Zabbix recovery expression [9]; Datadog recovery threshold [20]; Grafana pending/keep-firing/Recovering [37]; New Relic threshold duration [34] | Basiskwaliteit |
| Expliciete no-data-semantiek | Datadog 5 opties [20]; New Relic loss of signal en gap filling [34]; Grafana NoData-state [37]; Zabbix `nodata()` [10]; Checkmk staleness [1] | Heartbeats → "geen data ≠ 0" |
| Onderhoud/downtime/silences | Checkmk [1]; Datadog RRULE [22]; Alertmanager silences en mute-intervallen [41][42]; PRTG [14]; Zabbix onderhoud per trigger [7] | Bestaat; uitbreiden |
| Groepering/bundeling van notificaties | Alertmanager [42]; Checkmk bulk [6]; Datadog multi-alert [20]; New Relic issues [35]; Dynatrace problems [32] | Sender ontbreekt |
| Escalatie/on-call | Checkmk notificatienummers [6]; Datadog On-Call [21]; Grafana IRM [36]; Better Stack responders [62]; OneUptime [61] | Gat |
| Baselines/anomaliedetectie | New Relic [34]; Netdata [48]; PRTG [17]; LogicMonitor [27]; Datadog/Splunk **[Niet geverifieerd]** | P2 |
| AI-assistent/-agent voor RCA | Datadog Bits [24]; Grafana Investigations [39]; Dynatrace Intelligence [31]; Checkmk Explain [3]; PRTG MAX [19]; Splunk AI SRE [43]; Elastic AI Agent [45]; LogicMonitor Edwin [29]; Better Stack [62]; OneUptime [61]; Coroot [50] | Al adviserend; privacy als USP |
| MCP-server | Zabbix [8]; Datadog [23]; Grafana [39]; Netdata [47]; SigNoz [59]; OneUptime [61]; Better Stack [62]; Uptime Kuma (beta) [57] | P3 |
| OTel/OTLP-ingest | Zabbix 8.0 [8]; Checkmk 2.5 [3]; Grafana Alloy [40]; Elastic EDOT [45]; SigNoz [58]; OneUptime [61] | Brug naar Linux/macOS |
| SNMP-autodiscovery met device-profielen | Datadog sysObjectID [26]; PRTG discovery en aanbevelingen [14][17]; LogicMonitor discovery [27]; Checkmk Relay-SNMP [3]; Zabbix SNMP/LLD [7] | Collector bestaat; profielen toevoegen |
| Synthetic/uptime-checks | Checkmk [2]; Datadog [21]; Grafana [36]; Dynatrace [30]; Elastic [44]; Uptime Kuma [56]; Better Stack [62]; OneUptime [61] | Gat |
| Statuspagina's | Uptime Kuma [56]; Better Stack [62]; OneUptime [61] | Gat (MKB-waarde) |
| Agent-zelfregistratie/-enrolment | Checkmk auto-registratie [4]; Zabbix active-agent-autoregistratie [11]; Datadog-autodiscovery voor devices [26] | Tokens bestaan; regels toevoegen |

### 4.2 Zeldzame of onderscheidende features
- **Routeringsvertraging plus originating/dependent-labels, met een validatiemodus** (LogicMonitor) [28]. Een **processing-state** tot 3 min (Dynatrace) [32]. Bij CMC een korte vertraging totdat de parent bevestigd is (Checkmk) [1]. Alle drie lossen hetzelfde op: "wacht kort, zodat de oorzaak zichtbaar wordt".
- **Correlatieregels simuleren op 7 dagen historie** (New Relic) [35].
- **ML aan de rand met consensus van 18 modellen en een anomaly-bit in de opslag** (Netdata) [48].
- **Similar-sensor-detectie en dekkingsaanbevelingen** (PRTG) [17].
- **Device Health ↔ correlatie met config-wijzigingen** (Datadog) [25].
- **Auto-mute bij verwachte beëindiging** (Datadog cloud-VM's [22]; New Relic `termination: expected` [34]).
- **Tijdgebonden dashboard-uitnodigingen zonder account** (Checkmk) [3].
- **AI-uitleg ook bedoeld als incidentrapport voor niet-technici** (Checkmk) [3].
- **MCP strikt binnen API-tokenrechten, API standaard uit per rol** (Zabbix) [8].
- **Prijsmodellen die niet op datavolume rusten:** per CPU-core (Coroot) [50]; geen retentietoeslag omdat de data lokaal blijft (Netdata) [47]; Hybrid Units met gewichten (LogicMonitor) [27].
- **"Risk Monitoring" als observability-onderdeel** (Coroot, alleen de naam geverifieerd) [52].
- **S.M.A.R.T. als standaardsignaal** in een lichte tool (Beszel) [54].

### 4.3 Kansen om capaciteiten te combineren (één geïntegreerd platform) [Hypothese]
1. **Inventaris + topologie + alerting:** discovery levert topologie; topologie levert onderdrukking; onderdrukking verbetert de availability-rapporten. Geen enkel MKB-gericht platform heeft dit end-to-end met een rapportage die "door afhankelijkheid gepauzeerd" uitsluit. PRTG komt het dichtst in de buurt [14].
2. **Monitoring + risicoregister:** voorspelling ("schijf vol over 9 dagen"), S.M.A.R.T.-signalen en certificaatverloop worden automatisch **voorstellen** in het risicoregister, binnen het goedkeuringsmodel van NEXORA.
3. **Monitoring + historie:** alert-detailpagina's tonen automatisch "wijzigingen in de 24 u ervoor" uit de infra-historietijdlijn (zoals Datadog Device Health [25], maar dan breed).
4. **Monitoring + duplicaatdetectie:** dubbele sensoren of metrics (PRTG [17]) koppelen aan de bestaande duplicaat-devicesignalen.
5. **Privacy-first AI:** een uitleg op een geredigeerde alert-context (geen IP's of hostnamen), als tegenhanger van Checkmk, PRTG en Datadog, waar datagebruik niet gedocumenteerd is [3][19][23].

---

## 5. Feature-kandidaten voor NEXORA

Prioriteiten: P0 = essentieel, P1 = hoge waarde, P2 = interessante uitbreiding, P3 = experimenteel.

### F1 — Topologie-gebaseerde alertonderdrukking (UNREACH / dependent) — **P0, M**
- **Wat:** alerts van devices "achter" een uitgevallen upstream-node (switch, firewall, collector) krijgen de status *Onbereikbaar (afhankelijk)* in plaats van *Down* en worden niet genotificeerd.
- **Probleem:** alertstormen bij een uitval van één switch of VPN; onterechte downtime in rapporten.
- **Hoe:**
  - Als het upstream-device in de dependency-graaf DOWN is, wordt het downstream-device UNREACH.
  - Met meerdere parents is het device bereikbaar zolang er één UP is.
  - Optioneel een routeringsvertraging van 30–120 s en een hold van 5 min na herstel.
- **Platforms:** Checkmk [1], PRTG [14], LogicMonitor [28], Zabbix [8][9], Dynatrace [32], New Relic [35].
- **Wat de implementatie interessant maakt:** de UNREACH-semantiek met meerdere parents van Checkmk [1]; de entry points, routeringsvertraging, validatiemodus en het originating/dependent-label van LogicMonitor [28]; PRTG sluit "dependency-paused" uit van de downtime [14].
- **Binnen NEXORA:**
  - pg_cron-evaluatie (elke minuut) loopt de afhankelijkheidsgraaf af vanaf de collector als root.
  - Alerts krijgen een `root_cause_alert_id` en de rol `originating`/`dependent`.
  - Notificatiebeleid per rol.
  - Eerst een "annoteren, niet onderdrukken"-modus.
- **Modules:** topologie, monitoring, alerts, beschikbaarheidsrapporten, impactanalyse.
- **Afhankelijkheden:** de dependency-richting moet betrouwbaar zijn (LLDP/CDP-buren zijn niet altijd gericht). De collector-locatie moet in de graaf staan.
- **Risico's:** een foute topologie onderdrukt echte storingen. Mitigatie: originating-alerts nooit onderdrukken [28], een validatiemodus, en dependent alerts blijven zichtbaar.
- **Onderbouwing P0:** het meest gedeelde patroon onder alle infra-tools, en NEXORA heeft de dure helft (de topologie) al.

### F2 — Notificatie-sender met groepering, bundeling, herhaling en escalatie — **P0, M–L**
- **Wat:** de outbox daadwerkelijk afleveren (e-mail, Teams/Slack-webhook, generieke webhook), met groepering, bundeling, herhaling en escalatie.
- **Probleem:** zonder aflevering is alerting niet bruikbaar. Zonder groepering volgt notificatiemoeheid.
- **Hoe:**
  - Group-sleutel per beleid (bijv. organisatie + locatie + regel).
  - `group_wait` 30 s, `group_interval` 5 min, `repeat_interval` 4 u [42].
  - Bundel per device (Checkmk bulk met een maximale bundelgrootte [6]).
  - Escalatie op notificatienummer of tijd zonder acknowledge: stap 1 engineers, stap 2 admin, stap 3 dagelijkse samenvatting [6].
  - Retry met de semantiek tijdelijk (1) / definitief (≥2) [5].
- **Platforms:** Alertmanager [41][42], Checkmk [5][6], Datadog multi-alert [20], Better Stack en OneUptime voor on-call [61][62].
- **Wat de implementatie interessant maakt:** de Alertmanager-defaults zijn eenvoudig en beproefd. De escalatie van Checkmk werkt zonder apart on-call-product.
- **Binnen NEXORA:**
  - Een worker leest de outbox met `FOR UPDATE SKIP LOCKED`, stuurt af en logt naar de audit-log **[Hypothese]**.
  - Acknowledge stopt de escalatie.
  - Herstelmelding ("all clear") naar de laatst genotificeerde groep [6].
- **Modules:** alerts, notificatiebeleid, onderhoudsvensters, audit.
- **Afhankelijkheden:** SMTP of een maildienst, en secrets-beheer voor webhooks. On-call-roosters zijn een latere uitbreiding (dan L).
- **Risico's:** dubbele verzending bij crashes (idempotentiesleutel nodig); spamreputatie van e-mail.
- **Onderbouwing P0:** zonder dit levert de rest van de alerting geen waarde op.

### F3 — Alert-state-machine: soft/hard, pending, keep-firing, flapping, hysterese — **P0, S–M**
- **Wat:** per regel instellen: "pas alarm na N evaluaties of X min", "pas herstel als de waarde onder Y blijft" en "flapping-detectie stopt notificaties tot de toestand stabiel is".
- **Probleem:** ruis door korte pieken en heen-en-weer schakelende toestanden.
- **Hoe:**
  - States: OK → Pending → Firing → Recovering → OK, plus een Flapping-vlag (het aantal wisselingen in een venster boven een drempel).
  - Een herstel-drempel apart van de alarm-drempel.
- **Platforms:** Checkmk soft/hard en flapping [1]; Zabbix recovery expression [9]; Grafana Pending/Recovering [37]; Datadog recovery threshold [20].
- **Wat de implementatie interessant maakt:** Grafana: opnieuw triggeren tijdens Recovering geeft geen nieuwe notificatie [37]. Checkmk: bij flapping alleen een melding bij start en einde [5].
- **Binnen NEXORA:** een uitbreiding van de evaluatiefunctie die elke minuut draait. Kolommen `pending_for`, `keep_firing_for`, `recovery_threshold` en `flap_threshold`.
- **Modules:** monitoring, alerts, rapporten.
- **Afhankelijkheden:** de huidige evaluatie moet state per instantie bijhouden.
- **Risico's:** te complexe UI. Mitigatie: verstandige standaardwaarden (bijv. 3 pogingen, zoals het Checkmk-voorbeeld [1]).
- **Onderbouwing P0:** goedkoop en essentieel voor vertrouwen in alerts.

### F4 — Expliciete "geen data"-semantiek per regel — **P1, S**
- **Wat:** per regel kiezen wat ontbrekende data betekent.
- **Probleem:** een agent die stopt, een uitgeschakeld device of een gat in samples wordt nu mogelijk als 0 of als OK gezien **[Hypothese]**.
- **Hoe:** een enum per regel: *behandel als 0 / laatste toestand / "Geen data" tonen / "Geen data" tonen en notificeren / OK*. Daarnaast staleness als n × het interval [1].
- **Platforms:** Datadog [20], New Relic gap filling en loss of signal [34], Grafana NoData [37], Checkmk staleness [1].
- **Wat de implementatie interessant maakt:** de "expected termination" van New Relic [34] en de auto-mute bij beëindiging in Datadog [22] voorkomen valse alarmen bij geplande uitschakeling.
- **Binnen NEXORA:** de inventarisstatus "Uit gebruik" of "Gepland afgevoerd" onderdrukt no-data-alerts automatisch.
- **Modules:** monitoring, inventaris, alerts.
- **Afhankelijkheden:** F3.
- **Risico's:** verkeerde standaardwaarden. "Geen data" moet zichtbaar blijven en mag nooit stil OK worden.
- **Onderbouwing P1:** klein werk met grote helderheid. Past direct bij de heartbeat-architectuur.

### F5 — Onderhoudsvensters v2 — **P1, S–M**
- **Wat:** terugkerend onderhoud via RRULE, met scope op tags, groepen, locatie of een **topologie-subboom**, en duidelijk gedrag bij het einde van het venster.
- **Probleem:** wekelijkse patchvensters en onderhoud aan een hele vestiging.
- **Hoe:**
  - Een RRULE ("3e maandag").
  - Nieuwe devices die binnen de scope vallen, worden automatisch meegenomen.
  - Aan het eind van het venster wordt opnieuw genotificeerd als een regel nog in alarm staat.
  - Optie "eerste herstel dempen".
  - Handmatig annuleren notificeert niet [22].
- **Platforms:** Datadog [22], Checkmk [1], Alertmanager [42], Zabbix per trigger [7].
- **Wat de implementatie interessant maakt:** de eindsemantiek van Datadog [22]. Checkmk telt downtime mee in availability [1].
- **Binnen NEXORA:** de onderhoudsvensters bestaan al. Toevoegen: RRULE, subboom-scope en eindgedrag. Het beschikbaarheidsrapport houdt "gepland onderhoud" apart.
- **Modules:** alerts, topologie, rapporten.
- **Afhankelijkheden:** een RRULE-bibliotheek en tijdzones (Europe/Amsterdam).
- **Risico's:** randgevallen rond zomer- en wintertijd.
- **Onderbouwing P1:** veelgevraagd en uitbreiding van iets wat al bestaat.

### F6 — Uptime- en synthetische checks vanuit de collector (HTTP/TLS/DNS/TCP) — **P1, M**
- **Wat:** de collector controleert URL's (statuscode, keyword), TLS-certificaatverloop, DNS-records en TCP-poorten. Daarnaast een push/heartbeat-monitortype voor scripts en back-upjobs.
- **Probleem:** MKB-klanten willen ook websites, VPN-endpoints en certificaten bewaken.
- **Hoe:** een checkdefinitie in de database; de collector haalt die op, voert ze uit en ingest het resultaat als metric en state.
- **Platforms:** Uptime Kuma [56], Better Stack [62], OneUptime [61], Checkmk Synthetic [2], Datadog Synthetics [21].
- **Wat de implementatie interessant maakt:** OneUptime voert checks "binnen je eigen netwerk" uit [61]. Het push-type van Uptime Kuma [56].
- **Binnen NEXORA:** checks worden alleen uitgevoerd op door de admin goedgekeurde doelen (vergelijkbaar met de subnet-goedkeuring). Certificaatverloop gaat automatisch naar het risicoregister als voorstel (zie F11).
- **Modules:** collector, monitoring, alerts, risico.
- **Afhankelijkheden:** uitbreiding van de agent, en een ingest-contract (OpenAPI).
- **Risico's:** de collector als aanvalsoppervlak (SSRF-achtige misbruik van checks). Mitigatie: een allowlist en goedkeuring.
- **Onderbouwing P1:** hoge MKB-waarde; de collector-infrastructuur bestaat al.

### F7 — Statuspagina's en servicegezondheid/SLO — **P2, M**
- **Wat:** groepen in de topologie markeren als "dienst". Per dienst een beschikbaarheidsdoel, een error budget, en een publieke of afgeschermde statuspagina met onderhoudsaankondigingen.
- **Probleem:** management en klanten willen één status in plaats van device-alerts.
- **Hoe:** het SLO-doel wordt vergeleken met de beschikbaarheid. Het rapport zonder gepland onderhoud en afhankelijkheids-pauzes geeft het budgetverbruik. De statuspagina krijgt een token-URL of een wachtwoord.
- **Platforms:** statuspagina's bij Uptime Kuma [56], Better Stack [62] en OneUptime [61]; SLO's bij Elastic Complete [44] en Coroot [50].
- **Wat de implementatie interessant maakt:** het upsell-model van Better Stack (wachtwoord, SSO en white-label per pagina) [62]. De tijdgebonden dashboard-uitnodigingen van Checkmk [3].
- **Binnen NEXORA:** hergebruik van topologiegroepen en availability-rapporten. Voor publieke pagina's is een aparte, minimaal geautoriseerde route nodig (RLS-uitzondering via een server-side view).
- **Modules:** topologie, rapporten, onderhoud.
- **Afhankelijkheden:** F1 en F5 voor correcte cijfers.
- **Risico's:** onbedoelde informatielekken op publieke pagina's.
- **Onderbouwing P2:** waardevol, maar bouwt voort op F1 en F5.

### F8 — SNMP-apparaatprofielen, discovery-taken en dekkingsaanbevelingen — **P1, M**
- **Wat:**
  - Herken het devicetype via `sysObjectID` → een profiel met standaardmetrics en -regels.
  - Geplande discovery-taken per goedgekeurd subnet.
  - "Dit device heeft interfaces of volumes zonder monitoring."
- **Probleem:** handmatig configureren schaalt niet; dekkingsgaten blijven onzichtbaar.
- **Hoe:** een profielenbibliotheek (YAML of database). De collector vult metrics op basis van het profiel. Een periodieke vergelijking tussen inventaris en regels levert aanbevelingen op.
- **Platforms:** Datadog sysObjectID-profielen en autodiscovery-dedup [26]; PRTG smart sensor recommendations en auto-discovery tasks [17][18]; LogicMonitor Automated Infrastructure Discovery [27].
- **Wat de implementatie interessant maakt:** de dedup-optie van Datadog [26]. De "similar sensor detection" van PRTG [17] sluit aan op de duplicaatdetectie van NEXORA.
- **Binnen NEXORA:** aanbevelingen worden *voorstellen* in de automation-module (goedkeuring door de admin), in lijn met de bestaande filosofie.
- **Modules:** collector, inventaris, automation, duplicaatdetectie.
- **Afhankelijkheden:** het onderhoud van een profielenbibliotheek (veel vendors).
- **Risico's:** onderhoudslast. Begin met de top-10 MKB-vendors **[Hypothese]**.
- **Onderbouwing P1:** de collector bestaat; dit vergroot de waarde per device sterk.

### F9 — Agent-autoregistratie via regels en zelf-update van de agent — **P1, M**
- **Wat:** enrolment-tokens krijgen regels: labels die de agent meestuurt, bepalen automatisch locatie, groep, tags en standaardregels. Afgewezen registraties zijn zichtbaar met een reden. De agent kan zichzelf gefaseerd updaten.
- **Probleem:** handwerk bij uitrol; versiedrift tussen agents.
- **Hoe:** een registratieverzoek met labels wordt vergeleken met de regel (eerste match) → device aanmaken of koppelen (met duplicaatcheck) → profiel toepassen.
- **Platforms:** Checkmk auto-registratie met labels, map en simulatie [4], Checkmk Relay die zichzelf updatet [3], Zabbix active-agent-autoregistratie [11].
- **Wat de implementatie interessant maakt:** de simulatie bij afwijzing [4]. De `new group delay` van Datadog voorkomt alerts direct na enrolment [20].
- **Binnen NEXORA:** een uitbreiding van de bestaande enrolment-tokens en duplicaatsignalen. Updates via ondertekende binaries en kanalen (stable/preview).
- **Modules:** agent, ingest-API, inventaris, audit.
- **Afhankelijkheden:** code-signing en update-infrastructuur.
- **Risico's:** supply-chain-risico bij automatische updates. Mitigatie: handtekeningverificatie en een admin-goedkeuring per kanaal.
- **Onderbouwing P1:** een directe tijdwinst voor MSP's en IT-afdelingen.

### F10 — Incidentcorrelatie: alerts → incident (oorzaak/symptoom) — **P2, L**
- **Wat:** gerelateerde alerts worden gebundeld tot één incident met een vermoedelijke oorzaak en symptomen.
- **Probleem:** bij grotere storingen ontstaan losse alerts zonder overzicht.
- **Hoe:** regels op topologie (F1), tijdvenster (standaard 20 min [35]) en attributen (locatie, VLAN). Een incident sluit pas als alle onderdelen hersteld zijn.
- **Platforms:** New Relic decisions [35], Dynatrace problems [32], Zabbix 8.0 CEP cause/symptom [8].
- **Wat de implementatie interessant maakt:** de simulatie op 7 dagen historie van New Relic [35]; het merge-venster van Dynatrace (90 min) [32]; het handmatig markeren als symptoom in Zabbix [8].
- **Binnen NEXORA:** een incidenttabel boven alerts, en een "dry-run" van correlatieregels op historie.
- **Modules:** alerts, topologie, tijdlijn, AI-assistent.
- **Afhankelijkheden:** F1 en F2.
- **Risico's:** onterecht samengevoegde incidenten. Complexiteit voor het MKB.
- **Onderbouwing P2:** F1 levert al 70% van de waarde **[Hypothese]**; dit is de volgende stap.

### F11 — Capaciteitsvoorspelling → voorstel in het risicoregister — **P1, M**
- **Wat:** een lineaire of seizoensgebonden trend op rollups (schijf, geheugen, licenties) voorspelt "vol over N dagen". Samen met signalen als certificaatverloop en S.M.A.R.T.-waarschuwingen levert dat een **voorstel** voor een risico of finding op.
- **Probleem:** reactief beheer. MKB's ontdekken volle schijven pas bij een storing.
- **Hoe:** een dagelijkse pg_cron-job met regressie over 14–30 dagen rollups. Een drempel ("< 14 dagen") maakt een voorstel aan dat de admin goedkeurt.
- **Platforms:** LogicMonitor "Data Forecast Visualizations" [27]; Coroot "Risk Monitoring" (alleen de naam) [52]; Beszel S.M.A.R.T. [54]; Splunk "resource running out" **[Niet geverifieerd]**.
- **Wat de implementatie interessant maakt:** niemand koppelt dit aantoonbaar aan een formeel risicoregister met goedkeuring → **een onderscheidend vermogen voor NEXORA [Hypothese]**.
- **Binnen NEXORA:** de automation-module maakt een voorstel; het risicoregister krijgt het na goedkeuring.
- **Modules:** monitoring-rollups, automation, risico, rapporten.
- **Afhankelijkheden:** rollups langer dan 30 dagen (de huidige retentie is 30 dagen voor samples; rollups langer bewaren).
- **Risico's:** valse voorspellingen bij sprongen (opschoning). Toon het betrouwbaarheidsinterval.
- **Onderbouwing P1:** relatief klein, sterk onderscheidend, en past bij de bestaande modules.

### F12 — Baselines en dynamische drempels (anomaliedetectie) — **P2, L**
- **Wat:** drempels per metric op basis van historie (bijv. tijd-van-de-week-percentielen). Optioneel een anomalie-score in de agent.
- **Probleem:** statische drempels passen slecht bij variabele workloads.
- **Hoe:**
  - Variant A (server): een percentielband per uur en weekdag uit rollups.
  - Variant B (edge): de Go-agent berekent een anomaly-bit per metric, zoals bij Netdata (k-means, consensus) [48].
- **Platforms:** Netdata [48], New Relic anomaly thresholds [34], PRTG AI baselines [17], LogicMonitor Dynamic Thresholds [27].
- **Wat de implementatie interessant maakt:** bij Netdata gaat geen ruwe data naar centraal, de overhead is laag en het anomaly-bit kost geen extra opslag [48]. Dat past bij het privacyprofiel van NEXORA.
- **Binnen NEXORA:** eerst variant A als "suggestie voor drempel" (goedkeuring door de admin), later een alerttype "anomalie".
- **Modules:** monitoring, alerts, agent.
- **Afhankelijkheden:** voldoende historie; F3.
- **Risico's:** onverklaarbare alerts. New Relic verliest de geleerde historie bij een wijziging van de richting [34], dus versiebeheer van het model is nodig.
- **Onderbouwing P2:** veel marketingclaims in de markt. Eerst de basis (F1–F3) op orde.

### F13 — "Leg deze alert uit" in de bestaande AI-assistent (privacy-first) — **P2, M**
- **Wat:** een knop op een alert of incident die een uitleg in gewone taal genereert, plus waarschijnlijke oorzaken, controlestappen en een korte incidentsamenvatting voor niet-technici.
- **Probleem:** engineers in het MKB missen diepe kennis van elk device.
- **Hoe:** context bouwen (regel, waardeverloop, topologie-rol, recente wijzigingen) → **redactie** (IP's en hostnamen vervangen door labels zoals "device A, rol: core-switch") → LLM → antwoord, met een bronverwijzing naar de NEXORA-data.
- **Platforms:** Checkmk "Explain with AI" [3], PRTG MAX [19], Grafana Investigations [39], Datadog Bits AI SRE [24], Splunk AI SRE [43].
- **Wat de implementatie interessant maakt:** Checkmk ziet de uitleg ook als incidentrapport voor stakeholders [3]. Grafana levert een gestructureerd rapport met bewijs en vervolgstappen [39].
- **Binnen NEXORA:** blijft adviserend en read-only, binnen het bestaande quotum (30 per uur). Redactie en het gebruik van data worden zichtbaar gemaakt voor de gebruiker, in tegenstelling tot concurrenten [3][19].
- **Modules:** AI-assistent, alerts, topologie, tijdlijn.
- **Afhankelijkheden:** F10 helpt (incidentcontext).
- **Risico's:** hallucinaties; kosten. Mitigatie: alleen eigen data als bron, en "geen acties".
- **Onderbouwing P2:** marktverwachting in 2026, maar de waarde hangt af van de kwaliteit van de alerts (F1–F3).

### F14 — OTLP-metrics-ingest als brug naar Linux/macOS/cloud — **P2, L**
- **Wat:** een OTLP/HTTP-endpoint op de ingest-API dat metrics van de OpenTelemetry Collector of Grafana Alloy (hostmetrics) accepteert en aan inventaris-devices koppelt.
- **Probleem:** NEXORA heeft alleen een Windows-agent; Linux en macOS ontbreken.
- **Hoe:** tokens per bron, mapping van resource-attributen (host.name, host.id) naar een device (met duplicaatcheck), een whitelist van metrics en cardinaliteitslimieten per tenant.
- **Platforms:** Zabbix 8.0 (OTLP via proxies) [8], Checkmk 2.5 (OTLP + Prometheus) [3], Alloy als OTel-distributie [40], Elastic EDOT [45], SigNoz [58].
- **Wat de implementatie interessant maakt:** zelfs klassieke tools (Zabbix, Checkmk) kozen in 2026 voor OTel in plaats van eigen agents voor nieuwe signalen [3][8].
- **Binnen NEXORA:** alleen metrics (geen traces of logs, buiten scope). Rollups via de bestaande pipeline.
- **Modules:** ingest-API, inventaris, monitoring.
- **Afhankelijkheden:** protobuf/JSON-OTLP-parsing en limieten op cardinaliteit (vgl. de per-series-prijzen van Grafana [36]).
- **Risico's:** cardinaliteitsexplosie raakt de Postgres-opslag. Mitigatie: een harde limiet per tenant.
- **Onderbouwing P2:** strategisch, maar groot. Alternatief: een eigen Linux-agent.

### F15 — Read-only MCP-server per tenant — **P3, M**
- **Wat:** een MCP-endpoint waarmee externe AI-clients alerts, inventaris en topologie **lezen**, binnen de rechten van een API-token.
- **Probleem:** klanten willen hun eigen AI-tools (Claude, Copilot) op hun monitoringdata gebruiken.
- **Hoe:** MCP-tools die bestaande RLS-beveiligde queries aanroepen. Geen schrijfacties, of hooguit "acknowledge" als expliciete opt-in.
- **Platforms:** Zabbix 8.0 (rechten via API-token, API standaard uit per rol) [8], Datadog [23], Grafana [39], Netdata [47], SigNoz [59], OneUptime [61], Better Stack [62], LogicMonitor [29].
- **Wat de implementatie interessant maakt:** het rechtenmodel van Zabbix [8]. Dat LogicMonitor's MCP read-only is, staat alleen in een snippet (**[Niet geverifieerd]**).
- **Binnen NEXORA:** spanning met het AI-privacybeleid (geen IP's of hostnamen naar een LLM). Bij MCP kiest de klant zelf het LLM, dus dit moet een expliciete opt-in per organisatie zijn, met audit-logging.
- **Modules:** API, rollen, audit, AI.
- **Afhankelijkheden:** API-tokens met scopes.
- **Risico's:** dataexfiltratie via derde partijen; prompt-injection via devicenamen.
- **Onderbouwing P3:** iedereen heeft het, maar de vraag vanuit het MKB en het privacy-risico zijn onzeker.

**Bewust niet opgenomen** (buiten de NEXORA-scope of te groot): APM/tracing, logbeheer en remediation. Remediation botst met het principe van NEXORA om geen remote acties uit te voeren. On-call-roosters staan als latere uitbreiding van F2.

---

## 6. Bronnen (allemaal geopend, toegang 2026-12)

1. https://docs.checkmk.com/latest/en/monitoring_basics.html
2. https://checkmk.com/pricing
3. https://checkmk.com/blog/key-highlights-checkmk-25
4. https://docs.checkmk.com/latest/en/hosts_autoregister.html
5. https://docs.checkmk.com/latest/en/notifications.html
6. https://docs.checkmk.com/latest/en/notification_rules.html
7. https://www.zabbix.com/documentation/current/en/manual/introduction/whatsnew
8. https://linuxiac.com/zabbix-8-0-lts-monitoring-platform-released-with-opentelemetry-clickhouse-and-ai-integration/
9. https://www.zabbix.com/documentation/8.0/en/manual/config/triggers/trigger
10. https://www.zabbix.com/documentation/current/en/manual/config/triggers/expression
11. https://www.zabbix.com/documentation/8.0/en/manual/concepts/agent
12. https://www.zabbix.com/documentation/8.0/en/manual/config/event_correlation
13. https://www.zabbix.com/license
14. https://www.paessler.com/manuals/prtg/dependencies
15. https://www.paessler.com/prtg/pricing
16. https://www.paessler.com/manuals/prtg/architecture_and_user_interfaces
17. https://www.paessler.com/prtg/features/ai-in-prtg
18. https://blog.paessler.com/discover-more-manage-less-prtg-26.3.122-introduces-auto-discovery-tasks
19. https://blog.paessler.com/three-new-sensors-smarter-monitoring-prtg-26.2.120-is-here
20. https://docs.datadoghq.com/monitors/configuration/
21. https://www.datadoghq.com/pricing/list/
22. https://docs.datadoghq.com/monitors/downtimes/
23. https://www.datadoghq.com/newsroom/press-releases/datadog-makes-operations-fully-autonomous-with-new-bits-ai-capabilities-and-ai-control-plane/
24. https://www.datadoghq.com/newsroom/press-releases/datadog-launches-bits-ai-sre-agent-to-resolve-incidents-faster/
25. https://docs.datadoghq.com/network_monitoring/devices/
26. https://docs.datadoghq.com/network_monitoring/devices/snmp_metrics/
27. https://www.logicmonitor.com/pricing
28. https://www.logicmonitor.com/support/dependent-alert-mapping
29. https://www.logicmonitor.com/press/logicmonitor-makes-ai-the-front-door-to-it-operations
30. https://www.dynatrace.com/pricing/
31. https://www.dynatrace.com/news/press-release/dynatrace-intelligence-redefines-observability/
32. https://docs.dynatrace.com/docs/dynatrace-intelligence/root-cause-analysis
33. https://newrelic.com/pricing
34. https://docs.newrelic.com/docs/alerts/create-alert/create-alert-condition/create-nrql-alert-conditions/
35. https://docs.newrelic.com/docs/alerts/organize-alerts/change-applied-intelligence-correlation-logic-decisions/
36. https://grafana.com/pricing/
37. https://grafana.com/docs/grafana/latest/alerting/fundamentals/alert-rule-evaluation/
38. https://grafana.com/blog/observabilitycon-2026-announcements
39. https://grafana.com/whats-new/2026-07-29-assistant-investigations-is-now-generally-available-in-grafana-cloud/
40. https://grafana.com/docs/alloy/latest/introduction/
41. https://prometheus.io/docs/alerting/latest/alertmanager/
42. https://prometheus.io/docs/alerting/latest/configuration/
43. https://www.splunk.com/en_us/products/pricing/observability.html
44. https://www.elastic.co/pricing/serverless-observability
45. https://www.elastic.co/guide/en/observability/current/whats-new.html
46. https://api.github.com/repos/netdata/netdata
47. https://www.netdata.cloud/pricing/
48. https://learn.netdata.cloud/docs/netdata-ai/anomaly-detection
49. https://api.github.com/repos/coroot/coroot
50. https://coroot.com/pricing/
51. https://docs.coroot.com/
52. https://docs.coroot.com/alerting/
53. https://api.github.com/repos/henrygd/beszel
54. https://beszel.dev/guide/what-is-beszel
55. https://api.github.com/repos/louislam/uptime-kuma
56. https://github.com/louislam/uptime-kuma
57. https://github.com/louislam/uptime-kuma/releases
58. https://api.github.com/repos/SigNoz/signoz
59. https://signoz.io/pricing/
60. https://api.github.com/repos/OneUptime/oneuptime
61. https://github.com/OneUptime/oneuptime
62. https://betterstack.com/pricing

---

## 7. Open vragen en gaten in dit onderzoek

- **Zoekbudget op:** community-signalen (Hacker News, r/sysadmin, r/devops, r/selfhosted, Product Hunt, AlternativeTo, G2/Capterra) zijn niet geraadpleegd. Kandidaten VictoriaMetrics, OpenObserve, Gatus en HyperDX/ClickStack zijn niet geverifieerd.
- **Niet bereikt:**
  - Zabbix: de dependency-docs (404) en de details van CEP (8.0). Die laatste komen uit een secundaire bron [8].
  - Splunk: de detector-docs (403).
  - Datadog: de Event Management-correlatie (verkeerde pagina).
  - LogicMonitor: de collector-architectuur.
  - Zabbix Cloud en supportprijzen (404).
- **Alleen uit snippets, dus niet geverifieerd:**
  - De archivering van Grafana OnCall OSS (24-03-2026).
  - De status van Elastic Significant Events ("tech preview").
  - De read-only-claim van LogicMonitor MCP.
  - De ruisreductieclaims van LogicMonitor (maart 2025, ouder dan 18 maanden).
  - De PostgreSQL-opslaglaag van PRTG (beta, 26.1.118).
  - De hernoeming van de Checkmk-edities en de licentieverificatie voor alle commerciële edities in 2.5.
- **Datamodel:** concrete rollup- en downsampling-regels (Zabbix trends, Mimir/Prometheus) en de omgang met cardinaliteit zijn alleen indirect onderbouwd (Grafana per active series [36], Checkmk "high-cardinality backend" [3], Datadog custom metrics [21]). De interne mechanismen zijn niet onderzocht.
- **Flapping-drempels:** de exacte algoritmes van Checkmk (percentage state changes) staan niet in de geopende docs [1].
- **AI-status:** bij Datadog (30-11-2026), Dynatrace Intelligence, LogicMonitor Edwin en PRTG-anomaliedetectie ontbreken GA- of previewlabels. Datagebruik en hosting zijn voor Checkmk "Explain with AI" en PRTG MAX ongedocumenteerd. Voor de positionering van NEXORA is dat relevant om bij de leverancier na te vragen.
- **Prijzen:** geen enkele prijspagina noemde een ingangsdatum. De Splunk-pagina's spreken elkaar tegen (APM $40/$55/$60). Op de Checkmk-pagina is de Cloud-prijsnotatie ambigu.
- **Voor NEXORA nog uit te zoeken:**
  1. Hoe betrouwbaar en gericht de huidige afhankelijkheden in de topologie zijn (randvoorwaarde voor F1).
  2. Of rollups langer dan 30 dagen bewaard worden (randvoorwaarde voor F11/F12).
  3. Welke aflevermechanismen (SMTP/webhooks) en idempotentie de outbox verwacht (F2).
  4. Of OTLP-ingest of een eigen Linux-agent strategisch de voorkeur heeft (F14).
