# IT-automatisering & workflowplatformen: analyse voor NEXORA (stand december 2026)

Onderzoeksdatum: 2026-12-13. Alle bronnen in §6 zijn in 2026-12 geopend.
Notatie: **[n]** = bron n in §6. **[Hypothese]** = eigen afleiding, niet letterlijk in een bron. **[Niet publiek gedocumenteerd]** = niet gevonden in de geopende publieke bronnen. **[Onbevestigd]** = alleen gezien in een zoekresultaat-snippet; de pagina is niet geladen (zie §7). Prijzen zijn gezien op 2026-12-13, tenzij anders vermeld. Informatie die ouder is dan ~18 maanden staat gemarkeerd met ⚠ en de datum.

---

## 1. Kernsamenvatting

- **Drie families.** (a) iPaaS/low-code: Zapier, Make, Power Automate, n8n en Activepieces. Sterk in integratiebreedte en een visuele builder; prijs per taak, credit of executie. (b) Infra- en runbookautomatisering: Rundeck/PagerDuty Runbook Automation, Ansible AAP + Event-Driven Ansible, StackStorm, Semaphore UI, Tactical RMM. Werken met nodes, jobs, ACL's en remote runners. (c) Code-first orkestratie en durable execution: Temporal, Kestra, Windmill, Trigger.dev en Dagu.
- **Uitvoering naar endpoints convergeert op één patroon.** De runner of agent zet zelf een **uitgaande** verbinding op, via HTTPS-polling of gRPC. Daarbij horen revoceerbare registratietokens, routering op tags/labels en secrets die lokaal blijven. Zie Rundeck Runner [1], Kestra worker groups [26], Dagu-workers [55] en de Tactical RMM-agent [48]. De bestaande NEXORA Go-agent met token-enroll en uitgaande ingest past al bij dit model [Hypothese].
- **Human-in-the-loop is gemeengoed, de volwassenheid verschilt sterk.** De beste referenties:
  - Kestra Approval: approve/deny-takken, timeout→EXPIRED→standaard CANCEL, commentaar verplicht bij afwijzing, reviewer en tijdstip in de outputs [27].
  - Windmill: exact N goedkeuringen, zelfgoedkeuring uitsluiten, goedkeurders beperken tot een groep [43].
  - StackStorm Inquiries: antwoord gevalideerd tegen een JSON-schema, beperkt tot rollen/gebruikers, TTL met een timeout-tak [21].
- **Dry-run en rollback zijn de echte gaten in de markt.** Een ingebouwde dry-run hebben alleen Ansible check/diff mode [14] en, op taalniveau, PowerShell `-WhatIf`/ShouldProcess. Dat laatste heeft een bekende valkuil: script-modules geven `-WhatIf` niet door [57]. Compensatie/rollback is alleen als patroon uitgewerkt, in Temporal's saga [30]. Dit sluit precies aan op NEXORA's positionering: nooit blind uitvoeren.
- **Event→actie** (EDA-rulebooks [8][10], PagerDuty Automation Actions [5], Tactical RMM alert-actions [50]) koppelt monitoring aan scripts. De beste implementatie, PagerDuty, beperkt *wanneer* een actie mag draaien: alleen bij onopgeloste incidenten, alleen handmatig of ook via orkestratie. De output wordt teruggeschreven naar het incident [5].
- **AI en MCP zijn in 2026 standaard.** Het veiligste model combineert opt-in per object met een read-only/read-write-modus en RBAC die van de gebruiker wordt overgeërfd (AAP [12], n8n [18]).
- **Advies voor NEXORA: een "veilige automatiseringsladder".**
  - **P0:** actiecatalogus met risicoklassen, een agent-jobkanaal op pull-basis, 4-ogen-goedkeuring, verplichte dry-run en een onveranderlijke run-audit.
  - **P1:** read-only diagnostics op alerts, event→voorstel-regels met guardrails, change control op automatiseringen, en webhooks (in en uit).
  - **P2/P3:** compensatie, AI-voorstellen uit de catalogus, een read-only MCP-server en het aansturen van externe engines.
  - **Uniek voor NEXORA** [Hypothese]: goedkeuring die rekening houdt met impact uit de topologie/afhankelijkheden. Geen van de onderzochte platforms combineert inventaris, topologie, monitoring en goedgekeurde endpoint-uitvoering in één multi-tenant product.

---

## 2. Platformanalyses

### 2.1 Rundeck / PagerDuty Runbook Automation (diepgaand)

1. **Naam:** Rundeck (Community, open source) en PagerDuty Runbook Automation (commercieel: SaaS en Self-Hosted). PagerDuty Automation Actions is de incidentkoppeling [4][5].
2. **Website:** rundeck.com / docs.rundeck.com; pagerduty.com.
3. **Categorie:** runbookautomatisering, job-orkestratie en -scheduling, incidentgedreven remediatie.
4. **Doelgroep:** Ops/SRE/IT-teams die bestaande scripts en tools gecontroleerd beschikbaar willen maken. GitHub-tagline: geef "specific users access to existing tools, services, and scripts" [4]. Daarnaast responders in PagerDuty [5].
5. **Belangrijkste functionaliteiten:**
   - Jobs met workflows over nodes; webconsole, CLI en Web API [4].
   - Webhooks als trigger [2].
   - ACL-policies op project-, job-, node-, ad-hoc- en key-storage-niveau [3].
   - Runners voor afgeschermde omgevingen [1].
   - Automation Actions die vanuit incidenten jobs of scripts starten [5].
6. **Onderscheidende eigenschappen:**
   - Fijnmazig, YAML-gebaseerd ACL-model. Filteren kan op jobnaam, groep, uuid, tags, nodename, osName en `rundeck_server`. Deny-regels gaan vóór allow, en alles wat niet is toegestaan is verboden [3].
   - Er is een expliciete "Executor"-voorbeeldrol: jobs draaien en stoppen, maar niet wijzigen [3].
   - Geplande jobs draaien met de rollen van de gebruiker die de job het laatst opsloeg. Rundeck markeert jobs waarbij dit de actuele run-rechten van een gebruiker kan omzeilen [3].
7. **Technische architectuur:**
   - Java-server; de build vereist Java 21 en Node.js 24 [4].
   - **Runner** (alleen commercieel):
     - Werkt met **polling**: elke cyclus vraagt de Runner welke executies voor hem klaarstaan.
     - Communicatie loopt over **HTTPS en wordt door de Runner geïnitieerd**, dus er zijn **geen inbound firewallpoorten** nodig. Output gaat terug naar de server voor logging.
     - Secrets uit een secrets-provider waar de server niet bij kan, **blijven in de Runner-omgeving**.
     - Een Runner bestaat uit 1+ replicas voor load balancing en failover, ook als Kubernetes-container mogelijk.
     - Runnerselectie gaat automatisch via node filters of handmatig per job. "Runner as a Node" toont de Runner in de inventaris; runners zijn per project te beheren.
     - Self-hosted 6.0+ zet `distributedAutomation` en `runnerReplicas` standaard aan. Pagina bijgewerkt op 6-4-2026 [1].
   - PagerDuty Self-Hosted Runner: `pd-runner.jar` (Java 11+). Draait lokale scripts of jobs in Rundeck OSS 4.0+ [5].
8. **API- en integratiemogelijkheden:**
   - Web API, `rd` CLI, Webhook API [2][4].
   - Webhook-handlers. Niet-commercieel: *Run Job* en *Log Events*. Commercieel: *Advanced Run Job*, *PagerDuty Run Job*, *DataDog Run Job*, *AWS SNS*, *GitHub* [2].
   - Optionele Authorization-header; de string wordt maar één keer getoond en kan opnieuw worden gegenereerd [2].
   - Commerciële producten hebben één gedeelde rate-limit over alle webhooktokens; daarboven volgt HTTP 429 [2].
   - Een *Webhook Debugger* laat zien waarom een webhook wel of niet een regel triggerde [2].
   - De webhookgebruiker kan na aanmaken niet meer worden gewijzigd [2].
9. **Dashboard- en UX-structuur:**
   - Projecten bevatten jobs, nodes en activity. ACL-policies zijn als bestanden, via de API of via een GUI te beheren. De commerciële *Access Level Checks* toont effectieve permissies [3].
   - In PagerDuty heeft elk incident een tab *Automation Actions Log*: uitklapbaar per node en stap, met een output report en tabs *Script* en *Context*. Runs verschijnen ook in de incident-timeline [5].
10. **Automatiseringsmogelijkheden:**
    - Schedules (ACL-actie `toggle_schedule`) [3] en webhooks [2].
    - Automation Actions worden handmatig gestart, of automatisch via *Event Orchestration* (ook bij onderdrukte/gepauzeerde alerts, als de actie dat toestaat).
      - **Invocation options:** alleen bij onopgeloste incidenten, handmatig, en/of vanuit Event Orchestration.
      - Contextvariabelen gaan mee, zoals `${pd.alert.severity}`, `${incident.id}` en `${user.id}`.
      - Job-output gaat via de log filter "PagerDuty Incident Output" terug naar het incident [5].
    - Rechten voor Automation Actions [5]:
      - Account Owner en Admin maken acties aan en beheren ze; Managers doen dat voor hun eigen team.
      - Responders mogen acties draaien.
      - Observers mogen alleen bekijken.
      - Acties kunnen tot een team worden beperkt.
    - Retry met delay, error handlers per stap en de commerciële "Job Retry Failed Nodes": [Onbevestigd] (alleen in snippets van docs.rundeck.com).
    - Een ingebouwde goedkeuringsstap heb ik niet gevonden [Niet publiek gedocumenteerd].
11. **AI-functionaliteiten:**
    - *PagerDuty AI for Automation Digest* vat run-logs samen in incidentdetails, actiedetails, een logsamenvatting en voorgestelde vervolgstappen. Beschikbaar in de US- en EU-regio [5].
    - "PagerDuty Advance for Automation Actions" is een add-on op Starter en zit standaard in Essential en hoger [6].
12. **Licentie:** Rundeck Apache-2.0, 6,4k sterren [4]. Runbook Automation en de Runner zijn proprietary/commercieel [1][5].
13. **Prijsmodel (gezien 2026-12-13):**
    - De officiële prijspagina's noemen géén bedrag. Runbook Automation is een add-on bij Incident Management Professional en bij de PD-tiers Starter, Essential, Plus en Ultimate. Essential en hoger bevatten "Premium Workflow Actions" voor beperkte diagnostiek en remediatie [6][7].
    - Automation Actions vereist een "PD Automation Actions" user license [5].
    - Bedragen van ca. $59–$125 per gebruiker per maand plus een platformfee komen alleen uit snippets van derden [Onbevestigd].
14. **Sterke punten:** volwassen ACL-model; outbound runners met lokale secrets; incidentcontext gaat als parameters mee; audit per run met output in het incident.
15. **Beperkingen:**
    - Kernfuncties voor afgeschermde netwerken (Runner, geavanceerde webhookhandlers) zijn commercieel [1][2].
    - Geen gedocumenteerde dry-run of approval-stap gevonden.
    - De Runner vereist Java [5].
    - De prijs is ondoorzichtig [6][7].
16. **Interessant voor NEXORA:**
    - (a) De Runner-blauwdruk: HTTPS-polling, geen inbound poorten, secrets blijven lokaal. NEXORA's Go-agent kan hetzelfde doen op het bestaande ingestkanaal.
    - (b) Invocation-restricties per actie.
    - (c) Alertcontext als parameters.
    - (d) Output terug op de alert/incident-tijdlijn.
    - (e) Een "Executor"-rol los van "Author".
    - (f) Een AI-samenvatting van de run-output, binnen de privacyregels van de NEXORA-assistent.
17. **Bronnen:** [1]–[7].

### 2.2 Ansible Automation Platform (AAP) + Event-Driven Ansible (diepgaand)

1. **Naam:** Red Hat Ansible Automation Platform: automation controller, Event-Driven Ansible (EDA) controller, automation mesh, Lightspeed, self-service portal.
2. **Website:** redhat.com/ansible; docs.ansible.com; docs.redhat.com.
3. **Categorie:** infrastructuur- en configuratieautomatisering, event-driven remediatie.
4. **Doelgroep:** enterprise platform- en infrateams. Via de self-service portal ook businessgebruikers [11].
5. **Belangrijkste functionaliteiten:**
   - Job templates en workflow templates in de controller.
   - EDA-rulebooks: sources → rules (`condition`) → actions [8][9].
   - Event streams [10] en automation mesh [13].
   - AAP 2.6 (GA 8 okt 2025) [11]:
     - Self-service automation portal (GA): businessgebruikers starten vooraf goedgekeurde job templates via stapsgewijze formulieren; RBAC bepaalt welke teams wat mogen.
     - Automation dashboard: tijdsbesparing/ROI en succes per template; on-prem, alleen containerized.
     - Lightspeed intelligent assistant.
   - Check mode en diff mode [14].
6. **Onderscheidende eigenschappen:**
   - **Dry-run is ingebouwd.** `--check` simuleert zonder wijzigingen; modules met check-ondersteuning melden wat ze *zouden* veranderen, modules zonder melden niets. `--diff` toont voor/na-verschillen. Per taak kan `check_mode: true/false` worden geforceerd, en de variabele `ansible_check_mode` is beschikbaar. Met `diff: false` blijven secrets uit de output. Beperking: de uitkomst is onvolledig als conditionals afhangen van eerder geregistreerde variabelen [14].
   - **EDA `lock`:** werkt per ruleset en kan een waarde uit de event-payload gebruiken. Daarmee wachten acties op hetzelfde object op elkaar bij parallelle uitvoering [8].
   - Het label **"Activated by Event-Driven Ansible"** wordt automatisch aan gestarte jobs gehangen, zodat ze herleidbaar zijn [8].
7. **Technische architectuur:**
   - **Automation mesh** [13] (⚠ blog aug 2022):
     - De control plane (UI/API, executie uitgeschakeld) is gescheiden van execution nodes. Hop nodes zijn optioneel en er bestaan hybrid nodes.
     - Receptor-overlaynetwerk op TCP 27199.
     - **Standaard initieert de control node de verbinding naar de execution node.** Met `peers=automationcontroller` draait de richting om, zodat execution nodes uitgaand verbinden.
     - Een eigen CA ondertekent X.509-certificaten per node.
   - EDA 2.5: meerdere EDA-nodes kunnen active-active (HA) draaien; compatibel met AAP 2.4-controllers [10] (⚠ blog okt 2024).
   - Activation = rulebook + decision environment + event sources [Onbevestigd: snippet docs 2.6; die pagina gaf 403].
8. **API- en integratiemogelijkheden:**
   - Sources via de collectie `ansible.eda`, o.a. Kafka, Prometheus Alertmanager en cloudintegraties [10].
   - **Event streams** (2.5): één automatisch geconfigureerd webhook-endpoint dat meerdere activations voedt, in plaats van een endpoint per source per rulebook. Dat betekent minder open firewallpoorten. Elk systeem dat webhooks kan sturen (SCM, ITSM, observability) kan zo events leveren [10].
   - `run_job_template` en `run_workflow_template` vereisen een controller-URL plus token of credentials [8].
9. **Dashboard- en UX-structuur:**
   - Unified UI met authenticatie en RBAC op platformniveau (2.5) [10].
   - EDA houdt een audit-log bij van activations, credentials en event streams, bruikbaar voor log-analyzers [10].
   - Automation dashboard en een in de UI ingebouwde Lightspeed-assistent [11].
10. **Automatiseringsmogelijkheden:**
    - EDA-acties: `run_playbook`, `run_module`, `run_job_template`, `run_workflow_template`, `post_event`, `set_fact`, `retract_fact`, `print_event`, `debug`, `none`, `shutdown`. Daarbij `retry`/`retries`/`delay`, `labels` en `include_events` [8].
    - Meerdere acties binnen één regel draaien sequentieel. Met `enabled: false` zet je een regel tijdelijk uit, bijvoorbeeld voor tests [9].
    - Throttling (`once_within`/`once_after`): niet op de geopende pagina's gevonden. Niet geverifieerd, zie §7.
11. **AI-functionaliteiten:**
    - Lightspeed intelligent assistant (2.6): installatie via de operator op OpenShift; vereist een LLM op Red Hat AI-platforms [11].
    - **MCP-server** (tech preview, AAP 2.6.4; blog 2 feb 2026) [12]:
      - Zes toolsets: jobs (inclusief starten), inventaris, monitoring/logs, gebruikers, security/compliance ("zonder ruwe secrets") en platformconfiguratie.
      - **Read-only- óf read-write-modus.**
      - **Twee lagen permissies:** server-config én de RBAC van de gebruiker.
      - Draait op poort 8448 via HTTPS.
12. **Licentie:** AAP is een commerciële subscription. Upstream-licenties heb ik niet in geopende bronnen geverifieerd [Hypothese: upstream open source].
13. **Prijsmodel:** [Niet publiek gedocumenteerd] in de geopende bronnen; loopt via sales.
14. **Sterke punten:** volwassen event→actie-keten; echte dry-run/diff; mesh voor gesegmenteerde netwerken; HA; audit; voorzichtig MCP-ontwerp.
15. **Beperkingen:**
    - Zware footprint: containerized installer op RHEL of een OpenShift-operator [11][12].
    - De mesh vraagt standaard inbound 27199 op execution nodes [13].
    - Windows wordt agentless beheerd [Hypothese].
    - De assistent vereist OpenShift [11].
16. **Interessant voor NEXORA:**
    - (a) Rulebook-structuur (bron/conditie/acties) als model voor NEXORA's automation rules.
    - (b) `lock` per apparaat.
    - (c) Een automatisch label op alles wat automatisering start.
    - (d) Check/diff als UX-concept voor dry-run.
    - (e) Self-service portal met vooraf goedgekeurde templates, voor de rol engineer.
    - (f) Een MCP-ontwerp met read-only-modus en overgeërfde RBAC.
    - (g) Event streams: één endpoint per tenant.
17. **Bronnen:** [8]–[14].

### 2.3 n8n (diepgaand)

1. **Naam:** n8n.
2. **Website:** n8n.io; docs.n8n.io.
3. **Categorie:** workflowautomatisering/iPaaS, "AI-native" [16].
4. **Doelgroep:** technische teams en AI-bouwers, cloud en self-hosted [16].
5. **Belangrijkste functionaliteiten:**
   - Visuele node-editor met code (JavaScript, Python, npm) [16].
   - "400+" integraties volgens About, maar "1500+" in de README. Dat is inconsistent [16].
   - "9,000+" workflowtemplates [16].
   - Wait-node met vier modi: tijdsinterval, tijdstip, webhook-call (resume-URL per executie, met authenticatie, IP-restrictie en configureerbare respons) en formulier. Er is een maximale wachttijd. Executies die langer dan 65 seconden wachten, worden naar de database weggeschreven [20].
6. **Onderscheidende eigenschappen:**
   - Zeer grote community: 214k sterren [16].
   - **HITL voor AI tool calls:**
     - De workflow pauzeert; de reviewer ziet welke tool de AI wil gebruiken en met welke parameters, en kiest approve of deny.
     - Bij deny draait de actie niet en krijgt de AI dat te horen.
     - Review kan voor alle tools gelden of alleen voor geselecteerde tools.
     - Negen kanalen: n8n Chat, Slack, Discord, Telegram, Teams, Gmail, WhatsApp, Google Chat en Outlook.
     - Let op: n8n controleert *niet* of parameters aan beleid voldoen; dat is de verantwoordelijkheid van de reviewer [17].
7. **Technische architectuur:**
   - **Queue mode:** de main instance (timers, webhooks) zet werk via Redis in een wachtrij; workers (`n8n worker`, standaardconcurrency 10) voeren het uit; PostgreSQL is verplicht. Webhook processors zijn optioneel. Multi-main HA met leader election is Enterprise [19].
   - Workers moeten bij dezelfde Redis én database kunnen; remote netwerken, firewalls en NAT worden niet behandeld [19]. Er is dus **geen agentmodel dat achter NAT werkt** [Hypothese].
8. **API- en integratiemogelijkheden:**
   - REST API en webhooks. *MCP Server Trigger* maakt per workflow een MCP-server.
   - **Instance-level MCP** [18]:
     - Alleen owner of admin kan het aanzetten. Opt-in per workflow, of per project/folder (sinds 2.24.0).
     - Authenticatie via OAuth (aanbevolen, revoceerbaar) of een personal access token.
     - Clients krijgen alleen de rechten die bij het koppelen zijn toegekend, bijvoorbeeld read-only.
     - `execute_workflow` draait standaard de gepubliceerde versie. Workflows bouwen en bewerken kan sinds 2.13.0.
     - Beperking: clients kunnen niet tot specifieke workflows worden beperkt.
9. **Dashboard- en UX-structuur:** canvas, projecten met rollen, insights-dashboard. Workflowgeschiedenis van 1 dag (Starter) tot 365+ dagen (Enterprise) [15].
10. **Automatiseringsmogelijkheden:**
    - Schedules, webhooks en wachtstappen [20].
    - Metric-based evaluaties en zoeken op executiedata (Pro) [15].
    - Redactie van executiedata (Enterprise) [15].
11. **AI-functionaliteiten:**
    - Agents en multi-step agents met OpenAI, Anthropic, Google of open-source modellen [16].
    - Assistant credits per plan [15].
    - HITL [17] en MCP [18].
12. **Licentie:** "fair-code" onder de Sustainable Use License; `.ee`-bestanden vallen onder de n8n Enterprise License [16]. [Hypothese] Daarmee is het geen OSI-open source.
13. **Prijsmodel (gezien 2026-12-13; EUR, jaarlijkse facturatie)** [15]:
    - Starter: €20/mnd, 2.500 executies.
    - Pro: €50/mnd, 10.000 executies.
    - Business: €667/mnd, 40.000 executies. Alleen self-hosted; met SSO/LDAP, Git en environments.
    - Enterprise: op aanvraag. Met log streaming, external secrets, audit logging en redactie.
    - Er wordt **per workflow-executie** afgerekend, ongeacht de complexiteit; gebruikers en workflows zijn onbeperkt.
    - Startups met minder dan 20 medewerkers krijgen 50% korting op Business.
    - De Community Edition is gratis self-hosted.
    - Inconsistentie: de Pro-concurrency staat als "20/50" én als "up to 50" op de pagina.
14. **Sterke punten:** flexibel; voorspelbare prijs per executie; grote community; voorsprong op MCP en AI-HITL.
15. **Beperkingen:**
    - Audit logging en external secrets zitten pas in Enterprise [15].
    - Geen remote-runner achter NAT [19].
    - Webhooks zijn standaard publiek tenzij de node authenticatie heeft [Onbevestigd: snippet uit een beta-thread op de community].
16. **Interessant voor NEXORA:**
    - (a) Het HITL-patroon "reviewer ziet exacte parameters; de AI krijgt de afwijzing te horen" voor AI-voorgestelde acties.
    - (b) Resume-URL's met auth/IP-restrictie en een maximale wachttijd.
    - (c) MCP-opt-in per object.
    - (d) Quota en prijs per run in plaats van per stap.
17. **Bronnen:** [15]–[20].

### 2.4 StackStorm (diepgaand)

1. **Naam:** StackStorm (st2).
2. **Website:** stackstorm.com; docs.stackstorm.com; github.com/StackStorm/st2.
3. **Categorie:** event-driven automatisering, auto-remediatie, ChatOps.
4. **Doelgroep:** Ops- en SRE-teams met Python-vaardigheid.
5. **Belangrijkste functionaliteiten** [22]:
   - **Sensors:** Python-plugins die externe systemen observeren en triggers vuren.
   - **Triggers:** generiek (timers, webhooks) of integratie-specifiek.
   - **Rules:** koppelen een trigger aan een actie of workflow en geven de triggerdata door als input.
   - **Actions:** Python of scripts met metadata.
   - **Workflows**, **packs**, een audit trail, REST API, CLI, web UI en ChatOps.
6. **Onderscheidend: Inquiries** [21]:
   - `core.ask` pauzeert de workflow.
   - Het antwoord wordt gevalideerd tegen een **JSON-schema** (zonder schema: één boolean).
   - `roles` en `users` beperken wie mag antwoorden, bovenop RBAC (cumulatief).
   - `route` stuurt notificaties.
   - De TTL is standaard 1440 minuten. Verlopen inquiries worden niet verwijderd maar als **timeout** gemarkeerd, zodat de workflow kan vertakken op timeout versus geldig antwoord.
   - Antwoorden kan via een ChatOps-alias in Slack of via `st2 inquiry respond`.
   - De actie `st2.inquiry.respond` maskeert de antwoordwaarden in de output.
   - Garbage collection staat standaard uit.
7. **Technische architectuur:**
   - Losgekoppelde services over een message bus [22].
   - MongoDB (CI tegen 7.0); Python 3.8–3.11 [23].
   - Remote uitvoering via SSH [Hypothese, afgeleid uit paramiko-fixes en de fix voor "Linux pack actions run remotely" in v3.8.1 [23]].
8. **API- en integratiemogelijkheden:** ca. 160 packs met meer dan 6.000 acties op StackStorm Exchange [22]; REST API, CLI en Python-client [22].
9. **Dashboard- en UX-structuur:** web UI plus een CLI-first workflow [22]. Gedetailleerde UX-documentatie niet geopend.
10. **Automatiseringsmogelijkheden:** sensors, rules, timers, webhooks, workflows en inquiries [21][22].
11. **AI-functionaliteiten:** [Niet publiek gedocumenteerd] in de geopende bronnen.
12. **Licentie:** Apache-2.0 [22].
13. **Prijsmodel:** gratis open source. Een commerciële editie heb ik niet gevonden [Niet publiek gedocumenteerd].
14. **Sterke punten:** het zuiverste open-source model van trigger→regel→actie; inquiries met schema en rollen.
15. **Beperkingen:**
    - **Lage releasefrequentie:** v3.8.0 (nov 2022), v3.8.1 (dec 2023), v3.9.0 (10 okt 2025). De datums in de releasenotes zijn deels inconsistent [23].
    - 556 open issues [22].
    - Geen AI of MCP.
16. **Interessant voor NEXORA:**
    - (a) Inquiry als datamodel voor goedkeuring: schema, toegestane rollen/gebruikers, TTL en een uitkomst `approved/denied/timed_out`.
    - (b) Een strikte scheiding tussen trigger, regel en actie.
    - (c) Packs als bundeling van actiecatalogi.
    - (d) Antwoordwaarden maskeren in logs.
17. **Bronnen:** [21]–[23].

### 2.5 Kestra (diepgaand)

1. **Naam:** Kestra.
2. **Website:** kestra.io.
3. **Categorie:** declaratieve (YAML) orkestratie voor data-, infra- en businessworkflows.
4. **Doelgroep:** platform-, data- en infra-engineers; no-code via een block-editor [25].
5. **Belangrijkste functionaliteiten** [25]:
   - Een YAML-editor, een no-code block-editor en de AI Copilot bewerken **dezelfde** flow.
   - Triggers: schedule en events (Kafka, Redis, Pulsar, AMQP, MQTT, NATS, SQS, Pub/Sub, Event Hubs, binnenkomende bestanden) en een MCP Tool Trigger.
   - Task runners: local, SSH, Docker, Kubernetes, cloud-VM's.
   - Namespaces, labels en **draft revisions**: triggers blijven de laatst gepubliceerde revisie draaien.
   - Subflows, backfills, retries, timeouts, error handling, **checks** (precondities) en **quotas** (maximum aantal executies per tijdvenster).
   - Inputs met validatie en formulieren; een Terraform-provider.
6. **Onderscheidend: de Approval-taak** [27]:
   - Pauzeert de executie (PAUSING → PAUSED). `onWait`-taken sturen notificaties, met een link via `outputs.<id>.url`.
   - Precies twee beslissingen, met eigen knoplabels. `onApprove`- en `onDeny`-takken; `approveBehavior` is standaard CONTINUE, `denyBehavior` standaard CANCEL.
   - `autoApprove` (expressie) slaat de pauze over.
   - `commentRequired`: NEVER, ALWAYS, ON_DENY of ON_APPROVE.
   - Bij een timeout wordt de beslissing **EXPIRED**; er draait dan geen tak en `expireBehavior` (standaard CANCEL) bepaalt de uitkomst.
   - De outputs leggen vast: beslissing, reviewer (`by`), tijdstip (`on`), commentaar en review-inputs.
   - Een wachtende executie staat in de database en overleeft herstarts.
   - Alleen in Enterprise/Cloud: `assignment` (wie mag beslissen), een Approvals-overzichtspagina en in-app-notificaties.
   - De taken Pause en HumanTask kunnen alleen "hervatten" en kennen geen deny-tak.
7. **Technische architectuur:**
   - Control plane en data plane zijn gescheiden. Workers praten via **gRPC met een worker-controller** (Kestra 2.0). Backends zijn JDBC (H2, MySQL, PostgreSQL); de componenten zijn executor, scheduler, worker, webserver en indexer [25].
   - **Worker groups** (Enterprise) [26]:
     - Pools die met een token worden geauthenticeerd en **alleen uitgaand verbinden**, zonder inbound regels. Workers openen nooit een databaseverbinding.
     - `workerSelector` met `tags`, `match` (ALL of ANY) en `fallback` (FAIL, WAIT, CANCEL of IGNORE).
     - **Een token intrekken ontkoppelt de workers direct**, wat snelle isolatie geeft.
     - Queues die tot een tenant zijn beperkt en gereserveerde capaciteit per queue.
8. **API- en integratiemogelijkheden:** "honderden" plugins; een exact aantal staat niet op GitHub [25]. REST API en een MCP-server [25].
9. **Dashboard- en UX-structuur:** flow-editor, executies, Approvals-pagina (Enterprise) [27] en Apps (Cloud/Enterprise) [24].
10. **Automatiseringsmogelijkheden:** zie punt 5; daarnaast plugin-versioning en unit tests (Cloud/Enterprise) [24].
11. **AI-functionaliteiten:**
    - Copilot met de modi Ask, Edit en Plan; AI-agents met tool calling; RAG; LLM-taken over meerdere providers (o.a. OpenAI, Anthropic, Gemini, Bedrock, Ollama); een ingebouwde MCP-server; Agent Skills [25].
    - Copilot op een eigen LLM kan alleen in Enterprise [24].
12. **Licentie:** Core is Apache-2.0 [24][25]; Cloud en Enterprise zijn commercieel [24].
13. **Prijsmodel (gezien 2026-12-13)** [24]:
    - Core: 0 USD.
    - Cloud: usage-based, op task runs en compute per seconde; geen tarief gepubliceerd.
    - Enterprise: per instance (inclusief environments en worker groups) plus supportniveau, met onbeperkte executies; prijs via sales.
14. **Sterke punten:** het helderste goedkeuringsmodel van de onderzochte platforms; outbound workers met revoceerbare tokens; declaratief en geschikt voor Git; quotas.
15. **Beperkingen:**
    - In Core ontbreken RBAC, SSO, audit logs, de secrets manager en worker groups [24].
    - Een Java/JVM-stack [Hypothese].
    - Geen endpoint-agent voor Windows-clients [Hypothese].
16. **Interessant voor NEXORA:**
    - (a) De Approval-semantiek is vrijwel 1-op-1 over te nemen in de bestaande voorstel-goedkeuring.
    - (b) `fallback: WAIT` als de agent offline is, met een maximale wachttijd.
    - (c) Token-revocatie als kill switch per agent.
    - (d) Quotas als limiet op de blast radius.
    - (e) Draft- en live-revisies van regels.
17. **Bronnen:** [24]–[27].

### 2.6 Temporal

1. **Naam:** Temporal.
2. **Website:** temporal.io; docs.temporal.io.
3. **Categorie:** platform voor durable execution (code-first).
4. **Doelgroep:** ontwikkelteams met bedrijfskritische, langlopende processen.
5. **Belangrijkste functionaliteiten:**
   - Workflows en activities in code. De server bewaart de event history en verzorgt retries en timeouts [31].
   - Drie berichttypen [32]:
     - **Signals:** asynchroon schrijven.
     - **Queries:** alleen lezen.
     - **Updates:** synchroon schrijven, met validatie *vóór* acceptatie in de history.
6. **Onderscheidend: het sagapatroon** [30]:
   - Elke stap heeft een compenserende actie. Bij een fout draaien de compensaties in omgekeerde volgorde, ook als één ervan faalt.
   - **Registreer een compensatie vóórdat de forward-actie draait.**
   - Compensaties moeten idempotent zijn. Forward-acties krijgen idempotency keys.
   - Compensaties draaien in een scope die niet kan worden geannuleerd.
   - Temporal stelt dat "durable execution guarantees that compensations will execute even after Worker failures". Het resultaat is wel alleen eventual consistency.
7. **Technische architectuur:**
   - De Temporal Service voert nooit gebruikerscode uit. Worker Processes **pollen Task Queues**, voeren taken uit en rapporteren het resultaat [29].
   - Elke worker entity luistert naar precies één queue [29].
   - Dat de worker de verbinding opzet, staat niet expliciet in de bron [Hypothese: volgt uit het pollmodel].
8. **API- en integratiemogelijkheden:** SDK's (op GitHub worden Go en Java genoemd), CLI en UI [28][31].
9. **Dashboard- en UX-structuur:** een Web UI voor executies [28]. Geen visuele builder [Hypothese].
10. **Automatiseringsmogelijkheden:** scheduled workflows, timers en signals/updates voor human-in-the-loop [28][32]. Een concreet approval-voorbeeld stond niet op de geopende pagina.
11. **AI-functionaliteiten:** [Niet publiek gedocumenteerd] in de geopende bronnen.
12. **Licentie:** MIT [31].
13. **Prijsmodel (gezien 2026-12-13)** [28]:
    - Pay-as-you-go: $0 basis; support kost 10% van het gebruik.
    - Business: vanaf $500/mnd, met 2,5M actions, 2,5 GB active storage en 100 GB retained storage.
    - Enterprise en Mission Critical: op aanvraag, met 10M actions.
    - Overage: $50 per miljoen voor de eerste 5M, aflopend tot $25.
    - Opslag: active $0,042/GBh, retained $0,00105/GBh.
    - $150 gratis credits (90 dagen); startups krijgen $6.000.
    - Een "Action" is o.a. een workflow-start, een activity (inclusief retry), een timer, signal, update of query. Replay wordt niet gefactureerd.
14. **Sterke punten:** betrouwbaarheid; compensatie; heldere richtlijnen voor idempotentie.
15. **Beperkingen:** vereist ontwikkelaars; geen kant-en-klare IT-integraties of inventarismodel [Hypothese].
16. **Interessant voor NEXORA:**
    - Sagaprincipes voor rollback: inverse actie en pre-state vastleggen vóór uitvoering, compensaties idempotent maken.
    - Een "update met validator" als model voor een goedkeuring die server-side wordt gevalideerd vóórdat ze wordt geaccepteerd.
    - Temporal zelf draaien is niet nodig: een PostgreSQL-statusmachine met pg_cron kan deze principes nabootsen [Hypothese].
17. **Bronnen:** [28]–[32].

### 2.7 Activepieces

1. **Naam:** Activepieces.
2. **Website:** activepieces.com.
3. **Categorie:** open-source no-code automatisering en AI-agents.
4. **Doelgroep:** business- en IT-teams; SaaS-leveranciers via Embed [34].
5. **Belangrijkste functionaliteiten:**
   - Volledig geversioneerde flows. Pieces zijn TypeScript-npm-packages met hot reload.
   - "280+" pieces, elders "200+"; 60% komt uit de community.
   - Pieces voor vertraging en **goedkeuring**; triggers via chat- en formulierinterfaces [33].
   - Tables, MCP's en de API op alle plannen [34].
6. **Onderscheidende eigenschappen:**
   - Pieces worden automatisch MCP-servers. Claim: "Largest open source MCP toolkit", met "~400 MCP servers" in About; dat is inconsistent met 280+ [33].
   - **Eén run = één credit, ongeacht het aantal stappen** [34].
7. **Technische architectuur:**
   - TypeScript, met een aparte worker-image [33].
   - "Self-hosted and network-gapped" [33]. Sandboxing wordt niet beschreven [33].
   - Dedicated workers in Ultimate [34].
8. **API- en integratiemogelijkheden:** zie punt 5; Embed-SDK [34].
9. **Dashboard- en UX-structuur:** visuele flow-builder [33]; detail-UX niet geverifieerd.
10. **Automatiseringsmogelijkheden:** approvals, delays, chat- en formulier-triggers [33]; releases en Git Sync (Ultimate) [34].
11. **AI-functionaliteiten:**
    - AI-pieces over meerdere providers, een AI SDK voor agents en "ASK AI" in de Code Piece [33].
    - Elke tool call van een agent kost 1 credit [34].
12. **Licentie:** Community Edition is MIT; de map `packages/ee` valt onder een commerciële licentie [33].
13. **Prijsmodel (gezien 2026-12-13)** [34]:
    - Free: $0, 1.000 credits/mnd, 5 gebruikers.
    - Plus: $20/mnd, 10.000 credits.
    - Team: $200/mnd, 50.000 credits, 25 gebruikers, SSO.
    - Ultimate: custom, met SCIM, custom roles, Git Sync, audit logs en secret managers.
    - Embed: vanaf $36k per jaar.
    - Overage: $0,007 per credit. Hosting "Cloud or on-prem" voor elk plan.
14. **Sterke punten:** MIT-kern; breed MCP-aanbod; eenvoudige prijs.
15. **Beperkingen:** audit logs en custom RBAC alleen in Ultimate [34]; inconsistente tellingen [33]; geen endpoint-runner [Hypothese].
16. **Interessant voor NEXORA:** een quotum per run; het idee "elk catalogusitem is automatisch een MCP-tool" (P3).
17. **Bronnen:** [33][34].

### 2.8 Zapier

1. **Naam:** Zapier.
2. **Website:** zapier.com.
3. **Categorie:** SaaS-iPaaS en no-code automatisering met agents.
4. **Doelgroep:** businessgebruikers, van mkb tot enterprise.
5. **Belangrijkste functionaliteiten:**
   - Zaps (multi-step vanaf Pro), Paths, webhooks (Pro+), Tables, Agents, Copilot en MCP [35].
   - **Human in the Loop:** *Collect Data*, *Request Approval* en de trigger *New Approval Requested*. Niet op Free [36].
6. **Onderscheidende eigenschappen:**
   - "10,000+ apps" en "90,000+ triggers and actions" [37].
   - **MCP** [37]:
     - Managed OAuth; credentials blijven buiten het model.
     - Admins kunnen apps per team of persoon toestaan of blokkeren.
     - Agents vragen goedkeuring voordat ze Zapier gebruiken.
7. **Technische architectuur:** SaaS. In de geopende bronnen staat geen self-hosted editie.
8. **API- en integratiemogelijkheden:** webhooks, MCP en de app-catalogus [35][37].
9. **Dashboard- en UX-structuur:** Zap-editor, Tables, Agents [35].
10. **Automatiseringsmogelijkheden:**
    - Triggers en polling tellen **niet** als task; ingebouwde tools zoals Filter, Paths, Delay en Looping ook niet.
    - Mislukte acties tellen niet [35].
11. **AI-functionaliteiten:**
    - Agents, Copilot en AI by Zapier.
    - MCP-tool calls tellen als task, maar zijn gratis tot 5 jan 2027 12:00 ET [35].
12. **Licentie:** proprietary.
13. **Prijsmodel (gezien 2026-12-13)** [35]:
    - Free: 100 tasks.
    - Pro: $19,99/mnd bij jaarbetaling ($29,99 per maand) voor 750 tasks.
    - Team: $69/mnd bij jaarbetaling ($103,50 per maand) voor 2.000 tasks.
    - Enterprise: custom.
    - Pay-per-task-overage kost 1,25× (jaar) of 2,5× (maand) het basistarief; bij 3× het abonnement pauzeert het gebruik.
    - Audit log: Team 6 maanden, Enterprise 1 jaar. Version history: 1 maand, 6 maanden of 1 jaar. SAML SSO vanaf Team.
14. **Sterke punten:** het grootste ecosysteem; eenvoud; volwassen governance voor AI en MCP.
15. **Beperkingen:**
    - Geen on-prem uitvoering.
    - Het gedrag van HITL bij timeout of afwijzing en de beslissingshistorie stonden niet op de geopende pagina [36].
16. **Interessant voor NEXORA:**
    - (a) Mislukte acties niet meetellen voor het quotum.
    - (b) Een event "goedkeuring aangevraagd" als trigger voor de notificatie-outbox.
    - (c) Een allowlist van tools per team voor AI.
17. **Bronnen:** [35]–[37].

### 2.9 Make

1. **Naam:** Make.
2. **Website:** make.com.
3. **Categorie:** visuele iPaaS ("scenarios").
4. **Doelgroep:** mkb en no-code-teams.
5. **Belangrijkste functionaliteiten:** scenario inputs, custom variables (Pro+), full-text zoeken in logs (Pro+), teams en rollen (Teams+); audit logs, SSO en een **on-prem agent** (Enterprise); Make AI Agents (beta); MCP-server (alle plannen); Make Grid [38].
6. **Onderscheidende eigenschappen:** een on-prem agent om interne systemen te bereiken (Enterprise) [38]. De help-pagina over de agent stuurde door en is niet geladen, dus het netwerkmodel is [Niet geverifieerd].
7. **Technische architectuur:** SaaS met een optionele on-prem agent [38].
8. **API- en integratiemogelijkheden:** "3,500+ apps", terwijl de FAQ "more than 1,000" standaard-apps noemt. Dat is inconsistent [38].
9. **Dashboard- en UX-structuur:** visueel canvas voor scenario's [Hypothese].
10. **Automatiseringsmogelijkheden:** minimaal schedule-interval 15 min (Free) of 1 min (betaald) [38].
11. **AI-functionaliteiten:** AI Agents (beta) en een MCP-server [38].
12. **Licentie:** proprietary.
13. **Prijsmodel (gezien 2026-12-13)** [38]:
    - Free $0 (1.000 credits); Core $11; Pro $20; Teams $36 per maand, met 10.000 credits als voorbeeld.
    - Extra credits kosten $1,10–$3,60 per 1.000. Enterprise is custom.
    - "As of August 27" zijn credits de factureringseenheid; het jaartal staat niet op de pagina. Oude "operations"-tekst staat er nog.
14. **Sterke punten:** goedkoop instappen; visueel; MCP en agents op alle plannen.
15. **Beperkingen:** governance (audit, SSO) en on-prem pas in Enterprise [38].
16. **Interessant voor NEXORA:** de minimale schedule-interval als planafhankelijke limiet; full-text zoeken in run-logs.
17. **Bronnen:** [38].

### 2.10 Microsoft Power Automate

1. **Naam:** Microsoft Power Automate.
2. **Website:** microsoft.com/power-platform/products/power-automate; learn.microsoft.com.
3. **Categorie:** low-code workflows, RPA en process mining.
4. **Doelgroep:** organisaties met Microsoft 365 en Dynamics.
5. **Belangrijkste functionaliteiten:** cloud flows, desktop flows (attended en unattended RPA), process- en task-mining, approvals [39][40].
6. **Onderscheidend: approvals** [40]:
   - Vijf typen:
     - Iedereen moet goedkeuren; stopt al bij één afwijzing.
     - Eerste die reageert.
     - Custom responses, wachten op iedereen.
     - Custom responses, wachten op één.
     - Sequentieel.
   - Reageren kan via een Outlook-mail, een Teams adaptive card of het action center.
   - De opslag gebeurt in Dataverse. Het is een **standaard connector**.
7. **Technische architectuur: machines** [41]:
   - Registratie via de **machine runtime-app**. Een machine draait flows in precies één omgeving.
   - De machine moet bij de "desktop flow services required for runtime" kunnen. [Hypothese] Dat wijst op uitgaande connectiviteit.
   - **Gateways voor desktop flows worden niet meer ondersteund.**
   - **Maintenance mode** per machine of groep: er worden geen nieuwe runs toegewezen, lopende runs worden niet geannuleerd.
   - Limieten: maximaal 50 machines per groep, maximaal 12 uur in de wachtrij; één unattended bot draait één run tegelijk.
   - Microsoft waarschuwt: "ensure the machine is secured and the machine's admins are trusted".
8. **API- en integratiemogelijkheden:** standaard, premium en custom connectors (premium en custom vanaf Premium) [39].
9. **Dashboard- en UX-structuur:** een Monitor > Machines-overzicht met status, wachtrij en eigenaar. Rollen: *Machine Owner*, *Machine User* (alleen draaien) en *Machine User Can Share* [41].
10. **Automatiseringsmogelijkheden:** triggers op events, schedules en knoppen [41].
11. **AI-functionaliteiten** (pagina bijgewerkt 2-12-2026) [42]:
    - Copilot in desktop flows: natuurlijke taal naar flow, opnemen met Copilot, fouten herstellen tijdens runtime. Grotendeels preview.
    - Copilot in het automation center.
    - Een plugin voor AI-assistenten en het aanroepen van Copilot Studio-agents.
    - MCP: [Niet geverifieerd].
12. **Licentie:** proprietary.
13. **Prijsmodel (gezien 2026-12-13, USD, jaarlijks)** [39]:
    - Premium: $15 per gebruiker per maand.
    - Process: $150 per bot per maand.
    - Hosted Process: $215 per bot per maand.
    - Process Mining add-on: $5.000 per tenant per maand.
    - Copilot Studio: prepaid credits.
14. **Sterke punten:** volwassen approvals; integratie met M365; beheer van machines en rollen.
15. **Beperkingen:** licentiecomplexiteit; Dataverse is verplicht voor approvals [40]; Windows Home wordt niet ondersteund voor direct connectivity [41].
16. **Interessant voor NEXORA:**
    - (a) Sequentiële goedkeuring en "first to respond".
    - (b) **Maintenance mode per apparaat**, te koppelen aan NEXORA's bestaande onderhoudsvensters.
    - (c) Een aparte rol "mag draaien op dit apparaat" naast "mag beheren".
    - (d) Een maximale wachttijd in de wachtrij.
17. **Bronnen:** [39]–[42].

---

## 3. Ontdekte minder bekende of opkomende tools

Selectiemethode: GitHub-repo's en vendor-documentatie. **Let op:** het zoekbudget raakte op, waardoor er geen sentiment uit Reddit, Hacker News, Product Hunt, G2 of AlternativeTo is verzameld (zie §7). **Tactical RMM** en **Dagu** vallen buiten de voorgestelde kandidaatlijst. Tactical RMM is het meest verwant aan NEXORA: een Go-agent op Windows met scripts en alert-acties.

### 3.1 Tactical RMM: zeer relevant
1–4. Tactical RMM (docs.tacticalrmm.com). Een RMM voor MSP's en IT-afdelingen. Gebouwd met Django, Vue en Go [47].
5. **Functionaliteit** [47]:
   - Remote shell en desktop (via MeshCentral).
   - Scripts in bash, batch, PowerShell, Python, nushell en Deno.
   - Checks (CPU, disk, geheugen, services, scripts, eventlogs), geautomatiseerde taken.
   - Windows-patchbeheer, installatie via Chocolatey, inventaris, community-scripts.
6. **Onderscheidend:**
   - **Automation policies** worden toegepast op vier niveaus: Global → Client → Site → Agent. Elk niveau kan overerving blokkeren, en **Enforced** overschrijft conflicterende checks op agentniveau [49].
   - **Alert-acties** bij falen of herstel: een webhook, een script op de agent (met argumenten, env-variabelen en een timeout) of een script op de server [50].
     - **Risico:** is de doelagent offline, dan gebruikt TRMM "a random online agent".
     - De documentatie noemt server-scripts zelf "a dangerous feature" [50].
7. **Architectuur** [48]:
   - De agent verbindt **uitgaand op 443** met de domeinen `api.`, `rmm.` en `mesh.`. Checks en data gaan via HTTP naar nginx; status en commando's via **NATS over WebSockets** (server luistert op 4222 en 9235).
   - De agent draait als SYSTEM. Scripts komen via NATS binnen, worden naar een willekeurig bestand in `C:\ProgramData\TacticalRMM` geschreven, uitgevoerd en weer verwijderd.
   - Een offline agent voert niets uit; gemiste patches worden niet ingehaald.
   - PowerShell-logging kan scripts en tokens in de eventlog vastleggen.
8–9. API-toegang, webhooks, rechten (Permissions) en een reportingmodule (sponsorfeature) [47].
10. Checks → alerts → acties; geplande taken; patchbeleid [47][49][50].
11. **AI:** [Niet publiek gedocumenteerd].
12. **Licentie:** "Tactical RMM License Version 1.0", ⚠ 2022: **géén open-source licentie**. Eigen netwerken en die van klanten beheren mag. Aanbieden als SaaS of managed hosting, of verkopen, mag niet zonder toestemming [51].
13. **Prijs:** gratis; sponsoring ontgrendelt Mac/Linux-agents, code-signing, reporting en SSO. Bedragen niet vermeld [47].
14–15. **Sterk:** dichtst bij een "agent + scripts + alerts"-product. **Zwak:** geen goedkeuringen, dry-run of change control gevonden; uitwijken naar een willekeurige agent; restrictieve licentie.
16. **Voor NEXORA:**
    - (a) Beleidsovererving met Enforced en blokkeren, toepasbaar op organisatie/locatie/groep/apparaat.
    - (b) Het patroon alert → script op de agent, maar **mét** goedkeuring en **zonder** uitwijken naar een andere agent.
    - (c) Een concreet anti-patroon: scriptbestanden op schijf en tokens in de eventlog.
17. **Bronnen:** [47]–[51].

### 3.2 Windmill
1–4. Windmill (windmill.dev): een code-first platform voor scripts, flows, apps en AI-agents; positioneert zich als "simplified Temporal" [44].
5. **Functionaliteit:** meer dan 20 talen, waaronder Python, TypeScript, Go, Bash, PowerShell, Rust, C#, Java en Ansible. Triggers: schedules, webhooks, HTTP routes, Kafka, WebSockets, e-mail [44].
6. **Onderscheidend: approval-stappen** [43]:
   - **Exact N goedkeuringen** zijn vereist.
   - Approvals kunnen login verplichten, **zelfgoedkeuring uitsluiten** en tot een groep beperken.
   - Approvers kunnen een formulier invullen.
   - Bij afwijzing of timeout kan de flow doorgaan met een fout-object (`SuspendedDisapproved` of `SuspendedTimedOut`).
   - Slack- en Teams-knoppen slaan de permissiecontrole over.
   - Waarschuwing: geheime resume- en cancel-URL's autoriseren puur door bezit.
   - Groepen en formulieren alleen in Cloud en Enterprise.
7. **Architectuur:** stateless API-servers en workers rond een **PostgreSQL-queue**. Workers halen jobs op per tag; workergroepen kunnen in aparte netwerken draaien; agent-workers via de API-servers; sandboxing met nsjail [44].
11. **AI:** AI-sessies werken in een fork van de workspace en tonen een diff vóór deploy. Een MCP-server en scoping per map voor AI [44].
12. **Licentie:** AGPLv3 met extra voorwaarden; voor aanbieden als dienst is een commerciële licentie nodig. EE-functies vereisen een licentiesleutel. 19,1k sterren [44].
13. **Prijs:** pricingpagina niet geopend.
16. **Voor NEXORA:**
    - (a) Een **Postgres-gebaseerde jobqueue** sluit aan op Supabase [Hypothese].
    - (b) Zelfgoedkeuring verbieden en N-of-M-goedkeuringen.
    - (c) **Nooit** geheime resume-URL's als enige autorisatie gebruiken.
    - (d) AI-wijzigingen als diff reviewen.
17. **Bronnen:** [43][44].

### 3.3 Semaphore UI
1–4. Semaphore UI (semaphoreui.com): een self-hosted web-UI en API voor Ansible, Terraform/OpenTofu, Terragrunt, PowerShell, Bash en Python; geschreven in Go [45].
5–6. **Functionaliteit per editie** [45]:
   - Community: task templates, schedules, key storage, Git, workflows, 2FA, RBAC, OIDC en LDAP.
   - Pro: geïsoleerde uitvoering, **project runners** in specifieke subnets, Vault/OpenBao.
   - Enterprise: HA, air-gapped, custom roles.
   - Multi-step workflows "can include approvals and dependencies", een Terraform-provider en een MCP-server.
   - De GitHub-README noemt runners, approvals en MCP niet [46].
12. **Licentie:** MIT, 14,5k sterren [46].
13. **Prijs:** Community gratis, Pro met trial, Enterprise via sales. Bedragen niet op de homepage [45].
16. **Voor NEXORA:** een lichtgewicht referentie in Go voor een "UI boven scripts": template, inventaris, sleutels, run-log. Project runners per subnet lijken op NEXORA's collector-subnetten [Hypothese].
17. **Bronnen:** [45][46].

### 3.4 Tines
1–4. Tines (tines.com): no-/low-code workflows voor security en IT ("stories").
5–6. **Change control** [54]:
   - Een story wordt read-only "LIVE"; wijzigen gebeurt in drafts, ook meerdere tegelijk.
   - Drafts hebben eigen webhook- en pagina-URL's, test-credentials en testresources.
   - Een change request toont een diff per actie. Goedkeuren kunnen Editors, Team Admins en `change control: review`; story owners kunnen dit tot zichzelf beperken.
   - Pushen werkt in-flight runs bij. Webhooks bij create, cancel, approve, reject en push. Tenant-audit-logs.
   - Drafts stoppen na 30 minuten inactiviteit en draaien niet autonoom.
13. **Prijs (gezien 2026-12-13):** Free edition met onbeperkt gebruikers, 3 live workflows en een eenmalige AI-tegoed van $50. Betaalde edities op aanvraag [53].
11. **AI:** Workbench en Agents worden genoemd [53].
16. **Voor NEXORA:** **change control op automatiseringsregels en actiedefinities**: draft → review met diff → push, met test-credentials in de draft.
17. **Bronnen:** [53][54].

### 3.5 Shuffle (SOAR)
1–4. Shuffle: een open-source platform voor security-automatisering (SOAR) [52].
6–7. **Architectuur:** Go-backend en React-frontend. **Orborus** verdeelt uitvoeringslocaties; Workers draaien workflows. Hybride uitvoering via shuffler.io. Organisaties en sub-organisaties (MSSP) [52].
8. Apps op basis van OpenAPI; geen exact aantal [52].
12. **Licentie:** backend AGPLv3; apps, workflows en SDK MIT. 2,5k sterren [52].
16. **Voor NEXORA:** de hiërarchie van organisaties en sub-organisaties voor MSP-scenario's; apps genereren uit OpenAPI (sluit aan op NEXORA's OpenAPI-contract) [Hypothese].
17. **Bronnen:** [52].

### 3.6 Dagu
1–4. Dagu: een self-hosted workflow-orchestrator als **single binary in Go**, met YAML-DAG's en geen externe database. Draait op Linux, macOS en Windows [55].
5–6. **Functionaliteit** [55]:
   - Cron met tijdzones en **overlap-policies** (skip/all/latest) en catch-up.
   - Retries per stap.
   - De stap **`human.task`** pauzeert voor bevestiging of invoer van een operator.
   - Executors voor SSH, Docker en Kubernetes.
   - Vijf rollen, API-keys, OIDC en audit logging.
7. **Architectuur:** een coordinator (gRPC) en **workers die uitgaand pollen**, gerouteerd op labels [55].
11. **AI:** een MCP-server op `/mcp` en de acties `mcp.call` en `chat.completion` [55].
12. **Licentie:** GPL-3.0; 4,8k sterren [55].
16. **Voor NEXORA:** overlap-policies voor geplande runbooks; het pollmodel met label-routing in Go is vergelijkbaar met de NEXORA-agent.
17. **Bronnen:** [55].

### 3.7 Trigger.dev (kort)
- **Waitpoint tokens** [56]: `wait.forToken` pauzeert een run tot een token is voltooid.
- De run wordt gecheckpoint en verbruikt geen compute.
- Tokens hebben een timeout en **idempotency keys** (dezelfde key geeft hetzelfde token terug).
- Voltooien kan via de SDK, een callback-URL of REST. Wie een al voltooid token nogmaals voltooit, doet niets; de eerste uitkomst blijft.
- Een run blijft vastzitten aan de codeversie waarop hij startte.
- **Voor NEXORA:** goedkeuringen idempotent maken (dubbelklik of dubbele webhook verandert niets) en een actie vastpinnen op de catalogusversie van het aanvraagmoment.

Niet onderzocht (budget): Inngest, Hatchet en Prefect.

---

## 4. Patronen

### 4.1 Functionaliteiten in ≥3 platforms

| Patroon | Platforms (bron) | Opmerking |
|---|---|---|
| Human-in-the-loop / approval-stap | Kestra [27], Windmill [43], StackStorm [21], Power Automate [40], Zapier [36], n8n [17][20], Activepieces [33], Dagu [55], Trigger.dev [56], Semaphore [45], Temporal (signals/updates) [32] | Volwassenheid verschilt: deny-tak, timeout-semantiek, N-of-M, zelfgoedkeuring |
| Remote runner/agent met uitgaande verbinding | Rundeck Runner [1], Kestra worker groups [26], Dagu [55], Tactical RMM [48], Windmill (via tags/agent workers) [44], Power Automate machine runtime [41], Semaphore project runners [45], Shuffle Orborus [52], AAP mesh (omkeerbaar) [13], Make on-prem agent [38] | De norm voor NAT en firewalls; tokens of certificaten |
| Webhook-triggers | Rundeck [2], EDA event streams [10], n8n [19][20], Zapier [35], StackStorm [22], Windmill [44], Kestra (events) [25] | Authenticatie op webhooks is vaak optioneel [2] |
| Schedules/cron | Kestra [25], Windmill [44], Dagu [55], Semaphore [46], Tactical RMM [47], Make [38], Power Automate [41], Rundeck [3], StackStorm [22] | Overlap- en catch-up-policies zeldzamer (Dagu) |
| RBAC op wie wat mag draaien | Rundeck ACL [3], AAP [10][11], PagerDuty [5], Power Automate machines [41], Kestra EE [24], Dagu [55], Semaphore [45], StackStorm [21] | "Executor" los van "Author" komt vaak voor |
| Audit logs | n8n Ent. [15], Kestra Cloud/EE [24], Zapier Team+ [35], Make Ent. [38], Activepieces Ultimate [34], Tines [54], EDA [10], Dagu [55], StackStorm [22], PagerDuty run-log [5] | Vrijwel altijd achter een betaalmuur |
| Externe secrets managers / lokale secrets | n8n Ent. [15], Kestra EE [24], Activepieces Ultimate [34], Semaphore Pro/Ent. [45], Rundeck Runner (lokaal) [1] | Secrets dicht bij de uitvoerder houden |
| Versiebeheer, drafts, Git | Kestra drafts [25], Tines change control [54], n8n Git (Business+) [15], Zapier version history [35], Activepieces Git Sync [34], Trigger.dev version lock [56] | Review van workflowwijzigingen alleen bij Tines |
| Retries | Kestra [25], EDA [8], Dagu [55], Temporal [28], Rundeck [Onbevestigd] | |
| MCP-server / -client | n8n [18], Kestra [25], Windmill [44], Dagu [55], Zapier [37], Make [38], Activepieces [33], AAP (tech preview) [12], Semaphore [45] | Opt-in per object is zeldzaam (n8n) |
| AI-copilot/assistent | n8n [15], Kestra [25], Power Automate [42], AAP Lightspeed [11], Windmill [44], PagerDuty Digest [5] | |
| Visuele builder | n8n, Zapier, Make, Power Automate, Activepieces, Kestra no-code, Tines, Shuffle [16][25][33][52][53] | IT-runbooktools zijn eerder formulier- en job-gebaseerd |

### 4.2 Zeldzame of onderscheidende functionaliteiten

| Feature | Waar | Waarom waardevol voor NEXORA |
|---|---|---|
| Ingebouwde dry-run met diff | Ansible check/diff [14]; op taalniveau PowerShell `-WhatIf` [57] | Kern van "veilige automatisering". PowerShell-valkuil: script-modules geven `-WhatIf` niet door [57], dus nooit blind vertrouwen |
| Compensatie/saga | Temporal [30] | Een rollbackmodel bestaat bijna nergens in IT-automatisering |
| Approve/deny-takken met EXPIRED-semantiek en verplicht commentaar | Kestra [27] | Juridisch en audit-sterk beslismodel |
| N-of-M en geen zelfgoedkeuring | Windmill [43] | 4-ogenprincipe |
| Antwoord gevalideerd tegen een schema, met rollen en TTL | StackStorm [21] | Gestructureerde goedkeuring met parameters |
| Change control op workflowdefinities (draft→review→push, diff) | Tines [54] | Wijzigingen aan automatisering zélf goedkeuren |
| Invocation-restricties per actie | PagerDuty [5] | Actie alleen toegestaan bij een open alert |
| Alertcontext als variabelen en output terug in het incident | PagerDuty [5] | Sluit aan op NEXORA-alerts |
| AI-samenvatting van run-output | PagerDuty Digest [5] | Past bij de adviserende AI |
| MCP read-only/read-write met RBAC in twee lagen | AAP [12] | Veilig AI-toegangsmodel |
| Token-revocatie als isolatie van workers | Kestra [26] | Kill switch per agent |
| Quota per tijdvenster | Kestra [25] | Begrenzen van de blast radius |
| `lock` per object uit de event-payload | EDA [8] | Geen parallelle acties op één apparaat |
| Beleidsovererving met Enforced en blokkeren | Tactical RMM [49] | Organisatie, locatie en apparaat |
| Maintenance mode per machine | Power Automate [41] | Koppeling met NEXORA-onderhoudsvensters |
| Idempotente wait-tokens | Trigger.dev [56] | Dubbele goedkeuringen onschadelijk |

### 4.3 Kansen om capaciteiten te combineren in één geïntegreerd platform [Hypothese]

- **Impact-bewuste goedkeuring.** Bij een voorgestelde actie toont NEXORA de getroffen afhankelijkheden uit de topologie (impactanalyse). Bij een single point of failure of veel afhankelijke systemen wordt een extra goedkeurder verplicht. Geen van de onderzochte platforms heeft zowel topologie als approvals.
- **Bewijs-gebaseerde voorstellen.** Monitoringstatus, inventaris (softwareversie) en een risicobevinding leiden samen tot een voorstel met dry-run-resultaat. Pas daarna volgt goedkeuring. iPaaS-tools missen de inventaris; RMM's (Tactical) missen goedkeuring en dry-run.
- **Onderhoudsvenster als guardrail.** Bestaande onderhoudsvensters bepalen wanneer goedgekeurde acties mogen draaien. Power Automate kent alleen maintenance mode per machine [41].
- **Eén audittrail van detectie tot verificatie:** alert → voorstel → dry-run → goedkeuring → uitvoering → verificatie (heartbeat of metric weer groen) → sluiten. PagerDuty komt het dichtst bij [5], maar heeft geen inventaris of topologie.

---

## 5. Feature-kandidaten voor NEXORA

Uitgangspunt: NEXORA voert vandaag nooit acties uit op systemen. De kandidaten vormen een **ladder**: elke trede is zonder de volgende waardevol en verhoogt het risico gecontroleerd.

### FK-1 Actiecatalogus met risicoklassen (P0)
- **Wat:** een beheerde catalogus van vooraf gedefinieerde, geparametriseerde acties met metadata: doel, OS, parameterschema, risicoklasse (R0 alleen-lezen … R3 destructief), dry-run-ondersteuning, inverse actie en timeout. Bijvoorbeeld "Service-status ophalen", "Service herstarten", "Schijfopruiming-analyse". Geen vrije scripts.
- **Probleem:** vrije scripts zijn het grootste risico van remote execution (Tactical RMM voert willekeurige scripts uit [47]). Een catalogus maakt goedkeuren, auditen en dry-run beheersbaar.
- **Hoe:** catalogusitems als geversioneerde records met een JSON-schema voor parameters, zoals StackStorm-actiemetadata en inquiry-schema's [21][22]. Een run verwijst altijd naar item-ID en versie (zoals de version lock in Trigger.dev [56]).
- **Platforms:** StackStorm actions/packs [22], AAP job templates en self-service portal [11], Rundeck jobs met ACL [3], Semaphore task templates [46].
- **Interessante implementatie:** AAP laat alleen vooraf goedgekeurde templates zien aan businessgebruikers [11]; Rundeck scheidt de rollen Author en Executor [3].
- **Binnen NEXORA:** een nieuwe tabel met acties en versies, RLS per org. Catalogusbeheer alleen door admin; zichtbaarheid per rol. Een ingebouwde, door NEXORA ondertekende basisset; later eventueel org-specifiek.
- **Profiterende modules:** Automation, Inventory (OS/softwarefilter), Alerts, Audit, AI-assistent.
- **Technische afhankelijkheden:** JSON-schema-validatie (server en agent); vertaalsleutels via `t()`; signeersleutel (zie FK-2).
- **Complexiteit:** M.
- **Risico's:** een te generiek item (bijvoorbeeld "voer PowerShell uit") ondermijnt het model; parameter-injectie in PowerShell. De agent moet parameters getypeerd doorgeven, nooit via string-concatenatie [Hypothese].
- **Prioriteit: P0.** Fundament voor alle andere kandidaten; ook zonder uitvoering bruikbaar als "aanbevolen handeling" bij voorstellen.

### FK-2 Agent-jobkanaal op pull-basis met ondertekende opdrachten (P0)
- **Wat:** de Go-agent haalt periodiek goedgekeurde jobs op via het bestaande, uitgaande ingest/enroll-kanaal, voert ze uit en rapporteert resultaat en logs.
- **Probleem:** endpoints zitten achter NAT of firewalls; inbound poorten zijn onacceptabel.
- **Hoe:**
  - De agent pollt via HTTPS (zoals Rundeck Runner [1], Kestra worker groups via gRPC [26], Dagu [55]).
  - Elke job is ondertekend door de server en bevat catalogus-ID, versie, getypeerde parameters, verloopdatum, nonce en apparaat-ID. De agent controleert handtekening, vervaldatum, apparaatbinding en een **lokale allowlist** van catalogus-ID's.
  - Er is een **lokale opt-in-vlag** "remote acties toegestaan", standaard uit.
  - Het agenttoken kan worden ingetrokken als kill switch (zoals bij Kestra [26]).
  - Een tenant-brede **noodstop**.
- **Platforms:** Rundeck/PagerDuty Runner [1][5], Kestra [26], Dagu [55], Tactical RMM (NATS/WebSocket, uitgaand 443) [48], Power Automate machine runtime [41].
- **Interessante implementatie:** bij Rundeck blijven secrets lokaal [1]. Kestra kent fallback WAIT/FAIL/CANCEL als er geen worker beschikbaar is [26]. Tactical RMM laat zien wat je *niet* moet doen: scripts als bestand op schijf, tokens in de eventlog [48], en een willekeurige andere agent bij offline [50].
- **Binnen NEXORA:** een nieuw endpoint in het ingest-contract (OpenAPI) voor ophalen en resultaat. Jobstatus in Postgres; pg_cron zet verlopen jobs op EXPIRED. **Nooit uitwijken** naar een andere agent.
- **Profiterende modules:** Windows-agent, ingest API, live updates, Audit, Monitoring (verificatie).
- **Technische afhankelijkheden:** sleutelbeheer en rotatie; agent-update-mechanisme; job-idempotentie (nonce); rate limiting.
- **Complexiteit:** L.
- **Risico's:**
  - Een gecompromitteerde server betekent uitvoering op alle endpoints. Mitigatie: lokale allowlist, signering met een aparte sleutel en een catalogus zonder vrije scripts.
  - Replay; uitvoering onder SYSTEM; een supply-chain-aanval via catalogusupdates.
  - Multi-tenant lekkage, dus RLS en apparaatbinding.
- **Prioriteit: P0.** Zonder dit kanaal kan er niets uitgevoerd worden. De bestaande uitgaande agentarchitectuur maakt het haalbaar.

### FK-3 Goedkeuringsworkflow v2: 4-ogen, deny/expire-semantiek (P0)
- **Wat:** de bestaande voorstel-goedkeuring uitbreiden met:
  - Expliciete uitkomsten APPROVED, DENIED, EXPIRED, CANCELLED.
  - Verplicht commentaar bij afwijzing.
  - Geen zelfgoedkeuring.
  - N-of-M-goedkeurders voor hoge risicoklassen.
  - Goedkeurders beperkt tot rol of groep.
  - Een vervaltermijn.
- **Probleem:** zonder deze semantiek is goedkeuring niet audit-vast en gevoelig voor misbruik door één persoon.
- **Hoe:** het Kestra-model (approve/deny-takken, `expireBehavior` CANCEL, `commentRequired: ON_DENY`, reviewer en tijdstip in de outputs) [27], plus Windmill (exact N goedkeuringen, zelfgoedkeuring uitsluiten, groep) [43] en StackStorm (rollen en gebruikers, TTL → timeout) [21]. Optioneel sequentieel of "first to respond" zoals Power Automate [40]. Idempotent: een tweede klik verandert niets (Trigger.dev [56]).
- **Binnen NEXORA:**
  - Goedkeuringstabel met beslissingen per goedkeurder.
  - De goedkeuring is gebonden aan een **hash van parameters en dry-run-resultaat**: verandert er iets, dan vervalt de goedkeuring [Hypothese].
  - Geen geheime goedkeur-URL's als enige autorisatie (waarschuwing Windmill [43]).
  - Fouten via `flashError`, client-acties via `ActionResult`.
- **Profiterende modules:** Automation (proposals), Audit, rollen, Alerts, notificatie-outbox.
- **Technische afhankelijkheden:** FK-1; e-mail of andere uitgaande notificaties (de outbox-sender is nog niet gebouwd).
- **Complexiteit:** M.
- **Risico's:** goedkeuringsmoeheid (alles goedkeuren zonder lezen); kleine organisaties met maar één admin. Een uitzonderingsregel moet dan expliciet geaudit worden [Hypothese].
- **Prioriteit: P0.** NEXORA heeft al voorstel-goedkeuring; dit is een kleine stap met grote veiligheidswinst.

### FK-4 Dry-run / What-If-voorbeeld vóór goedkeuring (P0)
- **Wat:** elke catalogusactie met risico ≥ R1 draait eerst in simulatiemodus op het doelapparaat. De agent rapporteert wat er zou veranderen; de goedkeurder ziet die voorbeeldweergave.
- **Probleem:** goedkeurders beslissen nu blind; ook de markt heeft dit zelden.
- **Hoe:**
  - Gebaseerd op Ansible check/diff [14] en PowerShell `SupportsShouldProcess`/`-WhatIf` [57].
  - Omdat `-WhatIf` niet betrouwbaar doorwerkt in script-modules [57], implementeert elk catalogusitem een **eigen, expliciete plan-fase**: alleen-lezen controles die een gestructureerde "plan"-JSON teruggeven (huidige toestand → gewenste toestand). Vertrouw niet op impliciete `-WhatIf`-propagatie.
  - Acties zonder plan-fase krijgen het label "geen voorbeeld mogelijk" en een hogere risicoklasse (vergelijkbaar met Ansible-modules zonder check-ondersteuning die niets melden [14]).
- **Binnen NEXORA:** het dry-run-resultaat wordt opgeslagen bij het voorstel en verloopt (bijvoorbeeld na 1 uur). De uitvoering controleert opnieuw of de toestand nog gelijk is (drift-check), anders stopt ze.
- **Profiterende modules:** Automation, Inventory (huidige toestand), Topologie (impact), Audit, AI-assistent (uitleg van het plan).
- **Technische afhankelijkheden:** FK-1, FK-2; plan-schema per actie.
- **Complexiteit:** M–L.
- **Risico's:**
  - Valse zekerheid: de simulatie is onvolledig, zoals Ansible zelf waarschuwt [14].
  - Een dry-run die toch wijzigingen maakt door een implementatiefout. Mitigatie: code-review per catalogusitem en een testapparaat in de demo-sandbox.
- **Prioriteit: P0.** Dit is het onderscheidende verhaal ("veilig automatiseren") en is ook zonder echte uitvoering al nuttig als diagnose.

### FK-5 Onveranderlijke run-audit en run-detailpagina (P0)
- **Wat:** per run een volledig dossier:
  - Aanvrager, goedkeurders met commentaar, catalogusversie, parameters, dry-run-plan.
  - Agent en apparaat, start, einde en duur, exitcode, stdout/stderr (geredigeerd en ingekort).
  - Verificatieresultaat en de koppeling naar alert of voorstel.
- **Probleem:** aantoonbaarheid voor klanten en auditors; troubleshooting.
- **Hoe:** het PagerDuty Automation Actions Log met tabs Script, Context en Output [5]; EDA audit-log [10]; antwoordwaarden maskeren zoals StackStorm [21].
- **Binnen NEXORA:** uitbreiding van de bestaande audit-log en infrastructuurtijdlijn; append-only via RLS (geen update of delete). Een label "gestart door automatisering", zoals het EDA-label [8].
- **Profiterende modules:** Audit, History-tijdlijn, Global search, Alerts, Reports.
- **Technische afhankelijkheden:** opslag- en retentiebeleid; redactieregels (geen IP-adressen of secrets in de AI-context).
- **Complexiteit:** M.
- **Risico's:** secrets in de output, dus redactie op de agent vóór verzending; groei van de opslag.
- **Prioriteit: P0.** Zonder audit geen verantwoorde uitvoering; NEXORA belooft al "alles geaudit".

### FK-6 Read-only diagnostics op alerts ("Automation Actions light") (P1)
- **Wat:** knoppen op een alert of apparaat zoals "Diagnose verzamelen" (servicestatus, recente eventlog-fouten, schijfgebruik, uptime). De output komt als bijlage op de alert-tijdlijn.
- **Probleem:** engineers moeten nu buiten NEXORA om context verzamelen; de MTTR is hoog.
- **Hoe:**
  - Als PagerDuty: acties gekoppeld aan diensten, contextvariabelen uit de alert, invocation options ("alleen bij open alert") en output terug naar het incident [5].
  - Alleen R0-items (alleen-lezen), dus zonder goedkeuring maar wel met audit.
  - Optioneel een AI-samenvatting van de output (PagerDuty Digest [5]) binnen de bestaande privacy- en quotaregels.
- **Binnen NEXORA:** de eerste "echte" uitvoering, laag risico. Rollen engineer en admin mogen draaien; viewer alleen lezen (vergelijkbaar met de PagerDuty-rollen [5]).
- **Profiterende modules:** Alerts, Monitoring, Inventory, AI-assistent, Topologie.
- **Technische afhankelijkheden:** FK-1, FK-2, FK-5.
- **Complexiteit:** M.
- **Risico's:** ook leesacties kunnen gevoelige data opleveren (eventlogs met gebruikersnamen); belasting op endpoints, dus rate limits.
- **Prioriteit: P1.** Hoogste waarde per risico-eenheid; de eerste trede van de ladder na P0.

### FK-7 Event→voorstel-regels met guardrails ("rulebook-light") (P1)
- **Wat:** de bestaande automatiseringsregels uitbreiden. Een conditie op alert- of monitoringstatus of een inventarisfeit leidt tot een **voorstel** voor een catalogusactie, met vooraf ingevulde parameters. Later, alleen voor R0/R1 en na expliciete opt-in, ook automatische uitvoering.
- **Probleem:** regels maken nu alleen voorstellen of risico's zonder concrete handeling.
- **Hoe:**
  - Structuur uit EDA: bron, conditie, acties, `enabled`, `lock` per object, retries en labels [8][9].
  - Rundeck-webhookregels [2] en Tactical RMM alert-acties [50].
  - Guardrails:
    - Een lock per apparaat (geen parallelle acties).
    - Een quotum per tijdvenster (Kestra quotas [25]).
    - Respect voor onderhoudsvensters.
    - "Alleen bij open alert" [5].
    - Geen fallback naar een andere agent.
    - Een dedup-sleutel.
- **Binnen NEXORA:** evaluatie via de bestaande pg_cron-minuutcyclus; voorstellen in de bestaande wachtrij.
- **Profiterende modules:** Automation, Alerts, Monitoring, Onderhoudsvensters, Risk register.
- **Technische afhankelijkheden:** FK-1, FK-3; voor auto-run FK-2, FK-4, FK-5.
- **Complexiteit:** L.
- **Risico's:**
  - Event-stormen die veel voorstellen of acties genereren; flapping.
  - Auto-remediatie die het werkelijke probleem maskeert.
  - Feedbackloops: een herstart triggert een nieuwe alert, die weer een herstart triggert.
- **Prioriteit: P1.** Hoge waarde; bouwt voort op wat NEXORA al heeft. Auto-run pas na bewezen P0.

### FK-8 Change control op automatiseringen (draft → review → live) (P1)
- **Wat:** wijzigingen aan automatiseringsregels en (org-specifieke) catalogusitems gaan via een draft. Daarna volgt een change request met diff, goedkeuring door een tweede admin, en pas dan live.
- **Probleem:** één admin kan nu een regel aanpassen die later remediatie triggert; wijzigingen aan automatisering zijn zelf een risico.
- **Hoe:** Tines change control (live is read-only, drafts met testcredentials, diff per actie, webhooks bij approve/reject/push, audit) [54]; Kestra draft revisions (triggers draaien de gepubliceerde revisie) [25]; n8n Git en environments [15].
- **Binnen NEXORA:** versietabel per regel; diff-weergave in de dichte "Meetstaat"-stijl; de live-versie is immutable.
- **Profiterende modules:** Automation, Audit, rollen.
- **Technische afhankelijkheden:** FK-3 (hergebruik van de goedkeuringsengine).
- **Complexiteit:** M.
- **Risico's:** frictie voor kleine teams. Bied een optionele instelling per org, met audit van de keuze.
- **Prioriteit: P1.** Wordt essentieel zodra er auto-run komt (FK-7).

### FK-9 Webhooks: inkomende event stream en uitgaande notificaties (P1)
- **Wat:**
  - (a) Eén ondertekend inkomend endpoint per org (event stream) voor alerts uit externe monitoring.
  - (b) Afmaken van de uitgaande notificatie-outbox (e-mail, Teams/Slack-webhook) inclusief "goedkeuring gevraagd".
- **Probleem:** NEXORA is nu een gesloten eiland; goedkeurders worden niet actief gewaarschuwd.
- **Hoe:** EDA event streams (één endpoint, minder open poorten) [10]; Rundeck-webhooks (auth-header die één keer wordt getoond, regenereren, 429 rate limit, debugger) [2]; Zapier-trigger "New Approval Requested" [36]; Kestra `onWait`-notificatie met deeplink [27].
- **Binnen NEXORA:** de inkomende events worden normale NEXORA-alerts of -signalen; HMAC-signering; een debugweergave van ontvangen payloads.
- **Profiterende modules:** Alerts, notificatiebeleid en outbox, Automation, ingest API.
- **Technische afhankelijkheden:** de outbox-sender (gepland), secret-rotatie.
- **Complexiteit:** M.
- **Risico's:** spoofing en replay van webhooks; misbruik als DoS. Daarom signering, timestamp-venster en rate limiting.
- **Prioriteit: P1.** Randvoorwaarde voor bruikbare goedkeuringen (snelheid) en event-integratie.

### FK-10 Compensatie/rollback-metadata per actie (P2)
- **Wat:** catalogusitems declareren een inverse actie en de pre-state die vóór uitvoering wordt vastgelegd (bijvoorbeeld het opstarttype van een service vóór wijziging). "Terugdraaien" is een nieuwe, vooraf ingevulde en goed te keuren run.
- **Probleem:** vrijwel geen IT-automatiseringstool biedt rollback; fouten moeten handmatig worden hersteld.
- **Hoe:** het Temporal-sagapatroon: compensatie registreren vóór de actie, compensaties idempotent, idempotency keys, compensatie niet annuleerbaar [30]. Windmill en Kestra laten de flow vertakken bij deny of timeout [27][43].
- **Binnen NEXORA:** pre-state in het rundossier (FK-5); een knop "Terugdraaien" maakt een voorstel met inverse parameters; niet automatisch.
- **Profiterende modules:** Automation, History-tijdlijn, Audit.
- **Technische afhankelijkheden:** FK-1, FK-2, FK-3, FK-5.
- **Complexiteit:** L.
- **Risico's:** niet alle acties zijn omkeerbaar (een verwijderd bestand); dat moet de catalogus expliciet maken. Een rollback op een gewijzigde toestand kan schade doen, dus eerst een drift-check (FK-4).
- **Prioriteit: P2.** Sterk onderscheidend, maar pas zinvol als er wijzigende acties bestaan.

### FK-11 Geplande runbooks binnen onderhoudsvensters (P2)
- **Wat:** goedgekeurde acties plannen in een onderhoudsvenster, met overlap-policy (overslaan of wachten), een maximale wachttijd en maintenance mode per apparaat.
- **Probleem:** wijzigingen horen buiten kantoortijd en binnen afgesproken vensters.
- **Hoe:** Dagu (overlap skip/all/latest, catch-up) [55]; Power Automate maintenance mode (geen nieuwe runs, maximaal 12 uur in de wachtrij) [41]; Kestra `fallback: WAIT` [26].
- **Binnen NEXORA:** hergebruik van de bestaande onderhoudsvensters; pg_cron plaatst jobs in de wachtrij; jobs verlopen na het venster.
- **Profiterende modules:** Onderhoudsvensters, Alerts (onderdrukking tijdens de run), Automation.
- **Technische afhankelijkheden:** FK-2, FK-3.
- **Complexiteit:** M.
- **Risico's:** een goedkeuring die lang vóór uitvoering is gegeven, terwijl de toestand intussen veranderd is. Daarom een drift-check (FK-4) en een maximale geldigheid van de goedkeuring.
- **Prioriteit: P2.**

### FK-12 AI-voorstel uit de catalogus en HITL (P2)
- **Wat:** de adviserende AI-assistent mag een **catalogusactie met parameters voorstellen** (nooit vrije scripts, nooit uitvoeren). Het voorstel gaat via FK-3/FK-4. De AI vat ook dry-run- en run-output samen.
- **Probleem:** gebruikers willen van advies naar handeling, zonder dat de AI zelf handelt.
- **Hoe:** n8n HITL (de reviewer ziet tool en parameters; de AI krijgt de afwijzing te horen; n8n controleert geen beleid, dus doet NEXORA dat server-side) [17]; PagerDuty AI Digest [5]; Windmill: AI-wijziging als diff vóór deploy [44].
- **Binnen NEXORA:** de AI geeft een gestructureerd voorstel (catalogus-ID plus parameters), dat server-side tegen het schema wordt gevalideerd. Minimale data, geen IP-adressen of hostnamen naar de LLM. Het bestaande quotum (30 per uur) blijft.
- **Profiterende modules:** AI-assistent, Automation, Alerts.
- **Technische afhankelijkheden:** FK-1, FK-3, FK-4.
- **Complexiteit:** M.
- **Risico's:** prompt-injectie via apparaat- of alertdata, die het voorstel stuurt; mitigatie door schema-validatie en menselijke goedkeuring. Automation bias bij goedkeurders.
- **Prioriteit: P2.** Waardevol, maar pas na P0; het risico is beheersbaar omdat de AI alleen voorstelt.

### FK-13 Read-only MCP-server voor NEXORA (P3)
- **Wat:** een MCP-endpoint dat inventaris, alerts, risico's en voorstellen **alleen-lezen** aanbiedt aan MCP-clients van de klant. Opt-in per tool, OAuth, overerving van de gebruikersrol.
- **Probleem:** klanten willen NEXORA-data in hun eigen AI-tools gebruiken.
- **Hoe:** AAP MCP (read-only of read-write, permissies op server- én gebruikersniveau) [12]; n8n instance-level MCP (opt-in, OAuth, revoceerbaar, rechten bij het koppelen) [18]; Zapier (app-allowlist per team) [37].
- **Binnen NEXORA:** tools hergebruiken bestaande queries onder RLS; geen schrijftools in de eerste versie; audit per tool call.
- **Profiterende modules:** Inventory, Alerts, Risk, Global search.
- **Technische afhankelijkheden:** OAuth-provider (SSO staat gepland), rate limits.
- **Complexiteit:** M.
- **Risico's:** data verlaat de tenant richting een externe LLM, wat strijdig kan zijn met NEXORA's dataminimalisatie; prompt-injectie via geretourneerde data; tokenlekkage.
- **Prioriteit: P3.** Experimenteel; markttrend, maar niet essentieel voor de kern.

### FK-14 Externe automatiseringsengines aansturen (P2)
- **Wat:** NEXORA als beslis- en goedkeuringslaag die na goedkeuring een job start in Rundeck, AAP, n8n of Semaphore via hun API of webhook, en het resultaat terugleest.
- **Probleem:** grotere klanten hebben al een engine; NEXORA hoeft dan zelf niets uit te voeren.
- **Hoe:** het PagerDuty-patroon "action → Runbook Automation job by ID met opties" [5]; EDA `run_job_template` [8]; n8n-webhooks en `execute_workflow` [18]; Rundeck-webhooks [2].
- **Binnen NEXORA:** een connector per engine; credentials versleuteld per org; de catalogus krijgt een type "extern".
- **Profiterende modules:** Automation, Audit, Alerts.
- **Technische afhankelijkheden:** FK-3, FK-5, FK-9; secretopslag.
- **Complexiteit:** M per connector.
- **Risico's:** credentials van derden in NEXORA (een aantrekkelijk doelwit); NEXORA kan de dry-run niet garanderen.
- **Prioriteit: P2.** Een strategische optie om waarde te leveren zonder eigen uitvoerrisico; kan zelfs vóór FK-2 komen als de productkeuze "nooit zelf uitvoeren" blijft [Hypothese].

### Samenvatting prioriteiten
| Prio | Kandidaten | Complexiteit |
|---|---|---|
| P0 | FK-1 Catalogus (M), FK-2 Agent-jobkanaal (L), FK-3 Goedkeuring v2 (M), FK-4 Dry-run (M–L), FK-5 Run-audit (M) | samen ca. XL |
| P1 | FK-6 Diagnostics op alerts (M), FK-7 Event→voorstel (L), FK-8 Change control (M), FK-9 Webhooks (M) | |
| P2 | FK-10 Compensatie (L), FK-11 Geplande runbooks (M), FK-12 AI-voorstel (M), FK-14 Externe engines (M/connector) | |
| P3 | FK-13 Read-only MCP (M) | |

Aanbevolen volgorde [Hypothese]: FK-3 → FK-5 → FK-1 → FK-9 (notificaties) → FK-2 en FK-4 samen → FK-6 als eerste echte uitvoering (alleen-lezen) → FK-8 → FK-7.

---

## 6. Bronnen (allemaal geopend in 2026-12)

1. https://docs.rundeck.com/docs/administration/runner/ (pagina bijgewerkt 6-4-2026)
2. https://docs.rundeck.com/docs/manual/webhooks.html
3. https://docs.rundeck.com/docs/administration/security/authorization.html
4. https://github.com/rundeck/rundeck
5. https://docs.pagerduty.com/ai-automation/automation/automation-actions
6. https://www.pagerduty.com/pricing/process-automation/
7. https://www.pagerduty.com/de/pricing/process-automation
8. https://docs.ansible.com/projects/rulebook/en/latest/actions.html
9. https://docs.ansible.com/projects/rulebook/en/latest/rules.html
10. https://www.redhat.com/en/blog/whats-new-event-driven-ansible-part-ansible-automation-platform-25 (⚠ 2 okt 2024)
11. https://developers.redhat.com/articles/2025/10/08/whats-new-ansible-automation-platform-2-6 (8 okt 2025)
12. https://www.redhat.com/en/blog/it-automation-agentic-ai-introducing-mcp-server-red-hat-ansible-automation-platform (2 feb 2026)
13. https://www.redhat.com/en/blog/peeling-back-the-layers-and-understanding-automation-mesh (⚠ 1 aug 2022)
14. https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_checkmode.html
15. https://n8n.io/pricing/
16. https://github.com/n8n-io/n8n
17. https://docs.n8n.io/advanced-ai/human-in-the-loop-tools/
18. https://docs.n8n.io/connect/connect-to-n8n-mcp-server
19. https://docs.n8n.io/hosting/scaling/queue-mode/
20. https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.wait/
21. https://docs.stackstorm.com/inquiries.html
22. https://github.com/StackStorm/st2
23. https://github.com/StackStorm/st2/releases
24. https://kestra.io/pricing
25. https://github.com/kestra-io/kestra
26. https://kestra.io/docs/enterprise/scalability/worker-group
27. https://kestra.io/docs/workflow-components/approvals
28. https://temporal.io/pricing
29. https://docs.temporal.io/workers
30. https://docs.temporal.io/design-patterns/saga-pattern
31. https://github.com/temporalio/temporal
32. https://docs.temporal.io/encyclopedia/workflow-message-passing
33. https://github.com/activepieces/activepieces
34. https://www.activepieces.com/pricing
35. https://zapier.com/pricing
36. https://help.zapier.com/hc/en-us/articles/38733184458765/
37. https://zapier.com/mcp
38. https://www.make.com/en/pricing
39. https://www.microsoft.com/en-us/power-platform/products/power-automate/pricing
40. https://learn.microsoft.com/en-us/power-automate/get-started-approvals (bijgewerkt 29-10-2026)
41. https://learn.microsoft.com/en-us/power-automate/desktop-flows/manage-machines (bijgewerkt 25-11-2026)
42. https://learn.microsoft.com/en-us/power-automate/copilot-overview (bijgewerkt 2-12-2026)
43. https://www.windmill.dev/docs/flows/flow_approval
44. https://github.com/windmill-labs/windmill
45. https://semaphoreui.com/
46. https://github.com/semaphoreui/semaphore
47. https://docs.tacticalrmm.com/
48. https://docs.tacticalrmm.com/howitallworks/
49. https://docs.tacticalrmm.com/functions/automation_policies/
50. https://docs.tacticalrmm.com/functions/alerting/
51. https://docs.tacticalrmm.com/license/ (⚠ licentie uit 2022)
52. https://github.com/Shuffle/Shuffle
53. https://www.tines.com/pricing
54. https://www.tines.com/docs/stories/change-control
55. https://github.com/dagu-org/dagu
56. https://trigger.dev/docs/wait-for-token
57. https://learn.microsoft.com/en-us/powershell/scripting/learn/deep-dives/everything-about-shouldprocess (bijgewerkt 27-5-2026; oorspronkelijk artikel uit 2020)

Geprobeerd maar niet bruikbaar geladen, en daarom niet als bron gebruikt: docs.n8n.io/sustainable-use-license (Page Not Found), de oude readthedocs-URL van ansible-rulebook (404), docs.rundeck.com ruleset- en job-workflows-pagina's ("Redirecting..."), de help-pagina van de Make on-prem agent (redirect naar de homepage) en de Red Hat-pagina over rulebook activations (403).

---

## 7. Open vragen en gaten in dit onderzoek

1. **Zoekbudget uitgeput.** Halverwege raakte het gedeelde WebSearch-budget op. Daardoor ontbreekt:
   - Community-sentiment uit Reddit (r/sysadmin, r/devops, r/selfhosted), Hacker News, Product Hunt, G2 en AlternativeTo.
   - Diepere ontdekking van tools buiten GitHub. Inngest, Hatchet en Prefect zijn niet onderzocht.
2. **Rundeck/PagerDuty:**
   - Retry, error handlers, "Job Retry Failed Nodes" en de Ruleset-workflowstrategie zijn alleen via snippets gezien [Onbevestigd].
   - Of er een ingebouwde approval-stap is: niet gevonden.
   - Prijs van Runbook Automation: niet op de officiële pagina; de bedragen ($59–$125 per gebruiker per maand) komen alleen uit snippets van derden.
3. **Event-Driven Ansible:**
   - Throttling (`once_within`/`once_after`), condition-syntax (`all`/`any`) en het restart policy-detail zijn niet geverifieerd. De activation-pagina gaf 403.
   - De mesh-informatie komt uit een blog van 2022 en moet tegen de AAP 2.6-docs worden gecontroleerd.
   - De AAP-prijs is niet publiek.
4. **Temporal:** dat workers uitgaand verbinden, is een afleiding uit het pollmodel en niet expliciet gedocumenteerd [29]. Een concreet approval-voorbeeld met signals of updates is niet gelezen.
5. **Power Automate:** het netwerkmodel van direct connectivity (uitgaand, welke protocollen) en MCP- of agent-flow-functionaliteit zijn niet geverifieerd.
6. **Make:** het netwerk- en beveiligingsmodel van de on-prem agent is niet geladen; het jaartal van de overgang naar credits ("27 augustus") ontbreekt.
7. **Zapier HITL:** het gedrag bij timeout of afwijzing, of het als task telt en de beslissingshistorie stonden niet op de geopende pagina.
8. **Integratie- en templatetellingen zijn inconsistent bij de vendors zelf:**
   - n8n: 400+ tegenover 1500+ integraties.
   - Make: 3.500+ tegenover >1.000.
   - Activepieces: 280+, 200+ en ~400 MCP-servers.
   - Kestra: alleen "honderden".
   - Shuffle: geen aantal.
   Onafhankelijke verificatie ontbreekt.
9. **Licenties:** de volledige tekst van de n8n Sustainable Use License is niet geladen (alleen de GitHub-samenvatting). De upstream-licenties van ansible-core en ansible-rulebook zijn niet geverifieerd. De EE-voorwaarden van Windmill zijn niet gelezen.
10. **Ontbrekende prijzen:** Windmill, Semaphore UI Pro/Enterprise, Tines betaald, Kestra Cloud/Enterprise en Shuffle; pagina's niet geopend of bedragen niet gepubliceerd.
11. **Productvragen voor het NEXORA-team** (geen onderzoekslacune maar een beslissing):
    - Blijft "NEXORA voert nooit zelf uit" een harde principekeuze? Dan zijn FK-14 (externe engines) en FK-6 alleen via een extern engine de route.
    - Is er bereidheid tot agent-side signering en een lokale allowlist? Dat vraagt sleutelbeheer en een update-proces voor de agent.
    - Hoe gaat FK-3 om met organisaties met één admin (4-ogen onmogelijk)?
    - Moet dry-run verplicht zijn per risicoklasse?
12. **Niet onderzocht:** juridische en compliance-aspecten van remote execution (NIS2, aansprakelijkheid bij MSP-gebruik), en benchmarks of betrouwbaarheidscijfers van de platforms. Windmill publiceert zelf benchmarks [44]; die zijn niet onafhankelijk getoetst.
