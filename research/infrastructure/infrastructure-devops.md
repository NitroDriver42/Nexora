# IT-infrastructuur- en DevOps-platforms: analyse voor NEXORA (stand december 2026)

Onderzoeksdatum: 2026-12-13. Taal: Nederlands; product- en vaktermen in het Engels.

**Legenda bronlabels**
- `[n]`: bron die in dit onderzoek daadwerkelijk is geopend (zie §6, geraadpleegd 2026-12).
- `[Hypothese]`: eigen afleiding of ontwerpvoorstel, niet door een bron bevestigd.
- `[Niet publiek gedocumenteerd]`: gezocht, maar niet gevonden in openbare bronnen.
- `[Onbevestigd]`: alleen gezien in een zoekresultaat-samenvatting of bekend uit algemene vakkennis, en niet geverifieerd in een geopende bron. Behandel dit als "te verifiëren vóór gebruik". Dit label is een aanvulling op de drie gevraagde labels, omdat het eerlijker is dan [Hypothese].
- Datumvlag: `(⚠ >18 mnd: <datum>)` staat bij informatie van vóór ongeveer juni 2025.

---

## 1. Kernsamenvatting

- **De VMware-exit gaat traag, maar raakt veel klanten, dus de mid-market blijft jarenlang gemengd.** In een CloudBolt-survey (jan. 2026, n=302, Noord-Amerika, ≥1.000 medewerkers) had slechts 4% VMware volledig vervangen, terwijl 86% het gebruik actief afbouwt [29]. In een door Rimini Street gesponsorde survey (n=269) overweegt 90% alternatieven vanwege licentiekosten en 60% een multi-hypervisorstrategie [28]. vSphere 8 is end-of-life op 11-10-2027 [3]. **Gevolg voor NEXORA [Hypothese]:** klanten draaien tegelijk vSphere, Proxmox, Hyper-V en/of XCP-ng. Een leverancier-neutrale, read-only inventaris die hypervisors, containers en cloud in één topologie toont, vult precies NEXORA's grootste gat (geen hypervisor-, container- of cloudintegraties).
- **Read-only toegang voor derden is bijna overal gedocumenteerd:**
  - Proxmox: rol PVEAuditor plus API-tokens met privilege separation en verloopdatum [2].
  - Kubernetes: ClusterRole `view`, bewust zonder Secrets [5].
  - OpenStack: rol `reader` plus application credentials met access rules en verloopdatum [16][34].
  - Nomad: default-deny ACL [17].
  - Azure: `read`-rechten voor Resource Graph [25].
  - Portainer: rollen Helpdesk en Read-only, maar alleen in Business Edition [42].
  - vSphere: kent een Read-only-rol [Onbevestigd]. Custom rollen zijn via de VCF 9-autorisatie-API's te automatiseren [47].
- **Relaties worden op twee manieren gemodelleerd:**
  - expliciet als graaf: AWS Config-relaties [26], Kubernetes-`ownerReferences` [6], Backstage-relaties [24], de Pulumi Context API [15];
  - impliciet via tags, labels en pools [57][9].

  NEXORA zou getypeerde relaties moeten opslaan, met bron en betrouwbaarheid erbij [Hypothese].
- **Drift betekent "gewenst vs. waargenomen" en draait op een schema.** HCP Terraform doet dit met periodieke speculative plans [12], Spacelift met proposed runs op cron, alleen op private workers [18]. env0 geeft daarnaast een "Drift Risk" voor niet-eigen IaC, afgeleid uit audit logs [45]. Voor NEXORA vertaalt dit zich naar: goedgekeurde baseline vs. waargenomen inventaris, met findings en goedkeuringsvoorstellen en zonder remote remediation [Hypothese].
- **AI-agents met een goedkeuringsstap worden de norm:** Docker Gordon ("Gordon proposes. You decide.") [51], Rancher Liz [43], Pulumi Neo [14]. NEXORA's adviserende, privacy-minimale aanpak kan zich daarin onderscheiden [Hypothese].
- **Advies:**
  - **P0:** (1) een connector-framework met credential-kluis dat op de on-prem collector draait; (2) een Proxmox VE-connector; (3) een gelaagd resourcemodel host → VM → container → service.
  - **P1:** vSphere-connector, identiteitsreconciliatie, driftstatus, wijzigingshistorie, webhook-ingest, capaciteits- en update-overzicht, lifecycle-risico's en Azure Resource Graph.

---

## 2. Platformanalyses

### 2.1 Proxmox VE (+ Proxmox Datacenter Manager): meest relevant

1. **Naam:** Proxmox Virtual Environment (VE). Het centrale beheer heet Proxmox Datacenter Manager (PDM).
2. **Website:** proxmox.com.
3. **Categorie:** open-source servervirtualisatie: KVM/QEMU-VM's plus LXC-containers, HCI met Ceph/ZFS [1].
4. **Doelgroep:** MKB, mid-market, hosters en homelab. Wordt genoemd als VMware-alternatief naast Nutanix AHV, OpenShift Virtualization, Harvester en OpenStack [29].
5. **Belangrijkste functionaliteiten:**
   - **VE 9.3 (25-11-2026):**
     - basis: Debian Trixie 13.8, kernel 7.0, QEMU 11.1, LXC 7.0, ZFS 2.4, Ceph Tentacle 20.2.5;
     - storage: SAN-view voor shared LVM/multipath, storagetype NVMe-over-Fabrics;
     - netwerk: SDN-VRF, WireGuard-fabrics-status, SDN-VNets in resource pools;
     - HA: maintenance mode in de UI, negatieve node-affinity;
     - **unieke guest-identifiers die migraties, restores en rollbacks overleven**;
     - beheer: clusterbrede API-tokenpolicies, en gestructureerde views voor System Log, API Access Log en APT History [1].
   - **VE 9.2:** dynamic load balancer [1].
   - **VE 9.0:** privilege VM.Monitor verwijderd, VM.Replicate toegevoegd, GlusterFS-support geschrapt, cgroupv1 geschrapt [1].
6. **Onderscheidend:**
   - VM's en containers in één cluster, met Ceph geïntegreerd [1].
   - De roadmap noemt expliciet "drift detection", "auto-tagging", "audit logs", "webhooks", "deletion protection", health checks en een "cluster-wide operations center" [1]. Proxmox schuift dus zelf richting de functies die NEXORA overweegt.
7. **Architectuur:**
   - Debian-basis en corosync-cluster: Sys.Audit dekt "Corosync cluster config" [2].
   - Configuratie onder `/etc/pve` (o.a. `/etc/pve/priv/shadow.cfg`) [2].
   - Langetermijnplan: Perl-componenten naar Rust, web-UI van ExtJS naar Yew [1].
   - PDM 1.0 (4-12-2025): Rust-stack, Yew-UI, Debian 13.2 [39].
   - PDM moet elke remote direct kunnen bereiken; reverse proxies worden niet ondersteund en een tunnel (WireGuard/OpenVPN) wordt aangeraden [Onbevestigd].
8. **API en integratie:**
   - REST-API (`/api2/json`, poort 8006 [Onbevestigd]).
   - **`/cluster/resources`** geeft in één call alle clusterobjecten. Type-enum: `node | storage | pool | qemu | lxc | openvz | sdn`. Een patch van november 2025 voegt `network` toe (met `network_type` fabric/zone); `node` is gevuld voor node, storage, qemu en lxc [32]. Of die patch is uitgerold, is niet bevestigd [Onbevestigd].
   - **API-tokens:**
     - header `PVEAPIToken=USER@REALM!TOKENID=UUID`;
     - privilege separation standaard aan (effectief recht = doorsnede van user- en tokenrechten);
     - optionele verloopdatum;
     - secret eenmalig getoond;
     - geen toegang tot console-endpoints;
     - clusterbrede policy kan verloop afdwingen met `max-lifetime` [2].
   - **Rollen:** **PVEAuditor** "has read only access". Audit-privileges: Sys.Audit, VM.Audit, Datastore.Audit, SDN.Audit, Pool.Audit [2].
   - **Realms:** PAM, PVE, LDAP, AD en OpenID Connect, plus TFA (TOTP, WebAuthn, recovery keys) [2].
   - **Notificaties:**
     - targets: sendmail, SMTP, Gotify en **webhook** (POST/PUT/GET, Handlebars-templating van URL, headers en body, `secrets` in een root-only bestand);
     - events: `package-updates`, `fencing`, `replication`, `multipath`, `vzdump` (backup ok/fout) en `system-mail` [50].
9. **Dashboard en UX:**
   - Vier zones: header (zoekbalk, Create VM/CT), resource tree, content panel en logpaneel met recente taken [57].
   - Boomweergaven: **Server View** (per node), **Folder View** (per type), **Pool View** en **Tag View** [57].
   - Tags staan in de boom en de statusregel, met styling en toegangsbeleid per datacenter [57].
   - PDM: globaal dashboard met geaggregeerde CPU/RAM/storage-I/O, **lokale cache met de laatst bekende staat bij offline remotes**, custom views op remote/type/tag met RBAC, zoeken "inspired by query languages like those used in Elasticsearch and GitHub", centraal update-paneel, cross-cluster live migration en centrale taakhistorie [39].
10. **Automatisering:**
    - HA-regels en dynamic load balancer [1]; geplande backups met notificaties [50].
    - Roadmap: generieke scheduler (snapshots, power schedules, rolling maintenance), bulk-edits en mass deployment [1].
11. **AI:** geen beheer-AI gevonden [Niet publiek gedocumenteerd].
12. **Licentie:** PDM is AGPLv3 [39]. VE is AGPLv3 [Onbevestigd].
13. **Prijs** (gezien 2026-12, per CPU-socket per jaar, excl. btw) [4]:

    | Tier | Prijs | Support |
    |---|---|---|
    | Community | €120 | geen tickets |
    | Basic | €370 | 3 tickets, 1 werkdag |
    | Standard | €550 | 10 tickets, 4 uur; 24/7 "by end of 2026" |
    | Premium | €1.100 | onbeperkt, 2 uur; 24/7 vanaf 19-10-2026 |

    PDM zit volgens de prijspagina bij Basic en hoger [4]. Toegang tot de PDM-enterprise-repo vereist dat ≥80% van de remotes een Basic+-subscription heeft [Onbevestigd].
14. **Sterke punten:**
    - fijnmazige privileges en least-privilege-tokens met verloop [2];
    - één inventaris-endpoint [32];
    - tags en pools [57][2];
    - webhook-notificaties [50];
    - lage kosten [4].
15. **Beperkingen:**
    - Veel installaties zijn verouderd: volgens runZero (via OpenSourceForU, 4-11-2025) draaien de meeste op 8.0.3–8.4.13, en VE 8 had support tot juni 2026 [30].
    - Drift detection, audit logs en webhooks voor grootschalig beheer staan nog op de roadmap [1].
    - PDM vereist directe netwerkbereikbaarheid [Onbevestigd].
16. **Interessant voor NEXORA:**
    - PVEAuditor + privsep-token met verloopdatum als standaard onboarding.
    - `/cluster/resources` als goedkope volledige sync.
    - Guest-ID's die migraties overleven als stabiele sleutel voor deduplicatie [1].
    - Webhook-target naar het NEXORA-ingest-endpoint voor backup-, fencing- en replicatiefouten [50].
    - Het PDM-patroon "laatst bekende staat + offline-indicator" [39].
    - Een Tag View-achtige groepering in de topologie [57].
    - EOL- en verouderingsfindings [30].
17. **Bronnen:** [1][2][4][29][30][32][39][50][57].

### 2.2 VMware vSphere / vCenter (Broadcom, VCF/VVF)

1. **Naam:** VMware vSphere (ESXi + vCenter). Wordt verkocht binnen VMware Cloud Foundation (VCF) en vSphere Foundation (VVF) [3].
2. **Website:** vmware.com / developer.broadcom.com.
3. **Categorie:** enterprise-servervirtualisatie en private cloud.
4. **Doelgroep:** enterprise en (historisch) mid-market. Gartner schat dat het VMware-marktaandeel daalt van ~70% (2024) naar ~40% (2029) (via heise, 27-2-2026) [29].
5. **Belangrijkste functionaliteiten (volgens API-categorieën, vSphere Automation API 9.1)** [9]:
   - Cluster, Host, Datacenter, Datastore, Folder, Resource Pool, Network;
   - VM (hardware, Guest Identity, Guest Networking, Power, Tools);
   - Tagging (Categories, Tags, **Associations**);
   - Storage Policies;
   - Namespace Management/Supervisor (Kubernetes);
   - Authorization (Permissions, Privileges, Roles);
   - Capacity Usage, Topology, Utilization.
6. **Onderscheidend:** veel guest-informatie via VMware Tools (Guest Identity/Networking) [9]; geïntegreerde Supervisor-namespaces [9].
7. **Architectuur:**
   - ESXi-hosts worden beheerd door vCenter.
   - VCF 9 levert een OpenAPI-spec (`vcenter.yaml`).
   - API-calls gebruiken een sessietoken dat eerst via een sessie-endpoint wordt aangemaakt [47].
8. **API en integratie:**
   - vSphere Automation REST API [9]. Globale autorisatie-API's sinds VCF 9.0: privileges, rollen, permissies en GlobalAcl [47].
   - SDK's: PowerCLI (gegenereerd; nog geen high-level cmdlets voor autorisatie), Python en Java [47].
   - De ingebouwde **Read-only-rol** bestaat. Een custom rol bevat minimaal `System.Anonymous`, `System.View` en `System.Read` [Onbevestigd].
   - Derde partijen (bijv. AWS-discoverytools) vragen Read-only op root, datacenter, cluster, hosts en VM-mappen [Onbevestigd].
   - In 2024 kon een read-only user sommige endpoints niet aanroepen; extra leesprivileges waren nodig [Onbevestigd] (⚠ >18 mnd: 2024).
   - Daarnaast bestaat de oudere Web Services/SOAP-API met PropertyCollector [Onbevestigd].
9. **Dashboard en UX:** vSphere Client met inventarisweergaven (Hosts & Clusters, VMs & Templates, Storage, Networking) [Onbevestigd].
10. **Automatisering:** PowerCLI/SDK's [47]; Lifecycle (LCM, Ovf, Deployment-API's) [9].
11. **AI:** geen beheer-AI-assistent gevonden in geopende bronnen [Niet publiek gedocumenteerd].
12. **Licentie:** commercieel en proprietary.
13. **Prijs en licentie** (bron gepubliceerd 28-9-2026, gezien 2026-12) [3]:
    - Perpetual-licenties niet meer te koop sinds eind 2023; alleen subscription ("Stop paying and the hosts stop being managed").
    - Per core, met minimaal 16 cores per socket.
    - Een 72-core-minimum per orderregel werd aangekondigd op 28-3-2025 en rond 10-4-2025 ingetrokken (⚠ >18 mnd).
    - Catalogus teruggebracht van >160 producten naar VVF en VCF. vSphere Standard end-of-sale op 31-7-2025.
    - VVF sinds december 2025 in meerdere EMEA-landen ingetrokken.
    - In september 2026 werd een terugkeer van vSphere Standard gemeld (subscription, per core, prijs onbekend).
    - Gratis ESXi kwam terug in april 2025 (8.0U3e, alleen non-production, max. 8 vCPU per VM, geen vCenter).
    - vSphere 8 EOL op 11-10-2027.
    - CISPE/ECCO claimden in mei 2025 kostenstijgingen van 8–15× (⚠ ~19 mnd) [28].
    - CloudBolt: 59% zag een stijging van 25–49% en 14% een stijging van >100%; uitschieters van 350–700% [29].
    - Officiële lijstprijzen: [Niet publiek gedocumenteerd].
14. **Sterke punten:** rijk, versioneerd API-model inclusief tag-associaties, guest-inzicht en autorisatie-API [9][47].
15. **Beperkingen:** licentiekosten en -onzekerheid [3][28][29]. De VDDK is niet meer publiek downloadbaar, wat migratie- en back-uptools raakt [Onbevestigd].
16. **Interessant voor NEXORA:**
    - Read-only service-account met propagatie.
    - VM → host → cluster → datacenter plus datastore- en netwerkrelaties.
    - Tags en categorieën als groepering [9].
    - Guest Identity/Networking voor matching met agentdata [9].
    - Een **"migratiecockpit"** die vSphere- en Proxmox-inventaris naast elkaar toont [Hypothese].
    - Een EOL-finding voor vSphere 8 [3].
17. **Bronnen:** [3][9][28][29][47].

### 2.3 Kubernetes

1. **Naam:** Kubernetes (CNCF).
2. **Website:** kubernetes.io.
3. **Categorie:** container-orkestratie en clusterbeheer.
4. **Doelgroep:** platform- en DevOps-teams. In het MKB vaak via managed diensten of distributies zoals K3s of RKE2 [Hypothese].
5. **Belangrijkste functionaliteiten:**
   - v1.36 "Haru" (22-4-2026) [56]: VolumeGroupSnapshot GA, fine-grained kubelet API-autorisatie GA, User Namespaces GA, PSI-metrics GA, In-Place Vertical Scaling op pod-niveau (bèta), DRA-updates, deprecatie van Service ExternalIPs.
   - Of v1.37 al uit is, is niet geverifieerd [Onbevestigd].
6. **Onderscheidend:** een declaratief, uniform API-object-model met labels/selectors én `ownerReferences` (Deployment → ReplicaSet → Pod; Service ↔ EndpointSlice) [6].
7. **Architectuur:** API-server als enig toegangspunt. Watch-geschiedenis standaard 5 minuten bij etcd 3 [38].
8. **API en integratie:**
   - **RBAC.** De standaard-ClusterRole **`view`**: "read-only access to see most objects … does not allow viewing Secrets", omdat dat ServiceAccount-credentials zou blootgeven (privilege-escalatie). Roles en RoleBindings zijn ook niet zichtbaar. Uitbreiding via het label `aggregate-to-view` [5].
   - **Change detection:**
     - list + watch met `resourceVersion`;
     - bij `410 Gone`: cache legen, opnieuw listen en vanaf de nieuwe `resourceVersion` verder watchen;
     - `BOOKMARK`-events (niet gegarandeerd);
     - paginering met `limit`/`continue` (continue-token verloopt na ~5 min);
     - **`as=PartialObjectMetadata`** levert alleen `metadata` zonder spec/status [38].
   - **Relaties:** `ownerReferences` alleen binnen dezelfde namespace, met `blockOwnerDeletion` [6].
9. **Dashboard en UX:** geen standaard-UI in de kern. UX komt van Rancher, Portainer en dergelijke [Hypothese].
10. **Automatisering:** controllers en reconcile-loops (het desired-state-principe) [6].
11. **AI:** niet in de kern [Niet publiek gedocumenteerd].
12. **Licentie:** Apache 2.0 [Onbevestigd].
13. **Prijs:** gratis; kosten zitten in managed diensten en distributies.
14. **Sterke punten:** uniforme API, efficiënte watch-semantiek en een expliciet eigendomsmodel [6][38].
15. **Beperkingen:** `view` mist Secrets, Roles en RoleBindings, waardoor een volledige RBAC-audit meer rechten vergt [5]. Cross-namespace-eigendom is niet toegestaan [6].
16. **Interessant voor NEXORA:**
    - Connector met ServiceAccount + `view`.
    - Metadata-only fetches voor dataminimalisatie [38].
    - `ownerReferences` als relatiebron.
    - Watch voor bijna-realtime updates en live updates in NEXORA [Hypothese].
17. **Bronnen:** [5][6][38][56].

### 2.4 Portainer

1. **Naam:** Portainer (Community Edition / Business Edition).
2. **Website:** portainer.io.
3. **Categorie:** container-managementplatform voor Docker, Swarm, Kubernetes en Edge.
4. **Doelgroep:** MKB- en enterprise-IT, industrie en IoT-edge (aparte "Industrial & IoT"-prijzen) [8].
5. **Belangrijkste functionaliteiten (2.45 LTS)** [52]:
   - governancebeleid: banner- en wijzigingsbevestiging, Pod Security Standards, NetworkPolicy, Docker-cleanup;
   - **alerting GA** (multi-severity, Kubernetes-regels voor etcd, API server, certificaatverloop en NotReady-nodes; Slack/e-mail/Teams);
   - observability-policy met OneUptime;
   - onboarding van KubeSolo-edge via de Edge Agent;
   - GitOps-dashboard, GPU-view, en een officiële **Terraform-provider**.
6. **Onderscheidend:** één UI voor Docker, Swarm, Kubernetes en Edge met een fijnmazig rollenmodel [42][52].
7. **Architectuur:** Portainer-server plus agents/Edge Agent per environment [52]. Details: [Onbevestigd].
8. **API en integratie:**
   - Per gebruiker een access token in header `X-API-Key`, met **"the same level of access"** als de gebruiker.
   - Token eenmalig zichtbaar; aanmaken vereist het wachtwoord opnieuw.
   - Tokens uit een kubeconfig mogen alleen Kubernetes-proxy-calls doen [7].
   - **Rollen (BE):** Environment administrator, Edge administrator, Operator, **Helpdesk** (read-only, geen console), Namespace Operator, Standard User, **Read-Only User** en Administrator. "Portainer Business Edition comes with Role-Based Access Control (RBAC) features" [42].
9. **Dashboard en UX:** environments als bovenste niveau, daaronder stacks, containers, volumes en namespaces [7][52].
10. **Automatisering:** GitOps en edge stacks, Terraform-provider en Docker-cleanup-policy [52].
11. **AI:** niet gevonden [Niet publiek gedocumenteerd].
12. **Licentie:** CE is open source (zlib) [Onbevestigd]; BE is commercieel.
13. **Prijs** (gezien 2026-12) [8]:
    - Starter $1.045/jr (5, 10 of 15 nodes, ≤16 vCPU per node);
    - Scale $2.095/jr (5–25 nodes, ≤24 vCPU per node, 9×5 support);
    - Enterprise op maat;
    - "Start free: 3 nodes", en een trial van 15 nodes voor 45 dagen.
14. **Sterke punten:** helder rollenmodel met expliciete read-only-rollen [42]; eenvoudige API-keys [7].
15. **Beperkingen:** read-only-rollen alleen in BE [42]. Bij CE erft een token de rechten van de (vaak admin-)gebruiker [7][Hypothese].
16. **Interessant voor NEXORA:**
    - Container-inventaris via de Portainer-API met een dedicated Helpdesk- of Read-only-gebruiker.
    - Alertingregels als inspiratie (certificaatverloop, NotReady-nodes) [52].
17. **Bronnen:** [7][8][42][52].

### 2.5 Rancher (SUSE Rancher Prime)

1. **Naam:** SUSE Rancher Manager; commercieel als Rancher Prime.
2. **Website:** rancher.com / suse.com.
3. **Categorie:** multi-cluster Kubernetes-beheer.
4. **Doelgroep:** enterprise- en platformteams.
5. **Belangrijkste functionaliteiten:**
   - centraal beheer van downstream-clusters, GitOps met Fleet [44];
   - integratie met SUSE Virtualization (Harvester), met "Fully integrated Rancher management" [49].
6. **Onderscheidend:** **Liz**, de AI-assistent (24-3-2026): een multi-agent "AI crew" (Security, Observability, Rancher Platform Management, SUSE Linux Enterprise, Application Collection) met een router. Externe MCP-servers worden "full crew member"; agents zijn per stuk aan of uit te zetten; beschikbaar voor Prime-klanten [43]. Een AI-first Rancher CLI is open beta (nov. 2026) [Onbevestigd].
7. **Architectuur:** Rancher-server plus agents in de downstream-clusters [Onbevestigd]. Laatste stabiele release volgens GitHub: v2.16.0 [58].
8. **API en integratie:**
   - Globale rollen: Administrator, Standard User, User-Base.
   - Custom GlobalRoles met `inheritedClusterRoles`, met de waarschuwing dat dit "excessive permissions" kan geven [44].
   - De Project Read Only-rol is een ClusterRole (bereik over projecten) [Onbevestigd]. Een custom read-only GlobalRole kan `projects-view` erven [Onbevestigd].
   - API-keys per gebruiker (self-managed) [Onbevestigd].
9. **Dashboard en UX:** clusterlijst met per cluster projecten en namespaces [Onbevestigd].
10. **Automatisering:** Fleet-GitOps [44]; AI-acties met menselijke goedkeuring [Onbevestigd].
11. **AI:** Liz (zie punt 6) [43].
12. **Licentie:** Apache 2.0 [58]; Prime is een subscription.
13. **Prijs:** Rancher Prime-prijzen [Niet publiek gedocumenteerd].
14. **Sterke punten:** volwassen multi-cluster-RBAC en een AI-ecosysteem via MCP [43][44].
15. **Beperkingen:** de rolmapping is complex, met een risico op te ruime rechten [44].
16. **Interessant voor NEXORA:** Rancher is één API-ingang naar alle clusters van een klant [Hypothese]. Ook interessant: het patroon van een MCP-uitbreidbare assistent met agents die per stuk aan of uit kunnen [43].
17. **Bronnen:** [43][44][49][58].

### 2.6 Docker (Engine, Desktop, Hub, Scout, Gordon)

1. **Naam:** Docker Engine, Docker Desktop, Docker Hub, Docker Scout en Gordon (AI).
2. **Website:** docker.com.
3. **Categorie:** container-runtime, developer-tooling en registry.
4. **Doelgroep:** ontwikkelaars, DevOps en container-hosts in productie.
5. **Belangrijkste functionaliteiten:**
   - Engine REST-API voor containers, images, netwerken en volumes [10] (objectlijst [Onbevestigd]).
   - Scout: lokale kwetsbaarheidsanalyse (Personal), policies en alerting (Team) [11].
   - Docker Hardened Images (Community gratis; Select vanaf $5k per repo) [11].
6. **Onderscheidend:**
   - **Gordon** is GA sinds 19-5-2026 (Desktop 4.74+, CLI `docker ai`).
   - Gordon leest logs, images, Compose-bestanden en de werkmap.
   - "Every shell command, every file modification, every Docker operation is shown to you before it runs"; permissies zijn session-scoped; auto-approve is optioneel [51].
7. **Architectuur:**
   - De daemon draait als root, tenzij rootless mode actief is.
   - De API zit standaard op een Unix-socket.
   - Remote toegang alleen via TLS ("Exposing the daemon API over HTTP without TLS is not permitted") of SSH [33].
8. **API en integratie:**
   - Engine-API versie 1.57 (Engine 29.10); minimaal 1.40 voor 29.x.
   - Versioneerbaar via URL (`/v1.57/...`), met version negotiation op "best effort" [10].
   - **Geen ingebouwd read-only-rollenmodel op de Engine-API:** "only trusted users should be allowed to control your Docker daemon" [33]. Socket-toegang staat dus gelijk aan roottoegang [Hypothese, afgeleid uit 33].
9. **Dashboard en UX:** Desktop-UI met containerlijst, en Gordon contextueel (bijv. bij een container die niet start) [51].
10. **Automatisering:** Compose; Gordon voert acties uit na goedkeuring [51].
11. **AI:** Gordon is gratis met limieten; Gordon Plus kost $20/mnd [51].
12. **Licentie:** Engine/Moby is open source; het Desktop-abonnement is verplicht voor organisaties met ≥250 medewerkers **of** ≥$10M omzet (gratis alleen bij "fewer than 250 employees AND less than $10 million"), en ook voor overheden [41].
13. **Prijs** (per gebruiker per maand, gezien 2026-12) [11]:
    - Personal $0;
    - Pro $9 jaarlijks / $11 maandelijks;
    - Team $15 / $16 (max. 100 gebruikers; Hub-RBAC, audit logs);
    - Business $24 (alleen jaarlijks; SSO, SCIM, Enhanced Container Isolation).
14. **Sterke punten:** een de-facto-standaard-API [10]; een AI-agent met een duidelijk goedkeuringsmodel [51].
15. **Beperkingen:** geen granulair read-only toegangsmodel op de Engine [33]. Een licentierisico voor Desktop in grotere organisaties [41].
16. **Interessant voor NEXORA:**
    - Containerinventaris via een read-only proxy, of liever via Portainer of Komodo [Hypothese].
    - Een **licentie-compliance-finding** voor Docker Desktop op Windows-endpoints die de NEXORA-agent al inventariseert (software-inventaris + organisatiegrootte) [Hypothese, op basis van 41].
    - Gordons goedkeuringsmodel als UX-referentie voor NEXORA's automation-voorstellen [51].
17. **Bronnen:** [10][11][33][41][51].

### 2.7 Terraform / HCP Terraform / OpenTofu

1. **Naam:** HashiCorp Terraform (CLI), HCP Terraform (SaaS), Terraform Enterprise (self-managed) en de fork OpenTofu.
2. **Website:** developer.hashicorp.com/terraform; opentofu.org.
3. **Categorie:** Infrastructure as Code en IaC-orkestratie.
4. **Doelgroep:** platform- en DevOps-teams, van MKB tot enterprise.
5. **Belangrijkste functionaliteiten:**
   - **Terraform Search** (GA in Terraform 1.14, blog van 1-12-2025): `list`-blokken in `.tfquery.hcl`, `terraform query` zoekt *unmanaged* resources en genereert resource- en importblokken (`-generate-config-out`). HCP Terraform heeft een "Search & Import"-UI. Bij de lancering was het beperkt tot "a select group of resources within the AWS Terraform provider" [48].
   - **Health assessments** (HCP): drift detection en continuous validation (zie punt 10).
6. **Onderscheidend:** het grootste provider-ecosysteem [Onbevestigd], en de state als expliciet "desired/known"-model [35].
7. **Architectuur:**
   - De state bevat per resource een `address` ("opaque") en `provider_name`.
   - De plan-JSON bevat `resource_drift` ("changes Terraform detected when it compared the most recent state to the prior saved state") en `relevant_attributes`.
   - Afhankelijkheden blijken uit `references` in expressies [35].
8. **API en integratie:** HCP Terraform-API, run tasks, agents en notificaties [12][40].
9. **Dashboard en UX:** per workspace een Health-tab met **Drift** (aantal resources vs. gedrifte resources, voorgestelde wijzigingen) en **Continuous validation** (geslaagde en gefaalde checks) [12].
10. **Automatisering (drift):**
    - HCP maakt een *speculative plan*; volgende run = interval na de laatste apply of assessment.
    - Assessments onderbreken nooit runs.
    - Ze pauzeren na een gefaalde run.
    - "Drift detection does not detect state drift" (daarvoor is er refresh-only).
    - Continuous validation evalueert pre- en postconditions en `check`-blokken, met kans op false positives.
    - Vereist Standard of Premium [12].
11. **AI:** in de geopende bronnen geen AI-functies voor drift of inventaris gevonden [Niet publiek gedocumenteerd].
12. **Licentie:**
    - Terraform valt onder de BSL; HashiCorp is overgenomen door IBM [Onbevestigd].
    - OpenTofu is MPL 2.0, Linux Foundation, CNCF Sandbox sinds 23-4-2025, en had ">10 miljoen downloads" in oktober 2026 [Onbevestigd].
13. **Prijs** (gezien 2026-12) [13][40]:
    - HCP Terraform per *resource under management*: Essentials vanaf $0,10/mnd ($0,00013/uur), Standard $0,47 ($0,00064/uur), Premium $0,99 ($0,00135/uur).
    - Terraform Enterprise en HCP Europe op maat.
    - **Free tier:** tot 500 managed resources en onbeperkt gebruikers, met SSO, Sentinel/OPA, run tasks en agents. Het legacy Free-plan is EOL sinds 31-3-2026 [40].
14. **Sterke punten:** volwassen drift- en validatiemodel; zoeken en importeren van unmanaged resources [12][48].
15. **Beperkingen:** drift detection alleen in betaalde edities [12]; Search had bij de lancering een beperkte providerdekking [48]; licentie-onzekerheid rond de BSL [Onbevestigd].
16. **Interessant voor NEXORA:**
    - De state-JSON als "gewenste staat"-bron (read-only import).
    - Het driftalgoritme (interval, pauze bij fout, geen onderbreking van gebruikersacties).
    - De begrippen "managed vs. unmanaged" als inventarisstatus.
17. **OpenTofu-specifiek:**
    - 1.12.0 (14-5-2026): dynamische `prevent_destroy`, `lifecycle { destroy = false }` (uit state halen zonder destroy), `-json-into=FILE`, checksums voor alle platforms, en WinRM-provisioners deprecated [53].
    - 1.11 bracht ephemeral resources, write-only-attributen en de meta-argument `enabled` [Onbevestigd].
18. **Bronnen:** [12][13][35][40][48][53].

### 2.8 Pulumi

1. **Naam:** Pulumi (IaC in algemene programmeertalen) en Pulumi Cloud.
2. **Website:** pulumi.com.
3. **Categorie:** IaC-, discovery- en governanceplatform.
4. **Doelgroep:** ontwikkelaars- en platformteams.
5. **Belangrijkste functionaliteiten:**
   - **Discovery & governance** (de vroegere "Insights"-pagina): cloudaccounts scannen ("discover all infrastructure resources"), zoeken met gestructureerde query's of **natuurlijke taal**, Visual Import naar IaC, export naar CSV of REST.
   - Policy packs (CIS, HITRUST, NIST, PCI DSS, ISO 27001, CMMC), preventief of in audit-modus over gevonden resources.
   - De **Context API** met "graph queries" naar dependencies, ownership, consumers en change impact.
   - Customer-managed runners voor scans [15].
6. **Onderscheidend:** de graafquery-API voor impact en eigenaarschap [15].
7. **Architectuur:** SaaS met optionele eigen runners [15]. Self-hosting alleen in Enterprise (met Platinum-support) [14].
8. **API en integratie:** REST-API, webhooks en OIDC (Essentials) [14][15].
9. **Dashboard en UX:** resource-zoekfunctie en policy-findings met remediatie-voortgang en compliancetrends [15].
10. **Automatisering:** Deployments, geplande deployments, drift detection (Pro), TTL-stacks [14].
11. **AI:** Neo code reviews en Pulumi Agents (Essentials+), BYO-modelkey voor Agents (Enterprise) [14]; NL-zoeken [15].
12. **Licentie:** de IaC-engine is open source (Apache 2.0) [Onbevestigd]; Pulumi Cloud is commercieel.
13. **Prijs** (gezien 2026-12) [14]:
    - Free: 1 gebruiker.
    - Essentials $40/mnd: 40 credits, ≤500 resources, $0,00025 per resource-uur.
    - Pro $400/mnd: ≤2.000 resources, vanaf $0,0005 per resource-uur; SSO, drift detection, audit logs.
    - Enterprise op maat: SCIM, conformance packs, self-hosted.
14. **Sterke punten:** discovery + graaf + policy in één product [15].
15. **Beperkingen:** welke clouds en welke read-only credentials voor discovery nodig zijn, stond niet op de geopende pagina [Niet publiek gedocumenteerd in geopende bron].
16. **Interessant voor NEXORA:**
    - Een impactquery-API op de topologiegraaf.
    - Policy-audit over ontdekte resources als bron voor findings.
    - NL-zoeken (privacy-arm) als uitbreiding van de bestaande AI-assistent [Hypothese].
17. **Bronnen:** [14][15].

### 2.9 HashiCorp Nomad

1. **Naam:** HashiCorp Nomad (Community/Enterprise).
2. **Website:** developer.hashicorp.com/nomad.
3. **Categorie:** workload-orkestratie (containers, binaries, VM's [Onbevestigd]).
4. **Doelgroep:** teams die een eenvoudiger alternatief voor Kubernetes zoeken [Hypothese].
5. **Belangrijkste functionaliteiten:**
   - 2.0.0 (21-4-2026) stapt over op IBM's Version-Modification-Fix-model: V in april (nieuwe lifecycle), M in oktober (features), F maandelijks.
   - Raft-migratie van BoltDB naar WAL.
   - 2.0.x-patches t/m 2.0.7 (17-9-2026) met o.a. `max_run_duration`, een agent-reload-API en extra claims voor workload identity [31].
6. **Onderscheidend:** eenvoudige architectuur; workload identity als JWT [17].
7. **Architectuur:** servers, clients, regio's; globale vs. lokale tokens [17].
8. **API en integratie:**
   - ACL met policies, rollen en capabilities.
   - **Default-deny** ("No permissions are granted by default").
   - Tokens met Accessor- en Secret-ID in header `X-Nomad-Token`.
   - Management-tokens zijn "effectively root".
   - Een read-only policy die "list and inspect" maar niet "submit" toestaat, is mogelijk.
   - SSO via OIDC/JWT-binding rules [17].
9. **Dashboard en UX:** web-UI [Onbevestigd].
10. **Automatisering:** job-specs en de scheduler [31].
11. **AI:** niet gevonden [Niet publiek gedocumenteerd].
12. **Licentie:** Community Edition valt onder de BSL, met 2 jaar backports vanaf 2.0.0 [46].
13. **Prijs:** Nomad Enterprise op de HashiCorp-prijspagina zonder prijs [13] [Niet publiek gedocumenteerd].
14. **Sterke punten:** helder default-deny-ACL-model [17].
15. **Beperkingen:** BSL-licentie [46]; kleiner ecosysteem [Hypothese].
16. **Interessant voor NEXORA:** een lage prioriteit in het MKB [Hypothese]. Read-only connector-mogelijkheid: nodes → allocations → jobs [17][Hypothese].
17. **Bronnen:** [13][17][31][46].

### 2.10 OpenStack

1. **Naam:** OpenStack (Nova, Neutron, Cinder, Keystone, …).
2. **Website:** openstack.org.
3. **Categorie:** open-source private/public-cloud-IaaS.
4. **Doelgroep:** service providers, telco, grote enterprises; ook genoemd als VMware-alternatief [29].
5. **Belangrijkste functionaliteiten:** 2026.2 "Hibiscus", uitgebracht op 30-9-2026; o.a. nova 34.1.0, glance 33.0.0, keystone 30.0.0 [54].
6. **Onderscheidend:** multi-tenant vanaf de basis (domains en projects) [16].
7. **Architectuur:** losse services met elk een eigen API en eigen policy [16].
8. **API en integratie:**
   - Keystone-rollen `admin` ⊃ `manager` ⊃ `member` ⊃ `reader`.
   - Scopes: system, domain, project.
   - "a user with the `reader` role on the system can list all projects".
   - Reader is geschikt voor "support team or auditors". Gevoelige metadata wordt niet getoond, en andere services hebben eigen policies [16].
   - **Application credentials:**
     - een subset van de rollen delegeren (bijv. alleen reader);
     - verloopdatum;
     - **access rules per service, HTTP-methode en pad** (met `**`-wildcards);
     - standaard niet in staat andere credentials aan te maken;
     - secret "revealed once" en gehasht opgeslagen [34].
9. **Dashboard en UX:** Horizon/Skyline [54].
10. **Automatisering:** Heat, Ansible-collecties [Onbevestigd].
11. **AI:** niet gevonden [Niet publiek gedocumenteerd].
12. **Licentie:** Apache 2.0 [Onbevestigd].
13. **Prijs:** gratis; distributies en support commercieel.
14. **Sterke punten:** het meest fijnmazige credential-model in dit onderzoek (access rules) [34].
15. **Beperkingen:** operationele complexiteit [Hypothese]; voor een volledige inventaris moet de reader-policy per service worden gecontroleerd [16].
16. **Interessant voor NEXORA:**
    - Application credentials met access rules als **referentieontwerp** voor NEXORA's eigen ingest- en API-tokens (pad- en methode-scoping, verloop, eenmalig tonen, gehasht opslaan) [34][Hypothese].
    - Een OpenStack-connector heeft een lage prioriteit in het MKB.
17. **Bronnen:** [16][29][34][54].

---

## 3. Ontdekte minder bekende en opkomende tools

*Methode:* kandidaten zijn geverifieerd op product- en documentatiepagina's. Community-bronnen (Reddit, HN) zijn niet systematisch doorzocht, zie §7. De velden zijn compact; "n.g." betekent niet gevonden.

### 3.1 CloudQuery

- **Website:** cloudquery.io.
- **Categorie:** cloud asset inventory en ELT van cloud-API's naar je eigen database.
- **Doelgroep:** security-, FinOps- en platformteams.
- **Functies:** asset inventory in de eigen database, een **MCP-server**, "50+ cloud, security, and FinOps sources", DIY-dashboards en query's [20].
- **Onderscheidend:** de data landt in je eigen database (bijv. Postgres) [20].
- **Architectuur en API:** sync-model; self-host is "free and open source" [20].
- **AI:** MCP-server [20].
- **Licentie:** open source voor self-host [20]; de precieze licentie heb ik niet gecontroleerd [Onbevestigd].
- **Prijs** (gezien 2026-12): Free $0 met een limiet van 1M rijen; Enterprise op maat; facturering per gesynchroniseerde rij per jaar [20].
- **Sterk:** de data in eigen beheer.
- **Beperking:** kosten schalen met synchronisatiefrequentie (elke update telt als een rij) [20].
- **NEXORA:** inspiratie voor een "snapshot-tabel per resourcetype" en een MCP-ontsluiting. Het rij-tellingsmodel laat zien dat sync-frequentie een kostenfactor is [Hypothese].
- **Bronnen:** [20].

### 3.2 Steampipe (Turbot)

- **Website:** steampipe.io.
- **Categorie:** zero-ETL SQL over API's.
- **Functies:** 150+ plugins (AWS, Azure, GCP, GitHub, …), te draaien als CLI, Postgres-FDW of SQLite-extensie, plus export [21].
- **Verwante producten:** Powerpipe (dashboards en benchmarks), Flowpipe (workflows), Tailpipe (SIEM op DuckDB), Turbot Pipes (SaaS) [21].
- **AI:** er is een MCP-server aangekondigd [21].
- **Licentie:** AGPL-3.0, 8,0k stars [55].
- **Prijs:** OSS; Pipes "free for developers" [21].
- **NEXORA:** het "live query, geen kopie"-patroon is privacyvriendelijk, maar niet geschikt voor historie [Hypothese].
- **Bronnen:** [21][55].

### 3.3 Firefly

- **Website:** firefly.ai.
- **Categorie:** cloud asset management, IaC-codificatie en "cloud resilience".
- **Functies:**
  - cloud scannen naar een "unified System of Record";
  - bestaande resources omzetten naar IaC (Terraform genoemd);
  - ongegoverneerde resources omzetten;
  - drift beheren en auto-remediatie;
  - compliance (DORA, SOC 2, ISO, NIS2);
  - disaster recovery door omgevingen te herbouwen, met een geclaimde RTO van minder dan 1 uur [19].
- **AI:** "Thinkerbell AI" agentic workflows, inclusief "AI SRE" [19].
- **Ondersteunde clouds, verbindingsmethode, prijs:** op de geopende pagina [Niet publiek gedocumenteerd].
- **NEXORA:** NIS2/DORA-framing is relevant voor Nederlandse klanten. "Inventaris als basis voor herstel" is een sterk verkoopargument [Hypothese].
- **Bronnen:** [19].

### 3.4 env0 (Cloud Compass)

- **Website:** env0.com.
- **Categorie:** IaC-orkestratie met cloud-dekkingsanalyse.
- **Functies:**
  - Cloud Compass scant periodiek en meet de IaC-dekking.
  - Classificeert resources als **IaC / API-CLI-scripted / ClickOps**, met een severityscore waarin ClickOps zwaarder weegt en gevoelige services (IAM, KMS) meetellen.
  - Driftstatussen: **Not Drifted / Drifted / Drift Risk** (voor externe IaC, afgeleid uit cloud-events) **/ Unknown**.
  - "Generate IaC Code" naar OpenTofu/Terraform, met importinstructies [45].
- **Clouds:** AWS, Azure, GCP. Vereist audit logs: CloudTrail, Activity Log of Cloud Audit Logs [45].
- **Prijs:** Cloud Compass vanaf $1.500/mnd [Onbevestigd: secundaire bron].
- **NEXORA:** de **vier driftstatussen en de herkomstclassificatie** (wie of wat heeft de wijziging gedaan) zijn direct overneembaar voor NEXORA's inventaris (bijv. "agent / API / handmatig") [Hypothese].
- **Bronnen:** [45].

### 3.5 Spacelift

- **Website:** spacelift.io.
- **Categorie:** IaC-orkestratie.
- **Drift:**
  - "periodically executing proposed runs on your stable infrastructure", **alleen op private workers**;
  - meerdere cron-regels;
  - optionele reconciliatie (respecteert auto-deploy en plan policies);
  - drift-webhooks met het veld `driftDetection`;
  - policies krijgen de vlag `drift_detection`;
  - concurrency-limieten per workerpool [18].
- **Prijs** (gezien 2026-12): Free (2 gebruikers), Starter vanaf $399/mnd (10 gebruikers), Business en Enterprise op offerte; drift detection vanaf Business; self-hosted op aanvraag (Enterprise) [18][27].
- **NEXORA:** drift draait bewust op door de klant beheerde workers, zodat credentials bij de klant blijven. Dit ondersteunt het advies om NEXORA-connectors op de eigen collector te draaien [18][Hypothese].
- **Bronnen:** [18][27].

### 3.6 Komodo

- **Website:** komo.do.
- **Categorie:** build en deploy over veel servers (Docker/Compose/Swarm).
- **Functies:**
  - servermonitoring (CPU, geheugen, disk) met drempel-alerts;
  - stacks en containers over servers heen, plus Swarm-beheer;
  - image builds;
  - procedures en acties;
  - **resource sync via TOML in git**;
  - browserterminals;
  - RBAC met user groups en per-resource-niveaus;
  - volledige **OpenAPI-spec**, CLI, en clients in Rust en TypeScript [22].
- **Licentie:** GPL-3.0-or-later; v2.4 [22].
- **Prijs:** gratis, met een supporterprogramma [22].
- **NEXORA:** een populaire self-hosted Docker-beheerlaag in het MKB/homelab-segment [Onbevestigd]. De OpenAPI-spec maakt een read-only connector haalbaar [22][Hypothese].
- **Bronnen:** [22].

### 3.7 Incus

- **Website:** linuxcontainers.org/incus.
- **Categorie:** systeemcontainers, applicatiecontainers en VM's.
- **Herkomst:** community-alternatief voor Canonical LXD [23].
- **Functies:** één REST-API voor lokale en remote toegang; schaalt van laptop tot clusters met duizenden nodes; projects om images en profielen te scheiden [23].
- **Licentie:** Apache 2.0. LTS: Incus 6.0, ondersteund tot juni 2029 [23].
- **NEXORA:** een niche-hypervisor met een schone REST-API, dus een P3-connector [Hypothese].
- **Bronnen:** [23].

### 3.8 XCP-ng + Xen Orchestra (Vates VMS)

- **Website:** vates.tech, xen-orchestra.com.
- **Categorie:** open-source Xen-hypervisor plus beheer; VMware-alternatief.
- **Functies:**
  - XO 6.0 (18-12-2025): nieuwe UI, "for administrators only" en "primarily for 'read' operation";
  - REST-API-documentatie met auth tokens en Swagger;
  - task-updates worden gepusht in plaats van gepolld [36].
  - REST-API-pad `/rest/v0`, RBAC/ACL v2 in XO 6.4 en een XCP-ng 8.3 LTS [Onbevestigd].
- **Licentie:** dezelfde licenties als XO 5; alle functies beschikbaar bij bouwen vanaf de broncode [36].
- **Prijs** (gezien 2026-12, valuta onduidelijk: $/€) [37]:
  - Essential 2.000/jr (max. 3 hosts);
  - Essential+ 4.000/jr;
  - Pro 1.000 per host per jaar (min. 3);
  - Enterprise 1.800 per host per jaar (min. 4, 24/7).
- **NEXORA:** een relevant migratiedoel in de EU-mid-market [Hypothese]. De push-gebaseerde task-updates zijn een referentie voor event-gedreven sync [36].
- **Bronnen:** [36][37].

### 3.9 SUSE Virtualization (Harvester)

- **Website:** suse.com.
- **Categorie:** cloud-native HCI (VM's + containers).
- **Functies (v1.7.0, 15-1-2026):** MIG-vGPU, multipath, NIC-hotplug, pauzeerbare node-upgrades, VLAN-trunking, experimentele automatische VM-rebalancing [49].
- **Architectuur:** Kubernetes met Longhorn, KubeVirt, Kube-OVN en CDI op RKE2; "Fully integrated Rancher management" [49].
- **NEXORA:** VM's zijn hier Kubernetes-objecten. Een Kubernetes-connector kan Harvester dus grotendeels meenemen [Hypothese].
- **Bronnen:** [49].

### 3.10 Backstage (software catalog)

- **Website:** backstage.io.
- **Categorie:** developer portal / software catalog.
- **Model:**
  - kinds Component, API, **Resource** ("infrastructure a system needs to operate", bijv. `database`, `s3-bucket`, `kubernetes-cluster`), System, Domain, Group, User, Location en Template;
  - relaties `ownedBy/ownerOf`, `partOf/hasPart`, `dependsOn/dependencyOf`, `providesApi/consumesApi`, `memberOf`;
  - "relations … are to be considered the authoritative source" [24].
- **NEXORA:** een bewezen, eenvoudig **relatievocabulaire met paren in beide richtingen** en eigenaarschap per team. Dit sluit aan op NEXORA's afhankelijkheden en impactanalyse [24][Hypothese].
- **Bronnen:** [24].

### 3.11 Referentie: cloud resource graphs (Azure Resource Graph, AWS Config)

- **Azure Resource Graph:**
  - KQL-query's over subscriptions en tenants, zonder per resource provider een call te doen;
  - **14 dagen wijzigingshistorie**;
  - bijgewerkt door ARM-notificaties plus periodieke full scans, "isn't strongly consistent";
  - vereist minimaal `read`;
  - throttling per gebruiker (headers `x-ms-user-quota-remaining`);
  - ondersteunt Azure Lighthouse (MSP-scenario) [25].
- **AWS Config:**
  - **configuration items** (metadata, attributen, **relaties**, configuratie, events);
  - configuratiehistorie, snapshots, stream via SNS;
  - relatievoorbeeld: EBS-volume → EC2 → security group;
  - rules en conformance packs;
  - **aggregators** voor multi-account en multi-region, "read-only view", zonder extra kosten [26].
- **NEXORA:** beide bewijzen het patroon "configuration item + relaties + historie + compliance-evaluatie". Dat sluit 1-op-1 aan op NEXORA's inventaris, tijdlijn en findings [Hypothese].
- **Bronnen:** [25][26].

---

## 4. Patronen

### 4.1 Functies die in ≥3 platforms voorkomen

| # | Patroon | Platforms (bron) | Betekenis voor NEXORA |
|---|---|---|---|
| 1 | Hiërarchische inventarisboom (datacenter/cluster/host/guest of environment/stack) | Proxmox Server/Folder/Pool/Tag View [57]; vCenter-API Datacenter/Cluster/Host/Folder/Resource Pool [9]; Portainer environments [7]; Rancher clusters → projects [44]; PDM remotes [39] | Topologie en lijsten nodig met lagen host → VM → container (F3) |
| 2 | Tags/labels als groeperings- en filtermechanisme | Proxmox tags + Tag View [57]; vSphere Tagging/Associations [9]; Kubernetes labels/selectors [6]; PDM-views per tag [39]; AWS Config-rule-scope per tag [26] | Tags importeren en gebruiken voor groepering, alertrouting en filters |
| 3 | Ingebouwde read-only-rol voor auditors en tools | Proxmox PVEAuditor [2]; Kubernetes `view` [5]; Portainer Helpdesk/Read-Only (BE) [42]; OpenStack `reader` [16]; Azure `read` [25]; Nomad read-only policy [17] | Onboarding-wizard per connector met exacte rol- en scope-instructie plus een zelftest (F1) |
| 4 | Token eenmalig getoond, met verloop of scoping | Proxmox (verloop, privsep, max-lifetime-policy) [2]; Portainer (eenmalig, wachtwoordbevestiging) [7]; OpenStack (eenmalig, gehasht, verloop, access rules) [34]; Nomad (accessor/secret) [17] | NEXORA's eigen ingest-tokens hierop afstemmen; verloopherinneringen voor connector-tokens |
| 5 | Geplande driftdetectie gewenst vs. werkelijk | HCP Terraform [12]; Spacelift [18]; env0 [45]; Firefly [19]; Pulumi Pro [14]; Proxmox-roadmap [1] | Inventarisdrift als finding (F6) |
| 6 | Discovery van unmanaged resources plus import/codificatie | Terraform Search [48]; Pulumi Visual Import [15]; env0 "Generate IaC Code" [45]; Firefly [19] | Status "onbeheerd/onbekend" in de inventaris; IaC-dekking (F14) |
| 7 | Centraal multi-cluster/multi-site-beheer | PDM [39]; Rancher [44]; Portainer (Edge) [52]; Komodo [22]; Xen Orchestra [36]; AWS Config-aggregators [26] | Multi-site-overzicht per organisatie (F9); bij MSP's multi-tenant |
| 8 | Wijzigingshistorie, taak- en API-logs | AWS Config-history/snapshots [26]; Azure Resource Graph 14 dagen [25]; Proxmox-taaklog + API Access Log (9.3) [57][1]; PDM centrale taakhistorie [39] | Property-diffs per resource (F7) |
| 9 | Notificaties en webhooks | Proxmox webhook-targets [50]; Spacelift drift-webhooks [18]; HCP-notificaties [12]; Portainer Slack/Teams/e-mail [52]; Pulumi webhooks [14] | Inkomend (F8) én uitgaand (NEXORA's outbox-sender) |
| 10 | Policy- en compliancepakketten | Pulumi (CIS, NIST, PCI…) [15]; AWS Config conformance packs [26]; Firefly (DORA, NIS2) [19]; Portainer governance policies [52] | Regelsets ("NIS2-basis") boven op findings |
| 11 | AI-assistent/agent met goedkeuringsstap | Docker Gordon [51]; Rancher Liz [43]; Pulumi Neo/Agents [14]; Firefly Thinkerbell [19] | NEXORA-AI blijft adviserend; goedkeuringsmodel als UX-referentie |
| 12 | MCP-ontsluiting van inventaris en beheer | CloudQuery [20]; Steampipe [21]; Rancher Liz (externe MCP) [43] | P3: read-only MCP op NEXORA-graaf (F15) |

### 4.2 Zeldzame en onderscheidende functies

- **"Drift Risk" voor resources die extern via IaC worden beheerd, afgeleid uit audit logs**, plus classificatie IaC / API-scripted / ClickOps met severity (env0) [45]. Dit is direct vertaalbaar naar NEXORA-herkomstlabels: agent / API / handmatig [Hypothese].
- **Persistente guest-ID's over migratie, restore en rollback heen** (Proxmox 9.3) [1]. Dit is een stabiele matchsleutel.
- **Laatst bekende staat cachen als een remote offline is** (PDM) [39].
- **Access rules op credentials per service, methode en pad** (OpenStack) [34].
- **Metadata-only-responses** (`PartialObjectMetadata`) voor dataminimalisatie (Kubernetes) [38].
- **Graaf-API voor dependencies, ownership en change impact** (Pulumi Context API) [15].
- **Omgevingen herbouwen uit een gecodificeerde inventaris** (Firefly DR, RTO <1 uur volgens de leverancier) [19].
- **Sessiegebonden AI-permissies** die vervallen bij het sluiten van de sessie (Gordon) [51].
- **Drift alleen op door de klant beheerde workers** (Spacelift) [18].
- **Push in plaats van poll voor taakupdates** (Xen Orchestra 6.0) [36].
- **Relaties in paren in beide richtingen, als gezaghebbende bron, met eigenaarschap per team** (Backstage) [24].
- **Gedelegeerde multi-tenant-query's voor service providers** (Azure Lighthouse in Resource Graph) [25].
- **Centraal update-paneel over alle hypervisors** (PDM) [39].

### 4.3 Kansen om in één platform te combineren [Hypothese]

- **Fysiek + virtueel + OS in één graaf.**
  - Geen van de geanalyseerde platforms combineert (a) fysieke L2-topologie via SNMP/LLDP/CDP, (b) de virtualisatie- en containerlaag via API's en (c) OS- en software-inventaris via een agent.
  - PDM, vCenter, Portainer en Rancher stoppen bij hun eigen laag; CloudQuery en Steampipe bij de cloud.
  - NEXORA heeft (a) en (c) al. Met (b) kan NEXORA impact berekenen als "switchpoort ↓ → host → 14 VM's → 3 services".
- **Drift als finding in plaats van remediatie.** IaC-tools remediëren, NEXORA doet dat bewust niet. "Drift → finding → voorstel → admin-goedkeuring" past bij NEXORA's veiligheidsprofiel en bij MKB-teams zonder IaC.
- **Multi-hypervisor-migratiecockpit.** vSphere, Proxmox en XCP-ng naast elkaar tijdens de migratiejaren tot de EOL van vSphere 8 [3][29], met per VM de bron, het doel en de status.
- **Privacy-minimale AI over de graaf.** Concurrenten bouwen agents die acties uitvoeren [43][51]. NEXORA kan zich onderscheiden met "uitleg en advies zonder hostnamen of IP's".
- **MSP-geschikte multi-tenancy.** NEXORA is al multi-tenant met RLS. Een Lighthouse-achtige gedelegeerde weergave [25] is voor Nederlandse MSP's een onderscheidend kenmerk.

---

## 5. Feature-kandidaten voor NEXORA

Algemeen principe bij alle connectors: **alleen lezen, least privilege, credentials nooit naar de LLM, uitvoering bij voorkeur op de on-prem collector**. Datamodelvoorstellen zijn [Hypothese] en volgen NEXORA's conventies: `org_id` op elke tabel, RLS als eindgrens, Nederlandse UI-sleutels via `t()`.

### F1. Connector-framework met credential-kluis (uitvoering op de collector) — **P0**

- **Wat:** een generieke laag om externe API's (Proxmox, vCenter, Portainer, Kubernetes, Azure) periodiek en read-only uit te lezen. Per organisatie: connectortype, endpoint, scope, schema, status, laatste sync en fout.
- **Probleem:** NEXORA ziet nu alleen wat agent en SNMP zien. VM's en containers zonder agent ontbreken, en er is geen veilige plek voor API-credentials.
- **Hoe:**
  - connectordefinities in de database;
  - uitvoering door de Go-collector, die al met admin-goedgekeurde subnets en polling werkt, zodat hypervisor-API's niet aan het internet hoeven;
  - resultaten via de bestaande token-gebaseerde ingest-API (nieuw payloadtype "discovered resources" in het OpenAPI-contract);
  - credentials versleuteld met een sleutel van de collector, zodat de server alleen ciphertext bewaart;
  - een read-only-zelftest bij het aanmaken [Hypothese].
- **Platforms:**
  - Spacelift draait drift "only on private workers" [18].
  - Pulumi biedt customer-managed runners voor discoveryscans [15].
  - PDM praat direct met remotes [39] (zonder proxy [Onbevestigd]).
- **Waarom interessant:** credentials en API-verkeer blijven in het klantnetwerk. Dat is hetzelfde vertrouwensmodel als NEXORA's subnet-goedkeuring.
- **Binnen NEXORA:**
  - Instellingen → Integraties, met een wizard per type (exacte rol- en scope-instructie, bijv. "PVEAuditor op `/`, token met verloopdatum").
  - Statusbadge en "laatst gesynchroniseerd".
  - Sync-heartbeat in monitoring.
  - Mislukte syncs als alert.
- **Modules:** ingest-API, agent/collector, monitoring, alerts, audit log (aanmaken, roteren en verwijderen van credentials), live updates.
- **Afhankelijkheden:** collector-release, OpenAPI-uitbreiding, sleutelbeheer, pg_cron of een collector-scheduler.
- **Complexiteit:** L.
- **Risico's:**
  - **Credentiallek.** Mitigatie: verloopdatum verplicht (Proxmox ondersteunt `max-lifetime`-policy [2]), secret eenmalig tonen [2][7][34], versleuteling at rest, nooit in logs of LLM-context, rotatieherinneringen.
  - **Te ruime tokens.** Portainer CE-tokens hebben de rechten van de gebruiker [7]. Waarschuw daarom of blokkeer admin-tokens.
  - **Self-signed TLS** op hypervisors: fingerprint-bevestiging (TOFU) en pinning [Hypothese].
  - **Rate limits en belasting:** Azure Resource Graph throttelt per gebruiker [25].
  - **Verkeerde eigenaar van de collector:** een gecompromitteerde collector ziet de credentials van zijn site. Scope daarom per collector [Hypothese].
- **Prioriteit: P0.** Dit is de randvoorwaarde voor F2, F4 en F11–F13, en het grootste gedocumenteerde gat in NEXORA.

### F2. Proxmox VE-connector — **P0**

- **Wat:** inventariseert nodes, VM's (qemu), LXC-containers, storage, pools, SDN, tags en status per Proxmox-cluster of losse node.
- **Probleem:** Proxmox is in NEXORA's MKB- en mid-market-segment een veelgenoemd VMware-alternatief [29], en veel installaties zijn verouderd [30]. Klanten missen hier een overzicht.
- **Hoe:**
  - Token `PVEAPIToken=USER@REALM!TOKENID=UUID` met privilege separation, rol PVEAuditor en een verloopdatum [2].
  - Volledige sync via `/cluster/resources` (types node/storage/pool/qemu/lxc/sdn, mogelijk ook `network`) [32].
  - Detailcalls per guest voor NIC-MAC's en guest-ID [Onbevestigd: exacte endpoints en velden].
  - Interval enkele minuten [Hypothese].
  - Optioneel kan PDM als aggregatiepunt dienen [39], maar dat API-gebruik is niet onderzocht [Niet publiek gedocumenteerd in geopende bronnen].
- **Platform:** Proxmox VE en PDM [1][2][39].
- **Waarom interessant:**
  - één endpoint voor de hele clusterinventaris [32];
  - persistente guest-ID's (9.3) [1];
  - tags en pools als bestaande groepering [57][2];
  - laag-drempelige onboarding (één rol, één token).
- **Binnen NEXORA:**
  - componentsoorten "hypervisorhost", "vm" en "lxc";
  - relaties `runs_on` (guest → node), `member_of` (node → cluster, guest → pool), `stored_on` (disk → storage);
  - CPU- en RAM-status als metric samples (30 dagen retentie);
  - topologielaag "virtualisatie".
- **Modules:** inventaris, topologie, monitoring/rollups, risicoregister (verouderde versies [30]), alerts, zoeken.
- **Afhankelijkheden:** F1, F3, F5.
- **Complexiteit:** M.
- **Risico's:**
  - API-verschillen tussen 8.x en 9.x (bijv. VM.Monitor verwijderd in 9.0 [1]);
  - self-signed certificaten;
  - PVEAuditor ziet ook guest-configuratie. Sla daarom alleen whitelisted velden op (bijv. geen notities of cloud-init-data) [Hypothese].
- **Prioriteit: P0.** Hoogste marktrelevantie per bestede euro: eenvoudig auth-model, één inventaris-call en een groeiend segment.

### F3. Gelaagd resourcemodel en topologie host → VM → container → service — **P0**

- **Wat:** het component-model uitbreiden met soorten en **getypeerde relaties**. In de topologiekaart zijn lagen in en uit te klappen (fysiek / virtueel / container / service).
- **Probleem:** de React Flow-kaart toont nu apparaten en netwerk. De impactanalyse stopt bij de fysieke host.
- **Hoe:**
  - Een relatievocabulaire met paren in beide richtingen: `runs_on/hosts`, `member_of/has_member`, `attached_to`, `depends_on/dependency_of`, `managed_by`.
  - Inspiratie:
    - Backstage `dependsOn/dependencyOf`, `partOf/hasPart` [24];
    - Kubernetes `ownerReferences` (eigendom en levenscyclus) vs. labels (groepering) [6];
    - AWS Config-relaties (volume → instance → security group) [26].
  - Elke relatie krijgt `bron` (agent/SNMP/API/handmatig), `first_seen`/`last_seen` en `betrouwbaarheid` [Hypothese].
- **Platforms:** Backstage [24], Kubernetes [6], AWS Config [26], Pulumi Context API [15].
- **Waarom interessant:** impact wordt automatisch: "host X down → 14 VM's → services Y en Z". Relaties zijn "authoritative" en afgeleid, niet handmatig getekend [24].
- **Binnen NEXORA:**
  - groepering per host, cluster, pool of tag naast de bestaande locatie/type/VLAN-groepering;
  - semantische zoom;
  - alertcorrelatie: een host-alert dempt afgeleide VM-alerts [Hypothese].
- **Modules:** topologie, impactanalyse, alerts, zoeken, history.
- **Afhankelijkheden:** migraties, RLS en UI-werk; F2/F4 voor data.
- **Complexiteit:** L.
- **Risico's:**
  - graafexplosie bij kortlevende pods. Aggregeer daarom op Deployment- of Node-niveau [Hypothese];
  - React Flow-performance bij duizenden nodes [Hypothese].
- **Prioriteit: P0.** Zonder dit model leveren connectors alleen platte lijsten op, en die waarde valt weg.

### F4. vSphere/vCenter-connector — **P1**

- **Wat:** inventaris van vCenter: VM's, hosts, clusters, datastores, netwerken, folders, resource pools en tag-associaties.
- **Probleem:** vSphere heeft de grootste geïnstalleerde basis, en klanten zitten midden in een migratieperiode (vSphere 8 EOL 11-10-2027 [3]; 86% bouwt af [29]).
- **Hoe:**
  - REST-categorieën uit de vSphere Automation API [9] met een sessietoken [47];
  - een service-account met Read-only op root met propagatie [Onbevestigd];
  - Guest Identity en Guest Networking voor IP en hostname [9];
  - Tagging Associations voor groepering [9].
- **Platform:** vCenter [9][47].
- **Waarom interessant:** guest-gegevens van VMware Tools versterken de matching (F5). De autorisatie-API maakt rolaanmaak scriptbaar [47].
- **Binnen NEXORA:** hetzelfde model als F2, plus een **migratiecockpit**: per VM de bron-hypervisor, een doelkandidaat, status, en een vergelijkingsrapport vSphere vs. Proxmox [Hypothese].
- **Modules:** inventaris, topologie, risicoregister (EOL), rapportages.
- **Afhankelijkheden:** F1, F3, F5.
- **Complexiteit:** L. Redenen: sessiebeheer, versies 7/8/9, mogelijk de SOAP-API voor diepere relaties [Onbevestigd].
- **Risico's:**
  - read-only users missen soms leesprivileges voor specifieke endpoints [Onbevestigd];
  - gratis ESXi heeft geen vCenter [3], dus host-level API nodig [Hypothese];
  - licentiewijzigingen bij klanten.
- **Prioriteit: P1.** Hoge waarde, maar groter dan F2, in een dalend segment [29].

### F5. Identiteitsreconciliatie tussen agent, SNMP en API — **P1** (samen met F2 opleveren)

- **Wat:** één component voor dezelfde machine, ook als die gezien wordt via de agent, via ARP/SNMP én via de hypervisor-API.
- **Probleem:** zonder reconciliatie leveren connectors dubbele records op en raakt de bestaande duplicate-detectie overbelast.
- **Hoe:**
  - Gewogen matchsleutels: hypervisor-guest-ID/VM-UUID ↔ BIOS/SMBIOS-UUID van de agent [Onbevestigd dat beide bronnen dit leveren]; MAC-adressen (VM-NIC-config ↔ ARP/agent); hostname + IP.
  - Het resultaat is een merge-voorstel in de review-wachtrij [Hypothese].
- **Platforms:** Proxmox' persistente guest-ID's [1]; vSphere Guest Identity [9].
- **Binnen NEXORA:** een uitbreiding van de bestaande duplicate-signalen. Merges lopen via automation-voorstellen met admin-goedkeuring.
- **Modules:** inventaris, duplicate-detectie, automation, audit.
- **Complexiteit:** M.
- **Risico's:** foutieve merges, dus nooit automatisch mergen. Gekloonde VM's met dezelfde UUID [Hypothese].
- **Prioriteit: P1.** Functioneel noodzakelijk zodra F2 live gaat.

### F6. Gewenst vs. waargenomen: driftstatus op inventaris — **P1**

- **Wat:** per resource een status *In lijn / Afwijkend / Onbeheerd / Verdwenen*. Dit is analoog aan env0's *Not Drifted / Drifted / Drift Risk / Unknown* [45].
- **Probleem:** MKB-teams zonder IaC hebben geen gewenste staat en zien shadow-IT, ongeplande wijzigingen of verdwenen machines niet.
- **Hoe:**
  - **"Gewenst"** is een goedgekeurde baseline (snapshot bij goedkeuring), een handmatige registratie of een geïmporteerde IaC-state (F14).
  - **"Waargenomen"** is de laatste sync van connector of agent.
  - Periodieke evaluatie via pg_cron.
  - **Pauzeren bij een gefaalde sync** (HCP pauzeert assessments na een gefaalde run [12]) en niet evalueren binnen onderhoudsvensters.
  - Drift wordt een finding plus een optioneel voorstel. **Geen remediatie.**
  - Configureerbare "relevante velden" per type (vCPU, RAM, host, tags, netwerk).
- **Platforms:** HCP Terraform [12], Spacelift (cron-schema's, webhook met `driftDetection`) [18], env0 [45], Firefly [19].
- **Waarom interessant:** IaC-drift vertaald naar inventarisdrift, zonder dat de klant IaC nodig heeft. Voorbeelden: een onbekende VM duikt op; RAM is verdubbeld buiten change-tijd; een VM is buiten HA om verplaatst; tag "productie" is verdwenen.
- **Modules:** risk/findings, automation, alerts, onderhoudsvensters, history.
- **Afhankelijkheden:** F3, F7.
- **Complexiteit:** L.
- **Risico's:**
  - alertmoeheid en false positives (HCP waarschuwt hier ook voor [12]). Mitigatie: drempels en bundeling;
  - onderhoud van de baseline.
- **Prioriteit: P1.** Hoogste onderscheidend vermogen [Hypothese], maar het bouwt voort op F1–F3.

### F7. Wijzigingshistorie per resource (configuration items) — **P1**

- **Wat:** bij elke sync een property-diff opslaan, met een tijdlijn per resource ("wat veranderde er gisteren om 9:00?").
- **Hoe:**
  - een hash van genormaliseerde properties; alleen diffs opslaan;
  - retentie per plan. Ter vergelijking: Azure Resource Graph bewaart 14 dagen [25], AWS Config levert history en snapshots [26];
  - opnemen in de bestaande infrastructuurtijdlijn.
- **Platforms:** AWS Config [26], Azure Resource Graph [25], PDM-taakhistorie [39].
- **Modules:** history timeline, audit, drift (F6), incidentanalyse, AI-uitleg.
- **Afhankelijkheden:** F1/F3.
- **Complexiteit:** M.
- **Risico's:** opslaggroei. CloudQuery's rij-tellingsmodel laat zien dat frequentie een kostenfactor is [20]. Gevoelige velden mogen niet in de diffs belanden [Hypothese].
- **Prioriteit: P1.**

### F8. Event-ingest via webhooks (Proxmox-notificaties → NEXORA-alerts) — **P1** (quick win)

- **Wat:** het Proxmox webhook-target stuurt events naar een NEXORA-ingest-URL: backup ok/fout, fencing, replicatie, multipath, package-updates [50].
- **Hoe:**
  - een ingest-token per organisatie met scope "alleen events";
  - een Handlebars-template met `{{ json }}` en `{{ secrets.* }}`; secrets staan in een root-only bestand [50];
  - mapping van severity naar alertregels, plus deduplicatie.
- **Platforms:** Proxmox [50]; Spacelift drift-webhooks [18]; XO push-updates [36].
- **Waarom interessant:** grote waarde (backupfouten) zonder pollende connector, en het werkt ook vóór F2.
- **Modules:** alerts, notification policies, ingest-API, monitoring.
- **Complexiteit:** S.
- **Risico's:** een publiek endpoint. Mitigatie: token-scoping, rate limiting, payloadvalidatie, maximale grootte. Lange berichten kunnen bij sommige ontvangers mislukken [Onbevestigd: forummelding].
- **Prioriteit: P1.** Kleine inspanning, directe klantwaarde.

### F9. Capaciteits- en update-overzicht over sites (PDM-patroon) — **P1**

- **Wat:** per cluster of site: toegewezen vs. gebruikt (vCPU, RAM, storage), overcommit en trend; hosts met openstaande updates; offline sites met **"laatst bekende staat"**.
- **Platforms:** PDM (geaggregeerde CPU/RAM/storage-I/O, update-paneel, lokale cache) [39]; vSphere Capacity Usage/Utilization [9]; Komodo-servermonitoring [22].
- **Binnen NEXORA:** een dashboard "Virtualisatie" op bestaande rollups, met findings bij een storage-drempel of verouderde versies [30].
- **Modules:** monitoring/rollups, rapportages, risicoregister, beschikbaarheidsrapporten.
- **Afhankelijkheden:** F2/F4.
- **Complexiteit:** M.
- **Risico's:** "gebruik" betekent per hypervisor iets anders [Hypothese]. Update-informatie vereist mogelijk extra privileges [Onbevestigd].
- **Prioriteit: P1.**

### F10. Lifecycle- en licentierisico's als automatische findings — **P1**

- **Wat:** regels die findings aanmaken, met bron en datum per regel:
  - vSphere 8 EOL 11-10-2027 [3];
  - Proxmox VE 8 support tot juni 2026 [30];
  - Docker Desktop is betaald bij ≥250 medewerkers of ≥$10M omzet [41];
  - BSL-licenties bij Nomad en Terraform [46][Onbevestigd voor Terraform].
- **Hoe:** een door NEXORA onderhouden EOL- en licentiecatalogus, gematcht op de software-inventaris van de agent en op connectordata.
- **Modules:** risicoregister, automation, rapportages, AI-assistent (uitleg).
- **Complexiteit:** S, met doorlopend catalogusonderhoud.
- **Risico's:** verouderde catalogusdata. Toon daarom altijd de bron en "gecontroleerd op <datum>".
- **Prioriteit: P1.** Weinig werk, direct zichtbare waarde, en het sluit aan op de VMware-actualiteit.

### F11. Containerinventaris via Portainer, Komodo of de Docker-API — **P2**

- **Wat:** containers, stacks, images en netwerken per Docker-host, onder host/VM in de topologie.
- **Hoe:**
  - bij voorkeur de Portainer-API met een dedicated Helpdesk- of Read-Only-gebruiker (BE) [42][7];
  - of Komodo via de OpenAPI [22];
  - directe Docker Engine-API alleen via TLS of SSH [33], met de waarschuwing dat daemontoegang root-equivalent is [33][Hypothese].
- **Modules:** inventaris (workloads per component bestaan al), topologie, later kwetsbaarheden (image-versies).
- **Afhankelijkheden:** F1, F3.
- **Complexiteit:** M.
- **Risico's:** CE-tokens hebben gebruikersrechten (vaak admin) [7][42]; socket-toegang [33].
- **Prioriteit: P2.** Docker-hosts zijn meestal Linux en NEXORA heeft (nog) geen Linux-agent [Hypothese]. De waarde is hoog bij klanten die Portainer gebruiken.

### F12. Kubernetes read-only connector (dekt ook Harvester en Rancher-clusters) — **P2**

- **Hoe:**
  - ServiceAccount + ClusterRoleBinding naar `view` (zonder Secrets) [5];
  - list + watch met `resourceVersion`, afhandeling van `410 Gone` en paginering [38];
  - `PartialObjectMetadata` waar spec niet nodig is [38];
  - `ownerReferences` als relaties [6];
  - aggregatie op Node/Deployment/StatefulSet.
  - Harvester-VM's zijn KubeVirt-objecten [49][Hypothese].
- **Modules:** inventaris, topologie, live updates.
- **Complexiteit:** L.
- **Risico's:** kubeconfigs met te ruime rechten; churn; CRD-variatie.
- **Prioriteit: P2.** Beperkte Kubernetes-penetratie in het MKB [Hypothese].

### F13. Cloudinventaris: Azure Resource Graph (P1) en AWS Config-aggregator (P2)

- **Hoe:**
  - **Azure:** service principal met `read` op management group of subscription; KQL-query's; 14 dagen changes; throttling-headers respecteren; eventual consistency [25]. Lighthouse voor MSP's [25].
  - **AWS:** Config-aggregator (read-only, geen extra kosten) met relaties [26].
- **Binnen NEXORA:** cloudresources als componenten met relaties (VM → NIC → VNet), voor een hybride topologie on-prem ↔ cloud.
- **Modules:** inventaris, topologie, history, findings.
- **Complexiteit:** M per cloud.
- **Risico's:** client secrets (liever federatieve identiteit [Onbevestigd]), datavolume, throttling [25].
- **Prioriteit:** Azure **P1**, omdat het Nederlandse MKB sterk Microsoft-georiënteerd is [Hypothese; valideren met klantdata]; AWS **P2**.

### F14. IaC-state-import en IaC-dekking — **P2**

- **Wat:** Terraform/OpenTofu-state-JSON read-only importeren, zodat resources als "IaC-beheerd" worden gemarkeerd en als gewenste staat voor F6 dienen. Plus een dekkingspercentage zoals env0 dat toont [45].
- **Hoe:** `address`, `provider_name` en attributen parsen [35]; koppelen op provider-ID (Proxmox-vmid, Azure resource-ID) [Hypothese].
- **Platforms:** env0 [45], Firefly [19], Terraform Search [48].
- **Complexiteit:** M.
- **Risico's:** state kan gevoelige waarden bevatten [Onbevestigd]. Sla alleen gewhiteliste attributen op en nooit secrets.
- **Prioriteit: P2.** Waardevol voor mid-market-klanten met IaC, minder voor het MKB.

### F15. Vraagtaal en (privacy-minimale) AI over de inventarisgraaf — zoeksyntax **P2**, AI/MCP **P3**

- **Wat:**
  - Gestructureerde zoekquery's in de stijl van PDM ("inspired by … Elasticsearch and GitHub") [39], bijv. `type:vm status:stopped tag:prod host:pve01`.
  - Optioneel natuurlijke-taalvragen via de bestaande AI-assistent over **gepseudonimiseerde** graafdata.
- **Platforms:** PDM [39]; Pulumi NL-zoeken en Context API [15]; Azure Resource Graph KQL [25]; Steampipe SQL [21]; CloudQuery/Steampipe MCP [20][21]; Liz [43]; Gordon [51].
- **Modules:** globale zoekfunctie, AI-assistent (quota 30 per uur), rapportages.
- **Complexiteit:** zoeksyntax M; AI/MCP-laag L.
- **Risico's:** privacy (geen IP's of hostnamen naar de LLM, dus pseudonimiseren), kosten en quota, hallucinaties over topologie.
- **Prioriteit:** zoeksyntax P2; AI/MCP P3 (experimenteel).

### Samenvatting prioriteiten

| Prio | Features |
|---|---|
| P0 | F1 connector-framework + kluis · F2 Proxmox VE · F3 gelaagd resourcemodel |
| P1 | F4 vSphere · F5 reconciliatie · F6 driftstatus · F7 wijzigingshistorie · F8 webhook-ingest · F9 capaciteit/updates · F10 lifecycle/licentie · F13 Azure |
| P2 | F11 containers · F12 Kubernetes · F13 AWS · F14 IaC-state · F15 zoeksyntax |
| P3 | F15 AI/MCP over de graaf |

Voorgestelde volgorde [Hypothese]: F8 en F10 (snelle winst) → F1 + F3 → F2 + F5 → F7 → F6 → F9 → F4 → F13 Azure → rest.

---

## 6. Bronnen (allemaal geopend, geraadpleegd 2026-12)

1. https://pve.proxmox.com/wiki/Roadmap
2. https://pve.proxmox.com/wiki/User_Management
3. https://www.stackscale.com/blog/vmware-licensing-2026/ (gepubliceerd 28-09-2026)
4. https://www.proxmox.com/en/products/proxmox-virtual-environment/pricing
5. https://kubernetes.io/docs/reference/access-authn-authz/rbac/
6. https://kubernetes.io/docs/concepts/overview/working-with-objects/owners-dependents/
7. https://docs.portainer.io/api/access
8. https://www.portainer.io/pricing
9. https://developer.broadcom.com/xapis/vsphere-automation-api/9.1/vcenter/
10. https://docs.docker.com/reference/api/engine/
11. https://www.docker.com/pricing/
12. https://developer.hashicorp.com/terraform/cloud-docs/workspaces/health
13. https://www.hashicorp.com/en/pricing
14. https://www.pulumi.com/pricing/
15. https://www.pulumi.com/docs/insights/ (pagina heet nu "Discovery & governance")
16. https://docs.openstack.org/keystone/latest/admin/service-api-protection.html
17. https://developer.hashicorp.com/nomad/docs/concepts/acl
18. https://docs.spacelift.io/concepts/stack/drift-detection
19. https://www.firefly.ai/
20. https://www.cloudquery.io/pricing
21. https://steampipe.io/
22. https://komo.do/
23. https://linuxcontainers.org/incus/
24. https://backstage.io/docs/features/software-catalog/descriptor-format/
25. https://learn.microsoft.com/en-us/azure/governance/resource-graph/overview (bijgewerkt 19-08-2026)
26. https://docs.aws.amazon.com/config/latest/developerguide/config-concepts.html
27. https://spacelift.io/pricing
28. https://tollbit.theregister.com/a/5301591 (The Register, 07-10-2026; doorverwezen vanaf theregister.com/a/5301591)
29. https://heise.de/-11193449 (heise/iX, 27-02-2026)
30. https://www.opensourceforu.com/2025/11/broadcoms-licensing-overhaul-sparks-surge-in-proxmox-adoption/ (04-11-2025)
31. https://developer.hashicorp.com/nomad/docs/v2.0.x/release-notes/v2-0-x
32. https://lists.proxmox.com/pipermail/pdm-devel/2025-November/002385.html
33. https://docs.docker.com/engine/security/
34. https://docs.openstack.org/keystone/latest/user/application_credentials.html
35. https://developer.hashicorp.com/terraform/internals/json-format
36. https://xen-orchestra.com/blog/xen-orchestra-6-0/ (18-12-2025)
37. https://vates.tech/en/pricing-and-support
38. https://kubernetes.io/docs/reference/using-api/api-concepts/
39. https://proxmox.com/en/about/company-details/press-releases/proxmox-datacenter-manager-1-0 (04-12-2025)
40. https://www.hashicorp.com/en/blog/continuing-hcp-terraform-s-enhanced-free-tier-experience (17-12-2025)
41. https://docs.docker.com/subscription/desktop-license/
42. https://docs.portainer.io/admin/user/roles
43. https://www.suse.com/c/kubecon-eu-2026-prime-ai-crews (24-03-2026)
44. https://documentation.suse.com/cloudnative/rancher-manager/latest/en/rancher-admin/users/authn-and-authz/manage-role-based-access-control-rbac/global-permissions.html (toont v2.15)
45. https://docs.envzero.com/docs/cloud-compass
46. https://developer.hashicorp.com/nomad/docs/ce-license-support
47. https://blogs.vmware.com/cloud-foundation/2025/07/07/automating-vsphere-authorization-with-global-authorization-apis/ (07-07-2025)
48. https://www.hashicorp.com/en/blog/terraform-search-and-import-find-resources-and-bring-them-into-terraform (01-12-2025)
49. https://www.suse.com/c/suse-virtualization-harvester-v1-7-0-release (15-01-2026)
50. https://pve.proxmox.com/wiki/Notifications
51. https://www.docker.com/blog/meet-gordon-dockers-ai-agent-for-your-entire-container-workflow/ (19-05-2026)
52. https://docs.portainer.io/lts/whats-new (Portainer 2.45 LTS)
53. https://opentofu.org/blog/opentofu-1-12-0/ (14-05-2026)
54. https://releases.openstack.org/hibiscus/
55. https://github.com/turbot/steampipe
56. https://kubernetes.io/blog/2026/04/22/kubernetes-v1-36-release/
57. https://pve.proxmox.com/pve-docs/chapter-pve-gui.html
58. https://github.com/rancher/rancher

Ook geopend, maar zonder bruikbare inhoud (lege pagina): https://docs.xen-orchestra.com/restapi.

---

## 7. Open vragen en gaten in dit onderzoek

- **Hyper-V, SCVMM, Azure Local en Nutanix AHV vallen buiten de opdracht, maar zijn waarschijnlijk zeer relevant.** Voor het Windows-georiënteerde Nederlandse MKB is Hyper-V vermoedelijk een groter doel dan Nomad of OpenStack [Hypothese]. Heise noemt Hyper-V/Azure Stack bij 43% van de migrerende bedrijven [29]. Advies: apart onderzoeken. NEXORA's Windows-agent kan Hyper-V mogelijk zonder API-credentials lokaal uitlezen [Hypothese].
- **Proxmox `/cluster/resources`: het volledige veldenschema** (tags, hastate, maxcpu/maxmem, pool) is niet geverifieerd. De API-viewer is alleen via JavaScript te lezen. Ook niet geverifieerd: of het type `network` al in een release zit [32], en of PDM zelf een bruikbare API voor derden biedt.
- **vSphere:** de exacte privileges voor een read-only REST-inventaris op VCF 9 zijn onbekend. Ook onbekend: of de SOAP/PropertyCollector-API nodig is voor relaties (VM ↔ portgroup ↔ host-NIC), en hoe gratis ESXi zonder vCenter te inventariseren is.
- **Community-signalen** (Reddit r/homelab, r/sysadmin, r/selfhosted, Hacker News, AlternativeTo) zijn niet systematisch doorzocht vanwege het tool-budget. Kandidaten als Coolify zijn niet geverifieerd.
- **Niet publiek of niet gevonden:**
  - prijzen: Rancher Prime, Firefly, env0 (alleen een secundair cijfer), Nomad Enterprise, VMware-lijstprijzen;
  - de clouddekking en vereiste rechten van Pulumi-discovery en Firefly.
- **Onbevestigd en te verifiëren:**
  - PDM-connectiviteitseisen en de 80%-subscriptionregel;
  - de licentie van Proxmox VE (AGPLv3) en Portainer CE (zlib);
  - de CNCF-status van OpenTofu;
  - de BSL-status van Terraform;
  - details van de Rancher-rollen;
  - het REST-pad en de ACL-versie van Xen Orchestra;
  - de status van Kubernetes v1.37;
  - het aantal Proxmox-hosts (">800.000") en de Gartner-MQ-positie.
- **Marktdata:** het merendeel is survey-data van belanghebbenden (CloudBolt; Rimini Street als VMware-supportleverancier [28][29]). Er is geen onafhankelijke meting van het Proxmox-marktaandeel gevonden.
- **Juridisch en compliance:** het opslaan van API-credentials van klanten door een SaaS-leverancier, met NIS2-, AVG- en verwerkersovereenkomst-implicaties, is niet onderzocht.
- **Validatie bij NEXORA-klanten:** welke hypervisors, containerplatforms en clouds draaien er werkelijk? Dit bepaalt de definitieve volgorde van F2, F4, F11–F13.
- **Docker Engine-API:** de volledige lijst objecttypen en events stond niet op de geopende pagina [10]. Ook Docker-objectlabels als relatiebron zijn niet geverifieerd.
