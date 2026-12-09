-- Fase 3b: netwerkmodel (locaties, netwerken) en één centrale, samenhangende demo-dataset (master prompt §6.3, ADR 0009).
-- Additief: nieuwe tabellen en kolommen; bestaande productiegegevens worden niet gewijzigd.
-- Terugdraaien: zie onderaan.

-- ---------------------------------------------------------------------------
-- 1. Locaties en netwerken per organisatie
-- ---------------------------------------------------------------------------
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  city text check (city is null or char_length(city) <= 120),
  address text check (address is null or char_length(address) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, name),
  unique (id, org_id)
);

create table public.networks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid,
  name text not null check (char_length(name) between 1 and 120),
  cidr cidr not null,
  vlan_id integer check (vlan_id is null or vlan_id between 1 and 4094),
  gateway inet,
  dns_servers inet[] not null default '{}',
  purpose text check (purpose is null or char_length(purpose) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, name),
  unique (id, org_id),
  constraint networks_gateway_in_cidr check (gateway is null or gateway << cidr),
  constraint networks_location_id_org_id_fkey foreign key (location_id, org_id)
    references public.locations(id, org_id) on delete set null (location_id)
);
create unique index networks_org_location_vlan_key on public.networks (org_id, location_id, vlan_id) where vlan_id is not null;

alter table public.locations enable row level security;
alter table public.networks enable row level security;

create policy locations_select on public.locations for select to authenticated using (app.is_member(org_id));
create policy locations_insert on public.locations for insert to authenticated with check (app.has_role(org_id, array['admin','engineer']::public.member_role[]));
create policy locations_update on public.locations for update to authenticated
  using (app.has_role(org_id, array['admin','engineer']::public.member_role[]))
  with check (app.has_role(org_id, array['admin','engineer']::public.member_role[]));
create policy locations_delete on public.locations for delete to authenticated using (app.has_role(org_id, array['admin','engineer']::public.member_role[]));

create policy networks_select on public.networks for select to authenticated using (app.is_member(org_id));
create policy networks_insert on public.networks for insert to authenticated with check (app.has_role(org_id, array['admin','engineer']::public.member_role[]));
create policy networks_update on public.networks for update to authenticated
  using (app.has_role(org_id, array['admin','engineer']::public.member_role[]))
  with check (app.has_role(org_id, array['admin','engineer']::public.member_role[]));
create policy networks_delete on public.networks for delete to authenticated using (app.has_role(org_id, array['admin','engineer']::public.member_role[]));

revoke all on public.locations, public.networks from anon, public;
grant select, insert, update, delete on public.locations, public.networks to authenticated;

create trigger touch before update on public.locations for each row execute function app.touch_updated_at();
create trigger touch before update on public.networks for each row execute function app.touch_updated_at();
create trigger audit after insert or update or delete on public.locations for each row execute function app.audit_trigger();
create trigger audit after insert or update or delete on public.networks for each row execute function app.audit_trigger();
create trigger org_id_locked before update of org_id on public.locations for each row execute function app.prevent_org_change();
create trigger org_id_locked before update of org_id on public.networks for each row execute function app.prevent_org_change();

-- ---------------------------------------------------------------------------
-- 2. Apparaten: locatie, netwerk, afdeling en levenscyclus
-- ---------------------------------------------------------------------------
alter table public.components
  add column location_id uuid,
  add column network_id uuid,
  add column department text check (department is null or char_length(department) <= 80),
  add column purchased_on date,
  add column warranty_until date,
  add constraint components_location_id_org_id_fkey foreign key (location_id, org_id)
    references public.locations(id, org_id) on delete set null (location_id),
  add constraint components_network_id_org_id_fkey foreign key (network_id, org_id)
    references public.networks(id, org_id) on delete set null (network_id),
  add constraint components_warranty_after_purchase check (warranty_until is null or purchased_on is null or warranty_until >= purchased_on);
create index components_location_id_idx on public.components (location_id) where location_id is not null;
create index components_network_id_idx on public.components (network_id) where network_id is not null;
create index networks_location_id_idx on public.networks (location_id) where location_id is not null;

-- Een netwerk hoort bij de locatie van het apparaat en het IP-adres ligt in dat netwerk.
create function app.check_component_network() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_location uuid; v_cidr cidr;
begin
  if new.network_id is null then return new; end if;
  select n.location_id, n.cidr into v_location, v_cidr from public.networks n where n.id = new.network_id and n.org_id = new.org_id;
  if v_location is not null and new.location_id is distinct from v_location then
    raise exception 'Het netwerk hoort bij een andere locatie dan het apparaat.';
  end if;
  if new.ip_address is not null and not (new.ip_address << v_cidr or new.ip_address = v_cidr) then
    raise exception 'Het IP-adres % ligt niet in netwerk %.', host(new.ip_address), v_cidr;
  end if;
  return new;
end $$;
create trigger components_network_check before insert or update of network_id, location_id, ip_address on public.components
  for each row execute function app.check_component_network();

-- Overbodige index: (org_id, component_id, metric, recorded_at) dekt dezelfde zoekvragen; scheelt schrijfwerk bij elke meting.
drop index public.metric_samples_component_metric_time_idx;

-- Hardware-inventaris mag bron 'demo' hebben (alleen via de demo-seed; de tabel heeft geen schrijfpolicy).
alter table public.hardware_inventory drop constraint hardware_inventory_source_check;
alter table public.hardware_inventory add constraint hardware_inventory_source_check check (source = any (array['manual', 'agent', 'demo']));

-- ---------------------------------------------------------------------------
-- 3. Centrale demo-catalogus: één bron voor alle demo-apparaten (deterministisch, versiebeheerd)
--    Fictief bedrijf: 2 locaties, 4 afdelingen, 94 apparaten. Namen van eigenaren zijn verzonnen.
-- ---------------------------------------------------------------------------
create function app.demo_catalog()
returns table (
  name text, type text, category text, loc text, vlan integer, oct integer, department text, owner text,
  vendor text, model text, os text, crit text, status text, outdated boolean, cert_days integer,
  age_months integer, warranty_years integer, x integer, y integer, offline_min integer, uplink text, link text
)
language sql immutable set search_path = '' as $$
  select * from (values
    -- Utrecht: netwerk (VLAN 30 beheer)
    ('RTR-UTR-01','router','router','UTR',30,1,'IT-beheer','Netwerkteam','Cisco','ISR 1111-8P','IOS XE 17.9','critical','active',false,null::int,40,5,665,90,null::int,null::text,null::text),
    ('FW-01 (Cisco)','firewall','firewall','UTR',30,2,'IT-beheer','Netwerkteam','Cisco','Firepower 1120','Firmware 9.14','critical','active',true,null,62,5,665,210,null,'RTR-UTR-01','ethernet'),
    ('SW-UTR-CORE-01','switch','network_switch','UTR',30,3,'IT-beheer','Netwerkteam','Cisco','Catalyst 9300-48P','IOS XE 17.9','critical','active',false,null,30,5,665,430,null,'FW-01 (Cisco)','fiber'),
    ('SW-UTR-01','switch','network_switch','UTR',30,11,'IT-beheer','Netwerkteam','Cisco','Catalyst 9200-24P','IOS XE 17.6','high','active',false,null,30,5,855,330,null,'SW-UTR-CORE-01','fiber'),
    ('SW-UTR-02','switch','network_switch','UTR',30,12,'IT-beheer','Netwerkteam','Cisco','Catalyst 9200-24P','IOS XE 17.6','high','active',false,null,30,5,855,430,null,'SW-UTR-CORE-01','fiber'),
    ('SW-UTR-03','switch','network_switch','UTR',30,13,'IT-beheer','Netwerkteam','Cisco','Catalyst 9200-24P','IOS XE 17.6','high','active',false,null,30,5,855,530,null,'SW-UTR-CORE-01','fiber'),
    ('AP-UTR-01','access_point','access_point','UTR',30,21,'IT-beheer','Netwerkteam','Ubiquiti','U6 Pro','Firmware 6.6','normal','active',false,null,22,3,1045,280,null,'SW-UTR-01','ethernet'),
    ('AP-UTR-02','access_point','access_point','UTR',30,22,'IT-beheer','Netwerkteam','Ubiquiti','U6 Pro','Firmware 6.6','normal','active',false,null,22,3,1045,360,null,'SW-UTR-02','ethernet'),
    ('AP-UTR-03','access_point','access_point','UTR',30,23,'IT-beheer','Netwerkteam','Ubiquiti','U6 Pro','Firmware 6.6','normal','active',false,null,22,3,1045,440,null,'SW-UTR-03','ethernet'),
    ('AP-UTR-04','access_point','access_point','UTR',30,24,'IT-beheer','Netwerkteam','Ubiquiti','U6 Pro','Firmware 6.6','normal','active',false,null,22,3,1045,520,null,'SW-UTR-01','ethernet'),
    -- Utrecht: servers en opslag (VLAN 10)
    ('ESX-UTR-01','server','server','UTR',10,11,'IT-beheer','IT-beheer','Dell','PowerEdge R650','VMware ESXi 8.0 U2','critical','active',false,null,26,5,475,540,null,'SW-UTR-CORE-01','ethernet'),
    ('ESX-UTR-02','server','server','UTR',10,12,'IT-beheer','IT-beheer','Dell','PowerEdge R650','VMware ESXi 8.0 U2','critical','maintenance',false,null,26,5,475,640,null,'SW-UTR-CORE-01','ethernet'),
    ('NAS-UTR-01','storage','nas','UTR',10,20,'IT-beheer','IT-beheer','Synology','RS3621xs+','DSM 7.2','high','active',false,null,44,5,475,740,null,'SW-UTR-CORE-01','ethernet'),
    ('SRV-APP-01','server','server','UTR',10,41,'IT-beheer','IT-beheer','HPE','ProLiant DL360 Gen10','Ubuntu 22.04','critical','active',false,null,38,5,285,70,null,'SW-UTR-CORE-01','ethernet'),
    ('SRV-APP-02','server','server','UTR',10,42,'IT-beheer',null,'HPE','ProLiant DL360 Gen9','Windows Server 2016','high','active',true,null,84,5,285,190,null,'SW-UTR-CORE-01','ethernet'),
    ('SRV-DB-01','server','server','UTR',10,43,'IT-beheer','IT-beheer','Dell','PowerEdge R750','Debian 11','critical','active',false,null,34,5,475,210,null,'SW-UTR-CORE-01','ethernet'),
    -- Utrecht: virtuele machines op ESX-UTR-01 (ESX-UTR-02 staat in onderhoud)
    ('SRV-DC-01','virtual_machine','virtual_machine','UTR',10,31,'IT-beheer','IT-beheer','VMware','Virtuele machine','Windows Server 2022','critical','active',false,null,26,null,285,310,null,'ESX-UTR-01','virtual'),
    ('SRV-DC-02','virtual_machine','virtual_machine','UTR',10,32,'IT-beheer','IT-beheer','VMware','Virtuele machine','Windows Server 2022','critical','active',false,null,26,null,285,390,null,'ESX-UTR-01','virtual'),
    ('SRV-FILE-01','virtual_machine','virtual_machine','UTR',10,33,'IT-beheer','IT-beheer','VMware','Virtuele machine','Windows Server 2022','high','active',false,null,26,null,285,470,null,'ESX-UTR-01','virtual'),
    ('SRV-BACKUP-01','virtual_machine','virtual_machine','UTR',10,34,'IT-beheer','IT-beheer','VMware','Virtuele machine','Windows Server 2022','high','active',false,null,26,null,475,430,null,'ESX-UTR-01','virtual'),
    ('SRV-PRINT-01','virtual_machine','virtual_machine','UTR',10,35,'IT-beheer','IT-beheer','VMware','Virtuele machine','Windows Server 2019','normal','active',false,null,26,null,285,550,null,'ESX-UTR-01','virtual'),
    ('SRV-MON-01','virtual_machine','virtual_machine','UTR',10,36,'IT-beheer','IT-beheer','VMware','Virtuele machine','Ubuntu 24.04','normal','active',false,null,12,null,285,630,null,'ESX-UTR-01','virtual'),
    ('WS-ADM-01','workstation','desktop','UTR',30,50,'IT-beheer','IT-beheer','Dell','OptiPlex 7010','Windows 11','normal','active',false,null,18,3,665,320,null,'SW-UTR-01','ethernet'),
    -- Toepassingen, database en cloud (geen eigen netwerk)
    ('ERP-applicatie','application',null,'UTR',null,null,'Financiën','Finance IT',null,null,'v 8.2','critical','active',false,null,null,null,95,70,null,'SRV-APP-01','api'),
    ('Webportaal','application',null,'UTR',null,null,'Verkoop','Webteam',null,null,'v 3.1','high','active',false,14,null,null,95,150,null,'SRV-APP-02','api'),
    ('Intranet','application',null,'UTR',null,null,'IT-beheer','Communicatie',null,null,'v 5.0','normal','active',false,45,null,null,95,230,null,'SRV-APP-02','api'),
    ('Mailrelay','application',null,'UTR',null,null,'IT-beheer','IT-beheer',null,null,'v 2.4','high','active',false,6,null,null,95,310,null,'SRV-APP-02','api'),
    ('ERP-database','database',null,'UTR',null,null,'Financiën','Finance IT',null,null,'PostgreSQL 13','critical','active',true,null,null,null,475,100,null,'SRV-DB-01','other'),
    ('Azure Backup','cloud_service',null,'UTR',null,null,'IT-beheer','IT-beheer','Microsoft',null,'Standard','high','active',false,null,null,null,475,320,null,'SRV-BACKUP-01','api'),
    ('Microsoft 365','cloud_service',null,'UTR',null,null,'IT-beheer','IT-beheer','Microsoft',null,'Business Premium','high','active',false,null,null,null,95,470,null,'RTR-UTR-01','api'),
    -- Utrecht: printers (VLAN 50)
    ('PRN-UTR-01','other','printer','UTR',50,11,'Financiën','IT-beheer','HP','LaserJet Enterprise M611','Firmware 5.7','normal','active',false,null,36,3,1045,600,null,'SW-UTR-01','ethernet'),
    ('PRN-UTR-02','other','printer','UTR',50,12,'Verkoop','IT-beheer','HP','LaserJet Enterprise M611','Firmware 5.7','normal','active',false,null,36,3,1045,680,null,'SW-UTR-02','ethernet'),
    ('PRN-UTR-03','other','printer','UTR',50,13,'Logistiek','IT-beheer','Canon','imageRUNNER C3326i','Firmware 3.10','normal','active',false,null,50,3,1045,760,null,'SW-UTR-03','ethernet'),
    -- Tilburg: netwerk (VLAN 130 beheer)
    ('FW-TLB-01','firewall','firewall','TLB',130,2,'IT-beheer','Netwerkteam','Fortinet','FortiGate 60F','FortiOS 7.2','critical','active',false,null,28,5,1235,210,null,'FW-01 (Cisco)','virtual'),
    ('SW-TLB-CORE-01','switch','network_switch','TLB',130,3,'IT-beheer','Netwerkteam','Cisco','Catalyst 9300-24P','IOS XE 17.9','critical','active',false,null,28,5,1235,330,null,'FW-TLB-01','fiber'),
    ('SW-TLB-01','switch','network_switch','TLB',130,11,'Logistiek','Netwerkteam','Cisco','Catalyst 9200-48P','IOS XE 17.6','high','active',false,null,28,5,1425,280,null,'SW-TLB-CORE-01','fiber'),
    ('SW-TLB-02','switch','network_switch','TLB',130,12,'Logistiek','Netwerkteam','Cisco','Catalyst 9200-24P','IOS XE 17.3','high','offline',true,null,58,5,1425,400,190,'SW-TLB-CORE-01','fiber'),
    ('AP-TLB-01','access_point','access_point','TLB',130,21,'Logistiek','Netwerkteam','Ubiquiti','U6 Enterprise','Firmware 6.6','normal','active',false,null,20,3,1615,200,null,'SW-TLB-01','ethernet'),
    ('AP-TLB-02','access_point','access_point','TLB',130,22,'Logistiek','Netwerkteam','Ubiquiti','U6 Enterprise','Firmware 6.6','normal','active',false,null,20,3,1615,280,null,'SW-TLB-01','ethernet'),
    ('AP-TLB-03','access_point','access_point','TLB',130,23,'Logistiek','Netwerkteam','Ubiquiti','U6 Enterprise','Firmware 6.6','normal','active',false,null,20,3,1615,360,null,'SW-TLB-01','ethernet'),
    ('SRV-TLB-01','server','server','TLB',130,40,'Logistiek','IT-beheer','Dell','PowerEdge T550','Windows Server 2022','high','active',false,null,24,5,1235,450,null,'SW-TLB-CORE-01','ethernet'),
    ('NAS-TLB-01','storage','nas','TLB',130,41,'Logistiek','IT-beheer','Synology','RS1221+','DSM 7.2','normal','active',false,null,40,3,1235,550,null,'SW-TLB-CORE-01','ethernet'),
    ('WMS-applicatie','application',null,'TLB',null,null,'Logistiek','Logistiek IT',null,null,'v 11.4','critical','active',false,null,null,null,1235,90,null,'SRV-TLB-01','api'),
    -- Tilburg: printers en scanners (VLAN 150)
    ('PRN-TLB-01','other','printer','TLB',150,11,'Logistiek','IT-beheer','Zebra','ZT411','Link-OS 7.0','normal','active',false,null,30,3,1615,440,null,'SW-TLB-01','ethernet'),
    ('PRN-TLB-02','other','printer','TLB',150,12,'Logistiek','IT-beheer','Zebra','ZT411','Link-OS 7.0','normal','active',false,null,30,3,1615,520,null,'SW-TLB-01','ethernet'),
    ('PRN-TLB-03','other','printer','TLB',150,13,'Logistiek','IT-beheer','HP','LaserJet Pro M404','Firmware 2.1','normal','offline',false,null,66,3,1615,600,190,'SW-TLB-02','ethernet')
  ) as v(name, type, category, loc, vlan, oct, department, owner, vendor, model, os, crit, status, outdated, cert_days, age_months, warranty_years, x, y, offline_min, uplink, link)
  union all
  -- Werkplekken: 24 laptops en 12 desktops in Utrecht, 6 laptops en 6 desktops in Tilburg
  select
    w.prefix || lpad(i::text, 3, '0'),
    'workstation', w.category, w.loc, w.vlan, w.oct_base + i,
    (array['Financiën','Logistiek','Verkoop','IT-beheer'])[1 + (i + w.shift) % 4],
    (array['A. de Vries','B. Jansen','C. Bakker','D. Visser','E. Smit','F. Meijer','G. de Boer','H. Mulder',
           'I. de Groot','J. Bos','K. Vos','L. Peters','M. Hendriks','N. van Leeuwen','O. Dekker','P. Brouwer',
           'R. de Wit','S. Dijkstra','T. Smits','U. de Graaf','V. van der Meer','W. Kok','Y. Jacobs','Z. de Haan'])[1 + (i + w.shift * 5) % 24],
    (array['Lenovo','Dell','HP'])[1 + i % 3],
    case w.category
      when 'laptop' then (array['ThinkPad T14 Gen 4','Latitude 5440','EliteBook 840 G10'])[1 + i % 3]
      else (array['ThinkCentre M70q','OptiPlex 7010','EliteDesk 800 G9'])[1 + i % 3] end,
    case when i % 8 = 0 then 'Windows 10 Pro 22H2' else 'Windows 11 Pro 23H2' end,
    'normal',
    case when w.prefix = 'LT-UTR-' and i = 17 then 'offline'
         when w.prefix = 'WS-TLB-' and i >= 4 then 'offline' else 'active' end,
    i % 8 = 0,
    null::int,
    3 + (i * 7 + w.shift) % 52,
    3,
    60 + ((i - 1) % 12) * 115,
    w.y0 + ((i - 1) / 12) * 70,
    case when w.prefix = 'LT-UTR-' and i = 17 then 12960
         when w.prefix = 'WS-TLB-' and i >= 4 then 190 end,
    case w.prefix
      when 'LT-UTR-' then 'AP-UTR-0' || (1 + (i - 1) % 4)
      when 'WS-UTR-' then 'SW-UTR-0' || (1 + (i - 1) % 3)
      when 'LT-TLB-' then 'AP-TLB-0' || (1 + (i - 1) % 3)
      else case when i <= 3 then 'SW-TLB-01' else 'SW-TLB-02' end end,
    case when w.category = 'laptop' then 'wireless' else 'ethernet' end
  from (values
    ('LT-UTR-','laptop','UTR',40,100,24,0,900),
    ('WS-UTR-','desktop','UTR',20,100,12,1,1110),
    ('LT-TLB-','laptop','TLB',110,100,6,2,1180),
    ('WS-TLB-','desktop','TLB',110,130,6,3,1250)
  ) as w(prefix, category, loc, vlan, oct_base, amount, shift, y0)
  cross join lateral generate_series(1, w.amount) as i
$$;

create function app.demo_locations()
returns table (loc text, name text, city text, address text)
language sql immutable set search_path = '' as $$
  values ('UTR', 'Hoofdkantoor Utrecht', 'Utrecht', 'Voorbeeldlaan 1 (fictief)'),
         ('TLB', 'Distributiecentrum Tilburg', 'Tilburg', 'Proefweg 12 (fictief)')
$$;

create function app.demo_networks()
returns table (loc text, vlan integer, name text, cidr cidr, purpose text)
language sql immutable set search_path = '' as $$
  values ('UTR', 10, 'UTR-Servers', '10.10.10.0/24'::cidr, 'Fysieke en virtuele servers'),
         ('UTR', 20, 'UTR-Werkplekken', '10.10.20.0/24', 'Bekabelde werkplekken'),
         ('UTR', 30, 'UTR-Beheer', '10.10.30.0/24', 'Beheer van netwerkapparatuur'),
         ('UTR', 40, 'UTR-Draadloos', '10.10.40.0/24', 'Draadloze laptops'),
         ('UTR', 50, 'UTR-Printers', '10.10.50.0/24', 'Printers'),
         ('TLB', 110, 'TLB-Werkplekken', '10.20.10.0/24', 'Werkplekken en laptops'),
         ('TLB', 130, 'TLB-Beheer', '10.20.30.0/24', 'Beheer, server en opslag'),
         ('TLB', 150, 'TLB-Printers', '10.20.50.0/24', 'Label- en kantoorprinters')
$$;

-- Extra afhankelijkheden naast de uplink uit de catalogus.
create function app.demo_extra_links()
returns table (source text, target text, link text, label text)
language sql immutable set search_path = '' as $$
  values ('SRV-APP-01', 'ERP-database', 'api', 'ERP-database'),
         ('SRV-APP-02', 'ERP-database', 'api', 'Applicatiedatabase'),
         ('SRV-BACKUP-01', 'NAS-UTR-01', 'storage', 'Back-updoel (iSCSI)'),
         ('WMS-applicatie', 'ERP-applicatie', 'api', 'Orderkoppeling')
$$;

-- ---------------------------------------------------------------------------
-- 4. Seed: vult een demo-organisatie (idempotent; bestaande demo-apparaten blijven staan)
-- ---------------------------------------------------------------------------
create function app.seed_demo_dataset(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_demo_org(p_org);

  insert into public.locations (org_id, name, city, address)
  select p_org, l.name, l.city, l.address from app.demo_locations() l
  on conflict (org_id, name) do nothing;

  insert into public.networks (org_id, location_id, name, cidr, vlan_id, gateway, dns_servers, purpose)
  select p_org, lo.id, n.name, n.cidr, n.vlan, host(n.cidr)::inet + 1,
    array[host(n.cidr)::inet + 31, host(n.cidr)::inet + 32]::inet[], n.purpose
  from app.demo_networks() n
  join app.demo_locations() l on l.loc = n.loc
  join public.locations lo on lo.org_id = p_org and lo.name = l.name
  on conflict (org_id, name) do nothing;
  -- DNS verwijst naar de domeincontrollers in Utrecht.
  update public.networks n set dns_servers = array['10.10.10.31'::inet, '10.10.10.32'::inet]
  where n.org_id = p_org and n.dns_servers <> array['10.10.10.31'::inet, '10.10.10.32'::inet];

  insert into public.components (org_id, name, type, os_or_version, criticality, owner_name, department, vendor, model,
    hostname, ip_address, mac_address, location, location_id, network_id, status, is_outdated, cert_expires_on,
    purchased_on, warranty_until, pos_x, pos_y, description)
  select p_org, k.name, k.type::public.component_type, k.os, k.crit::public.criticality, k.owner, k.department, k.vendor, k.model,
    case when k.vlan is not null then lower(regexp_replace(k.name, '[^A-Za-z0-9-]', '', 'g')) || '.demo.example' end,
    case when k.vlan is not null then host(n.cidr)::inet + k.oct end,
    case when k.category is not null then
      '02:00:' || substr(md5(k.name), 1, 2) || ':' || substr(md5(k.name), 3, 2) || ':' || substr(md5(k.name), 5, 2) || ':' || substr(md5(k.name), 7, 2) end,
    l.name, lo.id, nw.id, k.status::public.component_status, k.outdated,
    case when k.cert_days is not null then current_date + k.cert_days end,
    case when k.age_months is not null then (current_date - make_interval(months => k.age_months))::date end,
    case when k.age_months is not null and k.warranty_years is not null
      then (current_date - make_interval(months => k.age_months) + make_interval(years => k.warranty_years))::date end,
    k.x, k.y, 'Fictief demo-apparaat'
  from app.demo_catalog() k
  join app.demo_locations() l on l.loc = k.loc
  join public.locations lo on lo.org_id = p_org and lo.name = l.name
  left join app.demo_networks() n on n.loc = k.loc and n.vlan = k.vlan
  left join public.networks nw on nw.org_id = p_org and nw.name = n.name
  on conflict (org_id, name) do update set
    department = excluded.department,
    location = coalesce(public.components.location, excluded.location),
    location_id = coalesce(public.components.location_id, excluded.location_id),
    network_id = case when public.components.ip_address is null or public.components.ip_address = excluded.ip_address
      then coalesce(public.components.network_id, excluded.network_id) else public.components.network_id end,
    ip_address = coalesce(public.components.ip_address, excluded.ip_address),
    hostname = coalesce(public.components.hostname, excluded.hostname),
    mac_address = coalesce(public.components.mac_address, excluded.mac_address),
    vendor = coalesce(public.components.vendor, excluded.vendor),
    model = coalesce(public.components.model, excluded.model),
    purchased_on = coalesce(public.components.purchased_on, excluded.purchased_on),
    warranty_until = coalesce(public.components.warranty_until, excluded.warranty_until)
  -- Alleen apparaten die nog niet aangevuld zijn (geen auditruis bij elke verversing).
  where public.components.department is null;

  insert into public.hardware_inventory (org_id, component_id, category, source, inventory, last_scanned_at)
  select c.org_id, c.id, k.category, 'demo',
    jsonb_build_object(
      'system', jsonb_build_object(
        'hostname', c.hostname, 'manufacturer', k.vendor, 'model', k.model,
        'serialNumber', 'DEMO-' || upper(substr(md5(k.name || 'serienummer'), 1, 10)),
        'uuid', null, 'operatingSystem', k.os, 'osVersion', null,
        'managementIpAddress', host(c.ip_address), 'notes', 'Fictief demo-apparaat'),
      'processor', jsonb_build_object('manufacturer', null, 'model',
        case k.category when 'laptop' then 'Intel Core i7-1365U' when 'desktop' then 'Intel Core i5-13500'
          when 'server' then 'Intel Xeon Gold 6338' when 'virtual_machine' then 'Virtuele CPU' end,
        'physicalCores', case k.category when 'laptop' then 10 when 'desktop' then 14 when 'server' then 32 when 'virtual_machine' then 4 end,
        'logicalProcessors', case k.category when 'laptop' then 12 when 'desktop' then 20 when 'server' then 64 when 'virtual_machine' then 4 end,
        'maxClockMhz', null, 'architecture', null),
      'memory', jsonb_build_object('totalBytes',
        (case k.category when 'laptop' then 16 when 'desktop' then 16 when 'server' then 256 when 'virtual_machine' then 16 when 'nas' then 32 end)::bigint * 1073741824,
        'availableBytes', null, 'type', null, 'speedMhz', null, 'slotsUsed', null, 'slotsTotal', null),
      'storage', case when k.category in ('laptop','desktop','server','virtual_machine','nas') then jsonb_build_array(jsonb_build_object(
        'manufacturer', null, 'model', null, 'mediaType', case when k.category = 'nas' then 'HDD' else 'SSD' end,
        'sizeBytes', (case k.category when 'laptop' then 512 when 'desktop' then 512 when 'server' then 4000 when 'virtual_machine' then 200
          else case when k.loc = 'UTR' then 48000 else 16000 end end)::bigint * 1073741824)) else '[]'::jsonb end,
      'volumes', '[]'::jsonb,
      'network', jsonb_build_array(jsonb_build_object('name', null, 'description', null, 'adapterType', null,
        'macAddress', c.mac_address, 'ipAddresses', jsonb_build_array(host(c.ip_address)), 'connected', k.offline_min is null, 'speedBps', null)),
      'gpu', '[]'::jsonb),
    now() - interval '6 hours'
  from app.demo_catalog() k
  join public.components c on c.org_id = p_org and c.name = k.name
  where k.category is not null and c.ip_address is not null
  on conflict (component_id) do nothing;

  -- Software: besturingssysteem plus een vast pakket per profiel; een deel is verouderd of end-of-life.
  insert into public.software_inventory (org_id, component_id, name, publisher, version, install_date, category)
  select c.org_id, c.id, s.name, s.publisher,
    case when s.old_version is not null and ('x' || substr(md5(c.name || s.name), 1, 4))::bit(16)::int % 5 = 0 then s.old_version else s.version end,
    current_date - s.age_days, s.category
  from public.components c
  join app.demo_catalog() k on k.name = c.name
  cross join lateral (
    select * from (values
      ('werkplek', k.os, 'Microsoft', null::text, null::text, 400, 'Besturingssysteem'),
      ('werkplek', 'Microsoft 365 Apps', 'Microsoft', '2408', '2302', 120, 'Kantoortoepassing'),
      ('werkplek', 'Google Chrome', 'Google', '126.0.6478.127', '118.0.5993.88', 30, 'Browser'),
      ('werkplek', 'Adobe Acrobat Reader', 'Adobe', '24.002.20857', null, 90, 'Toepassing'),
      ('werkplek', '7-Zip', 'Igor Pavlov', '23.01', '19.00', 300, 'Hulpprogramma'),
      ('windows-server', k.os, 'Microsoft', null, null, 700, 'Besturingssysteem'),
      ('windows-server', 'Microsoft Defender for Endpoint', 'Microsoft', '10.8760', null, 60, 'Beveiliging'),
      ('linux', k.os, case when k.os like 'Debian%' then 'Debian' else 'Canonical' end, null, null, 500, 'Besturingssysteem'),
      ('linux', 'OpenSSH Server', 'OpenBSD', '9.6p1', '8.9p1', 200, 'Dienst'),
      ('esx', k.os, 'VMware', null, null, 365, 'Hypervisor')
    ) as p(profile, name, publisher, version, old_version, age_days, category)
    where p.profile = case
      when k.category in ('laptop', 'desktop') then 'werkplek'
      when k.os like 'Windows Server%' then 'windows-server'
      when k.os like 'VMware%' then 'esx'
      when k.os ~ '^(Ubuntu|Debian)' then 'linux' end
    union all
    select * from (values
      ('SRV-DB-01', 'PostgreSQL', 'PostgreSQL Global Development Group', '13.14', null::text, 900, 'Database'),
      ('SRV-BACKUP-01', 'Veeam Backup & Replication', 'Veeam', '12.1', null, 200, 'Back-up'),
      ('SRV-APP-02', 'Internet Information Services', 'Microsoft', '10.0', null, 1800, 'Webserver'),
      ('SRV-APP-01', 'nginx', 'F5', '1.24.0', null, 300, 'Webserver'),
      ('SRV-MON-01', 'Prometheus', 'Prometheus', '2.53.0', null, 100, 'Monitoring'),
      ('SRV-TLB-01', 'WMS-server', 'Fictief BV', '11.4', null, 250, 'Toepassing')
    ) as e(component, name, publisher, version, old_version, age_days, category)
    where e.component = k.name
  ) s(profile, name, publisher, version, old_version, age_days, category)
  where c.org_id = p_org
    and not exists (select 1 from public.software_inventory si where si.component_id = c.id and si.name = s.name);

  -- Afhankelijkheden en verbindingen volgen uit de uplinks; werkplekken in Utrecht alleen als verbinding.
  insert into public.dependencies (org_id, component_id, depends_on_id, note)
  select p_org, a.id, b.id, 'Demodata'
  from (select k.name as source, k.uplink as target from app.demo_catalog() k
        where k.uplink is not null and not (k.type = 'workstation' and k.loc = 'UTR' and k.name <> 'WS-ADM-01')
        union all select e.source, e.target from app.demo_extra_links() e) d
  join public.components a on a.org_id = p_org and a.name = d.source
  join public.components b on b.org_id = p_org and b.name = d.target
  on conflict (component_id, depends_on_id) do nothing;

  insert into public.topology_connections (org_id, source_component_id, target_component_id, kind, connection_type,
    source_interface, target_interface, label, vlan, status)
  select p_org, a.id, b.id,
    case when d.link in ('ethernet', 'fiber', 'wireless') then 'physical' else 'logical' end,
    d.link,
    case d.link when 'wireless' then 'wlan0' when 'fiber' then 'te1/1/1' when 'ethernet' then 'eth0' end,
    case when d.link in ('ethernet', 'fiber') then 'gi1/0/' || (1 + ('x' || substr(md5(d.source), 1, 4))::bit(16)::int % 46) end,
    d.label, d.vlan::text,
    case when a.status = 'offline' or b.status = 'offline' then 'offline' else 'active' end
  from (select k.name as source, k.uplink as target, k.link, k.vlan,
          case k.link when 'virtual' then case when k.type = 'firewall' then 'Site-to-site VPN' else 'Virtuele machine' end
            when 'wireless' then 'Wi-Fi' when 'api' then 'Toepassing' when 'other' then 'Database op server' else 'Uplink' end as label
        from app.demo_catalog() k where k.uplink is not null
        union all select e.source, e.target, e.link, null::int, e.label from app.demo_extra_links() e) d
  join public.components a on a.org_id = p_org and a.name = d.source
  join public.components b on b.org_id = p_org and b.name = d.target
  where not exists (select 1 from public.topology_connections tc
    where tc.org_id = p_org and tc.source_component_id = a.id and tc.target_component_id = b.id);

  insert into public.component_workloads (org_id, component_id, kind, name, version, status, description, source)
  select c.org_id, c.id, v.kind, v.name, v.version, v.status, v.description, 'demo'
  from public.components c
  join (values
    ('ERP-applicatie','application','ERP Core','8.2','running','Financiële administratie'),
    ('ERP-applicatie','database','ERP-reporting','3.4','running','Rapportage-exports'),
    ('Webportaal','application','Nginx','1.24','running','Reverse proxy'),
    ('Webportaal','application','Klantportaal','3.1','running','Publiek klantportaal'),
    ('Intranet','application','Intranetportaal','5.0','running','Interne kennisbank'),
    ('Mailrelay','service','Postfix','3.8','running','Interne en externe mailroutering'),
    ('SRV-APP-01','virtual_machine','Ubuntu VM','22.04','running','Applicatiegastmachine'),
    ('SRV-APP-02','virtual_machine','Windows VM','2016','degraded','Verouderde applicatiegastmachine'),
    ('ERP-database','database','PostgreSQL','13','running','ERP-productiedatabase'),
    ('SRV-DB-01','service','Database-back-upagent','2.6','running','Lokale databaseback-up'),
    ('Azure Backup','service','Back-upconnector','1.9','running','Cloudback-upintegratie'),
    ('FW-01 (Cisco)','service','Cisco IOS','9.14','running','Netwerkfiltering'),
    ('WS-ADM-01','process','Remote Admin','11','running','Beheerwerkplek'),
    ('SRV-DC-01','service','Active Directory Domain Services','2022','running','Domeincontroller'),
    ('SRV-DC-02','service','Active Directory Domain Services','2022','running','Tweede domeincontroller'),
    ('SRV-DC-01','service','DNS-server','2022','running','Interne naamresolutie'),
    ('SRV-FILE-01','service','Bestandsserver (SMB)','3.1.1','running','Afdelingsshares'),
    ('SRV-BACKUP-01','service','Veeam Backup Service','12.1','running','Nachtelijke back-ups'),
    ('SRV-PRINT-01','service','Afdrukwachtrij','2019','running','Printserver Utrecht'),
    ('SRV-MON-01','service','Prometheus','2.53','running','Interne metingen'),
    ('ESX-UTR-01','virtual_machine','6 virtuele machines','8.0','running','Draagt alle VM''s tijdens onderhoud ESX-UTR-02'),
    ('SRV-TLB-01','application','WMS-server','11.4','running','Magazijnbeheer Tilburg'),
    ('WMS-applicatie','application','WMS-webclient','11.4','running','Orderpicking en voorraad'),
    ('NAS-UTR-01','service','iSCSI-target','7.2','running','Back-upopslag')
  ) v(component_name, kind, name, version, status, description) on c.name = v.component_name
  where c.org_id = p_org
  on conflict (component_id, kind, name) do nothing;

  insert into public.risks (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
  select c.org_id, c.id, v.title, v.description, v.priority::public.risk_priority, 'open', 'rule', v.recommendation, v.rule_key
  from public.components c
  join (values
    ('SRV-APP-02','Upgrade voorbereiden','Windows Server 2016 wordt niet langer ondersteund.','high','Plan een gecontroleerde migratie naar een ondersteunde versie.','demo_upgrade'),
    ('FW-01 (Cisco)','Firewall-firmware opvolgen','Firmware 9.14 vereist een upgradecontrole.','critical','Plan eerst een back-up en validatie van firewallregels.','demo_firewall'),
    ('ERP-database','Databaseback-up valideren','De back-upketen moet periodiek worden hersteld en getest.','high','Voer een hersteltest uit en registreer het resultaat.','demo_backup'),
    ('ERP-database','PostgreSQL 13 is end-of-life','PostgreSQL 13 krijgt geen beveiligingsupdates meer.','high','Plan een upgrade naar een ondersteunde hoofdversie.','demo_eol_db'),
    ('WS-ADM-01','Beheeraccount harden','De beheerwerkplek heeft aanvullende toegangsbescherming nodig.','normal','Harden MFA, endpointbescherming en beheergroepen.','demo_admin'),
    ('NAS-UTR-01','Back-upopslag bijna vol','Volume op NAS-UTR-01 is voor 93% gevuld en groeit elke week.','high','Breid de opslag uit of verkort de bewaartermijn.','demo_storage'),
    ('SW-TLB-02','Switch in Tilburg onbereikbaar','SW-TLB-02 geeft geen heartbeat meer; drie werkplekken en een printer zijn offline.','critical','Controleer voeding en uplink naar SW-TLB-CORE-01.','demo_outage')
  ) v(name, title, description, priority, recommendation, rule_key) on c.name = v.name
  where c.org_id = p_org
  on conflict (org_id, component_id, rule_key) where source = 'rule' do nothing;
end $$;

-- Telemetrie en gebeurtenissen relatief aan nu: laatste 24 uur per 10 minuten, daarna per 4 uur tot 30 dagen.
create or replace function app.seed_demo_telemetry_impl(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := date_trunc('minute', now());
begin
  if not app.has_role(p_org, array['admin'::public.member_role]) then
    raise exception 'Alleen beheerders mogen de demodata verversen';
  end if;
  perform app.seed_demo_dataset(p_org);

  delete from public.metric_samples m where m.org_id = p_org and m.source = 'demo';
  delete from public.infrastructure_events e where e.org_id = p_org and e.source = 'demo';

  -- Waarden zijn deterministisch per apparaat (hash van de naam), tijdstip en meetpunt; geen willekeur.
  insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
  select x.org_id, x.id, m.metric, round(case m.metric
    when 'cpu_percent' then least(100, case
      when x.name = 'SRV-APP-02' and x.d < 0.09 then 91 + (x.n % 5) * 0.8
      else 8 + x.h % 30 + x.biz * x.cpu_load + ((x.n * 7 + x.h) % 13) * 0.9 end)
    when 'memory_percent' then least(100, 38 + x.h % 35 + x.biz * 8 + ((x.n * 5 + x.h) % 9) * 0.6)
    when 'storage_used_percent' then least(100, case x.name
      when 'NAS-UTR-01' then 78 + 15 * (1 - x.d / 30)
      when 'SRV-FILE-01' then 74 + 14 * (1 - x.d / 30)
      else 30 + x.h % 35 + 4 * (1 - x.d / 30) end + ((x.n + x.h) % 5) * 0.1)
    when 'network_in_mbps' then (4 + x.h % 40) * (0.6 + x.biz) * x.net + ((x.n * 3 + x.h) % 11) * 0.7
    when 'network_out_mbps' then (2 + x.h % 20) * (0.5 + x.biz) * x.net + ((x.n * 5 + x.h) % 7) * 0.5
    when 'latency_ms' then case
      when x.incident then 240 + (x.n % 7) * 10
      when x.type = 'cloud_service' then 18 + x.h % 12 + (x.n % 5) * 0.4
      when x.tlb then 9 + (x.h % 30) / 10.0 + (x.n % 5) * 0.3
      else 1 + (x.h % 30) / 10.0 + (x.n % 5) * 0.2 end
    when 'packet_loss_percent' then case when x.incident then 35 + x.n % 5 else ((x.n + x.h) % 17) * 0.01 end
    when 'uptime_percent' then case when x.incident then 92 else least(100, 99.9 + ((x.n + x.h) % 9) * 0.01) end
    when 'active_connections' then (5 + x.h % 60 + x.biz * 20 + x.n % 7) * x.net
  end::numeric, 2), m.unit, 'demo', x.t
  from (
    select c.org_id, c.id, c.name, c.type::text as type, p.n, p.t,
      ('x' || substr(md5(c.name), 1, 6))::bit(24)::int % 1000 as h,
      extract(epoch from (v_now - p.t)) / 86400.0 as d,
      case when extract(isodow from p.t at time zone 'Europe/Amsterdam') < 6
        and extract(hour from p.t at time zone 'Europe/Amsterdam') between 8 and 17 then 1 else 0 end as biz,
      case when c.type in ('workstation', 'server', 'virtual_machine', 'database', 'application') then 18 else 5 end as cpu_load,
      case when c.type in ('switch', 'router', 'firewall', 'access_point') then 6 else 1 end as net,
      c.name like '%TLB%' as tlb,
      case when c.type = 'workstation' then 'werkplek'
        when c.type in ('application', 'database', 'cloud_service') then 'dienst'
        when c.type in ('access_point', 'other') then 'rand' else 'volledig' end as profile,
      c.name in ('SW-UTR-02', 'AP-UTR-02', 'PRN-UTR-02')
        and v_now - p.t between interval '25 hours 20 minutes' and interval '26 hours' as incident
    from public.components c
    left join app.demo_catalog() k on k.name = c.name
    cross join (
      select g.n, v_now - g.n * interval '10 minutes' as t from generate_series(0, 143) g(n)
      union all
      select 144 + g.n, v_now - interval '24 hours' - g.n * interval '4 hours' from generate_series(0, 173) g(n)
    ) p
    where c.org_id = p_org and c.status <> 'retired'
      and p.t < v_now - make_interval(mins => coalesce(k.offline_min, case when c.status = 'offline' then 60 else -1 end))
    offset 0 -- één keer per meetmoment rekenen, niet per meetpunt
  ) x
  -- Alleen meetpunten die bij het soort apparaat horen (een printer heeft geen CPU-meting).
  join (values
    ('cpu_percent','%','{volledig,werkplek,dienst}'::text[]),
    ('memory_percent','%','{volledig,werkplek,dienst}'),
    ('storage_used_percent','%','{volledig,werkplek}'),
    ('network_in_mbps','Mb/s','{volledig,werkplek,rand}'),
    ('network_out_mbps','Mb/s','{volledig,werkplek}'),
    ('latency_ms','ms','{volledig,werkplek,dienst,rand}'),
    ('packet_loss_percent','%','{volledig,rand}'),
    ('uptime_percent','%','{volledig,werkplek,dienst,rand}'),
    ('active_connections','connections','{volledig,dienst}')
  ) m(metric, unit, profiles) on x.profile = any (m.profiles);

  insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
  select c.org_id, c.id, 'storage_total_gb',
    case when c.name = 'NAS-UTR-01' then 48000 when c.name = 'NAS-TLB-01' then 16000
      else case c.type when 'database' then 2000 when 'server' then 4000 when 'virtual_machine' then 200
        when 'cloud_service' then 5000 when 'workstation' then 512 else 100 end end,
    'GB', 'demo', v_now - make_interval(mins => greatest(0, coalesce(k.offline_min, 0)))
  from public.components c
  left join app.demo_catalog() k on k.name = c.name
  where c.org_id = p_org and c.status <> 'retired';

  -- Gebeurtenissen met een verhaal: gisteren een opgeloste storing in Utrecht, nu een open storing in Tilburg.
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
    ('SRV-MON-01','component_added','info','Monitoringserver in gebruik genomen', interval '29 days')
  ) v(name, event_type, severity, message, age) on c.name = v.name
  where c.org_id = p_org;
end $$;

create or replace function app.seed_demo_environment_impl(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_role(p_org, array['admin'::public.member_role]) then raise exception 'Alleen beheerders mogen demodata laden'; end if;
  perform app.seed_demo_dataset(p_org);
end $$;

revoke all on function app.demo_catalog(), app.demo_locations(), app.demo_networks(), app.demo_extra_links(),
  app.seed_demo_dataset(uuid),
  app.check_component_network() from public, anon, authenticated;

-- Terugdraaien:
--   create or replace app.seed_demo_environment_impl en app.seed_demo_telemetry_impl met de definities uit
--   20261208000000_phase2a_p0_fixes.sql (zonder is_demo-filters niet nodig: alles in de sandbox is demo);
--   drop function app.seed_demo_dataset(uuid), app.demo_catalog(), app.demo_locations(),
--     app.demo_networks(), app.demo_extra_links();
--   drop trigger components_network_check on public.components; drop function app.check_component_network();
--   hardware_inventory_source_check terugzetten (eerst rijen met source = 'demo' verwijderen);
--   alter table public.components drop column location_id, network_id, department, purchased_on, warranty_until;
--   drop table public.networks, public.locations;
--   create index metric_samples_component_metric_time_idx on public.metric_samples (component_id, metric, recorded_at desc);
