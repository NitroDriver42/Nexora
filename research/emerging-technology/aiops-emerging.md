# AIOps en autonoom IT-beheer: opkomende technologie (stand december 2026), onderzoek voor NEXORA

Onderzoeksdatum: 2026-12-13. Taal: Nederlands; product- en vaktermen in het Engels.
Notatie: [n] = bron uit sectie 6 (zelf geopend in 2026-12). [Hypothese] = eigen afleiding. [Niet publiek gedocumenteerd] = niet te vinden in de geopende bronnen. [Niet zelf geverifieerd] = alleen gezien in een zoekresultaat; de bronpagina is niet geopend of gaf een fout. Claims van leveranciers staan er als claim ("volgens de leverancier").

---

## 1. Kernsamenvatting

- **De markt is vol "AI SRE"-agents, maar wat GA is, is smal.** In december 2026 verkoopt elke grote speler zo'n agent: Datadog Bits Investigation [1][2][3], PagerDuty Paige (GA 3-11-2026) [14], AWS DevOps Agent (GA 31-03-2026; nu "AWS Ops Agent") [9][11], Azure SRE Agent [6] en de agents van Dynatrace (juli 2026) [12]. Algemeen beschikbaar is vooral dit: een onderzoek dat start op een alert en leest zonder iets te wijzigen. Het levert hypotheses met bewijs en een samenvatting op. Remediatie zit overal achter approval, run modes of allow-lists [6][9][14][17][20].
- **Onafhankelijk bewijs voor RCA-nauwkeurigheid is zwak.** ITBench (feb 2025): 13,8% van de SRE-scenario's opgelost [42]. ITBench-AA (mei 2026): geen enkel frontiermodel haalt 50%, de beste scoort 47% [40]. Op een realistische RCA-benchmark scoren 11 SOTA-methoden gemiddeld 0,21 Top@1 (beste 0,37), en simpele regelmethoden evenaren SOTA op publieke benchmarks [39]. In het ClickHouse-experiment vond geen enkel model zonder menselijke sturing consequent de oorzaak [43]. Een survey van 22 LLM-systemen vond er maar 2 met schrijfrechten, en geen van beide heeft gecontroleerd productiebewijs [48]. De MTTR-claims van leveranciers (−70%, 82% RCA-nauwkeurigheid) zijn niet onafhankelijk getoetst [2][22].
- **Oordeel hype tegenover bewijs:**
  - Bewezen: triage, samenvatten, rapporten opstellen en ruisreductie met klassieke technieken.
  - Deels bewezen: "AI vindt de root cause". Dit werkt beter met goede, vooraf bereide context [33][44].
  - Grotendeels hype of preview voor de mid-market: autonome self-healing.
- **Belangrijkste trend.** Een deterministische correlatie levert compacte "findings" op, waarna één smalle LLM-stap de uitleg schrijft (Coroot, Dynatrace) [13][33][44]. Dat past bij NEXORA's privacy-minimale aanpak. Bij zo'n compacte context presteren ook goedkope modellen en open-weight-modellen redelijk [33][40].
- **Een nieuw, aangetoond risico is prompt injection via logs en telemetrie.** In LogJack voerde een model tot 86,2% van de geïnjecteerde commando's uit. Azure Prompt Shield detecteerde 1 van 32 payloads, GCP Model Armor geen enkele [47][46]. Een LLM mag dus nooit zelf vrije acties kiezen.
- **Aanbeveling voor NEXORA:**
  - P0: correlatie van alerts op topologie en tijd, voorspelling van schijf-vol, correlatie met wijzigingen, en een fundament voor AI-evaluatie.
  - P1: seizoensgebonden baselines, alertprioriteit gewogen naar impact, AI-uitleg gebonden aan bewijs, concept-PIR, ruisadviseur, keuze voor een EU- of self-hosted LLM, en NL → query.
  - P2/P3: een read-only MCP-server, retrieval van runbooks en kennis, en remediatie via allow-lists na goedkeuring (eerst alleen ontwerpen).

---

## 2. Platform- en projectanalyses

### 2.1 Datadog Bits Investigation (voorheen "Bits AI SRE")
1. **Naam:** Datadog Bits Investigation. Docs en productpagina gebruiken nu deze naam; de oudere naam was "Bits AI SRE" [1][2].
2. **Website:** datadoghq.com/product/bits-ai-sre
3. **Categorie:** AI SRE-agent binnen een observability-platform.
4. **Doelgroep:** on-call- en SRE-teams van Datadog-klanten, ook in gereguleerde sectoren. Volgens de leverancier is de agent HIPAA-compliant [2].
5. **Functies:** onderzoekt elke alert automatisch zodra die afgaat, ook meerdere tegelijk. Werkt parallelle hypotheses uit en legt een "transparent, verifiable investigation trail" vast. Stelt codefixes en next actions voor, met chat voor vervolgvragen. "Learns from past investigations" [2].
6. **Onderscheidend:** een eigen model, "Scout 1.0", getraind met in-house reinforcement learning. Volgens Datadog matcht het leidende modellen tegen lagere inferentiekosten [3]. Verder een hypothesis tree plus een Agent Trace-weergave [4], en `bits.md` voor teamkennis (preview) [4].
7. **Architectuur:** vormt iteratief hypotheses en haalt telemetrie op [1]. De eerste generatie had aparte fases voor context retrieval, hypothesegeneratie en testen; die zijn later vereenvoudigd [3]. Bronnen zijn broncode, events, RUM, Database Monitoring, Network Path en Continuous Profiler [4].
8. **API en integraties:**
   - Slack, Jira, ServiceNow en GitHub [2].
   - Action Catalog-acties (Trigger, Get en List Investigation) voor workflows en custom agents [4].
   - Een API in preview [4].
   - De docs noemen "MCP, API, CLI"-pagina's [1]; de inhoud daarvan is [Niet zelf geverifieerd].
9. **UX:** de Agent Trace toont per stap de aangeroepen tools, de opgevraagde data en de tussenanalyse [4]. De chatbot kan 7 triage-acties uitvoeren: Slack- en Teams-berichten, incidents, cases en Jira-tickets [4].
10. **Automatisering:** kan "automated remediation within the Datadog platform" starten via workflows, custom agents en apps, bijvoorbeeld rollbacks en tickets [4]. Triage in de chat is human-in-the-loop. Een expliciete approval voor geautomatiseerde remediatie wordt niet beschreven [4].
11. **AI en status:** GA sinds december 2025 volgens het persbericht [Niet zelf geverifieerd]. In preview (maart 2026): third-party-integraties, onderzoeken zonder getriggerde monitor, `bits.md` en de API [4].
12. **Licentie:** commercieel (SaaS).
13. **Prijs (gezien 2026-12):**
    - Afgerekend via AI Credits [1][2].
    - Datadog meldt "$2.50 per investigation" en ~2 minuten gemiddelde looptijd "as of December 2026". Bij lancering was dat $25 en 11 minuten [3].
    - Of $2,50 de listprijs voor klanten is of Datadogs eigen kostprijs, is niet eenduidig [Hypothese]. De prijs per credit is [Niet zelf geverifieerd].
14. **Sterk:** diepe integratie met eigen telemetrie, transparantie via de agent-trace, en snel dalende kosten en looptijd [3][4].
15. **Beperkingen:**
    - Kwaliteit is alleen relatief gerapporteerd: "+44%" op een interne benchmark, zonder absolute score of omvang van de dataset [3].
    - Niet beschikbaar op de gov-sites [1].
    - LLM-providers worden niet genoemd; wel "zero data retention" bij third-party AI-providers [2].
    - EU-verwerking is [Niet publiek gedocumenteerd] in de geopende bronnen.
    - Lock-in op Datadog-telemetrie.
16. **Interessant voor NEXORA:** een agent-trace (laat zien welke data de AI gebruikte), kosten per onderzoek als product-KPI, en continue vergelijking met bekende oorzaken van eerdere incidenten [3].
17. **Bronnen:** [1][2][3][4].

### 2.2 Dynatrace Intelligence (Davis AI met SRE-agents)
1. **Naam:** Dynatrace Intelligence met Davis AI. Agents: Autonomous SRE Agent, Cloud SRE Agent, Agent Builder, plus Enhanced Dynatrace Assist [12].
2. **Website:** dynatrace.com
3. **Categorie:** full-stack observability met causale AIOps en agentic operations.
4. **Doelgroep:** enterprise.
5. **Functies:**
   - De Autonomous SRE Agent start automatisch bij een nieuw probleem. Hoort het probleem bij een lopend onderzoek, dan koppelt hij het daaraan.
   - De Cloud SRE Agent coördineert remediatie met agents in AWS, Azure en GCP en bundelt alles in "one auditable record" [12].
6. **Onderscheidend:** causale AI draait over de Smartscape-topologiegraaf. Agents stellen acties voor binnen bekende upstream- en downstream-relaties, niet alleen op basis van statistische correlatie [13]. De leverancier noemt dit AI die "acts on facts, not guesses" [12].
7. **Architectuur:** Davis bovenop Smartscape (topologie) en Grail (data lakehouse). De MCP Server en Davis CoPilot ontsluiten die context in natuurlijke taal [13].
8. **API en integraties:** hyperscalers, ServiceNow, Atlassian en PagerDuty [12]; een MCP-server [13].
9. **UX:** [Niet publiek gedocumenteerd] in de geopende bronnen.
10. **Automatisering:** remediatie via de Cloud SRE Agent. De FAQ noemt "built-in human oversight capabilities" met human approval waar nodig, en transparante actielogging [12].
11. **Status:**
    - Sinds 27-07-2026 beschikbaar voor SaaS-klanten op DPS: Cloud SRE Agent, Enhanced Assist en de integraties.
    - Autonomous SRE Agent en Agent Builder: "expected in August" [12]. Of die levering is gebeurd, is [Niet zelf geverifieerd].
12. **Licentie:** commercieel.
13. **Prijs:** via DPS (Dynatrace Platform Subscription); geen bedragen in de geopende bronnen [12][13].
14. **Sterk:** sterkste "grounding"-architectuur, namelijk deterministische topologie-causaliteit als vangrail voor de agents [13].
15. **Beperkingen:** volgens de Omdia-analist moeten klantimplementaties nog laten zien hoe dicht ze bij autonomie komen, en zijn veel scenario's hypothetische illustraties [13]. Het persbericht bevat geen benchmark [12].
16. **Interessant voor NEXORA:** NEXORA heeft al een dependency graph. Laat een deterministische traversal de kandidaat-oorzaak bepalen; het LLM legt die alleen uit (zie F1 en F7).
17. **Bronnen:** [12][13].

### 2.3 PagerDuty (PD Reliability Platform, Paige, AIOps)
1. **Naam:** PD Reliability Platform (voorheen Operations Cloud). Agents: Paige (SRE-agent), Scribe, Shift en Insights. Daarnaast AIOps, nu "Signal Intelligence" [14][15].
2. **Website:** pagerduty.com
3. **Categorie:** incident management met AIOps en AI-agents.
4. **Doelgroep:** ops- en SRE-teams, mid-market tot enterprise.
5. **Functies:**
   - **Paige:** aanbevelingen met bewijs en een confidence-niveau; sluit oorzaken uit voordat een responder leest. Opgeloste incidenten gaan naar een gedeeld geheugen. Incidenten lopen end-to-end in Slack of Teams. Bij resolve volgt een gegenereerde PIR met acties, eigenaren en deadlines [14].
   - **AIOps:** alert grouping (intelligent, content-based, time-based, global, combined), Global Event Orchestration, "Auto-Paused Incident Notifications" (ML-silencing van alerts die zichzelf herstellen) en suppression [15].
6. **Onderscheidend:** Paige kan als "virtual responder" in het escalatiebeleid worden gezet. Een incident met lagere prioriteit bereikt dan mogelijk nooit een mens [14]. PD Labs Topology bouwt een service-map uit code, infra en runbooks, zonder CMDB [14].
7. **Architectuur:** [Niet publiek gedocumenteerd].
8. **API en integraties:** Slack en Teams [14]; Runbook Automation als add-on [15]. Agent-to-agent/MCP is [Niet zelf geverifieerd].
9. **UX:** een nieuwe Platform Console toont welke agents actief zijn en wat ze doen. Vandaar kun je de voorgestelde fixes van Paige uitvoeren [14].
10. **Automatisering:** permissies per team. Remediatie wacht op approval. Autonoom handelen mag alleen in "well-understood, low-risk scenarios" die het team expliciet heeft geautoriseerd [14].
11. **AI en status:** Paige en het platform zijn GA per 3-11-2026. Topology, Deep Investigation en SRE Workbench zitten in PD Labs (trial) [14].
12. **Licentie:** commercieel.
13. **Prijs (gezien 2026-12):**
    - Geprijsd naar "operational scale": een startpakket van events, automation actions en seats, plus flexibele credits [14].
    - Inbegrepen Signal Intelligence Events "as of November 3, 2026": Starter 5k, Essential 25k, Plus 150k, Ultimate 1,5M [15].
    - AIOps is een add-on bij Starter. AI-agents (Paige, Scribe, enz.) zijn een add-on bij Starter en inbegrepen vanaf Essential. Er staan geen bedragen op de pagina [15].
14. **Sterk:** volwassen klassieke ruisreductie plus een agentlaag, met een helder autonomiemodel per team.
15. **Beperkingen:** de benchmark die Paige beter laat scoren dan coding agents komt van de leverancier zelf en is niet geverifieerd [14]. De prijzen zijn ondoorzichtig.
16. **Interessant voor NEXORA:** auto-pause van transient alerts (zie F9), een PIR bij resolve (zie F8), en een autonomieniveau per team of rol.
17. **Bronnen:** [14][15].

### 2.4 ServiceNow Now Assist for ITOM (agentic workflows)
1. **Naam:** Now Assist for IT Operations Management, met AI-agents en agentic workflows (release Zurich, docs bijgewerkt 12-03-2026) [16].
2. **Website:** servicenow.com
3. **Categorie:** ITOM/AIOps binnen een ITSM-platform.
4. **Doelgroep:** enterprises met een ServiceNow-CMDB.
5. **Functies (workflows):** [16]
   - Triage and analyze alerts: "detecting recurring patterns", ruis scheiden van echte alerts.
   - Analyze alert impact: met observability-agents voor externe APM- en NPM-tools.
   - Analyze potential impact: impact van een change request op servers en services.
   - Manage alerts autonomously: schrijft bevindingen naar de AI Agent Insight-tabel.
   - Alert grouping recommendations (tag-based).
   - ACC Diagnostic.
   - Pattern Diagnostic: "suggests remediation".
   - Een agent die TLS-certificaten vernieuwt.
6. **Onderscheidend:** impactanalyse van changes vooraf, en certificaatvernieuwing als concrete agentactie [16].
7. **Architectuur:** AI Agent Studio. Keuze uit Now LLM Service, Azure OpenAI, Google Gemini of Anthropic Claude via Control Tower en AI Admin Hub [16].
8. **API en integraties:** observability-vendors via connecties [16].
9. **UX:** Now Assist-panel [Niet publiek gedocumenteerd] in detail.
10. **Automatisering:** certificaatvernieuwing (bulk of per record). De overige workflows zijn vooral analyse en advies [16].
11. **Status:** beschreven in de productdocs (Zurich). Sommige skills, agents en workflows staan "turned on by default" [16].
12. **Licentie:** commercieel.
13. **Prijs:** [Niet publiek gedocumenteerd] in de geopende bron. De licentie-eis (ITOM Pro Plus of Enterprise Plus) is [Niet zelf geverifieerd].
14. **Sterk:** CMDB-context, keuze van LLM-provider, en beveiliging via ACL's en identiteiten per agent [16].
15. **Beperkingen:** de geopende docs beschrijven geen approval-stappen [16]. Agents die standaard aanstaan moeten worden gereviewd. Het platform is zwaar en duur [Hypothese].
16. **Interessant voor NEXORA:**
    - Groeperingsadvies op basis van tags.
    - Impactanalyse vóór een gepland onderhoudsvenster: NEXORA heeft impactanalyse en maintenance windows al.
    - Verlopende certificaten als risico. Dat kan alleen als de agent certificaten inventariseert [Hypothese].
17. **Bronnen:** [16].

### 2.5 BigPanda (AI Detection and Response, L1 Agent)
1. **Naam:** BigPanda AI Detection and Response (voorheen Core), L1 Agent en AI-agents [17].
2. **Website:** bigpanda.io
3. **Categorie:** AIOps-eventcorrelatie plus "agentic ITOps".
4. **Doelgroep:** enterprise NOC- en ITOps-teams.
5. **Functies:**
   - "Multidimensional alert correlation" op basis van topologie, CMDB en change-integraties.
   - De L1 Agent wijst toe, onderdrukt false positives en duplicaten, en voert gematchte runbookstappen uit.
   - Een samenvatting van changes, service desk-activiteit en historische en lopende incidenten, met next steps en remediatieadvies op basis van eerder opgeloste incidenten [17].
6. **Onderscheidend:**
   - Per tool instelbaar: **always allow / require approval / blocked**.
   - Elke runbookstap wordt gemarkeerd als uitgevoerd door de agent of door een operator.
   - "Actions that change production wait for approval" [17].
7. **Architectuur:** [Niet publiek gedocumenteerd].
8. **API en integraties:** 100+ integraties, plus "your own via MCP and API" [17].
9. **UX:** het dashboard toont cijfers (56% incidents matched, 67% step automation), maar dat is een productpreview zonder methodologie [17].
10. **Automatisering:** runbookstappen, toewijzing en suppressie [17].
11. **Status:** de L1 Agent heeft geen vermelde status (GA of beta) [17].
12. **Licentie:** commercieel.
13. **Prijs:** [Niet publiek gedocumenteerd].
14. **Sterk:** klassieke correlatie gecombineerd met een expliciet toolbeleid.
15. **Beperkingen:** de cijfers zijn voorbeelddata. LLM-provider en dataverwerking worden niet beschreven [17].
16. **Interessant voor NEXORA:** toolbeleid met drie standen voor automation-voorstellen, en in het audit log vastleggen wie een stap uitvoerde (mens of systeem).
17. **Bronnen:** [17].

### 2.6 incident.io AI SRE (Investigations)
1. **Naam:** incident.io AI SRE / Investigations [18].
2. **Website:** incident.io/ai
3. **Categorie:** incident management plus AI SRE.
4. **Doelgroep:** techbedrijven van mid-market tot enterprise. Referenties: Zendesk, Contentful, GoCardless [18].
5. **Functies:**
   - Agentische RCA.
   - Triage van severity, impact en escalatie.
   - Hypotheses met oorzaak, confidence, geciteerde bronnen en een "mapped blast radius".
   - NL-telemetriequeries vanuit de terminal.
   - Overdracht aan coding agents en MCP-tools [18].
6. **Onderscheidend:**
   - Een **adversarial agent** bestrijdt elke hypothese voordat de gebruiker die ziet.
   - "The only change Investigations can make to your systems is a pull request you review and merge yourself".
   - Elke klant krijgt een eigen "Nexus"-instantie.
   - Dagelijkse backtests [18].
   - Een publiek gedocumenteerde beoordelingsrubric [19].
7. **Architectuur:** code-analyse in sandbox-containers die na gebruik worden afgebroken. "Sensitive data is redacted before reaching a model" [18].
8. **API en integraties:** MCP, coding agents en support-tools [18].
9. **UX:** onderzoekstijdlijn en evidence trail [18].
10. **Automatisering:** wijzigingen alleen via een pull request [18].
11. **Status:** beschikbaar, met klantcitaten [18]. Een GA-label staat niet op de pagina.
12. **Licentie:** commercieel.
13. **Prijs:** niet gepubliceerd; alleen een calculator en demo (gezien 2026-12) [18].
14. **Sterk:** de beste publieke evaluatiemethode in de markt [19]:
    - Score 100/65/35/0 (Bullseye, On target, Miss, Nowhere near).
    - "Reach": had het onderzoek toegang tot het benodigde bewijs?
    - Precision, recall en F1 van de findings.
    - Alleen gescoord als de hypothese er was vóórdat de oorzaak bekend werd.
    - 65% geldt als "inflection point" voor gebruikersvertrouwen.
    - Backtests draaien meermaals per incident vanwege variantie tussen runs.
15. **Beperkingen:** geen eigen nauwkeurigheidscijfers gepubliceerd [19]. EU-verwerking van de AI staat niet op de AI-pagina [18].
16. **Interessant voor NEXORA:** de rubric is direct over te nemen (F4). Een adversarial check als tweede LLM-pass, en redactie vóór het model bevestigt NEXORA's aanpak.
17. **Bronnen:** [18][19].

### 2.7 Rootly AI SRE
1. **Naam:** Rootly AI SRE [20].
2. **Website:** rootly.com
3. **Categorie:** incident management plus AI SRE.
4. **Doelgroep:** mid-market-techbedrijven, bijvoorbeeld PandaDoc, Prolific, Poll Everywhere [20].
5. **Functies:**
   - Onderzoek start bij een alert en rangschikt waarschijnlijke oorzaken op confidence, met bewijs.
   - "Checks hypotheses in parallel across your alerts, telemetry, recent deploys and past incidents".
   - Matcht vergelijkbare incidenten.
   - Een meeting-bot transcribeert; statusupdates worden geautomatiseerd.
   - MCP-server voor IDE's en concept-retrospectives [20].
6. **Onderscheidend:** dekt de volledige incident-lifecycle en is ingebouwd in On-Call, Incident Response en Catalog [20].
7. **Architectuur:** leesrechten op code-repositories [20]; de rest is [Niet publiek gedocumenteerd].
8. **API en integraties:** MCP-server [20].
9. **UX:** de @Rootly-assistent [20].
10. **Automatisering:** "every change requires explicit human sign-off"; "never auto-remediates without human sign-off" [20].
11. **Status:** beschikbaar; geen GA-label op de pagina [20].
12. **Licentie:** commercieel.
13. **Prijs:** "AI SRE is priced on request" (gezien 2026-12) [20].
14. **Sterk:** expliciete human sign-off en correlatie met changes en deploys.
15. **Beperkingen:** de klantcijfers komen van de leverancier. Eén pilot ging van 69,5 naar 31,6 minuten time-to-root-cause [20]. Providers en retentie worden niet genoemd, behalve "zero third-party model training" [20].
16. **Interessant voor NEXORA:** matchen van vergelijkbare incidenten (F13), een concept-retrospective (F8) en correlatie met changes (F3).
17. **Bronnen:** [20].

### 2.8 Resolve AI
1. **Naam:** Resolve AI [21].
2. **Website:** resolve.ai
3. **Categorie:** AI SRE-startup.
4. **Doelgroep:** grote techbedrijven, waaronder Salesforce en DoorDash [21].
5. **Functies:**
   - Zoekt andere errors in het getroffen systeem en markeert config-wijzigingen vlak voor een incident.
   - Bouwt een tijdlijn en wijst de meest waarschijnlijke oorzaak aan (code tegenover server).
   - Maakt impactgrafieken.
   - Geeft kostenadvies (kleinere instances) en helpt bij het bouwen van tooling [21].
6. **Onderscheidend:** Resolve AI Labs bouwt eigen modellen voor technische data (logs, metrics) [21]. De CEO zegt dat foundation models "still not enough for production operations" zijn [21].
7. **Architectuur:** [Niet publiek gedocumenteerd] in de geopende bron.
8. **API en integraties:** [Niet publiek gedocumenteerd].
9. **UX:** grafieken plus suggesties in natuurlijke taal [21].
10. **Automatisering:** hoe fixes worden toegepast is niet beschreven [21].
11. **Status:** in productie bij klanten [21].
12. **Licentie:** commercieel.
13. **Prijs:** [Niet publiek gedocumenteerd]. Funding: een extensie van $40M op een Series A van $125M; waardering $1,5 mld (april 2026) [21].
14. **Sterk:** kapitaal en focus op enterprise.
15. **Beperkingen:** weinig publiek technisch detail en geen detail over guardrails.
16. **Interessant voor NEXORA:** "wat veranderde vlak vóór het incident" (F3).
17. **Bronnen:** [21].

### 2.9 Traversal
1. **Naam:** Traversal (Causal Search Engine, Production World Model) [22].
2. **Website:** traversal.com
3. **Categorie:** AI SRE op basis van causale ML.
4. **Doelgroep:** enterprise, bijvoorbeeld een Fortune 100-financiële dienstverlener [22].
5. **Functies:** evalueert veel hypotheses tegelijk. Hypotheses die niet passen bij "topology, timing, and behavior" vallen af, tot er "a single, causally consistent diagnosis with evidence and a remediation path" overblijft [22].
6. **Onderscheidend:** claimt "roughly 10,000 analytical tests in the time a standard API-driven approach manages 100" [22].
7. **Architectuur:** het Production World Model is een machine-leesbaar model van de productieomgeving. Het gebruikt bestaande observability-data, code en de Knowledge Bank, zonder nieuwe agents of pipelines [22].
8. **API en integraties:** [Niet publiek gedocumenteerd].
9. **UX:** [Niet publiek gedocumenteerd].
10. **Automatisering:** levert een remediatiepad op; acties worden niet beschreven [22].
11. **Status:** beschikbaar [22].
12. **Licentie:** commercieel.
13. **Prijs:** [Niet publiek gedocumenteerd].
14. **Sterk:** hypotheses wegstrepen op basis van topologie en timing is een sterk idee om antwoorden te gronden.
15. **Beperkingen:** "82% RCA accuracy and a 32% reduction in MTTR" bij één klant, zonder methodologie of steekproefgrootte [22].
16. **Interessant voor NEXORA:** hypotheses wegstrepen met de dependency graph en de volgorde van alerts (F1, F7).
17. **Bronnen:** [22].

### 2.10 Komodor (Klaudia)
1. **Naam:** Komodor-platform met Klaudia (agentic AI) [23].
2. **Website:** komodor.com
3. **Categorie:** Kubernetes-operations met AI SRE.
4. **Doelgroep:** platform- en Kubernetes-teams.
5. **Functies:** detecteert, onderzoekt en verhelpt problemen in Kubernetes (pod crashes, misconfiguraties, mislukte rollouts). Daarnaast autonome rightsizing, pod scheduling en PodMotion [23].
6. **Onderscheidend:** autonome self-healing met een optionele human-in-the-loop-modus. Automatisering wordt begrensd met vooraf gedefinieerde niveaus [23].
7. **Architectuur:** volgens de leverancier getraind op telemetrie uit "thousands of production environments" [23].
8. **API en integraties:** [Niet publiek gedocumenteerd] in de geopende bron.
9. **UX:** "explainable AI" logt wat er gebeurde, waarom, hoe het is opgelost en wat de huidige staat is [23].
10. **Automatisering:** self-healing [23].
11. **Status:** beschikbaar sinds 5-11-2025 [23].
12. **Licentie:** commercieel.
13. **Prijs:** [Niet publiek gedocumenteerd] in de geopende bron.
14. **Sterk:** RBAC, SSO, SCIM, audit logging, GDPR en SOC 2 Type II [23].
15. **Beperkingen:**
    - Geen nauwkeurigheidscijfers. Alleen een Cisco-claim: naar schatting 40% minder tickets en MTTR meer dan 80% beter [23].
    - Alleen Kubernetes.
    - Komodors technische blogs blokkeerden geautomatiseerde toegang (403), dus de "95% RCA accuracy"-claim is [Niet zelf geverifieerd].
16. **Interessant voor NEXORA:** gelaagde autonomieniveaus en een uitlegbaar actielogboek.
17. **Bronnen:** [23].

### 2.11 Azure SRE Agent (Microsoft)
1. **Naam:** Azure SRE Agent [6].
2. **Website:** learn.microsoft.com/azure/sre-agent; sre.azure.com
3. **Categorie:** AI SRE-agent van een cloudprovider.
4. **Doelgroep:** Azure-klanten, ook met andere tools via MCP.
5. **Functies:**
   - Incidentautomatisering bij een alert.
   - Geplande workflows: health checks en compliance sweeps.
   - NL-vragen zoals "what changed in the last hour?", met "grounded, source-cited answers".
   - Vooraf ingevulde tickets.
   - Voorbeeld uit de docs: een geheugentrend die 40 minuten vóór de alert begon, gekoppeld aan een deploy twee uur eerder [6].
6. **Onderscheidend:**
   - **Run modes: Review of Autonomous.**
   - Toegang per tool: **allow, ask of deny**, met precedentie tussen admin, teamlead en gebruiker.
   - **Agent hooks** als governance-checkpoints, bijvoorbeeld na een tool-call.
   - Een private skill marketplace en IaC (Bicep) voor policies [6].
7. **Architectuur:** managed identity plus Azure RBAC, en VNet-integratie. Uitbreiden kan met skills, custom agents, Python tools, MCP-servers en hooks. Context van eerdere onderzoeken blijft bewaard ("memory") [6].
8. **API en integraties:** Azure Monitor, App Insights, Log Analytics, PagerDuty, ServiceNow, GitHub, Azure DevOps, ADX, MCP (Datadog, Splunk, New Relic, Dynatrace, Elasticsearch), Teams en Outlook [6].
9. **UX:** het portal werkt met threads. Onder "Build + setup > Monitor > Agent consumption" staan een donutdiagram per thread-type, een dagelijkse grafiek en de kosten per thread [7].
10. **Automatisering:** stelt mitigaties voor of voert ze uit, afhankelijk van de run mode. In Review-modus keurt een admin de schrijfacties goed [6].
11. **Status:** de GA-status staat niet expliciet in de geopende docs (bijgewerkt oktober/november 2026) [6][8]. Nieuwe klanten kunnen evalueren zonder always-on-kosten [7].
12. **Licentie:** commercieel.
13. **Prijs (gezien 2026-12):**
    - **Always-on:** 4 AAU per agent-uur.
    - **Actief:** tokens worden omgerekend naar AAU per model, per 1M tokens:
      - Claude Opus 4.6: 100 input / 500 output
      - Claude Opus 5.5: 80 / 400
      - GPT 5.2: 35 / 280
    - **Voorbeelden:** een incidentonderzoek kost ~35,3 AAU met Opus 4.6 of ~11,7 AAU met GPT 5.3 Codex; een "full remediation" ~86,5 AAU.
    - **Limiet:** een maandlimiet van 500 tot 1.000.000 AAU [7]. De dollarprijs per AAU staat niet in de geopende docs.
    - Afleiding: always-on komt neer op ~2.920 AAU per maand [Hypothese: 4 × 730 uur].
14. **Sterk:** de meest uitgewerkte publieke governance, kostenbeheersing en documentatie over dataresidentie.
15. **Beperkingen:**
    - Kies je Anthropic, dan "your data can be processed globally and isn't covered by Microsoft's EU Data Boundary commitments".
    - Customer Lockbox wordt niet ondersteund.
    - Data blijft bewaard tot je die zelf verwijdert [8].
    - Sterk gericht op Azure.
16. **Interessant voor NEXORA:**
    - Run modes en allow/ask/deny.
    - Een maandelijks kostenplafond per org (NEXORA heeft al een quota).
    - De vraag "wat is er veranderd?" (F3).
    - Een standaardprovider per regio: in de EU, EFTA en UK is Azure OpenAI de standaard binnen de EU Data Boundary, Anthropic is opt-in [8] (zie F12).
17. **Bronnen:** [6][7][8].

### 2.12 AWS DevOps Agent / "AWS Ops Agent"
1. **Naam:** AWS DevOps Agent, GA op 31-03-2026 [11]. De featurepagina presenteert het product inmiddels als "AWS Ops Agent (formerly DevOps Agent)" [9][10]. De datum van de naamswijziging is [Niet zelf geverifieerd].
2. **Website:** aws.amazon.com/devops-agent
3. **Categorie:** "frontier agent" van een cloudprovider voor operations.
4. **Doelgroep:** AWS-klanten. Sinds GA ook onderzoek in Azure en on-prem [11].
5. **Functies:**
   - Proactief change management: code change risk analysis.
   - Geautomatiseerde incidentrespons: onderzoek vanuit tickets, alarmcorrelatie, RCA en mitigatieplannen.
   - Aanbevelingen voor betrouwbaarheid, on-demand SRE-taken, application mapping, en "skills and memory" [9].
6. **Onderscheidend:** ontdekt automatisch een continu bijgewerkte topologie en koppelt die aan telemetrie, code en deploys [9]. Pre-deploy risicoanalyse met verificatietests [10].
7. **Architectuur:** specialistische agents. Verificatieomgevingen ondersteunen KMS-sleutels van de klant, en er zijn private connections [9].
8. **API en integraties:** CloudWatch, Datadog, Dynatrace, New Relic, Splunk, Grafana, GitHub, GitLab, Azure DevOps, ServiceNow, PagerDuty, Slack en Teams, plus remote MCP en Prometheus [9].
9. **UX:** een dashboard dat de uitgevoerde acties bijhoudt [9].
10. **Automatisering:** "directed mitigation plans" [9]:
    - Het plan noemt operatie, doel en rollback-stappen; "nothing runs until you approve".
    - Per account en per tool in te stellen welke acties zijn toegestaan.
    - Veiligheidscontrole vooraf en verificatie achteraf.
    - Elke actie wordt in CloudTrail aan iemand toegeschreven.
11. **Status:** GA sinds maart 2026 [11]. De prijspagina spreekt van een trial die "after general availability" start, wat onduidelijk is na de naamswijziging [10]. Code change risk analysis is GA [10].
12. **Licentie:** commercieel.
13. **Prijs (gezien 2026-12):** [10]
    - $0,0083 per agent-seconde voor onderzoeken, evaluaties en on-demand-taken.
    - Code change risk analysis: gratis tot 2-2-2027, daarna $0,0036/s ($0,0042/s met verificatie).
    - Support-credits van 30–100%, afhankelijk van het supportplan.
    - Een trial van 2 maanden.
    - Afleiding: een onderzoek van 10 minuten kost ongeveer $5 [Hypothese: 600 s × $0,0083].
14. **Sterk:** de best gedocumenteerde guardrails voor acties: approval, rollback, verificatie en CloudTrail.
15. **Beperkingen:** regio's en EU-residentie staan niet in de geopende bronnen. Sterk gericht op AWS. Klantcijfers komen van de leverancier.
16. **Interessant voor NEXORA:** het format van het mitigatieplan (operatie, doel, rollback, verificatie) als sjabloon voor NEXORA-voorstellen (F14).
17. **Bronnen:** [9][10][11].

### 2.13 LogicMonitor Edwin AI
1. **Naam:** LogicMonitor Edwin AI: Event Intelligence, AI Agent, AI Automation, AI Agent Studio [24].
2. **Website:** logicmonitor.com/edwin-ai
3. **Categorie:** hybride observability met AIOps. Ook MSP- en mid-market-gericht [Hypothese].
4. **Doelgroep:** ITOps-teams en MSP's [Hypothese].
5. **Functies:**
   - "Compress raw alert storms into high-fidelity, prioritized insights".
   - "Topology-aware probable cause".
   - Een ITOps Context Graph die topologie, telemetrie en changes samenbrengt.
   - Onderzoeksagents.
   - "Governed, closed-loop remediation across automation playbooks" [24].
6. **Onderscheidend:** de context graph als "AI-ready context layer" [24].
7. **Architectuur:** [Niet publiek gedocumenteerd] in de geopende bron.
8. **API en integraties:** 3.000+ integraties, OpenTelemetry, en MCP "governance boundaries" [24].
9. **UX:** [Niet publiek gedocumenteerd].
10. **Automatisering:** remediatie via playbooks. Approvals worden niet beschreven [24].
11. **Status:** niet vermeld [24].
12. **Licentie:** commercieel.
13. **Prijs:** niet op de pagina [24].
14. **Sterk:** de doelgroep (hybride infra, netwerk) ligt het dichtst bij die van NEXORA [Hypothese].
15. **Beperkingen:** de geopende pagina beschrijft de correlatiemethode niet. Claims over ruisreductie zijn hier niet geverifieerd.
16. **Interessant voor NEXORA:** de context graph lijkt op NEXORA's topologie plus history timeline. "Topology-aware probable cause" komt terug in F1.
17. **Bronnen:** [24].

### 2.14 Keep (open-source AIOps en alertbeheer)
1. **Naam:** Keep [25].
2. **Website:** github.com/keephq/keep
3. **Categorie:** open-source AIOps en alert management.
4. **Doelgroep:** teams met meerdere monitoringtools.
5. **Functies:** één overzicht voor alerts en incidents, met deduplicatie, verrijking, filtering, correlatie, bidirectionele integraties, workflows en dashboards [25].
6. **Onderscheidend:** YAML-workflows [25]:
   - Triggers: alert, incident, schedule of manual, met filters en regex.
   - Acties, `if`-condities en `enrich_alert`.
   - ~108 providers.
7. **Architectuur:**
   - Handmatige correlatieregels.
   - **AI-correlatie** met een "proprietary model developed and hosted by Keep". Het traint op historische alerts van de eigen tenant, draait in cycli van 5–15 minuten en clustert bij een confidence boven een drempel. "Data is not mixed between tenants" [27].
8. **API en integraties:** providers; AI-backends Anthropic, OpenAI, DeepSeek, **Ollama, LlamaCPP**, Grok en Gemini [25].
9. **UX:** alertfeed en dashboards [25].
10. **Automatisering:** workflows [25].
11. **AI en status:** "AIOps 2.0", correlatie plus samenvatting [25]. AI-correlatie zit **alleen in Cloud en Enterprise**, niet in de OSS-versie [27].
12. **Licentie:** MIT, behalve de `ee/`-map, die onder een aparte licentie valt [26].
13. **Prijs:** OSS is gratis. Cloud en Enterprise: [Niet publiek gedocumenteerd] in de geopende bron.
14. **Sterk:** 12,6k stars [25], lokale LLM-backends, en training geïsoleerd per tenant [27].
15. **Beperkingen:**
    - Elastic kondigde de overname aan op 7-5-2025. Dat is ouder dan 18 maanden; Elastic beloofde "remain open source" [28].
    - Roadmap-risico door de overname [Hypothese].
    - 474 open issues [25].
16. **Interessant voor NEXORA:** een correlatiemodel per org, getraind op de eigen alerthistorie. Dat past bij multi-tenant met RLS. Verder de workflow-DSL als inspiratie.
17. **Bronnen:** [25][26][27][28].

### 2.15 HolmesGPT (CNCF Sandbox)
1. **Naam:** HolmesGPT [29].
2. **Website:** github.com/HolmesGPT/holmesgpt
3. **Categorie:** open-source AI SRE-agent.
4. **Doelgroep:** Kubernetes-teams, en ook VM's, cloud, databases en SaaS [29].
5. **Functies:** een agentic loop die live observability-data bevraagt voor RCA. In Operator-modus: health checks, deployment verification, en meldingen via Slack of GitHub-PR's [29].
6. **Onderscheidend:** CNCF Sandbox-project, oorspronkelijk van Robusta, met grote bijdragen van Microsoft [29].
7. **Architectuur:** "toolsets": ingebouwd, custom en REST [29].
8. **API en integraties:** Prometheus (inclusief PromQL-generatie), Grafana, PagerDuty en OpsGenie (CLI), Slack via Robusta, Datadog, Loki, databases, en MCP-servers (AWS, Azure, GCP, GitHub, Confluence en meer) [29].
9. **UX:** CLI en Slack [29].
10. **Automatisering:** "read-only access and respects RBAC permissions". **Uitzondering:** de Kubernetes Remediation (MCP)-toolset kan schalen, rollbacks doen en resources aanpassen [29].
11. **Status:** OSS. De README bevat geen evals [29].
12. **Licentie:** Apache-2.0 [29].
13. **Prijs:** gratis; LLM-kosten voor eigen rekening.
14. **Sterk:** open, uitbreidbaar en werkt met meerdere providers (OpenAI, Anthropic, Azure, Bedrock, Gemini) [29].
15. **Beperkingen:** de README noemt geen lokale modellen [29]. De read-only-claim en de remediatie-toolset staan in spanning met elkaar [29].
16. **Interessant voor NEXORA:** toolsets die standaard read-only zijn, met een aparte schrijftoolset die je expliciet moet inschakelen.
17. **Bronnen:** [29].

### 2.16 k8sgpt
1. **Naam:** k8sgpt [30].
2. **Website:** github.com/k8sgpt-ai/k8sgpt
3. **Categorie:** open-source Kubernetes-diagnose met uitleg door een LLM.
4. **Doelgroep:** Kubernetes-operators.
5. **Functies:** ~14 standaard-analyzers (pods, services, deployments, nodes, jobs, webhooks) plus optionele. `--explain` vraagt een uitleg aan het LLM, `--with-doc` voegt Kubernetes-documentatie toe [30].
6. **Onderscheidend:** **anonimisering**. Objectnamen en labels worden vóór het LLM vervangen door sleutels en in het antwoord teruggezet. Pods, logs, events, ReplicaSets en PVC's worden *niet* gemaskeerd, en event-berichten kunnen namen lekken. Het project adviseert een lokaal model voor kritieke productie [30].
7. **Architectuur:** eerst de deterministische analyzers, daarna het LLM [30].
8. **API en integraties:** een MCP-server (stdio of HTTP, 12 tools) en een operator voor Prometheus en Alertmanager [30].
9. **UX:** CLI [30].
10. **Automatisering:** auto-remediatie wordt niet genoemd [30].
11. **Status:** OSS, v0.4.x [30].
12. **Licentie:** Apache-2.0, 8,4k stars [30].
13. **Prijs:** gratis.
14. **Sterk:** "deterministisch eerst, LLM als uitlegger", plus omkeerbare pseudonimisering. Backends: LocalAI, Ollama, Azure OpenAI, Bedrock en andere [30].
15. **Beperkingen:** maskering is maar gedeeltelijk [30].
16. **Interessant voor NEXORA:** omkeerbare pseudonimisering met alias-mapping maakt rijkere context mogelijk zonder echte hostnames of IP's naar het LLM te sturen (F7, F12).
17. **Bronnen:** [30].

### 2.17 Coroot
1. **Naam:** Coroot [31].
2. **Website:** coroot.com
3. **Categorie:** open-source observability en APM met AI-RCA.
4. **Doelgroep:** teams met Kubernetes of Docker.
5. **Functies:** eBPF-collectie zonder instrumentatie, service map, SLO's, log-clustering, tracing, profiling, deployment tracking, kostenmonitoring, en inspecties zonder configuratie [31].
6. **Onderscheidend:** een deterministische pipeline correleert signalen tot findings. Het model krijgt die in één context, "no tools and no agent loop" [33].
7. **Architectuur:** ClickHouse voor logs, OpenTelemetry [31].
8. **API en integraties:** OpenTelemetry [31]. Configuratie van de LLM-provider: [Niet zelf geverifieerd].
9. **UX:** [Niet publiek gedocumenteerd] in detail.
10. **Automatisering:** [Niet publiek gedocumenteerd].
11. **AI en status:** AI-RCA zit in Enterprise, of via Coroot Cloud voor de Community Edition [32].
12. **Licentie:** Apache-2.0 voor de Community Edition (8,1k stars) [31]; Enterprise is commercieel.
13. **Prijs (gezien 2026-12):** Enterprise "from $1 per CPU core/month"; Coroot Cloud geeft CE-gebruikers 10 gratis onderzoeken per maand [32].
14. **Sterk:** het experiment van juni 2026 [33]:
    - ~9.800 inputtokens per run.
    - Alle frontiermodellen correct, voor $0,04–0,07 per run.
    - Grote open-weight-modellen grotendeels correct.
    - Kleine self-hostable modellen wisselend: Gemma 4 31B en DeepSeek-V4-Flash vonden de juiste oorzaak met een onvolledige fix; twee Qwen-modellen faalden.
15. **Beperkingen:** het ging om één incident, en de auteur zegt zelf "one incident is not a benchmark". De tekst is intern inconsistent over welk self-hostable model slaagde [33].
16. **Interessant voor NEXORA:** het kernpatroon. Een deterministisch "findings pack" plus één LLM-call maakt EU- of self-hosted modellen realistisch en houdt de kosten in centen per incident.
17. **Bronnen:** [31][32][33].

### 2.18 MCP-servers voor infrastructuur (Grafana MCP, Kubernetes MCP, Ansible Automation Platform MCP)
1. **Naam:** mcp-grafana [34], kubernetes-mcp-server (containers-org) [35], en de MCP-server voor Red Hat Ansible Automation Platform zoals gebruikt in [36].
2. **Website:** github.com/grafana/mcp-grafana; github.com/containers/kubernetes-mcp-server; developers.redhat.com
3. **Categorie:** adapters voor het tool-use-protocol van LLM's.
4. **Doelgroep:** teams die hun eigen AI-clients koppelen (Claude, Cursor, ChatGPT en dergelijke).
5. **Functies:**
   - **Grafana:** dashboards, PromQL- en LogQL-queries, Incident, OnCall, alerting en datasources [34].
   - **Kubernetes:** pods, generieke resources, events, Helm, KubeVirt, Tekton en observability-toolsets [35].
   - **AAP:** de AI kiest uit bestaande Job Templates; Ansible voert die uit [36].
6. **Onderscheidend (guardrails):**
   - **Grafana:** `--disable-write` "remove every write tool". `--filter-tools-by-permissions` verbergt tools waarvoor de aanroeper geen rechten heeft. RBAC-scopes per tool, en per gebruiker eigen credentials [34].
   - **Kubernetes:** `read_only` en `denied_resources` heten "best-effort guardrails"; RBAC is de echte grens. Advies: een read-only ServiceAccount. Wijzigingen aan alert rules eerst als preview, en bevestiging vóór deletes. Credentials worden alleen in logs geredigeerd, niet in tool-resultaten [35].
   - **AAP:** "AI never directly logs into the RHEL server. Ansible remains the execution layer" [36].
7. **Architectuur:** transports stdio, SSE en streamable-http [34]. De Kubernetes-server is in Go geschreven en spreekt de Kubernetes API direct aan [35].
8. **API en integraties:** het MCP-protocol zelf.
9. **UX:** niet van toepassing (bediening via de MCP-client).
10. **Automatisering:** de AAP-workflow is "Detect → Investigate → Analyze → Recommend → Execute → Verify". Event-Driven Ansible is daar nog niet aan gekoppeld; dat "can be added later" [36].
11. **Status:** de Grafana- en Kubernetes-servers zijn OSS. De AAP-MCP-server is Technology Preview [Niet zelf geverifieerd].
12. **Licentie:** Apache-2.0 voor Grafana (~3,8k stars) [34] en Kubernetes (~2,3k stars) [35].
13. **Prijs:** gratis, behalve een AAP-subscriptie.
14. **Sterk:** MCP is de de-factostandaard. Vrijwel elke geanalyseerde leverancier gebruikt of biedt het: [6][9][13][17][18][20][24][29][30].
15. **Beperkingen:** MCP vergroot het aanvalsoppervlak via prompt injection in de data [46][47]. Guardrails aan de serverkant zijn best-effort [35].
16. **Interessant voor NEXORA:** een read-only NEXORA-MCP-server (F11), en het principe "LLM kiest, deterministische laag voert uit" (F14).
17. **Bronnen:** [34][35][36].

---

## 3. Opkomende open-source projecten en onderzoek

**Open source**
- **OpenLLMetry (Traceloop):**
  - Observability voor LLM-applicaties op basis van OpenTelemetry. Instrumenteert 16 LLM-providers, vector-DB's, frameworks en MCP.
  - Volgens de README maken de LLM-semantic-conventions nu deel uit van OpenTelemetry. Apache-2.0, 7,6k stars [37].
  - Voor NEXORA: eigen AI-functies meten op tokens, latency, kosten en fouten [Hypothese].
- **AIOpsLab (Microsoft):** een framework om AIOps-agents te evalueren met de taken detection, localization, analysis en mitigation. Het injecteert fouten en genereert workloads in microservice-omgevingen. MIT, ~1,1k stars; paper op MLSys 2025 [50].
- **Andere vondsten, niet zelf geverifieerd** (pagina's gaven 403 of zijn niet geopend): kagent, Cleric (volgens zoekresultaten "read-only by default" met confidence-gating; tegenstrijdige info over PR's), NeuBird, en Atera Robin (autonome IT-agent voor MSP's en SMB's met een "Autonomy Guarantee"). Atera is als RMM-concurrent zeer relevant voor NEXORA, maar alle Atera-pagina's blokkeerden geautomatiseerde toegang. Zie sectie 7.

**Benchmarks en papers (chronologisch)**
- **Microsoft, "Exploring LLM-based Agents for RCA"** (maart 2024; >18 maanden oud). Een ReAct-agent met tools op productie-incidenten van Microsoft presteert "competitively" met "highly increased factual accuracy". Tool-toegang tot diagnostische services hielp in de casestudy [49].
- **ITBench (IBM)** (februari 2025; >18 maanden oud): 94 scenario's. SRE 13,8% opgelost, CISO 25,2%, FinOps 0% [42][41].
- **AIOpsDoom / AIOpsShield** (augustus 2025): een aanvaller kan via gemanipuleerde telemetrie LLM-AIOps-agents tot schadelijke acties bewegen, volledig geautomatiseerd. De verdediging saniteert telemetrie door gebruik te maken van de gestructureerde vorm ervan [46].
- **ClickHouse-experiment** (september 2025): vier modellen kregen OTel-demodata met geïnjecteerde anomalieën.
  - Geen enkel model vond consequent de oorzaak zonder sturing. Gemini verzon een oorzaak die de data niet ondersteunde.
  - Kosten $0,10–6 per onderzoek; looptijd 1–45 minuten.
  - Alle modellen schreven wel sterke concept-RCA-rapporten. Conclusie: "So can LLMs replace SREs right now? No." [43]
- **Fault-propagation-aware RCA-benchmark** (oktober/december 2025): 1.430 gevalideerde cases.
  - 11 SOTA-RCA-modellen halen gemiddeld 0,21 Top@1; de beste haalt 0,37.
  - Simpele regelmethoden evenaren of verslaan SOTA op vier publieke benchmarks.
  - Bestaande benchmarks overschatten prestaties [39].
- **Thoughtworks** (december 2025): de agentketen haalde de drempel van ">70%" over zes booleaanse metrics bij een geënsceneerd incident, maar zonder exacte score. Les: eerst evals [45].
- **LogJack** (april 2026): 32 aanvalspayloads via cloudlogs.
  - Zonder verdediging voerde een model 0% (Claude Sonnet 4.6) tot 86,2% (Llama 3.3 70B) letterlijk uit.
  - De instructie "Do not execute fixes" bracht de meeste modellen naar 0%, maar Llama nog 30%.
  - `curl | bash` slaagde bij 6 van de 8 modellen.
  - Azure Prompt Shield detecteerde 1 van 32 payloads, GCP Model Armor geen enkele [47].
- **ITBench-AA (Artificial Analysis en IBM)** (mei 2026): 59 Kubernetes-SRE-taken, gescoord als precision bij volledige recall.
  - Bij de lancering: Claude Opus 4.7 47%, GPT-5.5 46%, Qwen3.7 Max 42%, GLM-5.1 40% (beste open weights), Gemma 4 31B 37% voor $0,14 per taak tegenover $5,38 voor Opus.
  - Meer turns gaf geen betere scores: modellen die "over-investigate" verliezen precisie [40].
- **Coroot-experiment en InfoQ** (juni/juli 2026): het redeneren zelf is volgens Coroot "basically solved". Het open probleem is het "harnas", dus het voorbereiden van compacte context [33].
  - Tegengeluid: agent-gebaseerde ontwerpen kunnen signalen ophalen waar een vaste pipeline niet aan dacht.
  - InfoQ meldt dat Reddit-practitioners overstapten van volledig agentic naar "mostly deterministic workflows with a narrow LLM step" vanwege betrouwbaarheid en tokenkosten [44].
- **Regels minen op OpenRCA** (juli/oktober 2026): regels uit auditrapporten verhoogden de Full Score op een held-out cloudbed van 14,10 naar 35,90; handmatige regels haalden 24,36. Dit is label-gesuperviseerd en specifiek voor OpenRCA [38].
- **Survey "Capability, Authority, Evidence"** (september 2026): van 22 LLM-systemen zijn de meeste copilots of read-only onderzoekers. Slechts 2 oefenen schrijfrechten uit, beide binnen "constrained action envelopes" en zonder gecontroleerd bewijs uit productie. Advies: meer autoriteit alleen als er bewijs voor is [48].

---

## 4. Patronen

### 4.1 Capabilities in drie of meer producten

| Capability | Waar aangetroffen (bron) | NEXORA vandaag |
|---|---|---|
| Automatisch onderzoek dat start op een alert | Datadog [2], Azure [6], AWS [9], PagerDuty [14], Rootly [20], Dynatrace [12], HolmesGPT-operator [29] | Nee (AI-assistent werkt op aanvraag) |
| Hypotheses met bewijs, confidence en spoor | Datadog [2][4], PagerDuty [14], incident.io [18], Rootly [20], Traversal [22] | Gedeeltelijk (feiten, risico's en aanbevelingen gescheiden) |
| Correlatie met changes en deploys ("wat veranderde?") | Azure [6], AWS [9], Rootly [20], Resolve [21], BigPanda [17], LogicMonitor [24] | Data aanwezig (history timeline), geen koppeling met alerts |
| Topologie of dependency graph als grounding | Dynatrace [13], AWS [9], PagerDuty Labs [14], BigPanda [17], Traversal [22], LogicMonitor [24], incident.io (blast radius) [18] | Ja (graph en impactanalyse), niet gekoppeld aan alerts of AI-oorzaak |
| Klassieke deduplicatie en correlatie van alerts | PagerDuty [15], BigPanda [17], ServiceNow [16], Keep [25][27], LogicMonitor [24] | Nee (alleen regels) |
| Geheugen van eerdere incidenten | PagerDuty [14], Azure [6], AWS [9], Datadog [2], BigPanda [17], Rootly [20] | Nee |
| MCP gebruiken of aanbieden | [6][9][13][17][18][20][24][29][30][34] | Nee |
| Chat in Slack of Teams | Datadog [4], PagerDuty [14], BigPanda [17], AWS [9], Azure (Teams) [6] | Nee (eigen UI) |
| Approval vóór schrijfactie | Azure [6], AWS [9], BigPanda [17], PagerDuty [14], Rootly [20], Dynatrace [12], incident.io (alleen PR) [18] | Ja, als principe (automation maakt alleen voorstellen) |
| Concept-PIR of retrospective | PagerDuty [14], Rootly [20]; onderzoek bevestigt de sterkte [43] | Nee |
| Kostencontrole of quota per tenant | Azure (AAU-limiet) [7], Datadog (rate limits en cost controls) [2], AWS (per seconde) [10] | Ja (30 per org per uur) |

### 4.2 Zeldzaam of nieuw (1–2 producten)
- Een adversarial agent die elke hypothese aanvalt, plus een model-instantie per klant: incident.io [18].
- Een eigen RL-getraind onderzoeksmodel (Scout 1.0) met publiek gerapporteerde kosten per onderzoek: Datadog [3].
- De agent als "virtual responder" in het escalatiebeleid: PagerDuty [14].
- Pre-deploy risicoanalyse met verificatietests: AWS [10].
- Agent hooks als governance-checkpoints, en een private skill marketplace: Azure [6].
- Tools verbergen op basis van de rechten van de aanroeper: Grafana MCP [34].
- Een correlatiemodel per tenant, getraind op de eigen alerthistorie: Keep [27].
- Omkeerbare pseudonimisering vóór het LLM: k8sgpt [30].
- Een deterministische pipeline met één LLM-call zonder agent-loop: Coroot [33].
- Hypotheses wegstrepen op topologie en timing: Traversal [22] en Dynatrace [13].
- Een publieke rubric voor nauwkeurigheid inclusief "reach": incident.io [19].

### 4.3 Guardrail-patronen (oplopend in autonomie)
1. **Standaard read-only.** HolmesGPT [29], `--disable-write` in Grafana MCP [34], een read-only ServiceAccount voor Kubernetes MCP [35], Cleric [Niet zelf geverifieerd].
2. **Scheiding van identiteit en rechten.** Managed identity met RBAC (Azure [6]). Service-account-tokens met scopes, of credentials per gebruiker (Grafana [34]). De RBAC van de echte API is de grens; guardrails in de server zijn "best-effort" [35].
3. **Beleid per tool met drie standen.** Allow/ask/deny (Azure [6]) en always allow / require approval / blocked (BigPanda [17]).
4. **Run modes of autonomieniveaus.** Review of Autonomous (Azure [6]). Autonomie per team, alleen voor expliciet geautoriseerde scenario's met laag risico (PagerDuty [14]). Vooraf gedefinieerde automatiseringsniveaus (Komodor [23]).
5. **Een voorstel als artefact.** Operatie, doel en rollback-stappen; uitvoeren pas na approval; veiligheidscheck vooraf en verificatie achteraf (AWS [9]). Wijzigingen alleen via een PR (incident.io [18]). Elke wijziging vraagt een expliciete sign-off (Rootly [20]).
6. **Uitvoering via een deterministische laag.** De LLM kiest uit goedgekeurde Job Templates; Ansible voert uit en verifieert (AAP [36]).
7. **Audit en transparantie.** CloudTrail (AWS [9]), een audit-trail van agentacties (Azure [6]), de Agent Trace (Datadog [4]), uitlegbare logs (Komodor [23]), en een markering of een stap door de agent of een operator is gedaan (BigPanda [17]).
8. **Kostenplafond.** Een maandelijkse AAU-limiet; daarna is de agent "unavailable for chat and actions" (Azure [7]).
9. **Beveiliging tegen injectie.** Telemetrie saniteren (AIOpsShield [46]). Classifiers in de cloud werken nauwelijks bij injectie via logs (1/32 en 0/32) [47]. Een instructie als "do not execute" helpt bij de meeste modellen, maar niet bij alle [47].
10. **Bewijs vóór autoriteit.** Breid autoriteit pas uit als er evaluatiebewijs is [48]. Gebruik backtests [18][19] en vergelijk met bekende oorzaken [3].

### 4.4 Dataverwerking (relevant voor EU en NL)
- **Azure:** in de EU, EFTA en UK is Azure OpenAI de standaard binnen de EU Data Boundary. Anthropic is opt-in, met de waarschuwing dat de data "can be processed globally". Data wordt niet gebruikt voor training. Gesprekken, geheugen en indexen staan in de gekozen regio [8].
- **Datadog:** "zero data retention" bij third-party AI-providers; HIPAA [2].
- **incident.io:** redactie vóór het model, providers mogen niets opslaan voor logging of training, en een eigen instantie per klant [18].
- **Rootly en Traversal:** geen training op klantdata voor anderen [20][22].
- **ServiceNow:** de klant kiest de provider (Now LLM, Azure OpenAI, Gemini of Claude) [16].
- **Lokaal en self-hosted:** k8sgpt (LocalAI, Ollama, en anonimisering met gaten) [30] en Keep (Ollama, LlamaCPP) [25]. Coroot laat zien dat bij compacte context kleinere modellen deels werken [33]. ITBench-AA: Gemma 4 31B haalt 37% tegenover 47% voor het beste frontiermodel [40].
- **Conclusie** [Hypothese]: NEXORA's minimalisatie (geen IP's, hostnames of vrije tekst) is strenger dan bij de meeste leveranciers. De markt verschuift naar *keuze van provider en regio per tenant* plus *redactie*, niet naar het verwijderen van context. Met omkeerbare pseudonimisering (zoals k8sgpt) kan NEXORA rijkere context geven zonder identificerende data te sturen.

### 4.5 Niet-LLM-technieken met de meeste waarde per engineeringuur (mid-market)
1. **Correlatie op topologie en tijd** (upstream-alert onderdrukt downstream-symptomen). Dit is de kern van BigPanda, Dynatrace en LogicMonitor [13][17][24]. Op realistische RCA-benchmarks evenaren simpele regels SOTA-modellen [39]. NEXORA heeft de graph al, dus de inspanning is laag tot middel [Hypothese].
2. **Lineaire extrapolatie voor capaciteit** (schijf vol). Prometheus `predict_linear` is gewone lineaire regressie, alleen voor gauges [51]. Dat is goedkoop en goed uitlegbaar. Holt/double exponential smoothing is in Prometheus nog experimenteel [51].
3. **Seizoensgebonden baselines.** Datadog onderscheidt drie varianten [5]:
   - **basic**: een rollende quantile zonder seizoen;
   - **agile**: robuuste SARIMA;
   - **robust**: seizoens-trend-decompositie.
   Seizoensvarianten hebben minstens 3 keer de seizoensperiode aan historie nodig (3 dagen voor dagelijks, 3 weken voor wekelijks) en gebruiken tot 6 weken [5]. Met NEXORA's retentie van 30 dagen is wekelijkse seizoensgebondenheid krap [Hypothese: bewaar uurrollups 90 dagen].
4. **Statistiek over ruis.** Transient of flapping alerts automatisch pauzeren (PagerDuty "Auto-Paused", ML-gebaseerd [15]). In de eenvoudige vorm is dit pure statistiek over alertduur en frequentie [Hypothese].
5. **Correlatie getraind per tenant** op de eigen alerthistorie (Keep [27]). Dit vraagt meer inspanning; zie het als vervolgstap.

### 4.6 Combinatiekansen voor NEXORA
- **Deterministische findings → één LLM-call → uitleg gebonden aan bewijs.** Dit combineert de graph-traversal van Dynatrace [13], het harnas van Coroot [33], de pseudonimisering van k8sgpt [30] en de rubric met backtests van incident.io [19].
- **Voorstel-artefact plus uitvoering via een deterministische laag.** Het mitigatieformat van AWS [9], allow/ask/deny van Azure [6] en het principe van Ansible dat de AI kiest en Ansible uitvoert [36], gekoppeld aan NEXORA's bestaande automation-voorstellen en audit log.
- **Tijdlijn van changes plus graph.** "Wat veranderde er in de upstream-keten in de laatste N uur?" Dat is goedkoper en beter uitlegbaar dan een agentische zoektocht [6][20][21].

---

## 5. Feature-kandidaten voor NEXORA

> Uitgangspunten: alles is read-only of loopt via een voorstel met approval door een admin. Isolatie met `org_id` en RLS blijft staan. Het LLM ontvangt nooit IP's, hostnames of vrije tekst zonder redactie. Er is geen remote actie zonder apart, beveiligd ontwerp (projectregel).

### F1. Correlatie van alerts op topologie en tijd ("alertgroepen" met kandidaat-oorzaak). Prioriteit P0
- **Wat:** bundelt alerts die binnen een tijdvenster vallen en via de dependency graph verbonden zijn tot één groep. Het meest upstream component met een actieve alert wordt de kandidaat-oorzaak; downstream-alerts krijgen het label "symptoom".
- **Probleem:** alertstormen bij uitval van een switch, hypervisor of server. Zonder groepering ziet een engineer twintig losse alerts.
- **Hoe:**
  - Een pg_cron-job draait elke minuut, net als de bestaande evaluatie.
  - Voor open alerts: zoek verbonden componenten binnen het venster (bijvoorbeeld 5–10 minuten) via de bestaande impactanalyse.
  - Bepaal de bronnen (een node zonder alerterende upstream).
  - Schrijf de groep weg met een uitleg ("gegroepeerd omdat B afhangt van A; A alerte 2 minuten eerder").
  - Het resultaat is volledig deterministisch.
- **Platforms:** BigPanda (topologie, CMDB, change) [17], Dynatrace (Smartscape-causaliteit) [13], LogicMonitor ("topology-aware probable cause") [24], Traversal (wegstrepen op topologie en timing) [22], PagerDuty (time- en content-based grouping) [15].
- **Wat dit interessant maakt:** benchmarks tonen dat simpele regels het vaak even goed doen als zware modellen [39]. Topologie is de grounding die de markt als onderscheidend presenteert [13].
- **Binnen NEXORA:** een groepsweergave in Alerts. Acknowledge, snooze en resolve werken op groepsniveau. Notificaties gaan alleen voor de bron; onderhoudsvensters onderdrukken de hele groep.
- **Modules die profiteren:** monitoring, alerts, topologie en impact, notificaties en outbox, live updates, audit.
- **Afhankelijkheden:** kwaliteit van de graph (LLDP/CDP- en handmatige dependencies), en tijdstempels van state changes. Nieuwe tabellen met `org_id` en RLS.
- **Complexiteit:** M.
- **Risico's:** een onvolledige of foute topologie leidt tot verkeerde groepen. Vang dat op met uitleg, een knop om een alert uit de groep te halen, en een feedbackmetric. Geen LLM, dus geen hallucinatie- of privacyrisico.
- **Onderbouwing P0:** de hoogste waarde per uur, zonder LLM, en het benut een bestaand onderscheidend asset.

### F2. Voorspelling van schijf-vol en capaciteit. Prioriteit P0
- **Wat:** voorspelt per volume (en eventueel geheugen of licenties) "vol over N dagen" en maakt daar een risico of voorstel van.
- **Probleem:** een volle schijf is een klassieke, voorspelbare oorzaak van storingen bij SMB's.
- **Hoe:**
  - Een dagelijkse job doet lineaire regressie over de rollups van de laatste 7–14 dagen.
  - Bereken de tijd tot de drempel (bijvoorbeeld 95%) met een betrouwbaarheidsfilter (R², minimum aantal punten).
  - Is de voorspelde tijd korter dan X dagen, maak dan een finding in het risicoregister.
  - Toon de verwachte datum en de trend bij het component.
- **Platforms:** Prometheus `predict_linear` (lineaire regressie, alleen gauges) [51]. Datadog-forecasts [Niet zelf geverifieerd]. De Zabbix-documentatie gaf een 404 (sectie 7).
- **Wat dit interessant maakt:** het is goedkoop, volledig uitlegbaar ("trend −1,2 GB per dag") en geeft een directe, voorkomen storing als ROI.
- **Binnen NEXORA:** een automation-regel maakt een risico of voorstel aan; een admin bevestigt. Er wordt nooit automatisch opgeruimd.
- **Modules die profiteren:** monitoring (rollups), risico's en findings, automation-voorstellen, inventaris, notificaties.
- **Afhankelijkheden:** de Windows-agent moet schijfvrije-ruimte als metric-samples leveren [Hypothese: controleren]. De rollups moeten lang genoeg bewaard worden.
- **Complexiteit:** S.
- **Risico's:** valse alarmen bij een sprong (bijvoorbeeld na een grote kopieeractie). Mitigeer met robuuste regressie of mediaan-hellingen [Hypothese]. Geen LLM.
- **Onderbouwing P0:** kleine inspanning, hoge en direct zichtbare waarde.

### F3. Correlatie met wijzigingen: "Wat is er veranderd?". Prioriteit P0
- **Wat:** toont bij elke alert of alertgroep de recente wijzigingen op het component en zijn upstream-keten, gerangschikt op tijd en afstand in de graph. Denk aan software geïnstalleerd of verwijderd, nieuw of verdwenen apparaat, gewijzigde SNMP-buren, gewijzigde config en onderhoud.
- **Probleem:** een groot deel van de storingen volgt op een wijziging. Engineers zoeken dat nu handmatig in de tijdlijn.
- **Hoe:** query de history timeline en het audit log over een venster van N uur voor de component en zijn upstream-nodes (F1). Score op tijdsnabijheid en aantal hops. Toon de bewijsregels met links.
- **Platforms:** Azure ("what changed in the last hour?", deploy-correlatie) [6], Rootly (deploys, commits en config) [20], Resolve (config-wijzigingen vlak voor een incident) [21], AWS (code, deploys en topologie) [9], BigPanda (change-integraties) [17].
- **Wat dit interessant maakt:** bijna alle AI SRE's doen dit, maar het kernwerk is een deterministische join, geen LLM.
- **Binnen NEXORA:** een paneel "Recente wijzigingen" bij alert en component. Later wordt dit input voor F7.
- **Modules die profiteren:** history timeline, audit, inventaris, topologie, alerts, globale zoekfunctie.
- **Afhankelijkheden:** consistente typering van gebeurtenissen in de timeline.
- **Complexiteit:** S–M.
- **Risico's:** correlatie is geen causaliteit. Label het daarom als "kandidaat", niet als "oorzaak". Geen LLM nodig.
- **Onderbouwing P0:** de data bestaat al en het effect op de oplostijd is groot [Hypothese].

### F4. Fundament voor AI-evaluatie en -governance. Prioriteit P0
- **Wat:**
  - Elke AI-output wordt opgeslagen en reproduceerbaar gemaakt: input-snapshot of hash, model, promptversie, kosten en latency.
  - Na een resolve beoordeelt een engineer de output met een rubric (100/65/35/0) plus "onbeslist".
  - Een offline replay-set uit de demo-sandbox en geanonimiseerde casussen.
  - Een regressietest bij elke wijziging van model of prompt.
- **Probleem:** zonder meting is elke volgende AI-feature (F7, F8, F10) niet te verantwoorden. Benchmarks tonen grote variatie per model en per run [40][43].
- **Hoe:** neem de rubric van incident.io over: alleen scoren als de hypothese vóór de bekende oorzaak kwam, plus "reach" en precision/recall van findings [19]. Doe periodieke backtests [18] en vergelijk met bekende oorzaken [3]. Meet tokens en kosten met OpenTelemetry-conventies (OpenLLMetry) [37].
- **Platforms:** incident.io [18][19], Datadog [3], Thoughtworks (evals eerst) [45].
- **Wat dit interessant maakt:** de rubric is publiek, eenvoudig en gericht op gebruikersvertrouwen (65% als drempel) [19].
- **Binnen NEXORA:**
  - Een beoordelingsknop voor de rol engineer of admin.
  - Een admin-overzicht per org en voor het platform.
  - Elke AI-call komt in het audit log.
  - Het bestaande quotum blijft, aangevuld met een kostenplafond per org (zoals Azure [7]).
- **Modules die profiteren:** AI-assistent, audit, alerts, demo-sandbox.
- **Afhankelijkheden:** stabiele resolve-flow met een "oorzaak"-veld. Dat is vrije tekst en dus niet voor het LLM bestemd: alleen voor beoordeling.
- **Complexiteit:** M.
- **Risico's:** beoordelingslast voor gebruikers; maak het optioneel en lichtgewicht. Opgeslagen snapshots vallen onder AVG-retentie.
- **Onderbouwing P0:** dit is de voorwaarde voor elke verdere AI-uitbreiding (bewijs vóór autoriteit [48]).

### F5. Seizoensgebonden baselines en anomaliedetectie. Prioriteit P1
- **Wat:** een "afwijkend"-status per metric met een verwachtingsband (dag- en weekpatroon). Optioneel een alertregeltype "anomalie".
- **Probleem:** statische drempels geven ruis (piek bij de nachtelijke back-up) of missen echte afwijkingen.
- **Hoe:** begin met **basic** (rollende quantile) voor metrics zonder seizoen, en voeg **robust** (seizoens-trend-decompositie) toe zodra er minstens 3 dagen historie is (dagelijks) of 3 weken (wekelijks) [5]. Bereken dit in een worker, niet in SQL [Hypothese].
- **Platforms:** Datadog (basic, agile, robust) [5]. Prometheus-smoothing [51].
- **Wat dit interessant maakt:** Datadog documenteert precies wanneer welk algoritme past, inclusief de minimale historie [5].
- **Binnen NEXORA:** standaard alleen visualisatie en status. Een alert alleen na expliciete opt-in per regel. Onderhoudsvensters uitsluiten van het trainen.
- **Modules die profiteren:** monitoring, alerts, beschikbaarheid, F1 en F7 (als input).
- **Afhankelijkheden:** langere retentie van rollups (de huidige 30 dagen is krap voor weekseizoen [5]). Er komt een rekenworker bij naast pg_cron.
- **Complexiteit:** M.
- **Risico's:** valse positieven geven alert-moeheid. Daarom standaard geen notificaties, en meting via F4 en F9.
- **Onderbouwing P1:** grote waarde, maar het vraagt afstemming en retentiekeuzes. Daarom na P0.

### F6. Alertprioriteit gewogen naar impact ("blast radius"). Prioriteit P1
- **Wat:** toont bij elke alert hoeveel en welke afhankelijke componenten of diensten worden geraakt, en berekent een prioriteitsscore (ernst × impact × kritikaliteit).
- **Probleem:** alle alerts lijken even belangrijk.
- **Hoe:** gebruik de bestaande impactanalyse bij het ontstaan van een alert en sla het aantal afhankelijken plus de kritikaliteitstags op. Notificatiebeleid kan op de score filteren.
- **Platforms:** incident.io ("mapped blast radius") [18], ServiceNow ("Analyze alert impact") [16], PagerDuty Labs (blast radius zonder CMDB) [14].
- **Wat dit interessant maakt:** NEXORA heeft de impactanalyse al. Dit is een kleine stap met een duidelijk zichtbaar resultaat.
- **Binnen NEXORA:** een badge "raakt 12 afhankelijke componenten", sortering, en een conditie in het notificatiebeleid.
- **Modules die profiteren:** alerts, topologie en impact, notificaties.
- **Afhankelijkheden:** kritikaliteitsvelden op componenten.
- **Complexiteit:** S.
- **Risico's:** een verouderde graph geeft een foute prioriteit. Geen LLM.
- **Onderbouwing P1:** goedkoop. Het kan ook P0 zijn als het samen met F1 wordt gebouwd.

### F7. AI-onderzoek gebonden aan bewijs ("waarschijnlijke oorzaak", read-only). Prioriteit P1
- **Wat:** bij een alertgroep, op aanvraag of automatisch voor hoge ernst:
  1. Een deterministisch "findings pack" (F1 groep en bron, F3 wijzigingen, F5 anomalieën, F6 impact, beschikbaarheid, onderhoudsvensters).
  2. Eén LLM-call legt uit wat waarschijnlijk de oorzaak is, met verwijzingen naar finding-ID's, scheiding van feiten, risico's en aanbevelingen, en de expliciete optie "onbeslist".
- **Probleem:** engineers moeten signalen nu zelf combineren. De bestaande assistent is generiek.
- **Hoe:**
  - Het Coroot-patroon: geen agent-loop, compacte context van ongeveer 10k tokens [33].
  - Pseudonimiseer component-ID's met aliassen en zet die server-side terug (k8sgpt-patroon) [30].
  - Een validator verwerpt output die niet-bestaande finding-ID's citeert.
  - Optioneel een tweede "adversarial" pass die de hypothese aanvalt (incident.io) [18].
- **Platforms:** Coroot [33], Dynatrace (deterministisch plus agentic) [13], incident.io [18], Datadog (hypotheses plus trace) [4], Rootly ("inconclusive" en evidence-ranking) [20].
- **Wat dit interessant maakt:**
  - Het onderzoek wijst op het harnas en de context als knelpunt, niet op het model [33][44].
  - Meer turns gaven geen betere scores [40].
  - Goedkoop: centen per onderzoek [33] tegenover $2,50–5 bij agent-SaaS [3][10].
- **Binnen NEXORA:** een uitbreiding van de bestaande server-side, read-only assistent. Een paneel "Waarom zie ik dit?" toont de gebruikte findings (agent-trace-concept [4]). Het bestaande quotum blijft en geen mutaties.
- **Modules die profiteren:** AI-assistent, alerts, topologie, history, monitoring, risico's.
- **Afhankelijkheden:** F1, F3 en F4 (meting). F5 en F6 zijn optioneel.
- **Complexiteit:** M.
- **Risico's:**
  - **Hallucinatie:** citatievalidatie plus "onbeslist", en meting via F4.
  - **Privacy:** alleen gestructureerde, gepseudonimiseerde data.
  - **Kosten:** laag.
  - **Aansprakelijkheid:** label alles als "advies".
- **Onderbouwing P1:** grote waarde, maar pas betrouwbaar na F1, F3 en F4.

### F8. Concept post-incident review (PIR) door AI. Prioriteit P1
- **Wat:** maakt na het resolven van een alertgroep een concept-rapport met tijdlijn, impact, kandidaat-oorzaak, wat werkte en vervolgacties. De engineer redigeert en publiceert het.
- **Probleem:** reviews worden in de SMB-praktijk zelden geschreven, en kennis gaat verloren.
- **Hoe:** deterministische tijdlijn uit alert-states, ack, snooze en resolve, het audit log en wijzigingen (F3). Het LLM schrijft het verhaal met de opgegeven feiten. Vervolgacties worden concept-risico's of -findings.
- **Platforms:** PagerDuty (PIR bij resolve, met eigenaren en deadlines) [14], Rootly (concept-retrospectives) [20]. ClickHouse: LLM's schrijven sterke concept-RCA-rapporten, ook als de diagnose zwak is [43].
- **Wat dit interessant maakt:** dit is de taak waarin LLM's aantoonbaar sterk zijn [43].
- **Binnen NEXORA:** een documentweergave, een exportknop en een koppeling naar het risicoregister.
- **Modules die profiteren:** alerts, audit, history, risico's, AI-assistent.
- **Afhankelijkheden:** F1 (groepen) en F4 (beoordeling). Vrije-tekstnotities van engineers worden niet naar het LLM gestuurd, of alleen na redactie en opt-in.
- **Complexiteit:** M.
- **Risico's:** feiten verkeerd samengevat. Toon daarom altijd de brontijdlijn ernaast. Laag aansprakelijkheidsrisico, want het blijft een concept.
- **Onderbouwing P1:** bewezen LLM-sterkte, laag risico en zichtbaar voor management.

### F9. Ruisadviseur voor alertregels. Prioriteit P1
- **Wat:** wekelijkse statistiek per regel: aantal keer afgegaan, mediane duur, aandeel automatisch hersteld binnen N minuten (transient), flapping en ack-ratio. Daaruit volgen voorstellen ("vertraging 5 minuten", "drempel naar 92%", "snooze tijdens back-upvenster").
- **Probleem:** alert-moeheid en gemiste echte alerts.
- **Hoe:** pure SQL-aggregatie. De voorstellen gaan via de bestaande automation-module, met approval door een admin.
- **Platforms:** PagerDuty (Auto-Paused Incident Notifications, ML-silencing van zelfherstellende alerts) [15], ServiceNow ("detecting recurring patterns", ruis tegenover echt) [16], BigPanda (onderdrukking van false positives) [17].
- **Wat dit interessant maakt:** het levert de waarde van "AIOps-ruisreductie" zonder ML of LLM.
- **Binnen NEXORA:** een rapport in Alerts, met voorstellen als goed te keuren items en een audit-trail.
- **Modules die profiteren:** alerts, automation-voorstellen, notificaties, audit.
- **Afhankelijkheden:** voldoende alerthistorie.
- **Complexiteit:** S.
- **Risico's:** echte problemen wegtunen. Daarom altijd een voorstel, nooit automatisch.
- **Onderbouwing P1:** goedkoop en meetbaar, met hoge gebruikerswaarde.

### F10. Natuurlijke taal naar een gestructureerde query (NL → filter). Prioriteit P1
- **Wat:** een vraag als "Welke Windows Server 2012-machines hebben open kritieke risico's en een afhankelijke productiedienst?" wordt omgezet naar een gevalideerd JSON-filter op het NEXORA-schema. Dat filter draait onder de sessie van de gebruiker, dus binnen RLS.
- **Probleem:** krachtige zoekacties vragen nu kennis van filters.
- **Hoe:**
  - Het LLM krijgt alleen het schema en de vraag, en geeft een filter-DSL terug.
  - Een Zod-validatie plus een allow-list van velden en operatoren.
  - Uitvoering server-side. **De resultaten gaan niet terug naar het LLM.**
  - Toon het gegenereerde filter, zodat de gebruiker het kan aanpassen.
- **Platforms:** incident.io (NL-telemetriequeries) [18], Azure (NL-vragen over de omgeving) [6], Dynatrace (NL via Davis CoPilot en MCP) [13], Grafana MCP (PromQL en LogQL) [34], HolmesGPT (PromQL-generatie) [29].
- **Wat dit interessant maakt:** omdat er geen resultaten naar het LLM gaan, is het privacyrisico minimaal, en de fouten zijn zichtbaar en controleerbaar.
- **Binnen NEXORA:** een uitbreiding van de globale zoekfunctie. Nederlands en Engels.
- **Modules die profiteren:** globale zoekfunctie, inventaris, risico's, alerts, topologie.
- **Afhankelijkheden:** een formele filter-DSL, en de i18n-sleutels voor de uitleg.
- **Complexiteit:** M.
- **Risico's:** de vraag zelf kan hostnames of namen bevatten. Waarschuw de gebruiker of redigeer met regex-detectie. Geen mutaties mogelijk.
- **Onderbouwing P1:** grote UX-waarde met beperkt risico. Kan ook P2 worden als zoeken weinig wordt gebruikt.

### F11. Read-only NEXORA-MCP-server. Prioriteit P2
- **Wat:** stelt inventaris, topologie, impact, open alerts, risico's en de history timeline beschikbaar aan de eigen AI-clients van klanten (Claude, Copilot, Cursor), via MCP.
- **Probleem:** klanten willen NEXORA-context in hun eigen AI-workflows en die van hun MSP.
- **Hoe:**
  - Streamable-HTTP.
  - Aparte tokens met scopes per org (los van de ingest-tokens).
  - Alleen leestools, met vaste toolbeschrijvingen.
  - Tools filteren op de rechten van de aanroeper (zoals Grafana [34]), rate limits, en elke call in het audit log.
- **Platforms:** Grafana MCP [34], Kubernetes MCP [35], AAP MCP [36], Datadog [1], Rootly [20], k8sgpt [30], Dynatrace [13].
- **Wat dit interessant maakt:** het is de standaard-integratieroute geworden. NEXORA hoeft dan zelf geen agent te bouwen.
- **Binnen NEXORA:** een admin-pagina "AI-integraties" met token, scopes en intrekking. Standaard staat het uit.
- **Modules die profiteren:** ingest- en token-API, audit, rollen.
- **Afhankelijkheden:** een volwassen API-laag, documentatie, en een beleid voor vrije-tekstvelden.
- **Complexiteit:** M.
- **Risico's:**
  - **Privacy:** de data gaat naar het LLM dat de klant kiest. Dat is de verantwoordelijkheid van de klant, maar moet duidelijk worden gecommuniceerd.
  - **Prompt injection:** via vrije-tekstvelden in NEXORA-data (beschrijvingen, notities) [46][47]. Mitigeer door die velden te markeren of uit te sluiten.
  - Geen schrijftools.
- **Onderbouwing P2:** strategisch, maar met weinig directe waarde voor kleinere klanten. Wacht tot er vraag is.

### F12. Keuze van LLM-provider en regio per org (EU of self-hosted). Prioriteit P1
- **Wat:** een abstractie boven de huidige OpenAI Chat Completions-integratie. Per org (of platformbreed) een keuze tussen een EU-gehoste provider, een self-hosted OpenAI-compatibel endpoint, of de huidige provider. De UI toont waar data wordt verwerkt.
- **Probleem:** Nederlandse en EU-organisaties vragen om residentie en DPA-zekerheid. Gegevensminimalisatie alleen beperkt de AI-waarde.
- **Hoe:** een OpenAI-compatibele interface (base URL plus model) per org. Een evaluatie per provider via F4. Standaard een EU-verwerkingsoptie.
- **Platforms:** Azure SRE Agent (in de EU standaard Azure OpenAI binnen de EU Data Boundary; Anthropic opt-in met waarschuwing over globale verwerking) [8]. ServiceNow (keuze van provider) [16]. Keep en k8sgpt (Ollama, LlamaCPP, LocalAI) [25][30].
- **Wat dit interessant maakt:**
  - Met de compacte context van F7 halen ook kleinere en open-weight-modellen redelijke resultaten. Coroot: grote open-weight-modellen grotendeels correct [33]. ITBench-AA: Gemma 4 31B haalt 37% voor $0,14 tegenover 47% voor $5,38 [40].
  - Azure maakt de residentie-afweging expliciet zichtbaar in de UI [8]. Dat is een goed UX-voorbeeld.
- **Binnen NEXORA:** een instelling op org-niveau, alleen voor admins, met een audit-log-regel bij elke wijziging.
- **Modules die profiteren:** AI-assistent, F7, F8, F10, audit, instellingen.
- **Afhankelijkheden:** F4 voor vergelijking. Contract- en DPA-werk.
- **Complexiteit:** M.
- **Risico's:** wisselende kwaliteit per model [33][40], en operationele last bij self-hosting. Geheimen alleen in env- of vault-opslag, niet in code.
- **Onderbouwing P1:** commercieel onderscheidend in de NL/EU-markt [Hypothese], en het maakt rijkere AI-features mogelijk.

### F13. Retrieval over runbooks en incidentgeheugen ("vergelijkbare eerdere storingen"). Prioriteit P2
- **Wat:**
  - Runbooks per org, gekoppeld aan componenttypes of alertregels.
  - Bij een nieuwe alertgroep: toon matchende runbooks en eerder opgeloste vergelijkbare groepen met hun oplossing.
- **Probleem:** kennis zit in hoofden. Nieuwe engineers beginnen telkens opnieuw.
- **Hoe:** eerst gestructureerd matchen (regel-ID, componenttype, topologiepatroon), daarna eventueel embeddings. De samenvatting door het LLM is optioneel.
- **Platforms:** PagerDuty (gedeeld geheugen van opgeloste incidenten) [14], Azure (retained context, root causes en resolutiestappen) [6], Rootly (similar-incident matching) [20], BigPanda (aanbevelingen op basis van eerder opgeloste incidenten) [17], AWS ("skills and memory") [9].
- **Wat dit interessant maakt:** dit staat overal op de roadmap, en het effect op de oplostijd is aannemelijk [Hypothese]. Het resultaat is goed te evalueren via F4.
- **Binnen NEXORA:** een nieuwe module "Runbooks" in Nederlands en Engels, gekoppeld aan alerts en componenten.
- **Modules die profiteren:** alerts, inventaris, AI-assistent, globale zoekfunctie.
- **Afhankelijkheden:** runbook-opslag, en mogelijk pgvector. Runbooks en notities zijn **vrije tekst**: ze mogen alleen naar een LLM met redactie en opt-in per org, of met een self-hosted model (F12).
- **Complexiteit:** L.
- **Risico's:**
  - **Privacy:** vrije tekst kan hostnames, IP's en wachtwoorden bevatten. Scan op secrets.
  - Verouderde runbooks.
  - Prompt injection via runbooktekst [47].
- **Onderbouwing P2:** waardevol, maar zwaarder en met meer privacyrisico. Bouw het na F7 en F12.

### F14. Remediatie via de Windows-agent, met allow-list en approval. Prioriteit P3 (eerst alleen ontwerpen)
- **Wat:** een catalogus van ondertekende acties met parameters, bijvoorbeeld een Windows-service herstarten, de temp-map opschonen of een goedgekeurd PowerShell-script uitvoeren op basis van hash. Regels of AI kunnen alleen *actie-ID's uit de catalogus* voorstellen. Een admin keurt goed, de agent voert uit, en de agent verifieert achteraf.
- **Probleem:** routinematige herstelacties kosten tijd. Concurrenten verkopen "self-healing" [23][9].
- **Hoe:**
  - Het voorstel bevat de operatie, het doel, de verwachte impact (via de graph), een precheck en dry-run waar mogelijk, rollback-stappen, en een verificatiecriterium (heartbeat of metric) (AWS-format [9]).
  - Beleid per actie: allow/ask/deny (Azure [6], BigPanda [17]).
  - Vier-ogenprincipe bij kritieke componenten, een kill switch, en volledige audit.
  - Het LLM genereert nooit commando's (LogJack en AIOpsDoom [46][47]).
- **Platforms:** AWS [9], Azure [6], BigPanda [17], Ansible AAP ("AI recommends, Ansible executes") [36], Komodor [23].
- **Wat dit interessant maakt:** de markt laat zien dat de waarde zit in een *strak afgebakende uitvoeringslaag*, niet in vrije LLM-autonomie. Ook bij het onderzoek bleek autonomie met schrijfrechten nauwelijks onderbouwd (2 van 22 systemen, zonder productiebewijs) [48].
- **Binnen NEXORA:** vereist volgens de projectregel eerst een apart, beveiligd en geautoriseerd ontwerp. Daarna: het voorstel komt via de automation-module, de admin keurt goed, de agent voert uit en het resultaat verschijnt in het audit log en de history.
- **Modules die profiteren:** Windows-agent, automation, audit, alerts, monitoring.
- **Afhankelijkheden:**
  - Een veilig commandokanaal naar de agent met ondertekende acties en mTLS of tokens [Hypothese].
  - Een rechtenmodel en een juridische afbakening (aansprakelijkheid).
  - F4 en F1.
- **Complexiteit:** XL.
- **Risico's:** hoge aansprakelijkheid, een aanvalsvector (overgenomen agent of console), en kettingeffecten. Prompt injection mag geen route naar uitvoering krijgen.
- **Onderbouwing P3:** experimenteel. Begin met een ontwerpdocument en threat model, en bouw pas na bewezen F1, F4 en F7.

**Prioriteitsoverzicht:**

| Prioriteit | Features |
|---|---|
| P0 | F1, F2, F3, F4 |
| P1 | F5, F6, F7, F8, F9, F10, F12 |
| P2 | F11, F13 |
| P3 | F14 |

---

## 6. Bronnen (allemaal zelf geopend, 2026-12)

1. https://docs.datadoghq.com/bits_ai/bits_ai_sre/ (2026-12)
2. https://www.datadoghq.com/product/bits-ai-sre/ (2026-12)
3. https://www.datadoghq.com/blog/bits-investigations-cost-speed-accuracy/ (2026-12)
4. https://www.datadoghq.com/blog/bits-ai-sre-deeper-reasoning/ (2026-12)
5. https://docs.datadoghq.com/monitors/types/anomaly/ (2026-12)
6. https://learn.microsoft.com/azure/sre-agent/overview (2026-12)
7. https://learn.microsoft.com/azure/sre-agent/pricing-billing (2026-12)
8. https://learn.microsoft.com/azure/sre-agent/data-privacy (2026-12)
9. https://aws.amazon.com/devops-agent/features/ (2026-12)
10. https://aws.amazon.com/ops-agent/pricing/ (2026-12)
11. https://aws.amazon.com/about-aws/whats-new/2026/03/aws-devops-agent-generally-available (2026-12)
12. https://www.dynatrace.com/news/press-release/autonomous-operations-enterprise-ai/ (2026-12)
13. https://www.techtarget.com/it-infrastructure/tip/Dynatrace-bets-on-causal-intelligence-for-AI-observability (2026-12)
14. https://siliconangle.com/2026/11/03/pagerduty-debuts-paige-ai-agent-with-renamed-pd-reliability-platform-and-pd-labs/ (2026-12)
15. https://www.pagerduty.com/pricing/aiops/ (2026-12)
16. https://www.servicenow.com/docs/r/guxhDnVk8OUAJKLm7WZsYA/snH3fuEsppsfwkl19qC1XQ (2026-12)
17. https://www.bigpanda.io/our-product/ai-detection-and-response/ (2026-12)
18. https://incident.io/ai (2026-12)
19. https://docs.incident.io/investigations/measuring-accuracy (2026-12)
20. https://rootly.com/ai-sre.md (2026-12)
21. https://siliconangle.com/2026/04/16/resolve-ai-raises-40m-1-5b-valuation-optimize-production-environments/ (2026-12)
22. https://traversal.com/blog/introducing-causal-search-engine-from-correlated-alerts-to-causally-consistent-diagnoses (2026-12)
23. https://www.helpnetsecurity.com/2025/11/05/komodor-platform-self-healing-and-cost-optimization-capabilities/ (2026-12)
24. https://logicmonitor.com/edwin-ai/event-intelligence (2026-12; alleen de eerste 100k tekens van de pagina gelezen)
25. https://github.com/keephq/keep (2026-12)
26. https://raw.githubusercontent.com/keephq/keep/main/LICENSE (2026-12)
27. https://docs.keephq.dev/overview/ai-correlation (2026-12)
28. https://www.elastic.co/blog/elastic-and-keep-join-forces (2026-12; bron gedateerd 7-5-2025)
29. https://raw.githubusercontent.com/HolmesGPT/holmesgpt/master/README.md (2026-12)
30. https://github.com/k8sgpt-ai/k8sgpt (2026-12)
31. https://github.com/coroot/coroot (2026-12)
32. https://docs.coroot.com/ai/ (2026-12)
33. https://coroot.com/blog/hard-part-of-ai-root-cause-analysis-is-no-longer-the-model/ (2026-12)
34. https://github.com/grafana/mcp-grafana (2026-12)
35. https://github.com/containers/kubernetes-mcp-server (2026-12)
36. https://developers.redhat.com/articles/2026/09/05/building-an-ai-driven-aiops-workflow-with-red-hat-ansible-automation-platform (2026-12)
37. https://github.com/traceloop/openllmetry (2026-12)
38. https://arxiv.org/abs/2607.13548 (2026-12)
39. https://arxiv.org/abs/2510.04711 (2026-12)
40. https://artificialanalysis.ai/articles/itbench-aa-launch (2026-12)
41. https://www.research.ibm.com/blog/it-agent-benchmark (2026-12; bron gedateerd 7-2-2025)
42. https://arxiv.org/abs/2502.05352 (2026-12; bron gedateerd 7-2-2025)
43. https://infoq.com/news/2025/09/clickhouse-llm-sre-report (2026-12)
44. https://infoq.com/news/2026/07/ai-rca-context-engineering (2026-12)
45. https://www.thoughtworks.com/insights/blog/generative-ai/infusing-trusted-ai-coding-assistants-into-sre-investigation (2026-12)
46. https://arxiv.org/abs/2508.06394 (2026-12)
47. https://arxiv.org/abs/2604.15368 (2026-12)
48. https://arxiv.org/abs/2611.21620 (2026-12)
49. https://arxiv.org/abs/2403.04123 (2026-12; bron gedateerd 7-3-2024)
50. https://github.com/microsoft/AIOpsLab (2026-12)
51. https://prometheus.io/docs/prometheus/latest/querying/functions/ (2026-12)

---

## 7. Open vragen en gaten in dit onderzoek

- **Geblokkeerde of niet-leesbare bronnen.** Deze pagina's gaven 403 of 404, of waren onleesbaar; claims eruit zijn [Niet zelf geverifieerd]:
  - Atera (Robin-, Autopilot- en supportpagina's). Dit is de meest relevante SMB/RMM-concurrent met een "Autonomy Guarantee" (50% van de Tier-1/2-tickets binnen 90 dagen, of geen kosten, volgens zoekresultaten).
  - Komodor-blogs (de "95% RCA accuracy"-claim).
  - Het Dynatrace-persbericht op BusinessWire en het TNS-artikel (de claim "12× vaker opgelost" met deterministische agents).
  - De Zabbix-documentatie over predictive functions (404).
  - De SREcon26 EMEA-slides "The Hard Part of AISRE Isn't the AI" (alleen beelden in de pdf).
  - The Register over Claude in SRE (redirect naar een betaalgateway, niet gevolgd).
- **Producten die niet diepgaand zijn geanalyseerd.** Microsoft Copilot for Security (vervangen door de Azure SRE Agent, die relevanter is), Cleric (alleen tegenstrijdige snippets), kagent, NeuBird, NinjaOne en Auvik. Voor de SMB-positionering van NEXORA verdienen Atera, NinjaOne en Auvik een vervolgonderzoek.
- **GA-status niet eenduidig:**
  - Datadog: GA in december 2025 volgens het persbericht, dat niet is geopend.
  - Azure SRE Agent: geen expliciet GA-label in de geopende docs.
  - AWS: GA in maart 2026, maar de prijspagina na de naamswijziging spreekt van een "after general availability"-trial. De datum van de naamswijziging is niet geverifieerd.
  - Dynatrace: of de agents uit augustus 2026 zijn geleverd, is niet geverifieerd.
- **Prijzen.**
  - Dollarprijs per Azure AAU en per Datadog AI-credit: niet gevonden in de geopende bronnen.
  - Of Datadogs "$2,50 per investigation" de listprijs of de eigen kostprijs is, blijft onduidelijk.
  - ServiceNow, BigPanda, Resolve, Traversal, Komodor, LogicMonitor, incident.io en de AI SRE van Rootly publiceren geen prijs.
- **Onafhankelijke nauwkeurigheid in productie.** Geen enkele leverancier publiceert een absolute RCA-nauwkeurigheid met methode en steekproef. Datadog publiceert alleen relatieve cijfers; incident.io alleen de methode. Onafhankelijke benchmarks (ITBench, ITBench-AA, RCA-benchmarks) zijn Kubernetes- en microservice-gericht en dus niet representatief voor hybride Windows-, netwerk- en SNMP-omgevingen bij het MKB. Er bestaat geen benchmark voor NEXORA's domein. Daarom staat F4 op P0.
- **OpenRCA-cijfers uit het oorspronkelijke paper** (bijvoorbeeld de bekende ~11% met RCA-agent): de pagina microsoft.github.io/OpenRCA toonde geen inhoud. Alleen de afgeleide cijfers uit [38] zijn geverifieerd.
- **Stemmen van practitioners.** Er zijn geen Reddit- of Hacker News-threads direct geopend. De practitioner-signalen komen via InfoQ [44], ClickHouse [43] en Thoughtworks [45]. Een vervolgronde op r/sre, r/sysadmin en r/msp is nuttig, vooral over Atera Robin en NinjaOne AI bij MSP's.
- **EU-residentie** van de AI-verwerking bij Datadog Bits, PagerDuty Paige, BigPanda, Rootly en incident.io: niet in de geopende bronnen. Alleen Azure documenteert dit expliciet [8]. AWS-regio's en -residentie zijn niet geopend.
- **Aannames over NEXORA zelf** (niet geverifieerd, de code is bewust niet geopend):
  - Levert de Windows-agent schijfvrije ruimte en andere gauges als metric-samples (voorwaarde voor F2 en F5)?
  - Zijn de wijzigingen in de history timeline getypeerd genoeg voor F3?
  - Kunnen rollups langer dan 30 dagen bewaard worden (weekseizoen voor F5)?
- **Beveiligingsonderzoek naar prompt injection** (LogJack, AIOpsDoom) bestaat grotendeels uit recente preprints en demo's van leveranciers, zonder onafhankelijke replicatie. De richting (niet vertrouwen op classifiers, uitvoering deterministisch afschermen) is wel consistent over de bronnen.
