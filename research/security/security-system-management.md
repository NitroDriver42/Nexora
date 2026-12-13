# Security- en systeembeheerplatforms: productanalyse voor NEXORA (stand december 2026)

**Onderzoeksdatum:** 2026-12-13. **Scope:** alleen openbare productinformatie en documentatie, en alleen defensief. Er is niets gescand, getest of benaderd.

**Opbouw:** dit document volgt de zeven secties die in de opdracht zijn gevraagd. De antwoorden op de kernvragen staan in §4.4.

**Legenda voor bewijs**
- **[n]**: bron n uit §6. Die pagina is in deze sessie geopend.
- **[Hypothese]**: eigen afleiding van de onderzoeker.
- **[Niet publiek gedocumenteerd]**: niet gevonden in de geopende openbare bronnen.
- **[Zoeksnippet: domein]**: alleen gezien in een zoekresultaat. De pagina is niet geopend en staat daarom niet in §6. Behandel dit als onbevestigd.
- **[Ouder: datum]**: de informatie is meer dan ongeveer 18 maanden oud.

---

## 1. Kernsamenvatting

1. **CPE-matching op basis van NVD is sinds april 2026 structureel onbetrouwbaar.**
   - NIST verrijkt alleen nog KEV-CVE's (doel: binnen 1 werkdag), software die de federale overheid gebruikt en "critical software" volgens EO 14028 [12].
   - De achterstand van vóór 1 maart 2026 staat op "Not Scheduled" [12].
   - Wie alleen op NVD-CPE leunt, krijgt dus veel valse negatieven.
   - Volwassen tools combineren bronnen:
     - Wazuh CTI normaliseert vendorfeeds, MSU, NVD, OSV en CISA naar CVE JSON 5 [1].
     - Fleet gebruikt NVD, VulnCheck, MSRC en OVAL [4].
     - Trivy geeft voorrang aan vendor-advisories boven NVD, om valse positieven door backports te vermijden [55].
2. **Eerlijke dekking is een UX-patroon.** Defender VM toont software zonder CPE expliciet als "Not available": niet beoordeeld en dus niet "veilig" [3]. NEXORA moet de staat "niet beoordeelbaar" net zo zichtbaar maken.
3. **De snelste waarde met weinig risico komt uit EOL plus KEV.**
   - endoflife.date: MIT-code, API in bèta [9].
   - CISA KEV: CC0, ongeveer 1.826 regels [7][43].
   - EPSS: gratis, naamsvermelding gevraagd [6].
   - Samen geven ze sterke signalen met weinig valse positieven op de bestaande software-inventaris. Volledige CVE-matching is een XL-traject.
4. **Prioriteren gaat verder dan CVSS.**
   - Defender combineert nu CVSS, EPSS, of een asset internet-facing is en hoe kritiek het is. De organisatiescore is het gemiddelde van de assetscores [14].
   - Tenable VPR en CrowdStrike ExPRT laten de drijvende factoren zien [28][38].
   - De EPSS-FAQ waarschuwt: "Multiplying EPSS by a CVSS score … is never a good idea" [6].
5. **Configuratie-audit is goed na te bouwen.**
   - Wazuh SCA is eenvoudige YAML met regeltypen voor file, registry, command, process en directory, plus velden voor compliance-mapping [2].
   - Defender-baselines werken niet op een niet-Engelse Windows-systeemlocale [36]. Dat is een gat voor de Nederlandse markt.
6. **Compliance is acuut.**
   - De Cyberbeveiligingswet (de NIS2-implementatie) geldt sinds 15 augustus 2026 [Zoeksnippet: rijksoverheid.nl].
   - Uitvoeringsverordening (EU) 2024/2690 vraagt concreet bewijs [23]:
     - logging van beheerdersacties en van het stoppen van logs (3.2);
     - scanresultaten "as evidence" (6.10.2b);
     - gedocumenteerde motivatie bij niet-patchen (6.6.2).
   - Wazuh 4.x mapt niet naar NIS2 of ISO 27001 [18]. CISO Assistant heeft BIO2 v1.2/v1.3 en NIS2 inclusief 2024/2690 [32].
7. **Audit log.**
   - Een hashketen of ondertekende digest (het CloudTrail-patroon) maakt manipulatie aantoonbaar [45].
   - OCSF (Apache 2.0, v1.10.0) is een geschikt exportschema [26][27].

---

## 2. Platformanalyses (verplichte platforms)

### 2.1 Wazuh (diepste analyse)

**1. Naam**
- Wazuh: open-source XDR/SIEM met agent.

**2. Website**
- wazuh.com
- documentation.wazuh.com

**3. Categorie**
- Endpointbeveiliging en SIEM.
- Onderdelen: vulnerability detection, SCA, FIM en compliance [56].

**4. Doelgroep**
- Van MKB tot enterprise en MSSP's. Er zijn self-hosted en cloudvarianten [17][49]. [Hypothese: sterke aantrekkingskracht op MKB vanwege de gratis kern.]

**5. Belangrijkste functionaliteit** [56]
- Intrusion detection.
- Loganalyse, ook syslog van apparaten zonder agent.
- FIM: inhoud, permissies, eigenaarschap en wie de wijziging deed.
- Vulnerability detection: de software-inventaris tegen CVE-databases.
- Configuratie-assessment.
- Active response.
- Compliance-rapportage.
- Cloud- en containermonitoring.

**6. Onderscheidend**
- Volledig open source.
- Eigen CTI-dienst die de vulnerability-feeds normaliseert. De Vulnerability Detector Provider (VDP) zet bronnen om naar CVE JSON v5 en voegt Wazuh's eigen productnaam-mappings, vertalingen en "OS base rules" toe. Dat levert één document per CVE op [1].

**7. Architectuur**
- Componenten [49]:
  - een agent;
  - een server (manager, analysis engine, cluster);
  - een indexer (REST op 9200);
  - een dashboard.
- Poorten en encryptie [49]:
  - agentverkeer via TCP 1514, AES met 256-bit sleutels;
  - enrollment via 1515;
  - de API op 55000;
  - Filebeat met TLS naar de indexer.
- Syscollector op de agent verzamelt het OS en de pakketten. De server bewaart dat per agent in SQLite [1].
- Wazuh 5.0 (stand 11 december 2026: alleen rc3, geen GA) [19]:
  - een nieuwe "Wazuh Engine" vervangt de analysis daemon van 4.x;
  - CVSS 4.0-ondersteuning in de vulnerability scanner.
- Volgens niet-geopende bronnen vervalt in 5.0 ook Filebeat en worden in-place upgrades vanaf 4.x niet ondersteund [Zoeksnippet: newreleases.io, LinkedIn].

**8. API en integratie**
- Server-API op 55000 en indexer-REST-API [49].
- Feeds kunnen via de CTI-API of een offline lokale repository komen [1].

**9. Dashboard en UX**
- De vulnerability-module heeft drie tabbladen [1]:
  - Dashboard: samenvatting per severity, score en asset, plus trends;
  - Inventory;
  - Events: gedetecteerd en hersteld.
- Bij de eerste synchronisatie en na een herstart van de agent komen er geen alerts [1]. Dat beperkt ruis.

**10. Automatisering**
- Bij wijzigingen in de CVE-content of de mappings worden alle agents opnieuw geëvalueerd [1].
- Active response blokkeert bijvoorbeeld een bron [56].

**11. AI**
- Wazuh Cloud noemt een "AI security analyst" die alertmoeheid vermindert [17]. Meer details: [Niet publiek gedocumenteerd].

**12. Licentie**
- Grotendeels GPLv2.
- De engine (`src/engine/`) is AGPLv3 of later, en enkele bibliotheken zijn dual-licensed [56].

**13. Prijs (gezien 2026-12)**
- Self-hosted is gratis.
- Wazuh Cloud heeft geen lijstprijs op de pagina. De prijs volgt uit een configurator [17]:
  - actieve agents;
  - piek-EPS;
  - indexed retention;
  - archive retention (aanbevolen 1 jaar);
  - Standard- of Premium-support.
- Jaarbetaling geeft 8% korting. Er is een proefperiode van 14 dagen [17].

**14. Sterke punten**
- Combineert vulnerability, SCA, FIM en compliance in één agent.
- SCA-beleid in leesbare YAML [2].
- Normalisatielaag voor vulnerability-data [1].
- Groot ecosysteem: 18,2k GitHub-sterren [56].

**15. Beperkingen**
- Compliance-mappings zijn "indicative". Wazuh zegt zelf dat inzet geen certificering oplevert [18].
- Out-of-the-box frameworks zijn PCI DSS, HIPAA, NIST 800-53, TSC en GDPR. NIS2 en ISO 27001 ontbreken in 4.x [18].
- Windows-dekking loopt via NVD en Microsoft-updates (MSU) [1]. Bekende valse positieven:
  - Generieke Windows-CPE's matchten elke Windows-versie. Wazuh loste dat op in de gegenereerde content, niet in de scanner, en sloot het issue in juni 2024 als "not planned" [62] [Ouder: apr–jun 2024].
  - Gebruikers vragen geregeld naar fout-positieven via ontbrekende of overkoepelende MSU-patches [Zoeksnippet: groups.google.com/g/wazuh].
- Er is geen mechanisme waarmee gebruikers de detectie zelf uitbreiden. Ontbrekende CVE's moet je melden bij Wazuh [63] [Ouder: okt–nov 2024].
- Op 9 december 2025 meldde een gebruiker dat Adobe Reader in de inventaris stond zonder CVE-match [63].
- De complexiteit van de stack (indexer en cluster) is hoog [49].

**16. Interessant voor NEXORA**
- Het SCA-YAML-model (rules `f:`, `r:`, `c:`, `p:`, `d:`, `condition` all/any/none, een `compliance`-array en custom check-id's vanaf 100000) [2].
- Het normaliseren van alle feeds naar CVE JSON 5 met een eigen mappinglaag [1].
- Geen alerts bij de eerste scan [1].
- Een "indicative"-disclaimer bij mappings [18].

**17. Bronnen**
- [1][2][17][18][19][49][51][52][56][62][63]

### 2.2 Microsoft Defender (Defender for Endpoint, Defender Vulnerability Management, Defender XDR)

**1. Naam**
- Microsoft Defender for Endpoint (MDE).
- Defender Vulnerability Management (DVM).
- Defender XDR.

**2. Website**
- learn.microsoft.com/defender-*
- security.microsoft.com

**3. Categorie**
- EDR/XDR met geïntegreerd vulnerability management.
- DVM valt nu onder "Exposure management" in het portal [3].

**4. Doelgroep**
- Microsoft 365-organisaties van mid-market tot enterprise.
- DVM is niet beschikbaar voor Defender for Business-klanten [13]. Dat is relevant voor MKB.

**5. Belangrijkste functionaliteit** [13]
- Core, in MDE Plan 2:
  - device discovery en device inventory;
  - vulnerability- en configuratie-assessment;
  - risk-based prioritization en remediation tracking;
  - software-inventaris en usage insights.
- Premium, via de add-on of standalone:
  - security baselines;
  - blokkeren van kwetsbare applicaties;
  - browserextensies;
  - certificaatinventaris;
  - netwerkshare-analyse;
  - hardware en firmware.

**6. Onderscheidend**
- Software-evidence: het registerpad of het pad op schijf waar de software is gevonden [3].
- Versienormalisatie. Voorbeeld: SQL Server 13.0.7016.1 wordt 13.3.7016.1 [3].
- Microsoft Store-apps met CVE-evidence [3].
- Per aanbeveling de verwachte impact op de exposure score en de Secure Score [54].

**7. Architectuur**
- Dezelfde sensorsignalen als EDR [3].
- De software-inventaris ververst elke 3 à 4 uur en je kunt geen sync forceren [3].
- Na een softwarewijziging duurt het meestal 2 uur, na een configuratiewijziging 4 tot 24 uur [54].
- De exposure score wordt dagelijks herberekend [14].
- Windows authenticated scan is uitgefaseerd [13].

**8. API en integratie** [3]
- Export-API's voor:
  - software-inventaris per device;
  - kwetsbaarheden per device;
  - software zonder CPE.
- Advanced hunting-tabellen voor baselines: `DeviceBaselineComplianceProfiles`, `DeviceBaselineComplianceAssessment` en `DeviceBaselineComplianceAssessmentKB` [36].
- Herstelverzoeken gaan als ticket naar Intune [54].

**9. Dashboard en UX**
- Exposure score in drie banden: 0–29 laag, 30–69 midden, 70–100 hoog [14].
- "Top security recommendations" geprioriteerd op [54]:
  - threat;
  - breach likelihood;
  - business value.
- Iconen voor actieve alerts, publieke exploits en inzichten [54].
- Software-pagina's met CVE's, devices, versieverdeling en event timeline [3].
- Knop "Report inaccuracy" [3][54].

**10. Automatisering**
- Remediation-verzoeken naar Intune.
- Uitzonderingen met motivatie en looptijd: volledig of per apparaatgroep [54].
- Baseline-profielen worden automatisch toegepast op nieuwe devices in de groep [36].

**11. AI**
- Security Copilot zit sinds 18 november 2025 (gefaseerd) in Microsoft 365 E5/E7 [53]:
  - 400 SCU per maand per 1.000 licenties, met een maximum van 10.000;
  - extra capaciteit voor $6 per SCU;
  - agents voor onder meer "vulnerability remediation".

**12. Licentie**
- Commercieel (SaaS).

**13. Prijs (gezien 2026-12)**
- DVM add-on of standalone: £1,54 per gebruiker per maand, jaarcontract, exclusief btw (en-GB-pagina) [42].
- In andere regio's USD $2 [Zoeksnippet: microsoft.com regiopagina's].
- MDE P1/P2 en Defender for Business: geen prijs op de geopende pagina [42].

**14. Sterke punten**
- Diepe Windows-integratie.
- Exposure-model met EPSS en assetcontext [14].
- Baselines met profielen, aanpasbare drempelwaarden, "Manual check"-labels en uitzonderingen [36].
- Tamper protection, met DVM-aanbeveling "Turn on Tamper Protection" [41].

**15. Beperkingen**
- Software zonder CPE wordt niet beoordeeld [3].
- Op Linux telt alleen software uit pakketbeheerders mee [3].
- Baselines [36]:
  - alleen GPO, geen Intune;
  - niet op een niet-Engelse Windows-locale;
  - Constrained Language Mode moet uit staan;
  - lange lijst met bekende onjuiste CIS-, STIG- en Microsoft-checks.
- Licentiestructuur is complex [13].

**16. Interessant voor NEXORA**
- Een "CPE beschikbaar"-filter of dekkingsindicator.
- Evidence per softwareregel.
- Een aanbevelingslijst gerangschikt op verwachte scorewinst.
- Uitzonderingen met looptijd.
- "Report inaccuracy" als feedbackloop.
- Het Nederlandstalige-locale-gat in baselines als marktkans [Hypothese].

**17. Bronnen**
- [3][13][14][36][41][42][53][54]

### 2.3 Tenable (Nessus, Tenable Vulnerability Management, Tenable One)

**1. Naam**
- Tenable Nessus (Essentials, Professional, Expert).
- Tenable Vulnerability Management.
- Tenable One.

**2. Website**
- tenable.com
- docs.tenable.com

**3. Categorie**
- Vulnerability scanning en exposure management.

**4. Doelgroep**
- Nessus: consultants en securityteams.
- Tenable One: mid-market tot enterprise [60].

**5. Belangrijkste functionaliteit** [60]
- Uniforme asset-inventaris over IT, OT, IoT, cloud, AI-identiteiten, code repo's en webapps.
- Exposure view met exposure-kaarten.
- Attack path analysis: meer dan 150 technieken, gemapt op MITRE ATT&CK.
- "Exposure signals" voor toxische combinaties.
- Connectors naar externe tools en een "exposure data lake".

**6. Onderscheidend**
- VPR (Vulnerability Priority Rating), op een schaal van 0,1 tot 10 [28]:
  - Low 0,1–3,9;
  - Medium 4,0–6,9;
  - High 7,0–8,9;
  - Critical 9,0–10,0.
- Gedocumenteerde drivers [28]:
  - Age of Vuln;
  - CVSSv3 Impact Score, of een door Tenable voorspelde score;
  - Exploit Code Maturity;
  - Product Coverage;
  - Threat Sources (laatste 28 dagen);
  - Threat Intensity;
  - Threat Recency (0–180 dagen).

**7. Architectuur**
- Scanners en plugins. Hoe software precies naar CVE's wordt gemapt, staat niet in de geopende bronnen [Niet publiek gedocumenteerd in geopende bronnen]. [Hypothese: plugin-gebaseerde versiechecks met en zonder credentials.]

**8. API en integratie**
- Tenable One Connectors [60]. API-details zijn niet geopend.

**9. Dashboard en UX**
- Uniforme dashboards en "business-aligned risk metrics" voor stakeholders [60].
- Tenable adviseert de hoogste VPR eerst op te lossen [28].
- VPR is niet aan te passen [28].
- In Nessus is VPR statisch tot de volgende scan [28].

**10. Automatisering**
- "Tenable Hexa AI": een agentische engine voor workflows met meerdere stappen, met human-in-the-loop [60].

**11. AI**
- Hexa AI [60].
- VPR is een ML-model [28].

**12. Licentie**
- Commercieel.

**13. Prijs (gezien 2026-12)** [10]
- Nessus Professional: $4.790 per jaar.
- Nessus Expert: $6.790 per jaar.
- Tenable One Vulnerability Management: $3.700 per jaar bij 100 assets. De koopmodal toont $3.500, een interne inconsistentie. Online te koop tot 250 assets.
- Web App Scanning: $6.790 per jaar voor 5 FQDN's.
- Nessus Essentials: gratis tot 16 IP's [Zoeksnippet: diverse sites].

**14. Sterke punten**
- Volwassen en uitlegbare prioriteringsscore met zichtbare drivers [28].
- Brede asset-dekking [60].

**15. Beperkingen**
- VPR geldt niet voor findings zonder CVE [28].
- VPR is niet aan te passen [28].
- Prijzen per asset of licentie zijn hoog voor MKB [10].
- EPSS wordt niet genoemd in de VPR-documentatie [28].

**16. Interessant voor NEXORA**
- Drivers in begrijpelijke taal tonen naast de score.
- Banden voor ernst.
- Assets en kwetsbaarheden koppelen aan aanvalspaden. NEXORA heeft al topologie en impactanalyse.

**17. Bronnen**
- [10][28][60]

### 2.4 CrowdStrike Falcon (inclusief Exposure Management)

**1. Naam**
- CrowdStrike Falcon.
- Falcon Exposure Management (voorheen onder meer Spotlight).

**2. Website**
- crowdstrike.com

**3. Categorie**
- EDR/XDR-platform met exposure management, next-gen SIEM en IT hygiene [15][16].

**4. Doelgroep**
- Van MKB (Falcon Go, maximaal 100 devices) tot enterprise [15].

**5. Belangrijkste functionaliteit** [16]
- CAASM (asset discovery).
- ExPRT-rating.
- Attack paths.
- Network Vulnerability Assessment.
- Security Configuration Assessment.
- EASM.
- "AI Discovery", waarvoor de Falcon for IT-add-on nodig is.

**6. Onderscheidend**
- ExPRT.AI: een dagelijks bijgewerkte "globally consistent exploitability score" die ook de "top weighted factors" toont [38]. Inputs [38]:
  - threat intelligence;
  - in-the-wild exploitatie;
  - malwarekits en aanvalstools;
  - prevalentie en beschikbaarheid van patches;
  - aanvalsvectoren;
  - Threat Graph-telemetrie.

**7. Architectuur**
- [Niet publiek gedocumenteerd in geopende bronnen.] De pagina zegt niet dat het "scanless" of single-agent is voor Exposure Management [16].

**8. API en integratie**
- Scores gaan naar dashboards, Next-Gen SIEM, ticketing en Fusion SOAR-playbooks [38].

**9. Dashboard en UX**
- Per CVE een pagina met ExPRT-score, exploitactiviteit en contextfactoren [38].

**10. Automatisering**
- Fusion SOAR [38].
- "Risk-based Patching" voor Falcon for IT staat op "coming soon" (oktober 2025) [38].

**11. AI**
- Exposure Prioritization Agent, aangekondigd op Fal.Con 2025 [38].
- Charlotte AI voor detection triage [16].

**12. Licentie**
- Commercieel.

**13. Prijs (gezien 2026-12)** [15]
- Falcon Go: $59,99 per device per jaar, of $7,99 per maand.
- Pro: $99,99 per jaar, of $14,99 per maand.
- Enterprise: $184,99 per jaar, of $19,99 per maand.
- Complete (MDR): op aanvraag.
- Flex: geen prijs.
- Exposure Management zit in geen enkele zichtbare bundel [15].

**14. Sterke punten**
- Exploitatievoorspelling met uitleg van de factoren [38].
- Brede exposure-scope [16].

**15. Beperkingen**
- Claims als "95% van de inspanning op 5% van de kwetsbaarheden" zijn zelf als "projected estimates" gelabeld. Er is geen onafhankelijke validatie [38].
- Weinig publieke architectuurdocumentatie [16].

**16. Interessant voor NEXORA**
- "Top weighted factors" naast elke prioriteit.
- Assetkriticiteit als vermenigvuldiger.

**17. Bronnen**
- [15][16][38]

### 2.5 SentinelOne Singularity

**1. Naam**
- SentinelOne Singularity.

**2. Website**
- sentinelone.com. De pagina's gaven tijdens het onderzoek HTTP 429.

**3. Categorie**
- EPP/EDR/XDR met vulnerability management en network discovery [Zoeksnippet: sentinelone.com].

**4. Doelgroep**
- Van MKB tot enterprise. De lijstprijzen gelden voor 5–100 werkstations [48].

**5. Belangrijkste functionaliteit** [48]
- Core: NGAV.
- Control: firewall- en device control en rogue-device discovery.
- Complete: EDR en ongeveer 14 dagen retentie.
- Commercial: plus Identity en Ranger AD, ongeveer 90 dagen retentie.

**6. Onderscheidend**
- Vulnerability management zit in de agent zelf.
- Network Discovery vindt ook niet-beheerde devices.
- Prioritering met EPSS, KEV en een eigen "Risk Score" [Zoeksnippet: sentinelone.com].

**7. Architectuur**
- Eén agent [Zoeksnippet: sentinelone.com]. Verder: [Niet publiek gedocumenteerd in geopende bronnen].

**8. API en integratie**
- [Niet geverifieerd: de pagina's waren niet bereikbaar.]

**9. Dashboard en UX**
- [Niet geverifieerd.]

**10. Automatisering**
- [Niet geverifieerd.]

**11. AI**
- Purple AI: "agentic AI security analyst" voor alertuitleg en threat hunting [Zoeksnippet: sentinelone.com].
- Een koppeling met vulnerability-data is niet aangetoond.

**12. Licentie**
- Commercieel.

**13. Prijs (gezien 2026-12, via een derde partij die op 28 oktober 2026 controleerde)** [48]
- Core: $69,99 per endpoint per jaar.
- Control: $79,99.
- Complete: $179,99.
- Commercial: $229,99.
- Enterprise: op aanvraag.
- De partner bepaalt de definitieve prijs [48].

**14. Sterke punten**
- Eén agent voor bescherming en kwetsbaarheden [Zoeksnippet].

**15. Beperkingen**
- Vulnerability-scanning geldt alleen voor endpoints met SentinelOne [Zoeksnippet].
- Publieke documentatie is beperkt.

**16. Interessant voor NEXORA**
- Network discovery van niet-beheerde devices combineren met kwetsbaarheden. Vergelijk de NEXORA-collector.

**17. Bronnen**
- [48]. Overige informatie komt uit zoeksnippets.

### 2.6 Elastic Security

**1. Naam**
- Elastic Security.

**2. Website**
- elastic.co/security

**3. Categorie**
- SIEM, endpointbescherming (Elastic Defend) en AI SOC [61].

**4. Doelgroep**
- SOC-teams, van mid-market tot enterprise [Hypothese].

**5. Belangrijkste functionaliteit** [61]
- "AI-native SIEM" waarin gearchiveerde data direct doorzoekbaar blijft.
- Meer dan 1.900 open detectieregels op GitHub.
- Elastic Defend.
- Attack Discovery, dat alerts tot aanvalsketens correleert.
- Meer dan 400 integraties.

**6. Onderscheidend**
- Alle detectieregels zijn openbaar [61].
- Sinds 23 maart 2026 geen kosten per endpoint meer, alleen ingest en retentie [40].

**7. Architectuur**
- Elasticsearch, Kibana en agents. Serverless of zelf gehost [40].

**8. API en integratie**
- Meer dan 400 integraties en "Automatic Migration" van regels [61].

**9. Dashboard en UX**
- Triage, investigation en hunting [40].

**10. Automatisering**
- Ingebouwde SOAR, Workflows en Agent Builder [40][61].

**11. AI**
- AlertZero, met agents voor triage, onderzoek, hunting, detection engineering en forensics [61].
- Elastic AI Assistant, in de Complete-tier [40].

**12. Licentie**
- Broncode onder AGPLv3, SSPL of ELv2. AGPL is sinds september 2024 toegevoegd.
- De standaarddistributie valt onder ELv2 [20].

**13. Prijs (gezien 2026-12)** [40]
- Serverless Essentials: vanaf $0,09 per GB ingest en $0,017 per GB per maand retentie.
- Complete: vanaf $0,11 per GB ingest en $0,019 per GB per maand. Voegt UEBA, AI Assistant, response actions, tamper protection en Device Control toe.
- CSPM: vanaf $0,65 per asset per maand.

**14. Sterke punten**
- Open regels en een schaalbare zoekmachine [61].

**15. Beperkingen**
- Het prijsmodel is lastig te voorspellen.
- Op de EASE-pagina staan inconsistente retentieprijzen [40].
- Geen gericht vulnerability-management in de geopende bronnen [40].

**16. Interessant voor NEXORA**
- Detectieregels publiceren als open content: transparantie en vertrouwen.
- Prijs per datavolume in plaats van per endpoint.

**17. Bronnen**
- [20][40][61]

### 2.7 Graylog (Open, Enterprise, Security)

**1. Naam**
- Graylog Open, Enterprise, Security en API Security.

**2. Website**
- graylog.org

**3. Categorie**
- Logbeheer en SIEM [21].

**4. Doelgroep**
- IT- en securityteams in het mid-market-segment [Hypothese].

**5. Belangrijkste functionaliteit (Security)** [21]
- Door Graylog onderhouden detectieregels, gemapt op MITRE ATT&CK.
- Sigma-ondersteuning, ook private repositories.
- Een detection coverage map en log source gap analysis.
- UEBA, case management, watchlists.
- Risk multipliers op basis van assetcontext en vulnerability-scanresultaten.

**6. Onderscheidend**
- Licentie op verwerkte data. Niet per device of gebruiker [21].
- "Log source gap analysis" [21].

**7. Architectuur**
- [Niet geopend.]

**8. API en integratie**
- Sigma-repositories en vulnerability-scanresultaten als input [21].

**9. Dashboard en UX**
- "Top 10 threats" [21].
- AI-samenvatting van dashboards, al in Enterprise [21].

**10. Automatisering**
- Automatische cases met verzameling van bewijs en geautomatiseerde workflows [21].

**11. AI**
- AI-gegenereerde incidentrapporten met herstelaanbevelingen [21].

**12. Licentie**
- Graylog Open is source-available onder SSPL [21].

**13. Prijs (gezien 2026-12)** [21]
- Open: gratis.
- Enterprise: vanaf $15.000 per jaar.
- Security: vanaf $18.000 per jaar.
- Instap: 10 GB per dag of 100 GCU. Eén GCU is 20 GB Security of 25 GB Enterprise.

**14. Sterke punten**
- Sigma en ATT&CK-coverage [21].

**15. Beperkingen**
- Het instapniveau van $18k is hoog voor MKB [21].
- SSPL is geen OSI-licentie [Hypothese].

**16. Interessant voor NEXORA**
- Gap-analyse ("welke assets loggen niet").
- Kwetsbaarheden als risk multiplier op events.

**17. Bronnen**
- [21]

### 2.8 Security Onion

**1. Naam**
- Security Onion (en Security Onion Pro).

**2. Website**
- securityonion.net en securityonionsolutions.com

**3. Categorie**
- Open NSM- en SOC-platform [22].

**4. Doelgroep**
- Verdedigers en SOC-teams. Meer dan 2 miljoen downloads [22].

**5. Belangrijkste functionaliteit** [22][24]
- Netwerk- en hostzichtbaarheid.
- Honeypots, logbeheer en case management.
- Zeek en Suricata, met PCAP via Suricata.
- Elastic, osquery en Fleet voor endpointstatus.
- Sigma, Suricata en YARA.
- CyberChef en ATT&CK Navigator.

**6. Onderscheidend**
- Een setupwizard voor een gedistribueerd "grid" [22].

**7. Architectuur**
- Nodes: manager, sensors en search [Hypothese op basis van "nodes" in [24]].
- Kafka voor gegarandeerde aflevering, alleen in Pro [24].

**8. API en integratie**
- API, met een Splunk-app als voorbeeld [24].
- MCP-server, in Pro [24].

**9. Dashboard en UX**
- Security Onion Console (SOC) [24].

**10. Automatisering**
- "Agentic Automations", in Pro [24].

**11. AI**
- Onion AI-assistent, in Pro [24].

**12. Licentie**
- De software-licentie staat niet op de geopende pagina.
- De documentatie valt onder CC BY 4.0 [22] [Niet publiek gedocumenteerd in geopende bronnen].

**13. Prijs (gezien 2026-12)** [24]
- Pro wordt per node geprijsd. Een standaardlicentie dekt tot 10 nodes.
- Looptijd 1 tot 5 jaar, zonder automatische verlenging.
- Geen bedragen op de pagina.

**14. Sterke punten**
- Gratis en compleet NSM [22].

**15. Beperkingen**
- Zware infrastructuur.
- Gericht op SOC-analisten, niet op IT-beheerders [Hypothese].

**16. Interessant voor NEXORA**
- Weinig directe overlap.
- Het patroon "hostzichtbaarheid via osquery en Fleet" bevestigt het belang van een query-agent [24].

**17. Bronnen**
- [22][24]

### 2.9 Snyk

**1. Naam**
- Snyk.

**2. Website**
- snyk.io

**3. Categorie**
- Developer security: SCA, SAST, container en IaC [64].

**4. Doelgroep**
- Ontwikkelteams [64].

**5. Belangrijkste functionaliteit**
- Snyk Open Source (SCA), Code, Container en IaC.
- Integraties met IDE, CLI en SCM [64].

**6. Onderscheidend**
- Enterprise rekent met credits. Voorbeelden [64]:
  - 1 credit per actieve contributor per dag voor Open Source;
  - 0,33 per container-image per dag.

**7. Architectuur**
- SaaS [Hypothese].

**8. API en integratie**
- SCM, IDE, CLI en Jira (Team) [64].

**9. Dashboard en UX**
- [Niet geopend.]

**10. Automatisering**
- [Niet geopend.]

**11. AI**
- "Evo" AI-SPM en AI Pentesting, alleen in Enterprise [64].

**12. Licentie**
- Commercieel.

**13. Prijs (gezien 2026-12)** [64]
- Free: $0, 5 projecten.
- Team: vanaf $25 per maand, tot 10 developers, 100 projecten.
- Enterprise: credits à $1.

**14. Sterke punten**
- Developer-workflow [64].

**15. Beperkingen**
- Niet bedoeld voor geïnstalleerde endpointsoftware.
- SBOM, reachability en licentiecompliance staan niet op de plan-pagina [64].

**16. Interessant voor NEXORA**
- Vooral relevant voor NEXORA's eigen supply-chain-beveiliging, niet als productfeature [Hypothese].
- PURL-gebaseerde matching voor applicatiebibliotheken.

**17. Bronnen**
- [64]

---

## 3. Ontdekte minder bekende en opkomende tools

**Hoe ontdekt:** via de Hacker News-zoek-API [34], GitHub en vendordocumentatie. Reddit leverde via de zoekmachine geen threads op. Greenbone en osquery/Fleet krijgen hier de volle diepte, omdat ze direct relevant zijn voor NEXORA.

### 3.1 Greenbone / OpenVAS (diep)

**1. Naam**
- Greenbone Community Edition (OpenVAS).
- Greenbone Enterprise.
- "OPENVAS BASIC/FREE"-varianten [39].

**2. Website**
- greenbone.net
- greenbone.github.io/docs

**3. Categorie**
- Netwerk- en host-vulnerability-scanner met compliance-audits [11][39].

**4. Doelgroep**
- Van MKB tot overheid. Sterk in Duitsland en de EU [Hypothese].

**5. Belangrijkste functionaliteit** [11]
- gvmd: beheer, PostgreSQL, gebruikers, geplande taken.
- OpenVAS Scanner (ospd-openvas en openvas-scanner).
- Notus Scanner.
- GSA (webinterface) via gsad en het GMP-protocol.
- Een dagelijkse NVT-feed.
- CERT-Bund- en DFN-CERT-advisories.

**6. Onderscheidend**
- Notus laadt de geïnstalleerde-softwarelijst van een host één keer en vergelijkt die met alle bekende kwetsbare pakketten voor dat OS. Dat is in plaats van één NASL-check per kwetsbaarheid [11].
- BSI IT-Grundschutz-checks zitten in beide feeds [39].

**7. Architectuur** [11]
- gvmd ↔ OSP ↔ scanner.
- Sinds GVM 20.08 komen ook data-objecten (beleid, scanconfiguraties, rapportformaten) mee met de feed.
- Een Rust-herbouw moet op termijn de scanner-stack en Notus vervangen [59].

**8. API en integratie**
- GMP en OSP, en gvm-tools [11].
- Greenbone Basic heeft geen GMP-API [Zoeksnippet: greenbone.net datasheet].

**9. Dashboard en UX**
- GSA-webinterface [11]. Details: [Niet geopend].

**10. Automatisering**
- Geplande taken in gvmd [11].

**11. AI**
- [Niet publiek gedocumenteerd.]

**12. Licentie**
- openvas-scanner (C): GPL-2.0-only.
- Rust-deel: GPL-2.0-or-later met OpenSSL-uitzondering [59].
- De licentie per component (gvmd en dergelijke) staat niet in de geopende bronnen.

**13. Prijs (gezien 2026-12)**
- Community Feed: gratis [39].
- Greenbone Basic: ongeveer €2.450 per jaar, voor minder dan 150 assets [Zoeksnippet: greenbone.net].
- Enterprise: op offerte.

**14. Sterke punten**
- Volledig open scanner.
- EU-leverancier.
- Dagelijkse feed [11].
- BSI-checks [39].

**15. Beperkingen**
- De Community Feed mist checks voor enterprise-software en netwerkapparatuur, zoals Cisco, Exchange en Palo Alto [39].
- CIS-compliance is alleen Enterprise [39].
- De licentievoorwaarden van de Community Feed voor commercieel gebruik zijn niet bevestigd [39].
- Hoe Greenbone met CPE matcht en hoe nauwkeurig dat is, staat niet in de geopende bronnen [Niet publiek gedocumenteerd in geopende bronnen].
- De achtergronddocumentatie is ongedateerd.

**16. Interessant voor NEXORA**
- Het Notus-model (één pakketlijst tegen alle bekende kwetsbare versies per OS) is het juiste model voor NEXORA. Inventaris komt al via de agent, dus netwerkscans zijn niet nodig.
- Het gat voor enterprise-netwerkapparatuur in de gratis feed is een kans voor SNMP-gebaseerde firmware-advisories [Hypothese].

**17. Bronnen**
- [11][39][59]

### 3.2 osquery + Fleet (diep)

**1. Naam**
- osquery (agent).
- Fleet (beheerplatform).

**2. Website**
- osquery.io / github.com/osquery
- fleetdm.com

**3. Categorie**
- Endpoint-telemetrie via SQL, plus device management, MDM en vulnerability-rapportage [57][58].

**4. Doelgroep**
- IT- en securityteams met "thousands of computers" [57].

**5. Belangrijkste functionaliteit**
- osquery toont het OS als relationele database, met tabellen voor processen, kernelmodules en netwerkverbindingen. Draait op Linux, macOS en Windows [58].
- Fleet levert [35][57]:
  - MDM;
  - software-uitrol;
  - patching;
  - policies;
  - scripts;
  - kwetsbaarheden met CVSS, EPSS en CISA KEV;
  - GitOps.

**6. Onderscheidend**
- Transparante documentatie per platform over welke databron wordt gebruikt en waar valse positieven zitten [4].

**7. Architectuur: vulnerability-pipeline** [4]

| Bron | Platform of scope |
|---|---|
| NVD CVE-feeds | macOS, Windows, Linux |
| VulnCheck | "Enriched NVD CPE data" |
| MSRC | Alleen het Windows-OS |
| Mac Office-release notes | Office voor Mac |
| OVAL | Ubuntu, RHEL, CentOS, Fedora |
| ALAS via goval-dictionary | Amazon Linux |
| OSV | Android |

- CPE-matching kijkt alleen naar de softwareversie, "in isolation". Het OS van de host telt niet mee [4].
- Custom `cpe_translations.json` corrigeert naamverschillen [4].

**8. API en integratie**
- REST-API, fleetctl CLI en GitOps [57].

**9. Dashboard en UX**
- [Niet geopend in detail.]

**10. Automatisering**
- Scripts, software-uitrol en policies [35].

**11. AI**
- [Niet publiek gedocumenteerd in geopende bronnen.]

**12. Licentie**
- Fleet: gratis versie onder MIT, plus een commerciële licentie voor betaalde features [57].
- osquery: Apache-2.0 en GPL-2.0 (beide licentiebestanden staan in de repo) [58].

**13. Prijs (gezien 2026-12)** [35]
- Free: $0.
- Premium: $7 per host per maand, jaarlijks gefactureerd.
- Custom: op aanvraag.
- Managed cloud pas vanaf 700 hosts.

**14. Sterke punten**
- Open en eerlijk over beperkingen [4].
- Combineert meerdere bronnen [4].

**15. Beperkingen** [4]
- Fout-positieven door backports bij Debian-kernels, Arch en openSUSE.
- Fedora wordt benaderd via RHEL-OVAL.
- Office 2013 op Windows wordt niet gedetecteerd.
- Configuratieafhankelijke CVE's worden toch gemeld (het curl-voorbeeld).
- Na een fix duurt opschonen tot 2 uur.

**16. Interessant voor NEXORA**
- De matrix "databron per platform" en de lijst "bekende valse positieven" als publiek document.
- Een vertaaltabel voor productnamen.
- MSRC voor de Windows-OS-laag.

**17. Bronnen**
- [4][35][57][58]

### 3.3 CISO Assistant (intuitem): opkomend, EU-relevant

**Wat het is**
- Een open-source GRC-platform met meer dan 200 frameworks [32], waaronder:
  - NIS2 inclusief Uitvoeringsverordening 2024/2690;
  - ISO 27001:2022;
  - BIO2 v1.2 en v1.3;
  - DORA;
  - de CRA.

**Mapping en bewijs**
- "Automatic mapping", een mapping explorer en evidence management.
- Export van bewijs als zip, standaard maximaal 2.048 MB [32].

**Licentie en techniek**
- Community-editie onder AGPLv3. Pro en Enterprise vallen onder een commerciële licentie [32].
- REST-API, MCP en Kafka.
- 4,8k sterren [32].

**Belangrijk voor NEXORA**
- CIS Controls v8 zit er niet in "because of licence terms". Gebruikers moeten het zelf uploaden [32].
- Dat bevestigt dat CIS-content licentierisico heeft.
- Het betekent ook dat NEXORA via een API kan koppelen aan een GRC-tool in plaats van zelf een GRC-tool te worden [Hypothese].

**Bron**
- [32]

### 3.4 Vulnerability-Lookup (CIRCL, Luxemburg)

**Wat het is**
- Een platform om kwetsbaarheden per vendor en product te volgen [33]:
  - watchlists met e-mail;
  - een snelle lookup-API;
  - "sightings" (seen, exploited, patched);
  - bundels;
  - RSS;
  - EPSS-integratie;
  - CVD-workflow;
  - GCVE;
  - NIS2-materiaal.

**Financiering en publieke instanties**
- Medegefinancierd door de EU.
- Publieke instanties draaien op vulnerability.circl.lu en db.gcve.eu [33].

**Onbevestigd**
- De licentie en de lijst met bronnen staan niet op de geopende pagina.

**Belangrijk voor NEXORA**
- Een Europees alternatief of aanvulling als datapad, naast de VS-afhankelijke NVD.
- Het idee van "sightings" als community-signaal [Hypothese].

**Bron**
- [33]

### 3.5 OpenCVE

**Wat het is**
- CVE-monitoring met abonnementen op vendor en product [29]:
  - meldingen via e-mail, webhook of Slack (Teams gepland);
  - organisaties en projecten;
  - rapporten;
  - tags en status per CVE;
  - REST-API.

**Bronnen**
- MITRE, Vulnrichment, NVD en Red Hat, gecombineerd zodat de data beschikbaar blijft als één bron uitvalt [29].

**Hosting**
- Self-hosted (Docker) of SaaS [29].
- Licentie en prijs staan niet op de geopende pagina.

**Belangrijk voor NEXORA**
- Abonnementen op vendor en product voor apparaten zonder agent, zoals switches en firewalls.

**Bron**
- [29]

### 3.6 OWASP Dependency-Track

**Wat het is**
- SBOM-analyse met CycloneDX SBOM en VEX [30].

**Bronnen**
- NVD, GitHub Advisories, OSV, OSS Index, Snyk, Trivy en VulnDB [30].

**Overige functies** [30]
- EPSS.
- Een policy engine voor security-, licentie- en operationeel risico.
- API-first met OpenAPI.
- Meldingen naar Slack, Teams, webhook, e-mail en Jira.
- OIDC.

**Belangrijk voor NEXORA**
- VEX als formaat om "niet van toepassing" te onderbouwen.
- Een eigen SBOM van de NEXORA-agent en -webapp (supply chain) [Hypothese].

**Bron**
- [30]

### 3.7 Trivy

**Wat het is**
- Een scanner die alleen advisories gebruikt uit de bronnen in zijn tabel [55]:
  - vendor-advisories voor OS-pakketten, omdat "OS vendors usually backport upstream fixes";
  - GHSA en GitLab voor taalpakketten.

**Ernst**
- Severity van de vendor heeft voorrang, daarna CVSS, daarna NVD [55].
- Instelbaar via `--vuln-severity-source` [55].

**Licentie**
- Staat niet op de geopende pagina.

**Belangrijk voor NEXORA**
- Het principe "vendorbron eerst, NVD als fallback" voor de correctheid van matches en ernst.

**Bron**
- [55]

### 3.8 Velociraptor

**Wat het is**
- Open-source DFIR en endpointmonitoring [31]:
  - VQL-artefacten;
  - hunts;
  - eventmonitoring via ETW en eBPF;
  - Sigma;
  - een offline collector die naar een versleutelde zip schrijft;
  - een gRPC-API.

**Achtergrond**
- Gesponsord door Rapid7 [31].
- De licentie staat niet op de geopende pagina.

**Belangrijk voor NEXORA**
- Het idee van herbruikbare, deelbare "artefacten" (een query plus uitleg) als formaat voor checks.
- Remote actions en forensics vallen buiten NEXORA's huidige read-only scope [Hypothese].

**Bron**
- [31]

### 3.9 CrowdSec

**Wat het is**
- Een open-source "Security Engine" [50]:
  - scenario's op basis van logs;
  - een Local API;
  - remediation components (bouncers) voor firewall en webserver;
  - een Central API voor een crowd-sourced community blocklist.
- Console met gratis tier [50].

**Belangrijk voor NEXORA**
- Beperkt; het blokkeren is actief ingrijpen.
- Het patroon "deel geanonimiseerde signalen en krijg een collectieve lijst terug" is interessant, maar geeft privacy- en aansprakelijkheidsrisico's [Hypothese].

**Bron**
- [50]

### 3.10 Kolide (nu 1Password Device Trust)

**Wat het is**
- Device-posture-checks bij het inloggen: Okta als primaire koppeling. "If a device isn't secure, it can't access your apps."
- Eindgebruikers lossen problemen zelf op, met uitleg [37].
- Werkt op Mac, Windows, Linux, iOS en Android [37].

**Onbevestigd**
- Of het op osquery is gebaseerd, en de prijs, staan niet op de geopende pagina.

**Belangrijk voor NEXORA**
- Herstelinstructies in eenvoudige taal per check. Dat is een UX-patroon voor niet-specialisten.

**Bron**
- [37]

### 3.11 Vanta en Drata (compliance-automatisering)

**Vanta NIS2** [46]
- Elk uur geautomatiseerde tests.
- NIS2-eisen omgezet naar taken.
- Bewijs hergebruiken bij ISO 27001 (40%), TISAX (55%) en NIST CSF 2.0 (40%). De pagina legt de percentages niet uit.
- Beleidssjablonen, AI-hulp bij beleid, leveranciersrisico.

**Drata NIS 2** [47]
- Control-centrische mapping.
- Monitoring die NIS2-risico's laat zien wanneer controls falen.
- "Audit Hub", zonder verdere details.

**Onbekend**
- Geen van beide noemt een prijs of verwijst expliciet naar artikel 21 of 2024/2690 [46][47].

**Belangrijk voor NEXORA**
- NEXORA kan een technische bewijsbron zijn (inventaris, patchstatus, audit log) voor zulke GRC-tools via export of API, in plaats van met ze te concurreren [Hypothese].

**Bronnen**
- [46][47]

### 3.12 Leads van Hacker News (niet geverifieerd)

- "Show HN: Ephor – Open-source vulnerability management for Kubernetes" (16 april 2026).
- "Open-source CSPM, DSPM, CIEM, and vulnerability management" (mantissa-stance, 3 januari 2026).
- Een HN-thread "Addressing EU Cyber Resilience Act" (19 oktober 2026) [34].
- Geen van deze is verder onderzocht.

---

## 4. Patronen

### 4.1 Features die in drie of meer platforms voorkomen

| Feature | Platforms (bewijs) | Betekenis voor NEXORA |
|---|---|---|
| Software-inventaris van een agent → CVE-correlatie | Wazuh [1], Defender [3], Fleet [4], Greenbone Notus [11], SentinelOne [Zoeksnippet] | Kernpatroon. NEXORA heeft de inventaris al. |
| Prioritering op exploitkans in plaats van alleen CVSS | Defender EPSS [14], Tenable VPR [28], CrowdStrike ExPRT [38], Fleet EPSS/KEV [35], Dependency-Track EPSS [30], Vulnerability-Lookup EPSS [33] | Gebruik KEV en EPSS als aparte signalen, niet vermenigvuldigd [6]. |
| Configuratie- of hardening-assessment (CIS-achtig) | Wazuh SCA [2][51], Defender baselines [36], CrowdStrike SCA [16], Greenbone (CIS in Enterprise, BSI in beide feeds) [39], CIS-CAT [44] | Haalbaar via de bestaande PowerShell-agent. |
| Mapping naar compliance-frameworks | Wazuh [18], Graylog (ATT&CK) [21], CISO Assistant [32], Vanta [46], Drata [47] | NIS2, BIO2 en ISO 27001 zijn voor NL/EU het onderscheid. |
| Uitzonderingen of risicoacceptatie met motivatie en duur | Defender (aanbevelingen en baselines) [36][54]; NIS2 6.6.2 vraagt gedocumenteerde motivatie [23] | Koppelen aan het bestaande risicoregister. |
| Feedbackloop voor valse positieven | Defender "Report inaccuracy" [3][54], Fleet (GitHub-sjabloon) [4], Wazuh (meldingen via community) [63] | Knop "Klopt niet" plus een interne review-queue. |
| Sigma-regels | Graylog [21], Security Onion [24], Velociraptor [31] | Pas relevant als NEXORA events gaat verzamelen. |
| Agentische of AI-assistenten | CrowdStrike [38], Microsoft Security Copilot [53], Elastic AlertZero [61], Security Onion Onion AI [24], Graylog [21], Tenable Hexa [60], Wazuh Cloud [17] | NEXORA's adviserende, dataminimale assistent past hierbij. |
| Watchlists op vendor/product met meldingen | OpenCVE [29], Vulnerability-Lookup [33], Dependency-Track [30] | Voor apparaten zonder agent, zoals SNMP-apparaten. |
| Tamper protection voor de agent | Defender [41], Elastic Complete [40], SentinelOne [Zoeksnippet] | De NEXORA-agent is nog niet ondertekend en heeft geen auto-update. |

### 4.2 Zeldzame of onderscheidende features

- **Dekkingstransparantie.**
  - Defender: een "CPE Available"-filter, en "Not available" voor niet-ondersteunde software [3].
  - Fleet: een publieke lijst met bekende valse positieven [4].
- **Software-evidence en versienormalisatie** (Defender) [3].
- **Verwachte scorewinst per aanbeveling** (Defender) [54].
- **Notus:** één pakketlijst tegen alle bekende kwetsbare versies per OS [11].
- **BSI IT-Grundschutz in de gratis feed** (Greenbone) [39].
- **BIO2- en 2024/2690-content in open source** (CISO Assistant) [32].
- **Sightings** als signaal voor exploitatie of patch (Vulnerability-Lookup) [33].
- **Zelfherstel door eindgebruikers bij het inloggen** (Kolide) [37].
- **Log source gap analysis** (Graylog) [21].
- **Hashketen van ondertekende digests** voor logintegriteit (AWS CloudTrail) [45].
- **Prijsmodellen:**
  - Graylog licentieert op datavolume [21].
  - Elastic schafte in maart 2026 de prijs per endpoint af [40].

### 4.3 Combinatiekansen in één geïntegreerd platform (de positie van NEXORA)

1. **Topologie × kwetsbaarheid.** Een kwetsbaar device op een kritiek pad, met de downstream-impact uit de bestaande impactanalyse. Tenable doet iets vergelijkbaars met attack paths [60]. Defender gebruikt alleen assetcriticaliteit en internet-facing [14]. [Hypothese: NEXORA's bedrijfsimpactgraaf is een uniek extra signaal.]
2. **Onderhoudsvensters × patch-deadlines.** Plan een KEV-gerelateerde update in het eerstvolgende onderhoudsvenster. NIS2 6.6.1(a) vraagt patches "within a reasonable time" [23] [Hypothese].
3. **Certificaatverloop (bestaand) × certificaatinventaris.** Defender heeft dit als premium-functie [13].
4. **Collector (SNMP) × firmware-advisories.** De gratis Greenbone-feed mist netwerkapparatuur [39], dus SNMP sysDescr plus vendor-watchlists vult dat gat [Hypothese].
5. **Audit log en inventaris × compliance-bewijs.** Eén export per control voor NIS2/Cbw en BIO2 [23][32] [Hypothese].

### 4.4 Antwoorden op de kernvragen (met bewijs)

#### V1. Hoe mappen Wazuh, Defender VM, Tenable en Greenbone software naar CVE's, en kan NEXORA dat?

**Wazuh**
- Syscollector-inventaris tegen Wazuh CTI. CTI aggregeert [1]:
  - distro-feeds: Alma, Amazon, Arch, Ubuntu, Debian, Fedora, Oracle, RHEL, Rocky, SUSE;
  - MSU, NVD, OSV en CISA.
- Alles wordt genormaliseerd naar CVE JSON 5, met Wazuh's eigen productnaam-mappings.
- Een match is een versie binnen het getroffen bereik.
- Windows-hotfixes (`hotfixes`) maken een CVE "opgelost" als Microsoft-data dat bevestigt [1].
- Windows en macOS lopen via NVD, "generally all versions" [1].
- Bekende problemen:
  - generieke CPE's [62];
  - lacunes in MSU-supersedence [Zoeksnippet];
  - ontbrekende matches, zoals Adobe [63];
  - in 4.8+ geen extensie door gebruikers [63].

**Defender VM**
- Vereist een officiële CPE. Zonder CPE geen weaknesses en geen exposed devices [3].
- Versienormalisatie [3].
- Linux alleen via pakketbeheerders [3].
- Verversing elke 3 à 4 uur [3].
- "Report inaccuracy" [3].

**Tenable**
- Detectie via plugins [Hypothese: de methode staat niet in de geopende bronnen].
- Prioritering via VPR [28].

**Greenbone**
- NVT-feed met NASL-LSC's.
- Notus vergelijkt de pakketlijst één keer met alle kwetsbare pakketten per OS [11].
- CPE-details en nauwkeurigheid: [Niet publiek gedocumenteerd in geopende bronnen].

**Ter vergelijking**
- Fleet matcht CPE's alleen op versie. Dat geeft valse positieven waar distro's fixes backporten [4].
- Trivy vermijdt dat met vendor-advisories [55].

**Kan NEXORA dit?** Ja, gefaseerd. [Hypothese, onderbouwd met de bronnen hieronder]
- **Windows-OS:** de build- en KB-lijst uit de agent tegen Microsoft-updatedata. Wazuh en Fleet gebruiken MSU/MSRC [1][4]. De MSRC-API zelf is niet geopend.
- **Applicaties van derden:**
  1. normaliseer naam, publisher en versie naar CPE met een eigen vertaaltabel (zoals Fleet's `cpe_translations.json`) [4];
  2. match tegen CVE-configuraties.
  - Probleem: sinds april 2026 krijgen veel CVE's geen NVD-CPE meer [12]. Je hebt dus aanvullend CNA-data (CVE JSON 5) of Vulnrichment nodig. OpenCVE gebruikt Vulnrichment [29].
- **OSV** dekt vooral OS-pakketten en open-source-ecosystemen. Windows noemt OSV niet [8]. Daarom is OSV pas relevant met Linux-agents.
- **endoflife.date** detecteert EOL zonder CVE-matching [9].

**Feeds en licenties**

| Feed | Licentie en voorwaarden | Toegang en opmerkingen |
|---|---|---|
| NVD API 2.0 | Gebruiksvoorwaarden en de verplichte vermelding konden niet worden gelezen; de pagina toonde alleen een titel. [Hypothese: de bekende tekst is "This product uses the NVD API but is not endorsed or certified by the NVD". Verifieer dit.] | Rate limits: 5 requests per 30 s zonder sleutel, 50 met sleutel [Zoeksnippet: nvd.nist.gov/developers/start-here]. |
| CISA KEV | CC0 1.0. Commercieel gebruik toegestaan, geen naamsvermelding nodig, geen garantie, geen logo-gebruik [43]. | CSV en JSON met schema. Ongeveer 1.826 regels. Nieuwe velden zoals "Forensic triage required per BOD 26-04" [7]. |
| EPSS | "Published freely … no registration required". Naamsvermelding "requested" in producten. Commercieel gebruik niet expliciet geregeld [6]. | Dagelijkse kans op exploitatie binnen 30 dagen (0–1) plus percentielen. CSV, API op api.first.org/epss en GitHub. Hertraining ongeveer jaarlijks. De modelversie staat in de CSV-header [5][6]. |
| OSV | Licentie per bron [8]: GHSA en Red Hat CC-BY 4.0; Ubuntu CC-BY-SA 4.0; Alpine CC-BY-SA; Rust CC0; Chainguard/Wolfi CC-BY-NC-ND plus een aparte commerciële licentie (uitsluiten); geconverteerde NVD-data CC-BY 4.0. | GCS-bucket met `all.zip` per ecosysteem en `modified_id.csv` [8]. |
| endoflife.date | Code onder MIT. Productbeschrijvingen uit Wikipedia onder CC BY-SA 3.0 [9]. | API v1 in bèta; "breaking changes can happen" [9]. |
| EUVD (ENISA) | — | Live sinds april/mei 2025, opgezet onder NIS2. De API zou beperkingen hebben [Zoeksnippet: digital-strategy.ec.europa.eu, infosecurityeurope.com]. |

#### V2. Hoe worden configuratie-assessments gedefinieerd en gerapporteerd?

**Wazuh SCA** [2][51]
- Een YAML-beleid met:
  - `policy`: id, file, name, description en optioneel references en regex_type;
  - optioneel `requirements`: als niet voldaan, start de scan niet;
  - `variables`;
  - `checks`: id, title, description, rationale, remediation, `compliance` (zoals `pci_dss`, `nist_800_53`), `condition` (all/any/none), `rules`.
- Regeltypen: `f:`, `d:`, `p:` (alleen bestaan), `c:` (alleen output) en `r:` (alleen Windows).
- Operatoren: `r:` (regex), `n:` (numeriek met `compare`), `!` en `&&`.
- Uitkomsten: Passed, Failed of Not applicable, met gedocumenteerde regels voor N/A.
- Standaardbeleid is "mostly based on the CIS benchmarks" [51].
- Scoreberekening en interval: [Niet publiek gedocumenteerd in geopende bronnen].

**Defender-baselines** [36]
- Profiel = software + basisbenchmark (CIS of STIG) + niveau + gekozen configuraties.
- Drempelwaarden zijn aan te passen.
- Er zijn "Manual check"-items.
- Weergave per configuratie en per device, met huidige en verwachte waarde.
- Uitzonderingen met motivatie en looptijd.

**CIS-CAT Pro** [44]
- Assessor plus Dashboard.
- Toegang via CIS SecureSuite-lidmaatschap.
- Gratis Lite-versie voor bepaalde technologieën, met compliance-score.
- Rapporten mappen naar CIS Controls en Implementation Groups.
- XCCDF en OVAL staan niet op de geopende pagina. [Hypothese: CIS-content wordt traditioneel als SCAP/XCCDF/OVAL geleverd.]

**Licentiesignaal**
- CISO Assistant bundelt CIS Controls v8 niet vanwege licentievoorwaarden [32].
- Greenbone levert CIS-checks alleen in de Enterprise Feed [39].
- [Hypothese] NEXORA moet geen CIS-benchmarktekst of -content overnemen zonder licentie. Bouw eigen checks en verwijs alleen naar CIS-ID's na juridisch advies.

#### V3. Mapping naar frameworks en bewijs voor auditors

**Hoe tools mappen**
- Wazuh: alleen PCI DSS, HIPAA, NIST 800-53, TSC en GDPR. De mappings zijn "indicative" [18].
- Wazuh 5.0 zou ISO 27001, NIS2, CMMC en FedRAMP toevoegen [Zoeksnippet: LinkedIn RC1-post]. Op 11 december 2026 was 5.0 nog niet GA [19].
- CISO Assistant: NIS2 en 2024/2690, BIO2 v1.2/v1.3, ISO 27001:2022 en een mapping explorer [32].
- Vanta en Drata: NIS2 met geautomatiseerde tests en bewijs [46][47].
- Concreet bewijsformaat voor auditors staat bij geen van beide uitgewerkt. Drata noemt een "Audit Hub" zonder details [47].

**Wat de wet vraagt (2024/2690)** [23]
- 3.2.3: een lijst van gelogde assets; logging van alle geprivilegieerde toegang en beheeracties (item 5), wijzigingen aan kritieke configuratie (item 6) en het starten en stoppen van logs (item 11).
- 3.2.5: logs bewaren en beschermen.
- 3.2.6: tijdsynchronisatie, en monitoring van de logvoorziening onafhankelijk van wat ze monitort.
- 6.6.2: niet-patchen gemotiveerd documenteren.
- 6.10.2(b): scanresultaten "as evidence" vastleggen.
- 6.10.3: een mitigatieplan, of documenteren waarom herstel niet nodig is.

**Nederlandse context**
- De Cbw geldt sinds 15 augustus 2026 voor ruim 8.000 organisaties [Zoeksnippet: rijksoverheid.nl, kvk.nl].
- BIO2 versie 1.3 (januari 2026) volgt de 93 beheersmaatregelen van ISO 27002:2022 [Zoeksnippet: tenderned.nl, officielebekendmakingen.nl, kiwa.com].

#### V4. Best practices voor audit logs

**OWASP** [25]
- Leg vast: wanneer (zowel log- als eventtijd), waar, wie en wat.
- Log geen tokens, wachtwoorden, sleutels of connection strings.
- Tamper detection, en zo snel mogelijk naar read-only opslag.
- Toegang tot logs zelf ook loggen.
- Een databaseaccount met alleen schrijfrechten.
- Syslog over TLS naar centrale systemen.
- Gestructureerd formaat (JSON), en CR/LF saneren.
- Tijd synchroniseren.
- Retentie volgens wet en contract: niet korter, niet langer.
- Detecteren wanneer logging stopt.
- Compliance-logging mag niet volledig uit te zetten zijn.

**Integriteit volgens het CloudTrail-patroon** [45]
- SHA-256 per logbestand.
- Elk uur een digest, ondertekend met SHA-256 en RSA.
- Elke digest bevat de handtekening van de vorige: een keten.
- Daarmee zijn wijziging, verwijdering of "geen logs in periode X" aantoonbaar.

**Exportschema**
- OCSF v1.10.0 onder Apache 2.0, een Linux Foundation-project sinds 19 november 2024 [26][27]. Relevante klassen:
  - Authentication [3002];
  - Entity Management [3004];
  - User Management [3007];
  - Role Management [3008];
  - API Activity [6003];
  - Vulnerability Finding [2002];
  - Compliance Finding [2003];
  - Device Inventory Info [5001];
  - Software Inventory Info [5020];
  - Operating System Patch State [5004];
  - Device Config State Change [5019].
- Account Change [3001] en Device Config State [5002] zijn deprecated [27].
- CEF: [Niet in geopende bronnen].

#### V5. Hoe wordt risico gepresenteerd aan IT-beheerders zonder securityspecialisme?

- **Eén getal met banden:**
  - Defender exposure score: 0–29, 30–69, 70–100 [14];
  - VPR: 0,1–10 met Low/Medium/High/Critical [28].
- **Een to-do-lijst op verwachte winst:** Defender's "Top security recommendations" met impact op de score [54].
- **De "waarom" erbij:**
  - VPR-drivers [28];
  - ExPRT "top weighted factors" [38];
  - Defender-iconen voor exploit, alert en inzicht [54].
- **Een trend in plaats van een momentopname:** een kleur op basis van de trend van exposed devices (rood bij stijging, groen bij daling) [54].
- **Disclaimers:** Defender waarschuwt dat scores kunnen verschuiven bij een modelwijziging [14]. Wazuh noemt mappings "indicative" [18].
- **Eindgebruikers:** Kolide geeft herstelinstructies bij het inloggen [37].
- **Ontwerpregel:** toon EPSS en CVSS apart en combineer ze niet multiplicatief [6].

#### V6. Prijsmodellen (gezien 2026-12)

| Product | Model | Prijs |
|---|---|---|
| Wazuh | GPLv2 self-hosted / Cloud via configurator | Gratis / maatwerk, 8% korting bij jaarbetaling [17] |
| Defender VM add-on | Per gebruiker per maand, jaarcontract | £1,54 (en-GB) [42] |
| Tenable | Per licentie / per asset | Nessus Pro $4.790 per jaar; T1 VM $3.700 per jaar voor 100 assets [10] |
| CrowdStrike | Per device | Go $59,99 / Pro $99,99 / Enterprise $184,99 per jaar [15] |
| SentinelOne | Per endpoint | Core $69,99 … Commercial $229,99 per jaar (derde partij) [48] |
| Elastic Security | Per GB ingest en retentie | Vanaf $0,09 per GB ingest [40] |
| Graylog | Per GB per dag of per GCU | Security vanaf $18.000 per jaar [21] |
| Security Onion Pro | Per node, 1–5 jaar | Op aanvraag [24] |
| Snyk | Per developer / credits | Team vanaf $25 per maand [64] |
| Fleet | Per host per maand | Premium $7 [35] |
| Greenbone Basic | Per scanner per jaar | ≈ €2.450 [Zoeksnippet] |

---

## 5. Feature-kandidaten voor NEXORA

**Uitgangspunten** [Hypothese]
- Alles is read-only en adviserend, in lijn met de bestaande automatiseringsfilosofie.
- Feeddata is globaal: tabellen zonder `org_id`, alleen leesbaar.
- Matches zijn per organisatie, met `org_id` en RLS.
- Synchronisatie via pg_cron.
- Geen hostnamen of IP-adressen naar het LLM.

### F1. EOL- en end-of-support-detectie op de software- en OS-inventaris

- **Wat:** markeert OS'en en applicaties waarvan de supportcyclus is verlopen of binnen X dagen verloopt.
- **Probleem:**
  - verouderde software zonder patches;
  - de bestaande regel "verouderde software" is nu waarschijnlijk versie- of leeftijdsgebaseerd [Hypothese].
- **Hoe:**
  1. productnaam en versie normaliseren;
  2. mappen naar een endoflife.date-product en -cyclus;
  3. de EOL-datum vergelijken.
- **Platformvoorbeeld:** Defender heeft een "end-of-support"-tag in de software-inventaris [3].
- **Waarom interessant:** heel weinig valse positieven vergeleken met CVE-matching. Een duidelijke actie: upgraden.
- **Binnen NEXORA:** nieuwe risicoregel-bron "EOL".
  - Ernst hoger voor servers en kritieke topologieknooppunten.
  - Datum uit de feed als bewijs.
- **Profiterende modules:** risico's, inventaris, alerts (vooraankondiging over 90 dagen), AI-uitleg.
- **Afhankelijkheden:**
  - endoflife.date API v1 (bèta, breaking changes mogelijk) [9];
  - mappingtabel naam → product;
  - wekelijkse pg_cron-sync met een lokale cache.
- **Complexiteit:** M.
- **Risico's:**
  - instabiele API [9];
  - verkeerde mapping, bijvoorbeeld ESR- of LTS-varianten.
  - Mitigatie: niveau "zeker/waarschijnlijk" en "Klopt niet"-feedback.
- **Prioriteit:** **P0.** Grootste waardewinst bij het kleinste aansprakelijkheidsrisico. Ondersteunt direct NIS2 6.6 [23].

### F2. Signaal "Actief misbruikt" (CISA KEV) op de inventaris

- **Wat:** matcht geïnstalleerde producten en versies op KEV-entries en toont de due date, de ransomware-vlag en de vereiste actie [7].
- **Probleem:** prioriteit ontbreekt; KEV is het sterkste openbare signaal.
- **Hoe:**
  1. dagelijks de JSON downloaden;
  2. vendor/product uit KEV mappen op genormaliseerde inventarisproducten;
  3. de versie-applicabiliteit bepalen. Die heeft CVE-configuratiedata nodig, anders "mogelijk getroffen, verifieer".
- **Platformvoorbeeld:** CrowdStrike gebruikt KEV als ExPRT-input [Zoeksnippet: crowdstrike.com]. Fleet en SentinelOne tonen KEV [35] [Zoeksnippet].
- **Waarom interessant:**
  - ongeveer 1.800 entries, dus een beheersbare mappingset [7];
  - CC0 [43].
- **Binnen NEXORA:**
  - een badge "Actief misbruikt" op het device en de software;
  - een alertregel bij een nieuwe KEV-match;
  - voorstel: het onderhoudsvenster plannen.
- **Profiterende modules:** inventaris, alerts, risico's, onderhoudsvensters, zoeken.
- **Afhankelijkheden:**
  - KEV-feed;
  - productnormalisatie (gedeeld met F1 en F3);
  - outbound notificaties, die gepland zijn.
- **Complexiteit:** M.
- **Risico's:**
  - een KEV-match zonder versiecheck geeft valse positieven. Toon daarom "mogelijk" totdat de versie is bevestigd;
  - BOD 26-04-velden zijn specifiek voor de Amerikaanse overheid [7].
- **Prioriteit:** **P0.** Hoog signaal, weinig data. NIS2 6.10.2(c) vraagt kritieke kwetsbaarheden "without undue delay" aan te pakken [23].

### F3. Volledige CVE-matching met normalisatie en dekkingsindicator

- **Wat:** CVE's per softwareversie en per Windows-build, met CVSS, EPSS en KEV.
- **Probleem:** NEXORA heeft geen vulnerability management.
- **Hoe:**
  1. Een normalisatielaag: naam, publisher en versie naar CPE (en PURL zodra er Linux komt), met een eigen vertaaltabel zoals Fleet's `cpe_translations.json` [4].
  2. Bronnen:
     - NVD API 2.0, incrementeel op lastModified [Hypothese];
     - CVE JSON 5 met CNA-"affected"-data, omdat NVD-verrijking ontbreekt [12];
     - Microsoft-updatedata voor het OS (zoals Wazuh MSU en Fleet MSRC) [1][4].
  3. Alles normaliseren naar één intern CVE-document (het Wazuh VDP-model) [1].
  4. Per software een dekkingsstatus: "beoordeeld", "geen identificatie mogelijk" of "geen data", zoals Defender "Not available" [3].
- **Platformvoorbeeld:** Wazuh, Defender, Fleet.
- **Waarom interessant:** eerlijk over dekking, en de keten is reproduceerbaar.
- **Binnen NEXORA:**
  - een nieuwe module "Kwetsbaarheden" met tabbladen Overzicht, Software en CVE's;
  - findings in het risicoregister.
- **Profiterende modules:** inventaris, risico's, topologie (impact), alerts, zoeken, AI-assistent.
- **Afhankelijkheden:**
  - opslag en indexering van feeds in Postgres;
  - een sync-job;
  - NVD-API-sleutel en rate limits [Zoeksnippet];
  - een licentievermelding (te verifiëren).
- **Complexiteit:** XL.
- **Risico's:**
  - valse positieven door versie-only matching en backports [4];
  - generieke CPE's [62];
  - valse negatieven door de NVD-achterstand [12];
  - aansprakelijkheid bij gemiste CVE's. Gebruik een disclaimer "indicatief, geen garantie" (zoals Wazuh [18]) en vermijd claims als "volledig veilig".
- **Prioriteit:** **P1.** Hoge waarde, maar bouw eerst F1, F2, F4 en F5 om vertrouwen en datamodel op te bouwen.

### F4. Geprioriteerde actielijst per softwareproduct ("Aanbevelingen")

- **Wat:** één regel per actie, bijvoorbeeld "Update Chrome naar ≥X op 14 devices", met verwachte winst.
- **Probleem:** CVE-lijsten zijn niet te behappen voor niet-specialisten.
- **Hoe:**
  1. CVE's groeperen per product en vereiste versie;
  2. rangschikken op KEV → EPSS-percentiel → CVSS → assetcriticaliteit en internet-facing → topologie-impact;
  3. per regel de "waarom"-factoren tonen.
- **Platformvoorbeeld:**
  - Defender: aanbevelingen met impact, en een score op basis van CVSS, EPSS en assetcontext [14][54];
  - Tenable: VPR-drivers [28];
  - CrowdStrike: top weighted factors [38].
- **Waarom interessant:** Defender berekent impact per asset en per CVE en waarschuwt dat de score niet monotoon daalt [14].
- **Binnen NEXORA:**
  - uniek is de topologie-impact: "kwetsbare DB-server waarvan 6 services afhangen" [Hypothese];
  - zonder één ondoorzichtig getal; EPSS en CVSS apart [6].
- **Profiterende modules:** topologie en impactanalyse, risico's, onderhoudsvensters, AI-uitleg.
- **Afhankelijkheden:** F2/F3, de EPSS-feed (dagelijks, naamsvermelding) [5][6], en een assetcriticaliteitsveld.
- **Complexiteit:** M.
- **Risico's:**
  - een verkeerd geprioriteerde lijst geeft schijnzekerheid;
  - EPSS geldt alleen voor gepubliceerde CVE's [6].
- **Prioriteit:** **P1.** Dit is de kern van de UX-waarde. Afhankelijk van F2/F3.

### F5. Uitzonderingen en risicoacceptatie met motivatie, eigenaar en vervaldatum

- **Wat:**
  - finding of check uitzonderen per device of groep;
  - verplichte motivatie, looptijd en goedkeuring (admin);
  - automatisch heropenen na de vervaldatum.
- **Probleem:**
  - ruis door niet-relevante findings;
  - NIS2 6.6.2 en 6.10.3 vragen gedocumenteerde motivatie [23].
- **Hoe:** een uitzonderingsrecord gekoppeld aan finding of check, in het audit log, met pg_cron voor de vervaldatum.
- **Platformvoorbeeld:** Defender-aanbevelingen en baselines met motivatie en duur. Volledige of gedeeltelijke uitzondering per groep [36][54].
- **Waarom interessant:** uitzonderingen tellen niet mee in de score, maar blijven zichtbaar [36].
- **Binnen NEXORA:**
  - uitbreiding van het bestaande risicoregister (accepteren en mitigeren);
  - het patroon "voorstel → goedkeuring door admin" bestaat al in automatisering.
- **Profiterende modules:** risico's, automatisering, audit log, compliance-export (F7).
- **Afhankelijkheden:** het rollenmodel (admin/engineer) en het audit log.
- **Complexiteit:** S.
- **Risico's:** misbruik om scores op te poetsen. Mitigatie: rapporteren in de export en verplicht laten verlopen.
- **Prioriteit:** **P0.** Onmisbaar zodra F1/F2 findings produceren, en direct NIS2-bewijs.

### F6. Configuratie-audit ("Hardening-checks") via de Windows-agent

- **Wat:** read-only checks op register, bestanden en commando-output met pass/fail/N.v.t.
- **Probleem:** misconfiguraties zijn net zo'n groot risico als CVE's.
- **Hoe:**
  - een NEXORA-beleid in YAML, geïnspireerd op Wazuh SCA: `requirements`, `checks` met `condition` all/any/none, regeltypen `r:`, `f:`, `c:` en een `compliance`-array [2];
  - ondertekende beleidsbundels naar de agent, PowerShell-uitvoering in een allowlist;
  - een starterset eigen checks: BitLocker, firewallprofielen, SMBv1, RDP-NLA, Defender realtime en tamper protection [41], automatische updates, en het aantal lokale admins [Hypothese];
  - "Handmatige check"-label voor wat niet automatisch kan [36].
- **Platformvoorbeeld:** Wazuh SCA [2], Defender-baselines [36], CrowdStrike SCA [16].
- **Waarom interessant:**
  - Defender-baselines falen op niet-Engelse locales en vereisen dat Constrained Language Mode uit staat [36]. NEXORA kan locale-onafhankelijk werken door registerwaarden te lezen in plaats van gelokaliseerde command-output [Hypothese];
  - hetzelfde CLM-probleem moet NEXORA's agent zelf ook oplossen.
- **Binnen NEXORA:** tabblad "Configuratie" per device, beleidsprofielen per groep, uitzonderingen via F5.
- **Profiterende modules:** inventaris, risico's, compliance (F7), alerts bij verslechtering.
- **Afhankelijkheden:**
  - agentuitbreiding;
  - ondertekening van beleid;
  - code-signing van de agent (zie F10).
- **Complexiteit:** L.
- **Risico's:**
  - CIS-licentie: geen CIS-tekst kopiëren [32][39];
  - valse positieven door GPO- en Intune-varianten (Defender ondersteunt alleen GPO [36]);
  - het uitvoeren van commando's verruimt het aanvalsoppervlak van de agent. Alleen vooraf gedefinieerde checks, geen vrije commando's.
- **Prioriteit:** **P1.** Hoge waarde en een sterk NL-onderscheid, maar agentwerk en beveiligingsontwerp zijn nodig.

### F7. Compliance-bewijspakket: NIS2/Cbw, BIO2 en ISO 27001

- **Wat:**
  - een mapping van NEXORA-data naar controls, met een bewijsexport per periode (PDF, CSV, JSON);
  - bewijs bestaat uit inventaris, scanresultaten, patch- en EOL-status, uitzonderingen met motivatie, audit-log-samenvattingen en onderhoudsvensters.
- **Probleem:** Cbw-plichtige organisaties moeten maatregelen kunnen aantonen.
- **Hoe:** een eigen mappingtabel per control-ID, met verwijzingen naar 2024/2690:
  - 3.2: logging;
  - 6.6: patching;
  - 6.10: kwetsbaarheden, "record the results as evidence" [23];
  - BIO2 en ISO 27002-thema's [Zoeksnippet].
- **Platformvoorbeeld:**
  - Wazuh-compliance, "indicative" [18];
  - CISO Assistant met BIO2 en NIS2 en exporteerbaar bewijs [32];
  - Vanta en Drata [46][47].
- **Waarom interessant:** Wazuh 4.x heeft geen NIS2 of BIO [18]. CISO Assistant heeft frameworks, maar geen eigen technische telemetrie [32].
- **Binnen NEXORA:** een "Compliance"-overzicht per framework met status "bewijs aanwezig / ontbreekt / handmatig", en een koppeling of export naar GRC-tools.
- **Profiterende modules:** audit log, inventaris, risico's, onderhoudsvensters, monitoring.
- **Afhankelijkheden:**
  - F1, F2, F5 en F8;
  - juridische review van de mappingteksten;
  - het ISO- en NEN-auteursrecht op normteksten [Hypothese: alleen control-ID's en eigen omschrijvingen gebruiken].
- **Complexiteit:** L.
- **Risico's:**
  - aansprakelijkheid bij de suggestie "compliant". Formuleer het als "ondersteunt bewijs voor".
  - Mappings zijn interpretatie [18].
- **Prioriteit:** **P1.** Sterk commercieel argument in NL/EU sinds de Cbw (15 augustus 2026). Hangt af van F1, F2, F5 en F8.

### F8. Audit log versterken: append-only, hashketen en retentiebeleid

- **Wat:**
  - een onveranderbaar audit log met een hashketen per organisatie;
  - een periodieke ondertekende digest;
  - een integriteitscontrole in de UI;
  - een instelbare retentie;
  - logging van wijzigingen aan de logging zelf.
- **Probleem:**
  - NIS2 3.2.5 eist bescherming en bewaring;
  - 3.2.3 item 11 eist dat starten en stoppen van logs worden vastgelegd [23];
  - OWASP vraagt tamper detection [25].
- **Hoe:**
  - INSERT-only via RLS en GRANT, en geen UPDATE/DELETE-policy [Hypothese];
  - elke regel bevat `prev_hash`;
  - elk uur of elke dag een digest, ondertekend met een server-side sleutel en elders opgeslagen. Dat is het CloudTrail-model: digest met een keten naar de vorige handtekening [45];
  - zowel event- als logtijd vastleggen [25].
- **Platformvoorbeeld:** AWS CloudTrail [45]. OWASP-praktijken [25].
- **Waarom interessant:** maakt aantoonbaar dat er niets is verwijderd of gewijzigd, ook voor periodes zonder events [45].
- **Binnen NEXORA:** een "Integriteit geverifieerd"-indicator en een export met digests.
- **Profiterende modules:** audit log, compliance (F7), SIEM-export (F9).
- **Afhankelijkheden:**
  - sleutelbeheer: een secret buiten de DB;
  - pg_cron;
  - de bestaande auditlogtabel.
- **Complexiteit:** M.
- **Risico's:**
  - prestaties bij hoge volumes;
  - spanning tussen retentie en AVG: IP-adressen in logs zijn persoonsgegevens volgens de EDPS [Zoeksnippet: edps.europa.eu].
- **Prioriteit:** **P0.** Fundament voor compliance-bewijs. Relatief klein, en past bij de bestaande module.

### F9. SIEM-forwarding en export (syslog-TLS, webhook, OCSF-JSON)

- **Wat:** audit events, findings en inventariswijzigingen doorsturen naar een SIEM van de klant.
- **Probleem:**
  - NEXORA wordt geen SIEM, maar klanten willen centrale correlatie;
  - OWASP adviseert centrale logverwerking [25].
- **Hoe:**
  - mappen op OCSF-klassen [27]:
    - Authentication 3002;
    - Entity/User/Role Management 3004/3007/3008;
    - API Activity 6003;
    - Vulnerability Finding 2002;
    - Compliance Finding 2003;
    - Software Inventory Info 5020;
  - levering via syslog over TLS [25] of een HTTPS-webhook met HMAC [Hypothese];
  - retry-queue.
- **Platformvoorbeeld:**
  - Wazuh ontvangt syslog [56];
  - Graylog en Elastic als ontvangers [21][61];
  - CrowdStrike stuurt scores naar SIEM en SOAR [38].
- **Waarom interessant:** OCSF is een open standaard met neutraal beheer (Linux Foundation) [26].
- **Binnen NEXORA:** een instellingenpagina "Integraties", per organisatie, alleen voor admins.
- **Profiterende modules:** audit log, risico's, alerts, de geplande outbound-notificatielaag.
- **Afhankelijkheden:**
  - outbound-infrastructuur (gepland);
  - geheimbeheer voor de bestemmingen;
  - de rate limiting die er al is.
- **Complexiteit:** M.
- **Risico's:**
  - datalekken naar een verkeerde bestemming;
  - toestemming en AVG bij gegevens naar derden [25].
- **Prioriteit:** **P1.** Hoge waarde voor mid-market en NIS2 3.2. Hangt af van de outbound-laag.

### F10. Agent-integriteit en tamper-signalen

- **Wat:**
  - detecteren en melden wanneer:
    - de agentservice stopt;
    - heartbeats lang uitblijven;
    - de binary-hash afwijkt;
    - de configuratie wordt gewijzigd;
  - de agent code-signen en veilig automatisch laten bijwerken.
- **Probleem:**
  - het ontbreken van agentdata wordt nu niet als beveiligingssignaal behandeld [Hypothese];
  - de agent is niet ondertekend en heeft geen auto-update (NEXORA-context).
- **Hoe:**
  - de agent rapporteert zijn eigen hash en versie;
  - de server vergelijkt met de releasemanifesten;
  - service-stopevents gaan als audit event naar de server [Hypothese].
- **Platformvoorbeeld:** Defender tamper protection [41]:
  - Windows blokkeert wijzigingen;
  - macOS heeft audit en block;
  - Linux heeft alleen audit (preview);
  - alerts zoals "Tampering with the … sensor".
- **Waarom interessant:**
  - Defender geeft niet-gecorreleerde tamperpogingen alleen in de tijdlijn en niet als alert, om ruis te beperken [41];
  - NIS2 3.2.3 item 11 vraagt het stoppen van logging vast te leggen [23].
- **Binnen NEXORA:** de alertregel "Agent stil of gewijzigd", plus een risico als de agent achterloopt op versie.
- **Profiterende modules:** monitoring, alerts, audit log, inventaris.
- **Afhankelijkheden:**
  - code-signing-certificaat;
  - update-kanaal;
  - releasemanifesten.
- **Complexiteit:** L.
- **Risico's:**
  - een auto-updatemechanisme is zelf een supply-chain-risico. Gebruik ondertekende manifesten.
  - Valse alarmen bij gewoon herstarten (vergelijk: Wazuh genereert geen alerts na een agentherstart [1]).
- **Prioriteit:** **P1.** Voorwaarde voor betrouwbaar bewijs en voor F6.

### F11. Firmware- en advisory-watchlists voor netwerkapparatuur (SNMP)

- **Wat:**
  - vendor, model en firmware van apparaten die via de collector bekend zijn, koppelen aan vendor-watchlists en KEV;
  - zonder scannen, alleen op basis van al gepollde SNMP-data.
- **Probleem:**
  - switches en firewalls hebben geen agent;
  - de gratis Greenbone-feed mist enterprise-netwerkapparatuur [39].
- **Hoe:**
  - sysDescr en sysObjectID parsen naar vendor, product en versie;
  - abonnementen op vendor en product zoals in OpenCVE en Vulnerability-Lookup [29][33];
  - een melding bij nieuwe CVE's of KEV-entries.
- **Platformvoorbeeld:** OpenCVE en Vulnerability-Lookup (watchlists) [29][33]. SentinelOne Network Discovery [Zoeksnippet].
- **Waarom interessant:** combineert NEXORA's bestaande collector met een open feed.
- **Binnen NEXORA:** tabblad "Advisories" per netwerkapparaat, en een vermelding in de topologie.
- **Profiterende modules:** collector/SNMP, topologie, alerts, risico's.
- **Afhankelijkheden:**
  - parsers voor sysDescr per vendor;
  - F2/F3-normalisatie.
- **Complexiteit:** L.
- **Risico's:**
  - onbetrouwbare versie-parsing;
  - vendor-CPE's ontbreken door de NVD-achterstand [12].
- **Prioriteit:** **P2.** Onderscheidend, maar arbeidsintensief per vendor.

### F12. Security-events light: geselecteerde Windows-beveiligingsevents

- **Wat:** een kleine, vaste set Windows-events verzamelen en tonen, bijvoorbeeld:
  - mislukte aanmeldingen;
  - lid toegevoegd aan de Administrators-groep;
  - audit log gewist;
  - nieuw account.
- **Probleem:** NEXORA heeft geen security-eventzicht. Een volledige SIEM is buiten scope.
- **Hoe:**
  - de agent leest een allowlist van event-ID's;
  - normaliseert naar OCSF Authentication 3002 en Group Management 3006 [27];
  - eenvoudige drempelregels in de bestaande alerts-engine [Hypothese].
- **Platformvoorbeeld:**
  - Wazuh loganalyse [56];
  - Graylog met Sigma en "log source gap analysis" [21].
- **Waarom interessant:** NIS2 3.2.3 item 5 vraagt logging van geprivilegieerde toegang en beheeractiviteit [23].
- **Binnen NEXORA:** een tijdlijn per device en alerts.
- **Profiterende modules:** monitoring, alerts, historie-tijdlijn, F9-export.
- **Afhankelijkheden:**
  - agentuitbreiding;
  - opslagvolume;
  - retentiebeleid.
- **Complexiteit:** L.
- **Risico's:**
  - scope creep richting SIEM;
  - persoonsgegevens in events (AVG);
  - opslagkosten.
- **Prioriteit:** **P2.** Waardevol, maar F9 (doorsturen naar een echte SIEM) geeft eerder rendement.

### F13. AI-uitleg van findings in eenvoudige taal

- **Wat:** de bestaande adviserende assistent legt een finding uit: wat de CVE is, wat EPSS en KEV betekenen, en welke stappen je kunt nemen. Alleen met CVE-ID en productnaam, zonder hostnamen of IP's.
- **Probleem:** niet-specialisten begrijpen CVE-jargon niet.
- **Hoe:** de prompt bevat alleen openbare CVE-data plus een geaggregeerd aantal getroffen devices.
- **Platformvoorbeeld:**
  - Security Copilot-agents [53];
  - CrowdStrike Exposure Prioritization Agent [38];
  - Graylog AI-rapporten [21].
- **Waarom interessant:** NEXORA's privacy-by-design-assistent onderscheidt zich van platforms die klantdata "copied, processed and stored" [53].
- **Binnen NEXORA:** de knop "Leg uit" bij een finding of aanbeveling.
- **Profiterende modules:** AI-assistent, risico's, F4.
- **Afhankelijkheden:** F2/F3.
- **Complexiteit:** S.
- **Risico's:**
  - hallucinaties over fix-versies. Toon altijd de feedbron en geen door de AI verzonnen versienummers.
- **Prioriteit:** **P2.** Goedkoop en prettig, maar afgeleid van F2/F3.

### F14. Zelfherstel-instructies voor eindgebruikers (device-posture)

- **Wat:** per falende check een instructie in begrijpelijke taal die de beheerder naar de eindgebruiker kan sturen.
- **Probleem:** IT-teams in het MKB zijn klein.
- **Hoe:** een remediation-tekst per check (het `remediation`-veld zoals in Wazuh SCA [2]) en een deelbare link.
- **Platformvoorbeeld:** Kolide/1Password Device Trust [37].
- **Waarom interessant:** Kolide blokkeert de toegang tot het apparaat compliant is [37]. Dat valt buiten NEXORA's scope.
- **Binnen NEXORA:** alleen informatief, geen toegangsblokkade.
- **Afhankelijkheden:** F6 en outbound-notificaties.
- **Complexiteit:** M.
- **Risico's:** foutieve instructies die systemen ontregelen.
- **Prioriteit:** **P3.** Experimenteel. Pas zinvol na F6.

**Samenvatting van prioriteiten**
- **P0:** F1, F2, F5, F8.
- **P1:** F3, F4, F6, F7, F9, F10.
- **P2:** F11, F12, F13.
- **P3:** F14.

---

## 6. Bronnen (alle geopend in 2026-12)

1. https://documentation.wazuh.com/current/user-manual/capabilities/vulnerability-detection/how-it-works.html (2026-12)
2. https://documentation.wazuh.com/current/user-manual/capabilities/sec-config-assessment/creating-custom-policies.html (2026-12)
3. https://learn.microsoft.com/en-us/defender-vulnerability-management/tvm-software-inventory (2026-12; pagina bijgewerkt 2026-12-05)
4. https://fleetdm.com/docs/using-fleet/vulnerability-processing (2026-12)
5. https://www.first.org/epss/ (2026-12)
6. https://www.first.org/epss/faq (2026-12)
7. https://www.cisa.gov/known-exploited-vulnerabilities-catalog (2026-12)
8. https://google.github.io/osv.dev/data/ (2026-12)
9. https://github.com/endoflife-date/endoflife.date (2026-12)
10. https://www.tenable.com/buy (2026-12)
11. https://greenbone.github.io/docs/latest/background.html (2026-12; ongedateerd)
12. https://www.nist.gov/news-events/news/2026/04/nist-updates-nvd-operations-address-record-cve-growth (2026-12; gepubliceerd 2026-04-15/17)
13. https://learn.microsoft.com/en-us/defender-vulnerability-management/defender-vulnerability-management-capabilities (2026-12)
14. https://learn.microsoft.com/en-us/defender-vulnerability-management/tvm-exposure-score (2026-12)
15. https://www.crowdstrike.com/en-us/pricing/ (2026-12)
16. https://www.crowdstrike.com/en-us/platform/exposure-management/ (2026-12)
17. https://wazuh.com/cloud/ (2026-12)
18. https://documentation.wazuh.com/current/compliance/index.html (2026-12)
19. https://github.com/wazuh/wazuh/releases (2026-12)
20. https://www.elastic.co/pricing/faq/licensing (2026-12)
21. https://graylog.org/pricing/ (2026-12)
22. https://docs.securityonion.net/en/2.4/about.html (2026-12)
23. https://www.springlex.eu/en/packages/nis2/cmsi-regulation/annex-1/ (tekst van Uitvoeringsverordening (EU) 2024/2690, Annex; 2026-12)
24. https://securityonionsolutions.com/pro (2026-12)
25. https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html (2026-12)
26. https://ocsf.io/ (2026-12)
27. https://schema.ocsf.io/ (2026-12; schema v1.10.0)
28. https://docs.tenable.com/nessus/Content/RiskMetrics.htm (2026-12)
29. https://docs.opencve.io/ (2026-12)
30. https://docs.dependencytrack.org/ (2026-12)
31. https://docs.velociraptor.app/docs/overview/ (2026-12)
32. https://github.com/intuitem/ciso-assistant-community (2026-12)
33. https://www.vulnerability-lookup.org/ (2026-12)
34. https://hn.algolia.com/api/v1/search?query=open%20source%20vulnerability%20management&tags=story&hitsPerPage=30 (2026-12)
35. https://fleetdm.com/pricing (2026-12)
36. https://learn.microsoft.com/en-us/defender-vulnerability-management/tvm-security-baselines (2026-12)
37. https://www.kolide.com/ (2026-12)
38. https://www.crowdstrike.com/en-us/blog/how-exprt-ai-predicts-next-exploited-vulnerability (2026-12; gepubliceerd 2025-10-17)
39. https://www.greenbone.net/en/feedvergleich (2026-12)
40. https://www.elastic.co/pricing/serverless-security (2026-12)
41. https://learn.microsoft.com/en-us/defender-endpoint/prevent-changes-to-security-settings-with-tamper-protection (geopend via canonieke tamper-protection-overview; 2026-12)
42. https://www.microsoft.com/en-gb/security/pricing/enterprise/featured-security-products (2026-12)
43. https://www.cisa.gov/sites/default/files/licenses/kev/license.txt (2026-12)
44. https://www.cisecurity.org/cybersecurity-tools/cis-cat-pro (2026-12)
45. https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-log-file-validation-intro.html (2026-12)
46. https://vanta.com/products/nis2 (2026-12)
47. https://drata.com/frameworks/nis-2 (2026-12)
48. https://cipherssecurity.com/sentinelone-pricing-2026-cost-per-endpoint/ (2026-12; derde partij, prijzen gecontroleerd 2026-10-28)
49. https://documentation.wazuh.com/current/getting-started/architecture.html (2026-12)
50. https://docs.crowdsec.net/docs/intro/ (2026-12)
51. https://documentation.wazuh.com/current/user-manual/capabilities/sec-config-assessment/index.html (2026-12)
52. https://documentation.wazuh.com/current/user-manual/capabilities/file-integrity/index.html (2026-12)
53. https://learn.microsoft.com/en-us/copilot/security/security-copilot-inclusion (2026-12; pagina bijgewerkt 2026-06-19)
54. https://learn.microsoft.com/en-us/defender-vulnerability-management/tvm-security-recommendation (2026-12)
55. https://trivy.dev/latest/docs/scanner/vulnerability/ (2026-12)
56. https://github.com/wazuh/wazuh (2026-12)
57. https://github.com/fleetdm/fleet (2026-12)
58. https://github.com/osquery/osquery (2026-12)
59. https://github.com/greenbone/openvas-scanner (2026-12)
60. https://www.tenable.com/products/tenable-one (2026-12)
61. https://www.elastic.co/security (2026-12)
62. https://github.com/wazuh/wazuh/issues/23149 (2026-12; issue uit apr–jun 2024)
63. https://groups.google.com/g/wazuh/c/vrE9QZ1j7H4 (2026-12; thread okt 2024 – dec 2025)
64. https://snyk.io/plans/ (2026-12)

Geopend maar zonder bruikbare inhoud, en daarom niet als bron gebruikt:
- nvd.nist.gov/developers/terms-of-use en /start-here: alleen een titel.
- endoflife.date/docs/api/: lege pagina.
- sentinelone.com: HTTP 429.
- microsoft.com DVM-prijspagina: 404.
- vanta.com/products/nis-2: 404.

---

## 7. Open vragen en gaten in dit onderzoek

1. **NVD-gebruiksvoorwaarden en de verplichte vermelding** konden niet worden gelezen (de pagina rendert met JavaScript). Verifieer de exacte tekst en de rate limits handmatig voordat NVD-data wordt gebruikt.
2. **EPSS**:
   - commercieel gebruik is niet expliciet geregeld. Alleen "freely" en "attribution requested" [6];
   - de huidige modelversie (v4?) is niet bevestigd.
   - Vraag dit eventueel na bij FIRST.
3. **Licentie van de Greenbone Community Feed** voor commercieel of SaaS-gebruik is niet bevestigd [39]. Het is ook onduidelijk of feeddata in een SaaS-product mag worden hergebruikt.
4. **CVE-matching bij Tenable en Greenbone**: de CPE/plugin-methode en gedocumenteerde nauwkeurigheidsproblemen zijn niet gevonden in openbare bronnen. De zoekbudget-limiet werd bereikt voordat aanvullende Greenbone-bronnen konden worden onderzocht.
5. **SentinelOne**: officiële pagina's gaven HTTP 429. Features (vulnerability management, Purple AI) en prijzen steunen op zoeksnippets en één derde partij [48].
6. **Wazuh 5.0**: de feature-claims (NIS2/ISO-mapping, Sigma, verdwijnen van Filebeat) komen uit LinkedIn- en newreleases-snippets. GA-status op 13 december 2026: alleen rc3 [19].
7. **Regelgeving NL**: de inwerkingtreding van de Cbw (15 augustus 2026) en de status van BIO2 v1.3 komen uit zoeksnippets van rijksoverheid.nl, tenderned.nl en officielebekendmakingen.nl. Lees de primaire teksten na, inclusief het Cyberbeveiligingsbesluit. Ook onderzoeken: of de Cbb sectorspecifieke logretentie voorschrijft.
8. **CIS-licentie**: of het verwijzen naar CIS-benchmark-ID's en het nabouwen van checks is toegestaan zonder SecureSuite, vraagt juridisch advies. CIS-CAT-formaten (XCCDF/OVAL) zijn niet bevestigd op de geopende pagina [44].
9. **Microsoft MSRC CVRF/Security Update Guide-API** (nodig voor Windows-OS-matching in F3) is niet geopend: voorwaarden, formaat en dekking.
10. **EUVD-API** (ENISA): bruikbaarheid en licentie zijn niet geverifieerd. Dit is relevant als Europees alternatief voor NVD.
11. **Reddit en G2**: geen gebruikersdiscussies gevonden via de zoekmachine. Praktijkervaringen van sysadmins met valse positieven in Wazuh en Defender komen alleen uit Wazuh-community-snippets [63].
12. **HN-leads** (Ephor, mantissa-stance, CRA-thread) zijn niet onderzocht [34].
13. **Prijzen van Vanta, Drata, Kolide, OpenCVE SaaS en Greenbone Enterprise** zijn niet publiek op de geopende pagina's.
14. **Aansprakelijkheid**: hoe concurrenten disclaimers formuleren in hun voorwaarden (niet alleen in de docs) is niet onderzocht. Aanbevolen voor F3 en F7.
