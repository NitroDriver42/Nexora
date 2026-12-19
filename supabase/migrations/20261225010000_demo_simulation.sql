-- Demo 2.0 (ADR 0027), stap 2: NEXORA Demo Corporation en de simulatiemotor.
--
-- Alles hier werkt alleen in demo-organisaties (app.assert_demo_org) en schrijft alleen bron 'demo'. Productie
-- verandert niet: geen tabel, functie of trigger die productie leest of schrijft, behalve het leesbare stempel in
-- live_state, dat voor productie hetzelfde blijft.
--
-- Eén bron van waarheid: een meetwaarde is basis(apparaat, meetwaarde, tijd) plus het effect van scenario's op dat
-- moment. Historie en nieuwe punten komen uit dezelfde functies; alle pagina's lezen dezelfde metric_samples.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Dataset: de bestaande vestigingen (Utrecht, Tilburg) plus Amsterdam, Rotterdam, Eindhoven en Frankfurt.
-- ---------------------------------------------------------------------------------------------------------------
alter function app.demo_catalog() rename to demo_catalog_base;
alter function app.demo_locations() rename to demo_locations_base;
alter function app.demo_networks() rename to demo_networks_base;
alter function app.demo_extra_links() rename to demo_extra_links_base;

create function app.demo_locations()
returns table (loc text, name text, city text, address text)
language sql immutable set search_path = '' as $$
  select l.loc, case l.loc when 'UTR' then 'Kantoor Utrecht' else l.name end, l.city, l.address from app.demo_locations_base() l
  union all
  values ('AMS', 'Hoofdkantoor Amsterdam', 'Amsterdam', 'Demoplein 1 (fictief)'),
         ('RDC', 'Datacenter Rotterdam', 'Rotterdam', 'Serverweg 40 (fictief)'),
         ('EHV', 'Ontwikkelcentrum Eindhoven', 'Eindhoven', 'Codepad 7 (fictief)'),
         ('FRA', 'Cloudregio Frankfurt', 'Frankfurt am Main', 'eu-central (fictief)')
$$;

create function app.demo_networks()
returns table (loc text, vlan integer, name text, cidr cidr, purpose text)
language sql immutable set search_path = '' as $$
  select * from app.demo_networks_base()
  union all
  values ('AMS', 210, 'AMS-Servers', '10.30.10.0/24'::cidr, 'Servers hoofdkantoor'),
         ('AMS', 220, 'AMS-Werkplekken', '10.30.20.0/24', 'Bekabelde werkplekken'),
         ('AMS', 230, 'AMS-Beheer', '10.30.30.0/24', 'Beheer van netwerkapparatuur'),
         ('AMS', 240, 'AMS-Draadloos', '10.30.40.0/24', 'Draadloze laptops'),
         ('AMS', 250, 'AMS-Printers', '10.30.50.0/24', 'Printers'),
         ('RDC', 310, 'RDC-Servers', '10.40.10.0/24', 'Hypervisors, databaseservers en virtuele machines'),
         ('RDC', 320, 'RDC-Opslag', '10.40.20.0/24', 'Opslagnetwerk'),
         ('RDC', 330, 'RDC-Beheer', '10.40.30.0/24', 'Beheer, routers en load balancers'),
         ('EHV', 410, 'EHV-Ontwikkeling', '10.50.10.0/24', 'Ontwikkelservers en Kubernetes'),
         ('EHV', 430, 'EHV-Beheer', '10.50.30.0/24', 'Beheer van netwerkapparatuur'),
         ('FRA', 510, 'FRA-VPC', '10.60.10.0/24', 'Cloudnetwerk (VPC)'),
         ('FRA', 530, 'FRA-Beheer', '10.60.30.0/24', 'Beheer en gateways')
$$;

-- Nieuwe apparaten. Volgorde binnen een vestiging bepaalt de plek in de eigen indeling (raster per vestiging).
create function app.demo_catalog_corp()
returns table (
  name text, type text, category text, loc text, vlan integer, oct integer, department text, owner text,
  vendor text, model text, os text, crit text, status text, outdated boolean, cert_days integer,
  age_months integer, warranty_years integer, x integer, y integer, offline_min integer, uplink text, link text
)
language sql immutable set search_path = '' as $$
  with rows as (
    select * from (values
      -- Amsterdam, hoofdkantoor
      (1,'AMS-RTR-001','router','router','AMS',230,1,'IT-beheer','Juniper','MX204','Junos 23.2','critical','active',false,null::int,20,'RDC-RTR-001','fiber'),
      (2,'AMS-RTR-002','router','router','AMS',230,2,'IT-beheer','Juniper','MX204','Junos 23.2','critical','active',false,null,20,'RDC-RTR-002','fiber'),
      (3,'AMS-FW-001','firewall','firewall','AMS',230,3,'IT-beheer','Palo Alto Networks','PA-3410','PAN-OS 11.1','critical','active',false,null,18,'AMS-RTR-001','ethernet'),
      (4,'AMS-FW-002','firewall','firewall','AMS',230,4,'IT-beheer','Palo Alto Networks','PA-3410','PAN-OS 11.1','critical','active',false,null,18,'AMS-RTR-002','ethernet'),
      (5,'AMS-SW-001','switch','network_switch','AMS',230,11,'IT-beheer','Arista','7050X3','EOS 4.31','critical','active',false,null,18,'AMS-FW-001','fiber'),
      (6,'AMS-SW-002','switch','network_switch','AMS',230,12,'IT-beheer','Arista','7050X3','EOS 4.31','critical','active',false,null,18,'AMS-FW-002','fiber'),
      (7,'AMS-SW-003','switch','network_switch','AMS',230,13,'IT-beheer','Aruba','CX 6300M','AOS-CX 10.13','high','active',false,null,24,'AMS-SW-001','fiber'),
      (8,'AMS-SW-004','switch','network_switch','AMS',230,14,'IT-beheer','Aruba','CX 6300M','AOS-CX 10.13','high','active',false,null,24,'AMS-SW-002','fiber'),
      (9,'AMS-AP-001','access_point','access_point','AMS',230,21,'IT-beheer','Aruba','AP-635','AOS 10.5','normal','active',false,null,14,'AMS-SW-003','ethernet'),
      (10,'AMS-AP-002','access_point','access_point','AMS',230,22,'IT-beheer','Aruba','AP-635','AOS 10.5','normal','active',false,null,14,'AMS-SW-003','ethernet'),
      (11,'AMS-AP-003','access_point','access_point','AMS',230,23,'IT-beheer','Aruba','AP-635','AOS 10.5','normal','active',false,null,14,'AMS-SW-004','ethernet'),
      (12,'AMS-SRV-001','server','server','AMS',210,11,'IT-beheer','Dell','PowerEdge R760','Windows Server 2022','critical','active',false,null,10,'AMS-SW-001','ethernet'),
      (13,'AMS-SRV-002','server','server','AMS',210,12,'IT-beheer','Dell','PowerEdge R760','Windows Server 2022','high','active',false,null,10,'AMS-SW-001','ethernet'),
      (14,'AMS-SRV-003','server','server','AMS',210,13,'IT-beheer','HPE','ProLiant DL380 Gen11','Ubuntu 24.04','high','active',false,null,8,'AMS-SW-002','ethernet'),
      (15,'AMS-SRV-004','server','server','AMS',210,14,'IT-beheer','HPE','ProLiant DL380 Gen10','Windows Server 2019','normal','active',true,null,52,'AMS-SW-002','ethernet'),
      (16,'AMS-PRN-001','other','printer','AMS',250,11,'Financiën','HP','Color LaserJet Enterprise M555','Firmware 5.8','normal','active',false,null,26,'AMS-SW-003','ethernet'),
      (17,'AMS-PRN-002','other','printer','AMS',250,12,'Verkoop','HP','Color LaserJet Enterprise M555','Firmware 5.8','normal','active',false,null,26,'AMS-SW-003','ethernet'),
      (18,'AMS-PRN-003','other','printer','AMS',250,13,'IT-beheer','Kyocera','TASKalfa 3554ci','Firmware 2.4','normal','active',false,null,40,'AMS-SW-004','ethernet'),
      -- Rotterdam, datacenter
      (1,'RDC-RTR-001','router','router','RDC',330,1,'IT-beheer','Cisco','ASR 1001-X','IOS XE 17.12','critical','active',false,null,22,null,null),
      (2,'RDC-RTR-002','router','router','RDC',330,2,'IT-beheer','Cisco','ASR 1001-X','IOS XE 17.12','critical','active',false,null,22,'RDC-RTR-001','fiber'),
      (3,'RDC-RTR-003','router','router','RDC',330,3,'IT-beheer','Cisco','ASR 1001-X','IOS XE 17.12','critical','active',false,null,22,'RDC-RTR-001','fiber'),
      (4,'RDC-RTR-004','router','router','RDC',330,4,'IT-beheer','Cisco','ASR 1001-X','IOS XE 17.9','high','active',false,null,46,'RDC-RTR-002','fiber'),
      (5,'RDC-FW-001','firewall','firewall','RDC',330,5,'IT-beheer','Fortinet','FortiGate 600F','FortiOS 7.4','critical','active',false,null,16,'RDC-RTR-001','fiber'),
      (6,'RDC-FW-002','firewall','firewall','RDC',330,6,'IT-beheer','Fortinet','FortiGate 600F','FortiOS 7.4','critical','active',false,null,16,'RDC-RTR-002','fiber'),
      (7,'RDC-SW-001','switch','network_switch','RDC',330,11,'IT-beheer','Cisco','Nexus 93180YC-FX3','NX-OS 10.3','critical','active',false,null,16,'RDC-FW-001','fiber'),
      (8,'RDC-SW-002','switch','network_switch','RDC',330,12,'IT-beheer','Cisco','Nexus 93180YC-FX3','NX-OS 10.3','critical','active',false,null,16,'RDC-FW-002','fiber'),
      (9,'RDC-SW-003','switch','network_switch','RDC',330,13,'IT-beheer','Cisco','Nexus 93180YC-FX3','NX-OS 10.3','high','active',false,null,16,'RDC-SW-001','fiber'),
      (10,'RDC-SW-004','switch','network_switch','RDC',330,14,'IT-beheer','Cisco','Nexus 93180YC-FX3','NX-OS 10.3','high','active',false,null,16,'RDC-SW-002','fiber'),
      (11,'RDC-SW-005','switch','network_switch','RDC',330,15,'IT-beheer','Cisco','Nexus 9348GC-FXP','NX-OS 10.2','normal','active',false,null,34,'RDC-SW-001','fiber'),
      (12,'RDC-SW-006','switch','network_switch','RDC',330,16,'IT-beheer','Cisco','Nexus 9348GC-FXP','NX-OS 10.2','normal','active',false,null,34,'RDC-SW-002','fiber'),
      (13,'RDC-LB-001','load_balancer',null,'RDC',330,21,'IT-beheer','F5','BIG-IP i5800','TMOS 17.1','critical','active',false,null,20,'RDC-SW-001','ethernet'),
      (14,'RDC-LB-002','load_balancer',null,'RDC',330,22,'IT-beheer','F5','BIG-IP i5800','TMOS 17.1','critical','active',false,null,20,'RDC-SW-002','ethernet'),
      (15,'RDC-SRV-001','server','server','RDC',310,11,'IT-beheer','Dell','PowerEdge R750','VMware ESXi 8.0 U2','critical','active',false,null,20,'RDC-SW-003','ethernet'),
      (16,'RDC-SRV-002','server','server','RDC',310,12,'IT-beheer','Dell','PowerEdge R750','VMware ESXi 8.0 U2','critical','active',false,null,20,'RDC-SW-003','ethernet'),
      (17,'RDC-SRV-003','server','server','RDC',310,13,'IT-beheer','Dell','PowerEdge R750','VMware ESXi 8.0 U2','critical','active',false,null,20,'RDC-SW-003','ethernet'),
      (18,'RDC-SRV-004','server','server','RDC',310,14,'IT-beheer','Dell','PowerEdge R750','VMware ESXi 8.0 U2','critical','active',false,null,20,'RDC-SW-004','ethernet'),
      (19,'RDC-SRV-005','server','server','RDC',310,15,'IT-beheer','Dell','PowerEdge R750','VMware ESXi 8.0 U2','high','active',false,null,20,'RDC-SW-004','ethernet'),
      (20,'RDC-SRV-006','server','server','RDC',310,16,'IT-beheer','Dell','PowerEdge R750','VMware ESXi 8.0 U2','high','maintenance',false,null,20,'RDC-SW-004','ethernet'),
      (21,'RDC-SRV-007','server','server','RDC',310,17,'IT-beheer','HPE','ProLiant DL380 Gen10 Plus','Red Hat Enterprise Linux 9','high','active',false,null,30,'RDC-SW-005','ethernet'),
      (22,'RDC-SRV-008','server','server','RDC',310,18,'IT-beheer','HPE','ProLiant DL380 Gen10 Plus','Red Hat Enterprise Linux 9','high','active',false,null,30,'RDC-SW-005','ethernet'),
      (23,'RDC-SRV-009','server','server','RDC',310,19,'IT-beheer','HPE','ProLiant DL360 Gen10','Windows Server 2019','normal','active',true,null,58,'RDC-SW-006','ethernet'),
      (24,'RDC-SRV-010','server','server','RDC',310,20,'IT-beheer','Dell','PowerEdge R760xs','Red Hat Enterprise Linux 9','critical','active',false,null,12,'RDC-SW-003','ethernet'),
      (25,'RDC-SRV-011','server','server','RDC',310,21,'IT-beheer','Dell','PowerEdge R760xs','Red Hat Enterprise Linux 9','critical','active',false,null,12,'RDC-SW-004','ethernet'),
      (26,'RDC-SRV-012','server','server','RDC',310,22,'IT-beheer','Dell','PowerEdge R760xs','Windows Server 2022','high','active',false,null,12,'RDC-SW-004','ethernet'),
      (27,'RDC-DB-001','database',null,'RDC',null,null,'Financiën','PostgreSQL',null,'PostgreSQL 16','critical','active',false,null,null,'RDC-SRV-010','other'),
      (28,'RDC-DB-002','database',null,'RDC',null,null,'Verkoop','PostgreSQL',null,'PostgreSQL 16','critical','active',false,null,null,'RDC-SRV-011','other'),
      (29,'RDC-DB-003','database',null,'RDC',null,null,'IT-beheer','Microsoft',null,'SQL Server 2022','high','active',false,null,null,'RDC-SRV-012','other'),
      (30,'RDC-STO-001','storage','nas','RDC',320,11,'IT-beheer','NetApp','AFF A400','ONTAP 9.14','critical','active',false,null,18,'RDC-SW-003','fiber'),
      (31,'RDC-STO-002','storage','nas','RDC',320,12,'IT-beheer','NetApp','FAS2820','ONTAP 9.14','high','active',false,null,30,'RDC-SW-004','fiber'),
      -- Eindhoven, ontwikkelcentrum
      (1,'EHV-RTR-001','router','router','EHV',430,1,'Ontwikkeling','Cisco','ISR 4431','IOS XE 17.9','high','active',false,null,26,'RDC-RTR-003','fiber'),
      (2,'EHV-RTR-002','router','router','EHV',430,2,'Ontwikkeling','Cisco','ISR 4431','IOS XE 17.9','normal','active',false,null,26,'RDC-RTR-004','fiber'),
      (3,'EHV-SW-001','switch','network_switch','EHV',430,11,'Ontwikkeling','Ubiquiti','USW-Pro-48','UniFi 7.0','high','active',false,null,20,'EHV-RTR-001','ethernet'),
      (4,'EHV-SW-002','switch','network_switch','EHV',430,12,'Ontwikkeling','Ubiquiti','USW-Pro-48','UniFi 7.0','normal','active',false,null,20,'EHV-SW-001','ethernet'),
      (5,'EHV-SW-003','switch','network_switch','EHV',430,13,'Ontwikkeling','Ubiquiti','USW-Pro-24','UniFi 7.0','normal','active',false,null,20,'EHV-SW-001','ethernet'),
      (6,'EHV-SRV-001','server','server','EHV',410,11,'Ontwikkeling','Supermicro','SYS-120U-TNR','Proxmox VE 8.2','high','active',false,null,16,'EHV-SW-002','ethernet'),
      (7,'EHV-SRV-002','server','server','EHV',410,12,'Ontwikkeling','Supermicro','SYS-120U-TNR','Proxmox VE 8.2','high','active',false,null,16,'EHV-SW-002','ethernet'),
      (8,'EHV-SRV-003','server','server','EHV',410,13,'Ontwikkeling','Dell','PowerEdge R660','Ubuntu 22.04','high','active',false,null,14,'EHV-SW-002','ethernet'),
      (9,'EHV-SRV-004','server','server','EHV',410,14,'Ontwikkeling','Dell','PowerEdge R660','Ubuntu 24.04','high','active',false,null,10,'EHV-SW-003','ethernet'),
      (10,'EHV-SRV-005','server','server','EHV',410,15,'Ontwikkeling','Dell','PowerEdge R660','Ubuntu 24.04','high','active',false,null,10,'EHV-SW-003','ethernet'),
      (11,'EHV-SRV-006','server','server','EHV',410,16,'Ontwikkeling','Dell','PowerEdge R640','Ubuntu 20.04','normal','active',true,null,60,'EHV-SW-003','ethernet'),
      (12,'EHV-K8S-001','kubernetes',null,'EHV',410,30,'Ontwikkeling','Kubernetes','k3s-cluster (3 nodes)','Kubernetes 1.30','high','active',false,null,null,'EHV-SRV-004','virtual'),
      (13,'EHV-DB-001','database',null,'EHV',null,null,'Ontwikkeling','PostgreSQL',null,'PostgreSQL 16','normal','active',false,null,null,'EHV-SRV-003','other'),
      (14,'EHV-DB-002','database',null,'EHV',null,null,'Ontwikkeling','Redis',null,'Redis 7.2','normal','active',false,null,null,'EHV-SRV-003','other'),
      -- Frankfurt, cloudregio
      (1,'FRA-CLOUD-001','cloud_service',null,'FRA',null,null,'IT-beheer','Amazon Web Services','Cloudomgeving eu-central-1','Productieaccount','critical','active',false,null,null,'RDC-FW-001','virtual'),
      (2,'FRA-K8S-001','kubernetes',null,'FRA',510,5,'IT-beheer','Amazon Web Services','EKS-cluster productie','Kubernetes 1.30','critical','active',false,null,null,'FRA-INS-001','virtual'),
      (3,'FRA-K8S-002','kubernetes',null,'FRA',510,6,'IT-beheer','Amazon Web Services','EKS-cluster acceptatie','Kubernetes 1.29','high','active',true,null,null,'FRA-INS-006','virtual'),
      (4,'FRA-LB-001','load_balancer',null,'FRA',530,11,'IT-beheer','Amazon Web Services','Application Load Balancer','ALB','critical','active',false,40,null,'FRA-GW-001','api'),
      (5,'FRA-LB-002','load_balancer',null,'FRA',530,12,'IT-beheer','Amazon Web Services','Network Load Balancer','NLB','high','active',false,null,null,'FRA-GW-002','api'),
      (6,'FRA-GW-001','api_gateway',null,'FRA',530,21,'Verkoop','Amazon Web Services','API Gateway (REST)','v2','critical','active',false,12,null,'FRA-K8S-001','api'),
      (7,'FRA-GW-002','api_gateway',null,'FRA',530,22,'IT-beheer','Kong','Kong Gateway','3.7','high','active',false,null,null,'FRA-K8S-001','api'),
      (8,'FRA-DB-001','database',null,'FRA',null,null,'Verkoop','Amazon Web Services','RDS PostgreSQL','PostgreSQL 16','critical','active',false,null,null,'FRA-CLOUD-001','api'),
      (9,'FRA-DB-002','database',null,'FRA',null,null,'Verkoop','Amazon Web Services','Aurora MySQL','MySQL 8.0','high','active',false,null,null,'FRA-CLOUD-001','api'),
      (10,'FRA-DB-003','database',null,'FRA',null,null,'IT-beheer','Amazon Web Services','ElastiCache Redis','Redis 7.1','high','active',false,null,null,'FRA-CLOUD-001','api'),
      (11,'FRA-OBJ-001','storage',null,'FRA',null,null,'Verkoop','Amazon Web Services','S3-bucket productmedia','Standard','high','active',false,null,null,'FRA-CLOUD-001','api'),
      (12,'FRA-OBJ-002','storage',null,'FRA',null,null,'IT-beheer','Amazon Web Services','S3-bucket back-ups','Glacier Instant Retrieval','high','active',false,null,null,'FRA-CLOUD-001','api')
    ) as v(ord, name, type, category, loc, vlan, oct, department, vendor, model, os, crit, status, outdated, cert_days, age_months, uplink, link)
    union all
    -- Werkplekken en laptops in Amsterdam
    select 100 + i, 'AMS-WS-' || lpad(i::text, 3, '0'), 'workstation', 'desktop', 'AMS', 220, 100 + i,
      (array['Financiën','Verkoop','IT-beheer','Inkoop','HR'])[1 + i % 5],
      (array['Dell','HP','Lenovo'])[1 + i % 3], (array['OptiPlex 7020','EliteDesk 800 G9','ThinkCentre M90q'])[1 + i % 3],
      case when i % 9 = 0 then 'Windows 10 Pro 22H2' else 'Windows 11 Pro 23H2' end, 'normal', 'active', i % 9 = 0, null::int,
      2 + (i * 5) % 40, 'AMS-SW-00' || (3 + i % 2), 'ethernet'
    from generate_series(1, 25) i
    union all
    select 140 + i, 'AMS-LT-' || lpad(i::text, 3, '0'), 'workstation', 'laptop', 'AMS', 240, 100 + i,
      (array['Directie','Verkoop','IT-beheer','Marketing'])[1 + i % 4],
      (array['Lenovo','Dell','Apple'])[1 + i % 3], (array['ThinkPad X1 Carbon Gen 12','Latitude 7450','MacBook Pro 14'])[1 + i % 3],
      case when i % 3 = 2 then 'macOS 14 Sonoma' else 'Windows 11 Pro 23H2' end, 'normal',
      case when i = 6 then 'offline' else 'active' end, false, null::int, 1 + (i * 7) % 30, 'AMS-AP-00' || (1 + i % 3), 'wireless'
    from generate_series(1, 8) i
    union all
    -- Virtuele machines in Rotterdam (op de zes ESXi-hosts)
    select 100 + i, 'RDC-VM-' || lpad(i::text, 3, '0'), 'virtual_machine', 'virtual_machine', 'RDC', 310, 100 + i,
      (array['IT-beheer','Financiën','Verkoop','Logistiek'])[1 + i % 4], 'VMware', 'Virtuele machine',
      (array['Windows Server 2022','Red Hat Enterprise Linux 9','Ubuntu 22.04','Windows Server 2019'])[1 + i % 4],
      case when i <= 4 then 'critical' when i <= 12 then 'high' else 'normal' end,
      case when i = 17 then 'maintenance' else 'active' end, i % 4 = 3 and i > 10, null::int, null::int,
      'RDC-SRV-00' || (1 + (i - 1) % 6), 'virtual'
    from generate_series(1, 20) i
    union all
    -- Virtuele machines en containers in Eindhoven
    select 100 + i, 'EHV-VM-' || lpad(i::text, 3, '0'), 'virtual_machine', 'virtual_machine', 'EHV', 410, 100 + i,
      'Ontwikkeling', 'Proxmox', 'Virtuele machine', (array['Ubuntu 24.04','Debian 12','Windows Server 2022','Ubuntu 22.04'])[i],
      'normal', 'active', false, null::int, null::int, 'EHV-SRV-00' || (1 + (i - 1) % 2), 'virtual'
    from generate_series(1, 4) i
    union all
    select 200 + i, 'EHV-CTR-' || lpad(i::text, 3, '0'), 'container', null, 'EHV', null, null,
      'Ontwikkeling', 'Kubernetes', 'Pod', 'containerd 1.7', 'normal', 'active', false, null::int, null::int, 'EHV-K8S-001', 'virtual'
    from generate_series(1, 12) i
    union all
    -- Cloudinstanties en containers in Frankfurt
    select 100 + i, 'FRA-INS-' || lpad(i::text, 3, '0'), 'virtual_machine', 'virtual_machine', 'FRA', 510, 20 + i,
      'IT-beheer', 'Amazon Web Services', (array['m6i.xlarge','m6i.xlarge','m6i.xlarge','c6i.large','c6i.large','m6i.large','m6i.large','r6i.large','t3.medium','t3.medium'])[i],
      'Amazon Linux 2023', case when i <= 5 then 'critical' else 'high' end, 'active', false, null::int, null::int, 'FRA-CLOUD-001', 'virtual'
    from generate_series(1, 10) i
    union all
    select 200 + i, 'FRA-CTR-' || lpad(i::text, 3, '0'), 'container', null, 'FRA', null, null,
      'Verkoop', 'Kubernetes', 'Pod', 'containerd 1.7', case when i <= 5 then 'critical' else 'high' end, 'active', false, null::int, null::int,
      case when i <= 6 then 'FRA-K8S-001' else 'FRA-K8S-002' end, 'virtual'
    from generate_series(1, 8) i
  ), placed as (
    select r.*, row_number() over (partition by r.loc order by r.ord) as rn,
           case r.loc when 'AMS' then 1750 when 'RDC' then 2500 when 'EHV' then 3250 else 3700 end as band
      from rows r
  )
  select p.name, p.type, p.category, p.loc, p.vlan, p.oct, p.department,
         case when p.type = 'workstation' then
           (array['A. Vermeulen','B. van Dijk','C. Koster','D. Prins','E. Huisman','F. Peeters','G. Bosman','H. Willems',
                  'I. Verbeek','J. Maas','K. Kuipers','L. Postma','M. Schouten','N. Hoekstra','O. Verhoeven','P. Bakker'])[1 + p.rn::int % 16]
              when p.department = 'Ontwikkeling' then 'Platformteam'
              when p.loc = 'FRA' then 'Cloudteam'
              else 'IT-beheer' end,
         p.vendor, p.model, p.os, p.crit, p.status, p.outdated, p.cert_days, p.age_months,
         case when p.category is not null and p.type <> 'virtual_machine' then case when p.type = 'workstation' then 3 else 5 end end,
         (60 + ((p.rn - 1) % 10) * 160)::int, (p.band + ((p.rn - 1) / 10) * 85)::int,
         case when p.status = 'offline' then 2880 end,
         p.uplink, p.link
    from placed p
$$;

create function app.demo_catalog()
returns table (
  name text, type text, category text, loc text, vlan integer, oct integer, department text, owner text,
  vendor text, model text, os text, crit text, status text, outdated boolean, cert_days integer,
  age_months integer, warranty_years integer, x integer, y integer, offline_min integer, uplink text, link text
)
language sql immutable set search_path = '' as $$
  select * from app.demo_catalog_base() union all select * from app.demo_catalog_corp()
$$;

-- Toepassingsafhankelijkheden naast de uplinks: webverkeer, microservices, databases en back-ups.
create function app.demo_extra_links()
returns table (source text, target text, link text, label text)
language sql immutable set search_path = '' as $$
  select * from app.demo_extra_links_base()
  union all
  values ('RTR-UTR-01', 'RDC-RTR-002', 'fiber', 'WAN naar datacenter'),
         ('FW-TLB-01', 'RDC-FW-002', 'virtual', 'Site-to-site VPN'),
         ('RDC-LB-001', 'RDC-VM-001', 'api', 'Webpool'), ('RDC-LB-001', 'RDC-VM-002', 'api', 'Webpool'),
         ('RDC-LB-002', 'RDC-VM-003', 'api', 'Webpool'), ('RDC-LB-002', 'RDC-VM-004', 'api', 'Webpool'),
         ('RDC-VM-001', 'RDC-DB-001', 'api', 'Orderdatabase'), ('RDC-VM-002', 'RDC-DB-001', 'api', 'Orderdatabase'),
         ('RDC-VM-003', 'RDC-DB-002', 'api', 'Klantdatabase'), ('RDC-VM-004', 'RDC-DB-002', 'api', 'Klantdatabase'),
         ('RDC-VM-005', 'RDC-DB-003', 'api', 'Rapportagedatabase'),
         ('RDC-SRV-001', 'RDC-STO-001', 'storage', 'Datastore (NFS)'), ('RDC-SRV-002', 'RDC-STO-001', 'storage', 'Datastore (NFS)'),
         ('RDC-SRV-003', 'RDC-STO-001', 'storage', 'Datastore (NFS)'), ('RDC-SRV-004', 'RDC-STO-002', 'storage', 'Datastore (NFS)'),
         ('RDC-SRV-005', 'RDC-STO-002', 'storage', 'Datastore (NFS)'),
         ('ERP-applicatie', 'RDC-DB-001', 'api', 'Financiële koppeling'),
         ('Webportaal', 'FRA-GW-001', 'api', 'Klant-API'),
         ('FRA-K8S-001', 'FRA-INS-002', 'virtual', 'Kubernetes-node'), ('FRA-K8S-001', 'FRA-INS-003', 'virtual', 'Kubernetes-node'),
         ('FRA-K8S-001', 'FRA-INS-004', 'virtual', 'Kubernetes-node'), ('FRA-K8S-002', 'FRA-INS-007', 'virtual', 'Kubernetes-node'),
         ('FRA-GW-001', 'FRA-CTR-001', 'api', 'webshop-frontend'), ('FRA-GW-001', 'FRA-CTR-002', 'api', 'catalogus-service'),
         ('FRA-GW-001', 'FRA-CTR-003', 'api', 'order-service'), ('FRA-GW-002', 'FRA-CTR-005', 'api', 'auth-service'),
         ('FRA-CTR-001', 'FRA-CTR-002', 'api', 'Catalogus ophalen'), ('FRA-CTR-001', 'FRA-CTR-005', 'api', 'Inloggen'),
         ('FRA-CTR-003', 'FRA-CTR-004', 'api', 'Betalen'), ('FRA-CTR-003', 'FRA-CTR-006', 'api', 'Voorraad'),
         ('FRA-CTR-002', 'FRA-DB-001', 'api', 'Productdatabase'), ('FRA-CTR-002', 'FRA-OBJ-001', 'storage', 'Productafbeeldingen'),
         ('FRA-CTR-003', 'FRA-DB-001', 'api', 'Orderdatabase'), ('FRA-CTR-004', 'FRA-DB-002', 'api', 'Betaaldatabase'),
         ('FRA-CTR-005', 'FRA-DB-003', 'api', 'Sessies (cache)'), ('FRA-CTR-006', 'FRA-DB-002', 'api', 'Voorraaddatabase'),
         ('FRA-CTR-001', 'FRA-DB-003', 'api', 'Paginacache'),
         ('RDC-SRV-012', 'FRA-OBJ-002', 'storage', 'Back-ups naar de cloud'),
         ('EHV-K8S-001', 'EHV-SRV-005', 'virtual', 'Kubernetes-node'), ('EHV-K8S-001', 'EHV-SRV-006', 'virtual', 'Kubernetes-node'),
         ('EHV-CTR-001', 'EHV-DB-001', 'api', 'Testdatabase'), ('EHV-CTR-002', 'EHV-DB-001', 'api', 'Testdatabase'),
         ('EHV-CTR-003', 'EHV-DB-002', 'api', 'Cache'), ('EHV-CTR-004', 'EHV-DB-002', 'api', 'Cache')
$$;

revoke all on function app.demo_catalog(), app.demo_catalog_corp(), app.demo_catalog_base(), app.demo_locations(),
  app.demo_locations_base(), app.demo_networks(), app.demo_networks_base(), app.demo_extra_links(),
  app.demo_extra_links_base() from public, anon, authenticated;

-- Bestaande demo's: Utrecht heet nu "Kantoor Utrecht" (Amsterdam is het hoofdkantoor).
update public.locations l set name = 'Kantoor Utrecht'
 where l.name = 'Hoofdkantoor Utrecht'
   and exists (select 1 from public.organizations o where o.id = l.org_id and o.kind = 'demo')
   and not exists (select 1 from public.locations x where x.org_id = l.org_id and x.name = 'Kantoor Utrecht');
update public.components c set location = 'Kantoor Utrecht'
 where c.location = 'Hoofdkantoor Utrecht'
   and exists (select 1 from public.organizations o where o.id = c.org_id and o.kind = 'demo');

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Simulatietoestand en scenario's
-- ---------------------------------------------------------------------------------------------------------------
create table public.demo_simulations (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'paused')),
  speed text not null default 'normal' check (speed in ('slow', 'normal', 'fast')),
  started_at timestamptz not null default now(),
  last_tick_at timestamptz,
  last_viewed_at timestamptz,
  last_action_at timestamptz not null default now(),
  ticks integer not null default 0,
  auto_paused boolean not null default false,
  -- Historie: bij openen alleen de laatste 3 uur; de rest (24 uur en 30 dagen) vult pg_cron daarna aan.
  history_anchor timestamptz,
  history_complete boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.demo_scenarios (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('cpu_load', 'memory_pressure', 'network_congestion', 'database_slowdown',
    'service_degradation', 'device_offline', 'recovery', 'traffic_spike', 'storage_capacity', 'kubernetes_workload')),
  component_id uuid,
  intensity smallint not null check (intensity between 1 and 3),
  duration_minutes integer not null check (duration_minutes between 1 and 240),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  recovery text not null default 'gradual' check (recovery in ('gradual', 'instant')),
  status text not null default 'scheduled' check (status in ('scheduled', 'active', 'recovering', 'finished', 'stopped')),
  previous_status public.component_status,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  stopped_at timestamptz,
  finished_at timestamptz,
  check (ends_at > starts_at),
  foreign key (component_id, org_id) references public.components(id, org_id) on delete cascade
);
create index demo_scenarios_org_status_idx on public.demo_scenarios (org_id, status, starts_at desc);

alter table public.demo_simulations enable row level security;
alter table public.demo_scenarios enable row level security;
create policy demo_simulations_select on public.demo_simulations for select to authenticated using (app.is_member(org_id));
create policy demo_scenarios_select on public.demo_scenarios for select to authenticated using (app.is_member(org_id));
-- Schrijven gebeurt alleen via de functies hieronder (security definer, demo afgedwongen).
revoke all on public.demo_simulations, public.demo_scenarios from anon, authenticated;
grant select on public.demo_simulations, public.demo_scenarios to authenticated;
create trigger org_id_locked before update of org_id on public.demo_scenarios for each row execute function app.prevent_org_change();

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Het meetmodel
-- ---------------------------------------------------------------------------------------------------------------
-- Belasting over de dag (Europe/Amsterdam): werkdagen met een top rond 13:30, weekend laag; 's nachts een
-- back-upvenster rond 02:00 voor opslag en databases.
create function app.demo_load(p_t timestamptz, p_night boolean) returns double precision
language sql stable parallel safe set search_path = '' as $$
  select case when extract(isodow from l) < 6 then 0.08 + 0.92 * exp(-power(h - 13.5, 2) / 20.0)
              else 0.08 + 0.22 * exp(-power(h - 14, 2) / 24.0) end
         + case when p_night then 0.55 * exp(-power(case when h > 12 then h - 26 else h - 2 end, 2) / 1.2) else 0 end
    from (select p_t at time zone 'Europe/Amsterdam' as l) s,
    lateral (select extract(hour from s.l) + extract(minute from s.l) / 60.0 as h) hh
$$;

-- Soort gedrag per apparaat.
create function app.demo_class(p_type text, p_name text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case
    when p_type in ('router', 'switch', 'firewall', 'network', 'load_balancer') then 'network'
    when p_type = 'access_point' then 'ap'
    when p_type = 'workstation' then 'workstation'
    when p_type = 'server' then 'server'
    when p_type = 'virtual_machine' then 'vm'
    when p_type = 'database' then 'database'
    when p_type = 'api_gateway' then 'gateway'
    when p_type = 'container' then 'container'
    when p_type = 'kubernetes' then 'kubernetes'
    when p_type = 'storage' then 'storage'
    when p_type in ('application', 'cloud_service') then 'service'
    when p_type = 'other' and p_name like 'PRN%' then 'printer'
    when p_type = 'other' and p_name like '%-PRN-%' then 'printer'
    else 'other' end
$$;

-- Welke meetwaarden bij welke soort horen, met eenheid.
create function app.demo_metrics()
returns table (class text, metric text, unit text)
language sql immutable set search_path = '' as $$
  select c.class, m.metric, m.unit
    from (values
      ('network', '{cpu_percent,memory_percent,network_in_mbps,network_out_mbps,latency_ms,packet_loss_percent,active_connections,uptime_percent}'::text[]),
      ('ap', '{network_in_mbps,latency_ms,packet_loss_percent,active_connections,uptime_percent}'),
      ('workstation', '{cpu_percent,memory_percent,network_in_mbps,latency_ms}'),
      ('server', '{cpu_percent,memory_percent,storage_used_percent,network_in_mbps,network_out_mbps,latency_ms,disk_iops,uptime_percent}'),
      ('vm', '{cpu_percent,memory_percent,storage_used_percent,network_in_mbps,network_out_mbps,latency_ms,uptime_percent}'),
      ('database', '{cpu_percent,memory_percent,storage_used_percent,query_latency_ms,requests_per_second,active_connections,cache_hit_percent,disk_iops}'),
      ('service', '{cpu_percent,memory_percent,requests_per_second,response_time_ms,error_rate_percent,latency_ms,uptime_percent}'),
      ('gateway', '{requests_per_second,response_time_ms,error_rate_percent,latency_ms,active_connections,uptime_percent}'),
      ('container', '{cpu_percent,memory_percent,requests_per_second,response_time_ms,error_rate_percent,container_restarts}'),
      ('kubernetes', '{cpu_percent,memory_percent,pod_count,container_restarts,uptime_percent}'),
      ('storage', '{storage_used_percent,disk_iops,network_in_mbps,latency_ms,uptime_percent}'),
      ('printer', '{latency_ms,uptime_percent}'),
      ('other', '{latency_ms}')
    ) c(class, metrics)
    cross join lateral unnest(c.metrics) as u(metric)
    join (values ('cpu_percent', '%'), ('memory_percent', '%'), ('storage_used_percent', '%'), ('network_in_mbps', 'Mb/s'),
                 ('network_out_mbps', 'Mb/s'), ('latency_ms', 'ms'), ('packet_loss_percent', '%'), ('uptime_percent', '%'),
                 ('active_connections', 'connections'), ('requests_per_second', 'req/s'), ('response_time_ms', 'ms'),
                 ('error_rate_percent', '%'), ('disk_iops', 'IOPS'), ('query_latency_ms', 'ms'), ('cache_hit_percent', '%'),
                 ('container_restarts', 'restarts'), ('pod_count', 'pods')) m(metric, unit) on m.metric = u.metric
$$;

-- Scenario-effecten op een tijdstip: per apparaat en meetwaarde een optelling, een vermenigvuldiging en eventueel
-- een doelwaarde (opslag loopt vol). Doel en afhankelijken (twee stappen) volgens de afhankelijkheden.
create function app.demo_effects(p_org uuid, p_t timestamptz)
returns table (component_id uuid, metric text, add_v double precision, mul_v double precision, toward double precision, weight double precision)
language sql stable set search_path = '' as $$
  with sc as (
    select s.*, s.intensity::double precision as i,
           case
             when p_t < s.starts_at then 0
             when p_t < s.ends_at then least(1, extract(epoch from (p_t - s.starts_at)) / greatest(60, least(300, s.duration_minutes * 12)))
             when s.recovery = 'gradual' then greatest(0, 1 - extract(epoch from (p_t - s.ends_at)) / greatest(300, s.duration_minutes * 15))
             else 0 end as w
      from public.demo_scenarios s
     where s.org_id = p_org and s.kind <> 'recovery' and s.status in ('scheduled', 'active', 'recovering')
  ), live as (select * from sc where w > 0),
  -- Afhankelijken: wie (via één of twee stappen) van het doel afhangt.
  dep as (
    select l.id as scenario_id, d1.component_id as dependent from live l join public.dependencies d1 on d1.depends_on_id = l.component_id and d1.org_id = p_org
    union
    select l.id, d2.component_id from live l join public.dependencies d1 on d1.depends_on_id = l.component_id and d1.org_id = p_org
      join public.dependencies d2 on d2.depends_on_id = d1.component_id and d2.org_id = p_org
  ),
  -- Waar het doel zelf van afhangt (één stap): de servers achter een verkeerspiek.
  up as (
    select l.id as scenario_id, d.depends_on_id as upstream from live l join public.dependencies d on d.component_id = l.component_id and d.org_id = p_org
  ),
  e as (
    -- Doel
    select l.component_id, x.metric, x.add_v * l.w as add_v, 1 + (x.mul_v - 1) * l.w as mul_v, x.toward, l.w as weight
      from live l cross join lateral (values
        ('cpu_load', 'cpu_percent', 0, 1.0, (array[80, 93, 97])[l.intensity]::double precision),
        ('cpu_load', 'memory_percent', 5, 1.0, null),
        ('cpu_load', 'response_time_ms', 0, 1 + 0.3 * l.i, null),
        ('memory_pressure', 'memory_percent', 0, 1.0, (array[86, 94, 97])[l.intensity]::double precision),
        ('memory_pressure', 'cpu_percent', 6, 1.0, null),
        ('memory_pressure', 'response_time_ms', 0, 1 + 0.2 * l.i, null),
        ('network_congestion', 'network_in_mbps', 0, 1 + (array[0.8, 1.6, 2.5])[l.intensity], null),
        ('network_congestion', 'network_out_mbps', 0, 1 + (array[0.8, 1.6, 2.5])[l.intensity], null),
        ('network_congestion', 'latency_ms', (array[15, 40, 90])[l.intensity], 1.0, null),
        ('network_congestion', 'packet_loss_percent', (array[0.5, 2, 6])[l.intensity], 1.0, null),
        ('network_congestion', 'cpu_percent', 8 * l.i, 1.0, null),
        ('database_slowdown', 'query_latency_ms', 0, 1 + (array[2, 5, 10])[l.intensity], null),
        ('database_slowdown', 'cpu_percent', 12 + 8 * l.i, 1.0, null),
        ('database_slowdown', 'active_connections', 0, 1 + 0.5 * l.i, null),
        ('database_slowdown', 'cache_hit_percent', -(array[5, 10, 18])[l.intensity], 1.0, null),
        ('service_degradation', 'response_time_ms', 0, 1 + (array[1, 2.5, 5])[l.intensity], null),
        ('service_degradation', 'error_rate_percent', (array[2, 6, 15])[l.intensity], 1.0, null),
        ('service_degradation', 'requests_per_second', 0, 1 - (array[0.1, 0.2, 0.35])[l.intensity], null),
        ('service_degradation', 'uptime_percent', -(array[0.5, 1.5, 4])[l.intensity], 1.0, null),
        ('traffic_spike', 'requests_per_second', 0, 1 + (array[0.6, 1.5, 3])[l.intensity], null),
        ('traffic_spike', 'network_in_mbps', 0, 1 + (array[0.6, 1.5, 3])[l.intensity], null),
        ('traffic_spike', 'network_out_mbps', 0, 1 + (array[0.6, 1.5, 3])[l.intensity], null),
        ('traffic_spike', 'active_connections', 0, 1 + (array[0.6, 1.5, 3])[l.intensity], null),
        ('traffic_spike', 'cpu_percent', (array[10, 20, 35])[l.intensity], 1.0, null),
        ('traffic_spike', 'response_time_ms', 0, 1 + 0.2 * l.i, null),
        ('storage_capacity', 'storage_used_percent', 0, 1.0, (array[91, 95, 99])[l.intensity]::double precision),
        ('storage_capacity', 'disk_iops', 0, 1 + 0.3 * l.i, null),
        ('kubernetes_workload', 'pod_count', 0, 1 + (array[0.5, 1, 2])[l.intensity], null),
        ('kubernetes_workload', 'cpu_percent', (array[10, 25, 40])[l.intensity], 1.0, null),
        ('kubernetes_workload', 'memory_percent', (array[8, 18, 30])[l.intensity], 1.0, null),
        ('kubernetes_workload', 'container_restarts', (array[1, 3, 6])[l.intensity], 1.0, null),
        ('device_offline', 'cpu_percent', 0, 1.0, null)
      ) x(kind, metric, add_v, mul_v, toward)
     where x.kind = l.kind and l.component_id is not null
    union all
    -- Afhankelijken
    select dp.dependent, x.metric, x.add_v * l.w, 1 + (x.mul_v - 1) * l.w, null, l.w
      from live l join dep dp on dp.scenario_id = l.id
      cross join lateral (values
        ('cpu_load', 'response_time_ms', 0, 1 + 0.1 * l.i),
        ('network_congestion', 'latency_ms', (array[7, 20, 45])[l.intensity], 1.0),
        ('network_congestion', 'packet_loss_percent', (array[0.2, 0.7, 2])[l.intensity], 1.0),
        ('database_slowdown', 'response_time_ms', (array[60, 200, 550])[l.intensity], 1.0),
        ('database_slowdown', 'error_rate_percent', (array[0.5, 2, 5])[l.intensity], 1.0),
        ('database_slowdown', 'requests_per_second', 0, 1 - 0.1 * l.i),
        ('service_degradation', 'response_time_ms', (array[30, 90, 250])[l.intensity], 1.0),
        ('service_degradation', 'error_rate_percent', (array[0.3, 1, 3])[l.intensity], 1.0),
        ('device_offline', 'error_rate_percent', 3 * l.i, 1.0),
        ('device_offline', 'response_time_ms', 0, 1 + 0.5 * l.i),
        ('device_offline', 'latency_ms', 10 * l.i, 1.0),
        ('device_offline', 'packet_loss_percent', 1.5 * l.i, 1.0),
        ('kubernetes_workload', 'cpu_percent', (array[10, 25, 45])[l.intensity], 1.0),
        ('kubernetes_workload', 'memory_percent', (array[5, 12, 25])[l.intensity], 1.0),
        ('kubernetes_workload', 'container_restarts', (array[0, 1, 3])[l.intensity], 1.0)
      ) x(kind, metric, add_v, mul_v)
     where x.kind = l.kind
    union all
    -- Achterliggende systemen bij een verkeerspiek
    select u.upstream, x.metric, x.add_v * l.w, 1 + (x.mul_v - 1) * l.w, null, l.w
      from live l join up u on u.scenario_id = l.id
      cross join lateral (values
        ('cpu_percent', (array[5, 12, 20])[l.intensity], 1.0),
        ('network_in_mbps', 0, 1 + 0.3 * l.i),
        ('requests_per_second', 0, 1 + 0.5 * l.i),
        ('query_latency_ms', 0, 1 + 0.4 * l.i)
      ) x(metric, add_v, mul_v)
     where l.kind = 'traffic_spike'
  )
  select e.component_id, e.metric, sum(e.add_v), exp(sum(ln(greatest(e.mul_v, 0.01)))), max(e.toward), max(case when e.toward is not null then e.weight end)
    from e group by e.component_id, e.metric
$$;

-- Het model voor alle apparaten en tijdstippen in één keer (verzamelingsgewijs: geen functieaanroep per punt).
-- Per apparaat en meetwaarde vaste kenmerken uit een hash van het id; per tijdstip de dagcurve; ruis en pieken uit
-- hashint8extended(blok, zaad). Herhaalbaar: hetzelfde apparaat op hetzelfde tijdstip geeft dezelfde basiswaarde.
--   n1: vloeiende ruis per 15 minuten, n2: per 2,5 minuut, s: af en toe een piek (per blok van 6 uur een kans van
--   1 op 4, een driehoek van 20 tot 40 minuten), l: belasting over de dag.
create function app.demo_values(p_org uuid, p_times timestamptz[], p_skip jsonb default '{}'::jsonb)
returns table (component_id uuid, metric text, unit text, recorded_at timestamptz, value numeric)
language sql stable set search_path = '' as $$
  with tp as (
    select t, extract(epoch from t)::double precision as e, app.demo_load(t, false) as ld, app.demo_load(t, true) as lnight
      from unnest(p_times) t
  ), cm as (
    select c.id, c.name, k.class, m.metric, m.unit, h.seed,
           (h.seed & 2147483647)::double precision / 2147483648.0 as r,
           (hashtextextended(c.id::text || ':' || m.metric, 11) & 2147483647)::double precision / 2147483648.0 as r2,
           case when c.name like 'FRA-%' then 14 when c.name like '%TLB%' then 8 when c.name like 'EHV-%' then 4 else 0 end as site,
           (p_skip ->> c.id::text)::timestamptz as off_at
      from public.components c
      cross join lateral (select app.demo_class(c.type::text, c.name) as class) k
      join app.demo_metrics() m on m.class = k.class
      cross join lateral (select hashtextextended(c.id::text || ':' || m.metric, 7) as seed) h
     where c.org_id = p_org and c.status <> 'retired' and (c.status <> 'offline' or p_skip ? c.id::text)
  ), ef as (
    select tp.t, f.component_id, f.metric, f.add_v, f.mul_v, f.toward, f.weight
      from tp cross join lateral app.demo_effects(p_org, tp.t) f
  ), x as (
    select cm.id, cm.name, cm.class, cm.metric, cm.unit, cm.r, cm.r2, cm.site, tp.t, tp.e,
           case when cm.class in ('database', 'storage') then tp.lnight else tp.ld end as l,
           (q.a1 + (q.b1 - q.a1) * (1 - cos(pi() * g.f1)) / 2) * 2 - 1 as n1,
           (q.a2 + (q.b2 - q.a2) * (1 - cos(pi() * g.f2)) / 2) * 2 - 1 as n2,
           case when q.sp < 0.25 then greatest(0, 1 - abs(tp.e - (g.w * 21600 + 2400 + q.sc * 16800)) / (600 + q.sh * 600)) else 0 end as s
      from cm cross join tp
      cross join lateral (select tp.e / 900 - floor(tp.e / 900) as f1, floor(tp.e / 900)::bigint as i1,
                                 tp.e / 150 - floor(tp.e / 150) as f2, floor(tp.e / 150)::bigint as i2,
                                 floor(tp.e / 21600)::bigint as w) g
      cross join lateral (select
          (hashint8extended(g.i1, cm.seed) & 2147483647)::double precision / 2147483648.0 as a1,
          (hashint8extended(g.i1 + 1, cm.seed) & 2147483647)::double precision / 2147483648.0 as b1,
          (hashint8extended(g.i2, cm.seed # 1) & 2147483647)::double precision / 2147483648.0 as a2,
          (hashint8extended(g.i2 + 1, cm.seed # 1) & 2147483647)::double precision / 2147483648.0 as b2,
          (hashint8extended(g.w, cm.seed # 2) & 2147483647)::double precision / 2147483648.0 as sp,
          (hashint8extended(g.w, cm.seed # 3) & 2147483647)::double precision / 2147483648.0 as sc,
          (hashint8extended(g.w, cm.seed # 4) & 2147483647)::double precision / 2147483648.0 as sh) q
     where cm.off_at is null or tp.t <= cm.off_at
  ), b as (
    select x.id, x.metric, x.unit, x.t, case x.metric
      when 'cpu_percent' then
        (case x.class when 'workstation' then 4 + 8 * x.r when 'database' then 22 + 14 * x.r when 'kubernetes' then 28 + 14 * x.r
                      when 'network' then 6 + 10 * x.r when 'container' then 8 + 18 * x.r else 10 + 18 * x.r end)
        + (case x.class when 'network' then 12 when 'workstation' then 28 when 'database' then 30 else 32 end) * x.l * (0.7 + 0.3 * x.r2)
        + 5 * x.n1 + 1.5 * x.n2 + 34 * x.s
      when 'memory_percent' then 34 + 30 * x.r + 9 * x.l + 3 * x.n1 + 0.6 * x.n2 + 8 * x.s
      when 'storage_used_percent' then
        case when x.name = 'NAS-UTR-01' then 92.5 + 0.8 * sin(x.e / 864000.0) + 0.3 * x.n1
             when x.name = 'SRV-FILE-01' then 83 + 2 * sin(x.e / 864000.0) + 0.3 * x.n1
             else 28 + 46 * x.r + 4 * sin(x.e / 1728000.0 + x.r * 6) + 0.4 * x.n1 end
      when 'network_in_mbps' then
        (case x.class when 'network' then 140 + 520 * x.r when 'ap' then 18 + 60 * x.r when 'server' then 25 + 110 * x.r
                      when 'storage' then 40 + 160 * x.r when 'vm' then 6 + 40 * x.r else 0.6 + 4 * x.r end)
        * (0.22 + 0.78 * x.l) * (1 + 0.14 * x.n1 + 0.04 * x.n2) * (1 + 0.6 * x.s)
      when 'network_out_mbps' then
        (case x.class when 'network' then 60 + 260 * x.r when 'server' then 12 + 60 * x.r when 'vm' then 3 + 22 * x.r else 1 + 3 * x.r end)
        * (0.2 + 0.8 * x.l) * (1 + 0.16 * x.n1 + 0.05 * x.n2) * (1 + 0.5 * x.s)
      when 'latency_ms' then
        (case x.class when 'network' then 0.5 + 1.4 * x.r when 'workstation' then 1.8 + 4 * x.r when 'ap' then 2.5 + 4 * x.r
                      when 'service' then 18 + 20 * x.r when 'gateway' then 8 + 10 * x.r when 'printer' then 2 + 3 * x.r else 0.7 + 2 * x.r end
         + x.site) * (1 + 0.25 * x.l) * (1 + 0.12 * x.n1) + x.s * (8 + 18 * x.r)
      when 'packet_loss_percent' then 0.01 + 0.04 * x.r + 0.03 * greatest(x.n1, 0) + 0.7 * x.s
      when 'uptime_percent' then 99.9 + 0.09 * x.r - 0.25 * x.s
      when 'active_connections' then
        (case x.class when 'network' then 600 + 2600 * x.r when 'ap' then 8 + 34 * x.r when 'database' then 40 + 110 * x.r
                      when 'gateway' then 300 + 900 * x.r else 60 + 240 * x.r end) * (0.18 + 0.82 * x.l) * (1 + 0.1 * x.n1)
      when 'requests_per_second' then
        (case x.class when 'gateway' then 280 + 900 * x.r when 'database' then 180 + 800 * x.r when 'container' then 18 + 140 * x.r
                      else 35 + 190 * x.r end) * (0.12 + 0.88 * x.l) * (1 + 0.12 * x.n1 + 0.04 * x.n2) * (1 + 0.8 * x.s)
      when 'response_time_ms' then
        (case x.class when 'gateway' then 22 + 36 * x.r when 'container' then 14 + 55 * x.r else 75 + 120 * x.r end)
        * (1 + 0.28 * x.l) * (1 + 0.1 * x.n1) * (1 + 1.4 * x.s)
      when 'error_rate_percent' then 0.04 + 0.35 * x.r + 0.06 * greatest(x.n1, 0) + 1.8 * x.s
      when 'disk_iops' then
        (case x.class when 'storage' then 4500 + 14000 * x.r when 'database' then 1800 + 6000 * x.r when 'server' then 700 + 2400 * x.r
                      else 150 + 700 * x.r end) * (0.28 + 0.72 * x.l) * (1 + 0.15 * x.n1)
      when 'query_latency_ms' then (2 + 6 * x.r) * (1 + 0.4 * x.l) * (1 + 0.2 * x.n1) * (1 + 3 * x.s)
      when 'cache_hit_percent' then 95.5 + 3.8 * x.r - 2 * x.l - 5 * x.s + 0.4 * x.n1
      when 'container_restarts' then case when x.s > 0.6 then 1 + floor(3 * x.r2) when x.n2 > 0.97 then 1 else 0 end
      when 'pod_count' then round((26 + 40 * x.r) * (0.82 + 0.3 * x.l))
      else 1 end::double precision as v, x.n1
      from x
  )
  select b.id, b.metric, b.unit, b.t, round(case
      when b.metric in ('storage_used_percent', 'cache_hit_percent') then least(99.9, greatest(0, w.v))
      when b.metric in ('cpu_percent', 'memory_percent', 'error_rate_percent', 'packet_loss_percent', 'uptime_percent') then least(100, greatest(0, w.v))
      when b.metric in ('container_restarts', 'pod_count') then greatest(0, round(w.v))
      else greatest(0, w.v) end::numeric, 2)
    from b
    left join ef on ef.t = b.t and ef.component_id = b.id and ef.metric = b.metric
    cross join lateral (select b.v * coalesce(ef.mul_v, 1) + coalesce(ef.add_v, 0) as raw) m
    cross join lateral (select case when ef.toward is not null then m.raw + (ef.toward + 1.5 * b.n1 - m.raw) * coalesce(ef.weight, 0) else m.raw end as v) w
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Meetpunten schrijven: historie en de stap
-- ---------------------------------------------------------------------------------------------------------------
-- Schrijft meetpunten voor alle meetbare apparaten van een demo op de gegeven tijdstippen. Buiten gebruik en offline
-- apparaten krijgen geen punt; p_skip geeft voor de historie per apparaat het moment van uitvallen.
create function app.demo_write_samples(p_org uuid, p_times timestamptz[], p_skip jsonb default '{}'::jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
  select p_org, v.component_id, v.metric, v.value, v.unit, 'demo', v.recorded_at from app.demo_values(p_org, p_times, p_skip) v;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Historie: 24 uur per 10 minuten en daarvoor tot 30 dagen per 12 uur, gerekend vanaf p_anchor. p_recent: alleen de
-- laatste 3 uur (bij openen, binnen de tijdslimiet van een verzoek); anders de rest (pg_cron, zonder die limiet).
-- Apparaten die in de dataset al een tijd offline zijn, hebben vanaf dat moment geen punten.
create function app.demo_seed_history(p_org uuid, p_anchor timestamptz, p_recent boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_times timestamptz[]; v_offline jsonb;
begin
  perform app.assert_demo_org(p_org);
  select array_agg(t order by t) into v_times from (
    select p_anchor - g * interval '10 minutes' as t from generate_series(0, 144) g
    union all select p_anchor - interval '24 hours' - g * interval '12 hours' from generate_series(1, 58) g
  ) x where (t >= p_anchor - interval '3 hours') = p_recent;
  select coalesce(jsonb_object_agg(c.id::text, p_anchor - make_interval(mins => k.offline_min)), '{}'::jsonb) into v_offline
    from public.components c join app.demo_catalog() k on k.name = c.name
   where c.org_id = p_org and k.offline_min is not null;
  return app.demo_write_samples(p_org, v_times, v_offline);
end $$;

-- Achtergrond: de rest van de historie voor één demo. Houdt de simulatierij vast, zodat een reset niet tegelijk loopt.
create function app.demo_backfill(p_org uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare sim public.demo_simulations%rowtype; v_n integer;
begin
  select * into sim from public.demo_simulations where org_id = p_org and not history_complete for update skip locked;
  if not found or sim.history_anchor is null then return 0; end if;
  delete from public.metric_samples m where m.org_id = p_org and m.source = 'demo' and m.recorded_at < sim.history_anchor - interval '3 hours'
     and m.metric <> 'storage_total_gb';
  v_n := app.demo_seed_history(p_org, sim.history_anchor, false);
  update public.demo_simulations set history_complete = true, updated_at = now() where org_id = p_org;
  return v_n;
end $$;

-- Gebruikersacties die de demo herschrijven, wachten niet op het aanvullen van de historie.
create function app.demo_lock(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.demo_simulations where org_id = p_org for update nowait;
exception when lock_not_available then
  raise exception 'De demo wordt nog opgebouwd; probeer het over een minuut opnieuw.' using errcode = '55P03';
end $$;

-- Een gebeurtenis van de simulatie (bron demo).
create function app.demo_event(p_org uuid, p_component uuid, p_type text, p_severity text, p_message text, p_at timestamptz default now())
returns void language sql security definer set search_path = '' as $$
  insert into public.infrastructure_events (org_id, component_id, event_type, severity, message, source, created_at)
  values (p_org, p_component, p_type, p_severity, left(p_message, 500), 'demo', p_at)
$$;

create function app.demo_kind_label(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case p_kind
    when 'cpu_load' then 'Hoge CPU-belasting' when 'memory_pressure' then 'Geheugendruk' when 'network_congestion' then 'Netwerkcongestie'
    when 'database_slowdown' then 'Tragere database' when 'service_degradation' then 'Verminderde dienst' when 'device_offline' then 'Apparaat offline'
    when 'recovery' then 'Herstel' when 'traffic_spike' then 'Verkeerspiek' when 'storage_capacity' then 'Opslag loopt vol'
    when 'kubernetes_workload' then 'Kubernetes-belasting' else p_kind end
$$;

-- Scenario's doorzetten tot p_t: gepland -> actief -> herstellend -> klaar, met het apparaat offline en terug.
create function app.demo_advance_scenarios(p_org uuid, p_t timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.demo_scenarios%rowtype; v_name text;
begin
  for s in select * from public.demo_scenarios where org_id = p_org and status = 'scheduled' and starts_at <= p_t order by starts_at for update loop
    select name into v_name from public.components where id = s.component_id;
    if s.kind = 'device_offline' and s.component_id is not null then
      update public.demo_scenarios set previous_status = (select status from public.components where id = s.component_id) where id = s.id;
      update public.components set status = 'offline' where id = s.component_id and org_id = p_org and status <> 'retired';
      perform app.demo_event(p_org, s.component_id, 'offline', 'critical', 'Simulatie: ' || coalesce(v_name, 'apparaat') || ' is offline', p_t);
    end if;
    update public.demo_scenarios set status = 'active' where id = s.id;
    perform app.demo_event(p_org, s.component_id, 'warning', 'warning',
      'Simulatie gestart: ' || app.demo_kind_label(s.kind) || coalesce(' op ' || v_name, '') || ' (' ||
      (array['laag', 'middel', 'hoog'])[s.intensity] || ', ' || s.duration_minutes || ' min)', p_t);
  end loop;

  for s in select * from public.demo_scenarios where org_id = p_org and status = 'active' and ends_at <= p_t for update loop
    select name into v_name from public.components where id = s.component_id;
    if s.kind = 'device_offline' and s.component_id is not null then
      update public.components set status = coalesce(nullif(s.previous_status, 'offline'), 'active')
       where id = s.component_id and org_id = p_org and status = 'offline';
      perform app.demo_event(p_org, s.component_id, 'online', 'info', 'Simulatie: ' || coalesce(v_name, 'apparaat') || ' is weer bereikbaar', p_t);
    end if;
    update public.demo_scenarios set status = case when s.recovery = 'gradual' then 'recovering' else 'finished' end,
           finished_at = case when s.recovery = 'gradual' then null else p_t end where id = s.id;
    perform app.demo_event(p_org, s.component_id, 'warning', 'info',
      'Simulatie afgelopen: ' || app.demo_kind_label(s.kind) || coalesce(' op ' || v_name, '') ||
      case when s.recovery = 'gradual' then '; waarden herstellen geleidelijk' else '' end, p_t);
  end loop;

  update public.demo_scenarios set status = 'finished', finished_at = p_t
   where org_id = p_org and status = 'recovering'
     and p_t >= ends_at + make_interval(secs => greatest(300, duration_minutes * 15));
end $$;

-- Opvallende veranderingen als gebeurtenis (hoogstens tien per stap): over een drempel heen of weer eronder.
create function app.demo_crossings(p_org uuid, p_prev timestamptz, p_t timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.infrastructure_events (org_id, component_id, event_type, severity, message, source, created_at)
  select p_org, x.id, 'warning', case when x.up then 'warning' else 'info' end,
         case when x.up then x.label || ' van ' || x.name || ' steeg naar ' || app.nl_number(x.now_v) || ' ' || x.unit
              else x.label || ' van ' || x.name || ' is weer normaal (' || app.nl_number(x.now_v) || ' ' || x.unit || ')' end,
         'demo', p_t
    from (
      select s.id, s.name, th.label, th.unit, s.now_v, s.now_v >= th.limit_v as up
        from (
          select c.id, c.name, m.metric,
                 m1.value as now_v,
                 (select m0.value from public.metric_samples m0
                   where m0.org_id = p_org and m0.component_id = c.id and m0.metric = m.metric and m0.recorded_at <= p_prev
                   order by m0.recorded_at desc limit 1) as prev_v
            from public.components c
            join app.demo_metrics() m on m.class = app.demo_class(c.type::text, c.name)
            join public.metric_samples m1 on m1.org_id = p_org and m1.component_id = c.id and m1.metric = m.metric and m1.recorded_at = p_t
           where c.org_id = p_org and m.metric in ('cpu_percent', 'memory_percent', 'latency_ms', 'response_time_ms', 'error_rate_percent', 'query_latency_ms', 'storage_used_percent')
        ) s
        join (values ('cpu_percent', 'CPU-gebruik', '%', 85::numeric), ('memory_percent', 'Geheugengebruik', '%', 90),
                     ('latency_ms', 'Latentie', 'ms', 100), ('response_time_ms', 'Responstijd', 'ms', 800),
                     ('error_rate_percent', 'Foutpercentage', '%', 5), ('query_latency_ms', 'Querylatentie', 'ms', 40),
                     ('storage_used_percent', 'Opslaggebruik', '%', 90)) th(metric, label, unit, limit_v) on th.metric = s.metric
       where s.prev_v is not null and (s.prev_v < th.limit_v) <> (s.now_v < th.limit_v)
       order by s.now_v >= th.limit_v desc, s.name
       limit 10
    ) x;
end $$;

-- De centrale stap. Doet niets als de simulatie gepauzeerd is of de vorige stap te recent was.
-- Haalt een gat in (hoogstens 30 tussenstappen, hoogstens 24 uur terug), zodat grafieken geen gaten tonen.
create function app.demo_tick_internal(p_org uuid, p_now timestamptz, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sim public.demo_simulations%rowtype;
  v_interval interval;
  v_from timestamptz;
  v_steps integer;
  v_times timestamptz[];
  v_t timestamptz;
  v_prev timestamptz;
  v_rows integer := 0;
begin
  select * into sim from public.demo_simulations where org_id = p_org for update skip locked;
  if not found then return jsonb_build_object('ticked', false, 'reason', 'busy_or_missing'); end if;
  if sim.status <> 'running' and not p_force then return jsonb_build_object('ticked', false, 'reason', 'paused'); end if;
  -- Twee keer op hetzelfde moment (bijvoorbeeld in één transactie) schrijft niets dubbel.
  if sim.last_tick_at is not null and sim.last_tick_at >= p_now then
    -- Wel scenario's doorzetten bij een handeling (starten of stoppen in dezelfde seconde als de vorige stap).
    if p_force then perform app.demo_advance_scenarios(p_org, p_now); end if;
    return jsonb_build_object('ticked', false, 'reason', 'not_due');
  end if;

  -- Zonder handeling pauzeert de simulatie na 2 uur zelf (opslag begrenzen); hervatten kan altijd.
  if sim.status = 'running' and sim.last_action_at < p_now - interval '2 hours' and not p_force then
    update public.demo_simulations set status = 'paused', auto_paused = true, updated_at = p_now where org_id = p_org;
    perform app.demo_event(p_org, null, 'warning', 'info', 'Simulatie automatisch gepauzeerd na 2 uur zonder handeling', p_now);
    return jsonb_build_object('ticked', false, 'reason', 'auto_paused');
  end if;

  v_interval := case sim.speed when 'slow' then interval '3 minutes' when 'fast' then interval '20 seconds' else interval '1 minute' end;
  if sim.last_tick_at is not null and sim.last_tick_at > p_now - v_interval and not p_force then
    return jsonb_build_object('ticked', false, 'reason', 'not_due');
  end if;

  v_from := greatest(coalesce(sim.last_tick_at, p_now - v_interval), p_now - interval '24 hours');
  -- Gelijke stukken van minstens één interval; de laatste valt precies op p_now.
  v_steps := least(30, greatest(1, floor(extract(epoch from (p_now - v_from)) / extract(epoch from v_interval))::integer));
  select array_agg(case when k = v_steps then p_now else v_from + (p_now - v_from) * k / v_steps end order by k) into v_times
    from generate_series(1, v_steps) k;

  v_prev := sim.last_tick_at;
  foreach v_t in array v_times loop
    perform app.demo_advance_scenarios(p_org, v_t);
    v_rows := v_rows + app.demo_write_samples(p_org, array[v_t]);
    if v_prev is not null and v_t = v_times[array_length(v_times, 1)] then perform app.demo_crossings(p_org, v_prev, v_t); end if;
  end loop;

  update public.demo_simulations set last_tick_at = v_times[array_length(v_times, 1)], ticks = ticks + array_length(v_times, 1), updated_at = p_now
   where org_id = p_org;
  return jsonb_build_object('ticked', true, 'steps', array_length(v_times, 1), 'samples', v_rows);
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Dataset aanvullen, historie en de verhalen bij het openen van de demo
-- ---------------------------------------------------------------------------------------------------------------
alter function app.seed_demo_dataset(uuid) rename to seed_demo_dataset_base;

create function app.seed_demo_dataset(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.seed_demo_dataset_base(p_org);

  -- Besturingssystemen die het profiel uit fase 3b niet kent (Red Hat, Amazon Linux, Proxmox, macOS).
  insert into public.software_inventory (org_id, component_id, name, publisher, version, install_date, category)
  select c.org_id, c.id, k.os,
         case when k.os like 'Red Hat%' then 'Red Hat' when k.os like 'Amazon%' then 'Amazon Web Services'
              when k.os like 'Proxmox%' then 'Proxmox Server Solutions' when k.os like 'macOS%' then 'Apple' else coalesce(k.vendor, 'Onbekend') end,
         null, current_date - 400, case when k.os like 'Proxmox%' then 'Hypervisor' else 'Besturingssysteem' end
    from public.components c join app.demo_catalog() k on k.name = c.name
   where c.org_id = p_org and k.category in ('laptop', 'desktop', 'server', 'virtual_machine')
     and not exists (select 1 from public.software_inventory s where s.component_id = c.id and s.category in ('Besturingssysteem', 'Hypervisor'));
  update public.software_inventory set publisher = 'Apple'
   where org_id = p_org and name like 'macOS%' and category = 'Besturingssysteem' and publisher <> 'Apple';

  -- Microservices en clusterdiensten als workloads (de applicatieweergave van de topologie).
  insert into public.component_workloads (org_id, component_id, kind, name, version, status, description, source)
  select c.org_id, c.id, v.kind, v.name, v.version, v.status, v.description, 'demo'
  from public.components c
  join (values
    ('FRA-CTR-001','container','webshop-frontend','4.12.0','running','Publieke webshop (Next.js)'),
    ('FRA-CTR-002','container','catalogus-service','2.8.1','running','Productcatalogus en zoeken'),
    ('FRA-CTR-003','container','order-service','3.4.0','running','Bestellingen en orderstatus'),
    ('FRA-CTR-004','container','betaal-service','1.19.2','running','Betalingen via de betaalprovider'),
    ('FRA-CTR-005','container','auth-service','5.1.0','running','Inloggen en tokens'),
    ('FRA-CTR-006','container','voorraad-service','2.2.3','running','Voorraad per magazijn'),
    ('FRA-CTR-007','container','notificatie-service','1.6.0','running','E-mail en pushberichten (acceptatie)'),
    ('FRA-CTR-008','container','rapportage-service','0.9.4','degraded','Rapportages (acceptatie)'),
    ('FRA-K8S-001','service','ingress-nginx','1.10','running','Ingress-controller'),
    ('FRA-K8S-001','service','cert-manager','1.15','running','Certificaten voor ingress'),
    ('FRA-GW-001','service','Klant-API v2','2.3','running','Publieke REST-API'),
    ('FRA-GW-002','service','Partner-API','1.7','running','API voor partners'),
    ('FRA-DB-001','database','orders, producten','16.3','running','Productiedatabase webshop'),
    ('FRA-DB-002','database','betalingen, voorraad','8.0','running','Transactiedatabase'),
    ('FRA-DB-003','database','sessies, paginacache','7.1','running','Cache'),
    ('RDC-DB-001','database','financiën','16.2','running','Financiële administratie'),
    ('RDC-DB-002','database','klanten','16.2','running','Klantgegevens'),
    ('RDC-DB-003','database','rapportage','2022','running','Datawarehouse'),
    ('RDC-LB-001','service','Virtuele server web-pool-a','17.1','running','HTTPS-verkeer naar RDC-VM-001/002'),
    ('RDC-LB-002','service','Virtuele server web-pool-b','17.1','running','HTTPS-verkeer naar RDC-VM-003/004'),
    ('EHV-K8S-001','service','Argo CD','2.11','running','Uitrol vanuit Git'),
    ('EHV-CTR-001','container','ci-runner-1','17.0','running','Build-agent'),
    ('EHV-CTR-002','container','ci-runner-2','17.0','running','Build-agent'),
    ('EHV-CTR-003','container','api-preview','pr-1482','running','Voorbeeldomgeving pull request'),
    ('EHV-CTR-004','container','web-preview','pr-1479','running','Voorbeeldomgeving pull request'),
    ('EHV-CTR-005','container','sonarqube','10.5','running','Codekwaliteit'),
    ('EHV-CTR-006','container','artifact-registry','3.9','running','Pakketten en images'),
    ('AMS-SRV-001','service','Active Directory Domain Services','2022','running','Domeincontroller Amsterdam'),
    ('AMS-SRV-002','service','Bestandsserver (SMB)','3.1.1','running','Afdelingsshares Amsterdam'),
    ('AMS-SRV-003','service','Printserver (CUPS)','2.4','running','Printers Amsterdam'),
    ('RDC-STO-001','service','NFS-datastores','9.14','running','Opslag voor ESXi')
  ) v(component_name, kind, name, version, status, description) on c.name = v.component_name
  where c.org_id = p_org
  on conflict (component_id, kind, name) do nothing;

  insert into public.risks (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
  select c.org_id, c.id, v.title, v.description, v.priority::public.risk_priority, 'open', 'rule', v.recommendation, v.rule_key
  from public.components c
  join (values
    ('FRA-GW-001','Certificaat API-gateway verloopt','Het TLS-certificaat van de Klant-API verloopt binnen twee weken.','high','Vernieuw het certificaat en rol het uit via de gateway.','demo_gw_cert'),
    ('RDC-SRV-009','Windows Server 2019 vervangen','De server draait een besturingssysteem dat binnenkort geen updates meer krijgt.','normal','Plan migratie naar Windows Server 2022.','demo_rdc_os'),
    ('FRA-K8S-002','Acceptatiecluster loopt achter','Kubernetes 1.29 is ouder dan het productiecluster.','normal','Werk het cluster bij naar 1.30.','demo_k8s_version'),
    ('EHV-SRV-006','Ubuntu 20.04 end-of-life','Standaardondersteuning voor Ubuntu 20.04 is gestopt.','high','Herinstalleer met Ubuntu 24.04 of verplaats de workloads naar het cluster.','demo_ehv_eol')
  ) v(name, title, description, priority, recommendation, rule_key) on c.name = v.name
  where c.org_id = p_org
  on conflict (org_id, component_id, rule_key) where source = 'rule' do nothing;

  -- In de demo reageren CPU- en geheugenalerts na 5 minuten (standaard 15), zodat een scenario snel zichtbaar wordt.
  update public.alert_rules set duration_minutes = 5
   where org_id = p_org and rule_type in ('cpu_high', 'memory_high') and default_key is not null and duration_minutes = 15;

  insert into public.demo_simulations (org_id) values (p_org) on conflict (org_id) do nothing;
end $$;

-- Telemetrie: historie uit het model en de gebeurtenissen met een verhaal. Vervangt de vaste reeks uit fase 3b.
create or replace function app.seed_demo_telemetry_impl(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := date_trunc('minute', now()); v_srv uuid;
begin
  if not app.has_role(p_org, array['admin'::public.member_role]) then
    raise exception 'Alleen beheerders mogen de demodata verversen';
  end if;
  perform app.seed_demo_dataset(p_org);
  perform app.demo_lock(p_org);
  -- Alleen de laatste 3 uur nu; oudere punten wist en herschrijft de achtergrondtaak (app.demo_backfill).
  delete from public.metric_samples m where m.org_id = p_org and m.source = 'demo'
     and (m.recorded_at >= v_now - interval '3 hours' or m.metric = 'storage_total_gb');
  delete from public.infrastructure_events e where e.org_id = p_org and e.source = 'demo';
  update public.demo_scenarios set status = 'stopped', stopped_at = v_now where org_id = p_org and status in ('scheduled', 'active', 'recovering');

  -- Het verhaal bij openen: SRV-APP-02 zit al een uur onder hoge CPU-belasting (een scenario, dus herstelbaar).
  select id into v_srv from public.components where org_id = p_org and name = 'SRV-APP-02';
  if v_srv is not null then
    insert into public.demo_scenarios (org_id, kind, component_id, intensity, duration_minutes, starts_at, ends_at, recovery, status, created_by)
    values (p_org, 'cpu_load', v_srv, 3, 150, v_now - interval '70 minutes', v_now + interval '80 minutes', 'gradual', 'active', null);
  end if;

  perform app.demo_seed_history(p_org, v_now, true);
  insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
  select c.org_id, c.id, 'storage_total_gb',
    case when c.name = 'NAS-UTR-01' then 48000 when c.name = 'NAS-TLB-01' then 16000 when c.name = 'RDC-STO-001' then 240000
         when c.name = 'RDC-STO-002' then 120000 when c.name like 'FRA-OBJ-%' then 50000
      else case c.type when 'database' then 2000 when 'server' then 4000 when 'virtual_machine' then 200
        when 'workstation' then 512 else 100 end end,
    'GB', 'demo', v_now - make_interval(mins => coalesce(k.offline_min, 0))
  from public.components c
  left join app.demo_catalog() k on k.name = c.name
  where c.org_id = p_org and c.status <> 'retired' and (c.status <> 'offline' or k.offline_min is not null)
    and app.demo_class(c.type::text, c.name) in ('server', 'vm', 'database', 'storage', 'workstation');
  update public.demo_simulations set status = 'running', last_tick_at = v_now, last_action_at = now(), auto_paused = false,
         history_anchor = v_now, history_complete = false, updated_at = now()
   where org_id = p_org;

  insert into public.infrastructure_events (org_id, component_id, event_type, severity, message, source, created_at)
  select c.org_id, c.id, v.event_type, v.severity, v.message, 'demo', v_now - v.age
  from public.components c
  join (values
    ('SW-TLB-02','offline','critical','Switch SW-TLB-02 onbereikbaar: geen heartbeat meer', interval '190 minutes'),
    ('WS-TLB-004','offline','warning','Werkplek onbereikbaar: uplink SW-TLB-02 is uitgevallen', interval '189 minutes'),
    ('WS-TLB-005','offline','warning','Werkplek onbereikbaar: uplink SW-TLB-02 is uitgevallen', interval '189 minutes'),
    ('WS-TLB-006','offline','warning','Werkplek onbereikbaar: uplink SW-TLB-02 is uitgevallen', interval '189 minutes'),
    ('PRN-TLB-03','offline','warning','Printer onbereikbaar: uplink SW-TLB-02 is uitgevallen', interval '189 minutes'),
    ('SW-TLB-CORE-01','warning','warning','Poort gi1/0/12 naar SW-TLB-02 is down', interval '188 minutes'),
    ('SRV-APP-02','warning','warning','CPU- en geheugendruk boven de normale waarde', interval '1 hour'),
    ('FW-01 (Cisco)','incident','critical','Beveiligingsregel blokkeert onbekende uitgaande verbinding', interval '2 hours'),
    ('ERP-database','configuration_changed','info','Databaseback-up voltooid', interval '3 hours'),
    ('NAS-UTR-01','warning','warning','Volume back-upopslag is voor 93% gevuld', interval '4 hours'),
    ('ESX-UTR-02','configuration_changed','info','Onderhoudsmodus ingeschakeld voor firmware-update; VM''s verplaatst naar ESX-UTR-01', interval '5 hours'),
    ('Mailrelay','warning','warning','Certificaat verloopt over 6 dagen', interval '6 hours'),
    ('Azure Backup','configuration_changed','info','Cloudback-up voltooid', interval '7 hours'),
    ('SW-UTR-02','offline','critical','Switch SW-UTR-02 reageert niet meer', interval '26 hours'),
    ('AP-UTR-02','warning','warning','Access point verloor uplink via SW-UTR-02', interval '25 hours 59 minutes'),
    ('PRN-UTR-02','warning','warning','Printer onbereikbaar via SW-UTR-02', interval '25 hours 59 minutes'),
    ('SW-UTR-02','online','info','Switch SW-UTR-02 weer bereikbaar na herstart', interval '25 hours 20 minutes'),
    ('AP-UTR-02','online','info','Access point weer verbonden', interval '25 hours 19 minutes'),
    ('Webportaal','configuration_changed','info','Nieuwe applicatierelease geïnstalleerd', interval '1 day 4 hours'),
    ('SRV-DC-01','service_started','info','Windows-updates geïnstalleerd en server herstart', interval '3 days'),
    ('LT-UTR-017','offline','warning','Laptop al 9 dagen niet gezien', interval '9 days'),
    ('WMS-applicatie','configuration_changed','info','WMS bijgewerkt naar versie 11.4', interval '12 days'),
    ('SRV-MON-01','component_added','info','Monitoringserver in gebruik genomen', interval '29 days'),
    ('FRA-CTR-003','configuration_changed','info','order-service 3.4.0 uitgerold via de pipeline', interval '50 minutes'),
    ('FRA-K8S-001','service_started','info','Node FRA-INS-004 toegevoegd aan het cluster', interval '9 hours'),
    ('RDC-SRV-006','configuration_changed','info','Onderhoudsmodus: BIOS- en firmware-update; VM''s verplaatst', interval '2 hours 30 minutes'),
    ('RDC-DB-001','configuration_changed','info','Nachtelijke back-up voltooid (412 GB)', interval '15 hours'),
    ('AMS-LT-006','offline','warning','Laptop al 2 dagen niet gezien', interval '2 days'),
    ('EHV-CTR-003','component_added','info','Voorbeeldomgeving api-preview (pr-1482) aangemaakt', interval '4 hours'),
    ('FRA-GW-001','warning','warning','TLS-certificaat van de Klant-API verloopt over 12 dagen', interval '5 hours')
  ) v(name, event_type, severity, message, age) on c.name = v.name
  where c.org_id = p_org;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. Wat gebruikers aanroepen (alleen demo; schrijven voor beheerders en engineers)
-- ---------------------------------------------------------------------------------------------------------------
create function app.assert_demo_operator(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_demo_org(p_org);
  if auth.uid() is null or not app.has_role(p_org, array['admin'::public.member_role, 'engineer'::public.member_role]) then
    raise exception 'Alleen beheerders en engineers bedienen de simulatie' using errcode = '42501';
  end if;
  perform app.enforce_rate_limit('demo_control', auth.uid()::text || ':' || p_org, 240, 3600);
end $$;

-- De stap, door een kijkend scherm. Leden mogen dit (de simulatie loopt door); niets anders.
create function public.demo_tick(p_org uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_demo_org(p_org);
  if not app.is_member(p_org) then raise exception 'geen toegang' using errcode = '42501'; end if;
  update public.demo_simulations set last_viewed_at = now()
   where org_id = p_org and (last_viewed_at is null or last_viewed_at < now() - interval '30 seconds');
  return app.demo_tick_internal(p_org, now());
end $$;

create function public.demo_control(p_org uuid, p_action text, p_speed text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_label text;
begin
  perform app.assert_demo_operator(p_org);
  insert into public.demo_simulations (org_id) values (p_org) on conflict (org_id) do nothing;
  if p_action in ('start', 'resume') then
    -- Na een pauze gaat de tijd verder vanaf nu: de pauze wordt niet achteraf ingevuld.
    update public.demo_simulations set status = 'running', auto_paused = false, last_action_at = now(), updated_at = now(),
           last_tick_at = case when status = 'paused' then null else last_tick_at end where org_id = p_org;
    v_label := 'Simulatie gestart';
  elsif p_action = 'pause' then
    update public.demo_simulations set status = 'paused', auto_paused = false, last_action_at = now(), updated_at = now() where org_id = p_org;
    v_label := 'Simulatie gepauzeerd';
  elsif p_action = 'speed' and p_speed in ('slow', 'normal', 'fast') then
    update public.demo_simulations set speed = p_speed, last_action_at = now(), updated_at = now() where org_id = p_org;
    v_label := 'Simulatiesnelheid: ' || case p_speed when 'slow' then 'langzaam' when 'fast' then 'snel' else 'normaal' end;
  else
    raise exception 'Onbekende bediening van de simulatie.' using errcode = '22023';
  end if;
  perform app.demo_event(p_org, null, 'configuration_changed', 'info', v_label);
  return app.demo_tick_internal(p_org, now(), p_action in ('start', 'resume'));
end $$;

create function public.demo_start_scenario(
  p_org uuid, p_kind text, p_component uuid, p_intensity integer, p_duration_minutes integer,
  p_start_in_minutes integer default 0, p_recovery text default 'gradual'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_start timestamptz; v_type text; v_name text; s public.demo_scenarios%rowtype;
begin
  perform app.assert_demo_operator(p_org);
  if p_kind not in ('cpu_load', 'memory_pressure', 'network_congestion', 'database_slowdown', 'service_degradation',
                    'device_offline', 'recovery', 'traffic_spike', 'storage_capacity', 'kubernetes_workload') then
    raise exception 'Kies een bekend scenario.' using errcode = '22023';
  end if;
  if p_intensity is null or p_intensity not between 1 and 3 then raise exception 'Kies een intensiteit: laag, middel of hoog.' using errcode = '22023'; end if;
  if p_duration_minutes is null or p_duration_minutes not between 1 and 240 then raise exception 'De duur ligt tussen 1 en 240 minuten.' using errcode = '22023'; end if;
  if coalesce(p_start_in_minutes, 0) not between 0 and 1440 then raise exception 'Een scenario start binnen 24 uur.' using errcode = '22023'; end if;
  if p_recovery not in ('gradual', 'instant') then raise exception 'Kies geleidelijk of direct herstel.' using errcode = '22023'; end if;
  if (select count(*) from public.demo_scenarios where org_id = p_org and status in ('scheduled', 'active')) >= 10 then
    raise exception 'Er lopen of wachten al 10 scenario''s; stop er eerst een.' using errcode = '22023';
  end if;
  select type::text, name into v_type, v_name from public.components where id = p_component and org_id = p_org and status <> 'retired';
  if p_component is null or v_type is null then raise exception 'Kies een apparaat uit deze demo.' using errcode = '22023'; end if;
  if p_kind = 'database_slowdown' and v_type <> 'database' then raise exception 'Dit scenario werkt alleen op een database.' using errcode = '22023'; end if;
  if p_kind = 'kubernetes_workload' and v_type <> 'kubernetes' then raise exception 'Dit scenario werkt alleen op een Kubernetes-cluster.' using errcode = '22023'; end if;
  if p_kind = 'storage_capacity' and app.demo_class(v_type, v_name) not in ('server', 'vm', 'database', 'storage', 'workstation') then
    raise exception 'Dit scenario werkt alleen op een systeem met opslag.' using errcode = '22023';
  end if;

  v_start := now() + make_interval(mins => coalesce(p_start_in_minutes, 0));
  update public.demo_simulations set last_action_at = now(), updated_at = now() where org_id = p_org;

  if p_kind = 'recovery' then
    -- Herstel: lopende scenario's op dit apparaat stoppen geleidelijk; een uitgevallen apparaat en wat er direct
    -- van afhangt, komen terug.
    for s in select * from public.demo_scenarios where org_id = p_org and component_id = p_component and status in ('scheduled', 'active') for update loop
      update public.demo_scenarios set status = case when s.status = 'scheduled' then 'stopped' else 'recovering' end,
             recovery = 'gradual', ends_at = greatest(now(), s.starts_at + interval '1 second'), stopped_at = now() where id = s.id;
    end loop;
    update public.components c set status = 'active'
     where c.org_id = p_org and c.status = 'offline'
       and (c.id = p_component or exists (select 1 from public.dependencies d where d.component_id = c.id and d.depends_on_id = p_component));
    insert into public.demo_scenarios (org_id, kind, component_id, intensity, duration_minutes, starts_at, ends_at, recovery, status, finished_at)
    values (p_org, 'recovery', p_component, p_intensity, p_duration_minutes, now(), now() + interval '1 second', 'gradual', 'finished', now())
    returning id into v_id;
    perform app.demo_event(p_org, p_component, 'online', 'info', 'Simulatie: herstel van ' || v_name || ' gestart; waarden en status herstellen');
    perform app.demo_tick_internal(p_org, now(), true);
    return v_id;
  end if;

  insert into public.demo_scenarios (org_id, kind, component_id, intensity, duration_minutes, starts_at, ends_at, recovery, status)
  values (p_org, p_kind, p_component, p_intensity, p_duration_minutes, v_start, v_start + make_interval(mins => p_duration_minutes), p_recovery, 'scheduled')
  returning id into v_id;
  if coalesce(p_start_in_minutes, 0) = 0 then perform app.demo_tick_internal(p_org, now(), true); end if;
  return v_id;
end $$;

-- Stoppen: geleidelijk afbouwen, of terugdraaien (meteen terug naar normaal).
create function public.demo_stop_scenario(p_org uuid, p_scenario uuid, p_rollback boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.demo_scenarios%rowtype; v_name text;
begin
  perform app.assert_demo_operator(p_org);
  select * into s from public.demo_scenarios where id = p_scenario and org_id = p_org for update;
  if not found then raise exception 'Het scenario bestaat niet (meer).' using errcode = '22023'; end if;
  if s.status not in ('scheduled', 'active', 'recovering') then return; end if;
  select name into v_name from public.components where id = s.component_id;
  if s.kind = 'device_offline' and s.status = 'active' then
    update public.components set status = coalesce(nullif(s.previous_status, 'offline'), 'active') where id = s.component_id and org_id = p_org and status = 'offline';
    perform app.demo_event(p_org, s.component_id, 'online', 'info', 'Simulatie: ' || coalesce(v_name, 'apparaat') || ' is weer bereikbaar');
  end if;
  update public.demo_scenarios
     set status = case when p_rollback or s.status = 'scheduled' then 'stopped' else 'recovering' end,
         recovery = case when p_rollback then 'instant' else 'gradual' end,
         ends_at = greatest(least(s.ends_at, now()), s.starts_at + interval '1 second'),
         stopped_at = now(),
         finished_at = case when p_rollback or s.status = 'scheduled' then now() end
   where id = s.id;
  update public.demo_simulations set last_action_at = now(), updated_at = now() where org_id = p_org;
  perform app.demo_event(p_org, s.component_id, 'warning', 'info',
    case when p_rollback then 'Simulatie teruggedraaid: ' else 'Simulatie gestopt: ' end || app.demo_kind_label(s.kind) || coalesce(' op ' || v_name, ''));
  perform app.demo_tick_internal(p_org, now(), true);
end $$;

-- Herstellen: metingen (historie opnieuw), alerts, topologie (alle demo-apparaten opnieuw), of alles.
-- Productie is uitgesloten door assert_demo_org; een reset raakt alleen rijen van deze demo-organisatie.
create function public.demo_reset(p_org uuid, p_scope text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_demo_operator(p_org);
  if not app.has_role(p_org, array['admin'::public.member_role]) and p_scope <> 'alerts' then
    raise exception 'Alleen beheerders zetten metingen of topologie terug' using errcode = '42501';
  end if;
  if p_scope not in ('metrics', 'alerts', 'topology', 'all') then raise exception 'Kies wat je wilt terugzetten.' using errcode = '22023'; end if;
  perform app.demo_lock(p_org);

  if p_scope in ('alerts', 'all') then
    delete from public.alerts where org_id = p_org;
  end if;
  if p_scope in ('topology', 'all') then
    -- Wat niet uit de dataset komt, verdwijnt; apparaten uit de dataset gaan terug naar hun oorspronkelijke gegevens.
    -- (Niet alles wissen: dan verdwijnen ook alle meetpunten in één keer, te traag voor één verzoek.)
    delete from public.demo_scenarios where org_id = p_org;
    delete from public.automation_tasks where org_id = p_org;
    delete from public.risks where org_id = p_org;
    delete from public.components c where c.org_id = p_org and not exists (select 1 from app.demo_catalog() k where k.name = c.name);
    delete from public.dependencies where org_id = p_org;
    delete from public.topology_connections where org_id = p_org;
    delete from public.component_workloads where org_id = p_org;
    update public.components c set type = k.type::public.component_type, os_or_version = k.os, criticality = k.crit::public.criticality,
           owner_name = k.owner, status = k.status::public.component_status, is_outdated = k.outdated, pos_x = k.x, pos_y = k.y,
           cert_expires_on = case when k.cert_days is not null then current_date + k.cert_days end, description = 'Fictief demo-apparaat',
           -- Leeg, zodat de dataset ze hieronder opnieuw invult.
           department = null, location = null, location_id = null, network_id = null, ip_address = null, hostname = null,
           mac_address = null, vendor = null, model = null, purchased_on = null, warranty_until = null
      from app.demo_catalog() k
     where c.org_id = p_org and k.name = c.name;
    delete from public.networks n where n.org_id = p_org and not exists (select 1 from app.demo_networks() x where x.name = n.name);
    delete from public.locations l where l.org_id = p_org and not exists (select 1 from app.demo_locations() x where x.name = l.name);
    perform app.seed_demo_environment_impl(p_org);
  end if;
  if p_scope = 'all' then
    update public.demo_simulations set speed = 'normal' where org_id = p_org;
  end if;
  if p_scope in ('metrics', 'topology', 'all') then
    perform app.seed_demo_telemetry_impl(p_org);
  end if;
  update public.demo_simulations set last_action_at = now(), updated_at = now() where org_id = p_org;
  perform app.demo_event(p_org, null, 'configuration_changed', 'info', 'Demo hersteld: ' ||
    case p_scope when 'metrics' then 'metingen' when 'alerts' then 'alerts' when 'topology' then 'topologie' else 'alles' end);
end $$;

-- pg_cron-vangnet: lopende simulaties waar de laatste 15 minuten iemand naar keek.
create function app.demo_tick_all(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_n integer := 0;
begin
  for v_org in select s.org_id from public.demo_simulations s where not s.history_complete order by s.updated_at limit 2 loop
    perform app.demo_backfill(v_org);
  end loop;
  for v_org in select s.org_id from public.demo_simulations s join public.organizations o on o.id = s.org_id and o.kind = 'demo'
                where s.status = 'running' and s.last_viewed_at > p_now - interval '15 minutes' loop
    perform app.demo_tick_internal(v_org, p_now);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Opruimen (elk uur): de stap schrijft per keer alle meetbare apparaten (bij Snel elke 20 seconden). Begrensd:
--   1 tot 3 uur oud: één punt per 10 minuten (zoals de historie); 26 tot 28 uur oud: één per 12 uur; ouder dan 31 dagen weg.
-- Elk uur een venster van 2 uur, zodat er nooit veel tegelijk te doen is. Alleen demo-organisaties en bron demo.
create function app.purge_demo_samples(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer := 0; v_d integer; v_org uuid; w record;
begin
  for v_org in select o.id from public.organizations o where o.kind = 'demo' loop
    for w in select * from (values (p_now - interval '3 hours', p_now - interval '1 hour', 600),
                                   (p_now - interval '28 hours', p_now - interval '26 hours', 43200)) x(lo, hi, bucket) loop
      delete from public.metric_samples m
       using (select id from (
                select k.id, row_number() over (partition by k.component_id, k.metric, floor(extract(epoch from k.recorded_at) / w.bucket) order by k.recorded_at) as rn
                  from public.metric_samples k
                 where k.org_id = v_org and k.source = 'demo' and k.metric <> 'storage_total_gb' and k.recorded_at > w.lo and k.recorded_at <= w.hi) r
              where r.rn > 1) d
       where m.id = d.id;
      get diagnostics v_d = row_count;
      v_n := v_n + v_d;
    end loop;
  end loop;
  -- Ouder dan 31 dagen: weg (de opruimtaak voor productie slaat demo's over).
  delete from public.metric_samples m using public.organizations o
   where o.id = m.org_id and o.kind = 'demo' and m.recorded_at < p_now - interval '31 days';
  get diagnostics v_d = row_count;
  return v_n + v_d;
end $$;

-- live_state: in de demo verandert het stempel bij elke stap, zodat open schermen de nieuwe metingen tonen.
create or replace function public.live_state(p_org uuid)
returns table (alerts integer, critical integer, stamp text)
language sql stable security invoker set search_path = '' as $$
  select a.n::integer, a.critical::integer, md5(concat_ws('|',
           a.n, a.critical,
           (select max(x.id) from public.alert_activity x where x.org_id = p_org),
           (select max(e.created_at) from public.infrastructure_events e where e.org_id = p_org),
           (select concat(count(*), '/', max(m.state_since)) from public.monitoring_states m where m.org_id = p_org),
           (select concat(count(*), '/', max(k.updated_at)) from public.automation_tasks k where k.org_id = p_org),
           (select concat(s.last_tick_at, '/', s.status, '/', s.speed) from public.demo_simulations s where s.org_id = p_org)))
    from (select count(*) as n, count(*) filter (where severity = 'critical') as critical
            from public.alerts where org_id = p_org and status <> 'resolved' and suppressed_reason is null) a;
$$;

revoke all on function app.demo_load(timestamptz, boolean), app.demo_class(text, text), app.demo_metrics(),
  app.demo_effects(uuid, timestamptz), app.demo_values(uuid, timestamptz[], jsonb), app.demo_write_samples(uuid, timestamptz[], jsonb), app.demo_seed_history(uuid, timestamptz, boolean), app.demo_backfill(uuid), app.demo_lock(uuid), app.demo_event(uuid, uuid, text, text, text, timestamptz),
  app.demo_kind_label(text), app.demo_advance_scenarios(uuid, timestamptz), app.demo_crossings(uuid, timestamptz, timestamptz),
  app.demo_tick_internal(uuid, timestamptz, boolean), app.seed_demo_dataset(uuid), app.seed_demo_dataset_base(uuid),
  app.assert_demo_operator(uuid), app.demo_tick_all(timestamptz), app.purge_demo_samples(timestamptz) from public, anon, authenticated;
revoke all on function public.demo_tick(uuid), public.demo_control(uuid, text, text),
  public.demo_start_scenario(uuid, text, uuid, integer, integer, integer, text), public.demo_stop_scenario(uuid, uuid, boolean),
  public.demo_reset(uuid, text) from public, anon;
grant execute on function public.demo_tick(uuid), public.demo_control(uuid, text, text),
  public.demo_start_scenario(uuid, text, uuid, integer, integer, integer, text), public.demo_stop_scenario(uuid, uuid, boolean),
  public.demo_reset(uuid, text) to authenticated;

-- Bestaande demo's krijgen een simulatie (loopt pas als iemand kijkt).
insert into public.demo_simulations (org_id, last_tick_at)
select o.id, now() from public.organizations o where o.kind = 'demo'
on conflict (org_id) do nothing;

-- pg_cron: elke minuut de lopende simulaties waar iemand naar kijkt (en historie aanvullen), elk uur uitdunnen.
select cron.schedule('nexora_demo_simulation', '* * * * *', 'select app.demo_tick_all()');
select cron.schedule('nexora_purge_demo_samples', '53 * * * *', 'select app.purge_demo_samples()');

-- Terugdraaien (handmatig):
--   select cron.unschedule('nexora_demo_simulation'); select cron.unschedule('nexora_purge_demo_samples');
--   live_state terugzetten uit 20261218000000_phase8a_status_search_history.sql;
--   drop function public.demo_tick, public.demo_control, public.demo_start_scenario, public.demo_stop_scenario, public.demo_reset
--     en de app.demo_*-functies; drop table public.demo_scenarios, public.demo_simulations;
--   app.seed_demo_dataset(uuid) verwijderen en seed_demo_dataset_base terug hernoemen; idem demo_catalog, demo_locations,
--     demo_networks, demo_extra_links; seed_demo_telemetry_impl terugzetten uit 20261211000000_phase3b_demo_dataset.sql.
