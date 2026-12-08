-- Fase 2a: P0-reparaties uit docs/audit/2026-12-08-fase-0-1-audit.md.
-- Deze migratie wijzigt of verwijdert geen bestaande gegevens; ze vervangt functies,
-- voegt triggers toe en scherpt policies aan. Terugdraaien: zie onderaan.

-- ---------------------------------------------------------------------------
-- 1. Functies in schema app zijn niet via de Data API bereikbaar
--    (supabase/config.toml: schemas = public, graphql_public). Dunne
--    security-invoker-wrappers in public maken ze aanroepbaar.
--    Het AI-limiet ligt vast in de database: een client kan het niet ophogen.
-- ---------------------------------------------------------------------------
create or replace function public.consume_ai_quota(p_org_id uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app.consume_ai_quota(p_org_id, 30, 60);
$$;

create or replace function public.create_topology_component(p_payload jsonb)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select app.create_topology_component(p_payload);
$$;

revoke all on function public.consume_ai_quota(uuid) from public, anon;
revoke all on function public.create_topology_component(jsonb) from public, anon;
grant execute on function public.consume_ai_quota(uuid) to authenticated;
grant execute on function public.create_topology_component(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. seed_demo_telemetry: de lusvariabele "c" overschaduwde de tabelalias "c",
--    waardoor elke aanroep faalde ("record c is not assigned yet").
--    Daarnaast koppelt de seed alleen nog demo-apparaten aan elkaar.
-- ---------------------------------------------------------------------------
create or replace function public.seed_demo_telemetry(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_component record;
begin
  if not app.has_role(p_org, array['admin'::public.member_role]) then
    raise exception 'Alleen beheerders mogen de demodata verversen';
  end if;

  delete from public.metric_samples m
  using public.components dc
  where m.org_id = p_org and m.component_id = dc.id and dc.org_id = p_org and dc.is_demo and m.source = 'demo';

  delete from public.infrastructure_events e
  using public.components dc
  where e.org_id = p_org and e.component_id = dc.id and dc.org_id = p_org and dc.is_demo and e.source = 'demo';

  for v_component in select dc.id, dc.name, dc.type from public.components dc where dc.org_id = p_org and dc.is_demo loop
    insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
    select p_org, v_component.id, m.metric,
      round((
        case m.metric
          when 'cpu_percent' then 28 + (ascii(substr(v_component.name,1,1)) % 35) + (g.n % 11) * 0.7
          when 'memory_percent' then 48 + (ascii(substr(v_component.name,2,1)) % 28) + (g.n % 9) * 0.5
          when 'storage_used_percent' then 42 + (ascii(substr(v_component.name,3,1)) % 36) + (g.n % 7) * 0.4
          when 'network_in_mbps' then 18 + (ascii(substr(v_component.name,1,1)) % 24) + (g.n % 13) * 1.2
          when 'network_out_mbps' then 8 + (ascii(substr(v_component.name,2,1)) % 18) + (g.n % 10) * 0.8
          when 'latency_ms' then 4 + (ascii(substr(v_component.name,3,1)) % 18) + (g.n % 5) * 0.3
          when 'packet_loss_percent' then (g.n % 17) * 0.01
          when 'uptime_percent' then 99.2 + (g.n % 8) * 0.08
          when 'active_connections' then 12 + (ascii(substr(v_component.name,1,1)) % 70) + (g.n % 20)
        end)::numeric, 2),
      m.unit, 'demo', now() - (g.n * interval '10 minutes')
    from generate_series(0,180) g(n)
    cross join lateral (select * from (values
      ('cpu_percent','%'),('memory_percent','%'),('storage_used_percent','%'),
      ('network_in_mbps','Mb/s'),('network_out_mbps','Mb/s'),('latency_ms','ms'),
      ('packet_loss_percent','%'),('uptime_percent','%'),('active_connections','connections')
    ) x(metric,unit)) m;

    insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
    values (p_org, v_component.id, 'storage_total_gb',
      case v_component.type when 'database' then 2000 when 'server' then 1000 when 'cloud_service' then 5000 else 500 end,
      'GB','demo',now());
  end loop;

  insert into public.infrastructure_events (org_id, component_id, event_type, severity, message, source, created_at)
  select dc.org_id, dc.id, v.event_type, v.severity, v.message, 'demo', now() - v.age
  from public.components dc
  join (values
    ('ERP-applicatie','configuration_changed','info','Back-upcontrole met succes afgerond',interval '35 minutes'),
    ('SRV-APP-02','warning','warning','CPU- en geheugendruk boven de normale waarde',interval '1 hour'),
    ('FW-01 (Cisco)','incident','critical','Beveiligingsregel blokkeert ongekende uitgaande verbinding',interval '2 hours'),
    ('ERP-database','configuration_changed','info','Databaseback-up voltooid',interval '3 hours'),
    ('Mailrelay','warning','warning','Tijdelijke vertraging bij uitgaande e-mail',interval '5 hours'),
    ('Azure Backup','configuration_changed','info','Cloudbackup voltooid',interval '7 hours'),
    ('Webportaal','configuration_changed','info','Nieuwe applicatierelease geïnstalleerd',interval '1 day')
  ) v(name,event_type,severity,message,age) on dc.name = v.name
  where dc.org_id = p_org and dc.is_demo;

  insert into public.component_workloads (org_id, component_id, kind, name, version, status, description, source)
  select dc.org_id, dc.id, v.kind::text, v.name, v.version, v.status, v.description, 'demo'
  from public.components dc
  join (values
    ('ERP-applicatie','application','ERP Core','8.2','running','Financiele administratie'),
    ('ERP-applicatie','database','ERP-reporting','3.4','running','Rapportageexporten'),
    ('Webportaal','application','Nginx','1.24','running','Reverse proxy'),
    ('Webportaal','application','Customer Portal','3.1','running','Publiek klantportaal'),
    ('Intranet','application','SharePoint-like Portal','5.0','running','Interne kennisbank'),
    ('Mailrelay','service','Postfix','3.8','running','Interne en externe mailroutering'),
    ('SRV-APP-01','virtual_machine','Ubuntu VM','22.04','running','Applicatiegastmachine'),
    ('SRV-APP-02','virtual_machine','Windows VM','2016','degraded','Verouderde applicatiegastmachine'),
    ('ERP-database','database','PostgreSQL','13','running','ERP-productiedatabase'),
    ('SRV-DB-01','service','Database backup agent','2.6','running','Lokale databaseback-up'),
    ('Azure Backup','service','Backup connector','1.9','running','Cloudback-upintegratie'),
    ('FW-01 (Cisco)','service','Cisco IOS','9.14','running','Netwerkfiltering'),
    ('WS-ADM-01','process','Remote Admin','11','running','Beheerwerklocatie')
  ) v(component_name,kind,name,version,status,description) on dc.name = v.component_name
  where dc.org_id = p_org and dc.is_demo
  on conflict (component_id, kind, name) do nothing;

  insert into public.topology_connections
    (org_id, source_component_id, target_component_id, kind, connection_type, source_interface, target_interface, label, vlan, status)
  select c1.org_id, c1.id, c2.id, v.kind, v.connection_type, v.source_interface, v.target_interface, v.label, v.vlan, v.status
  from public.components c1
  join (values
    ('ERP-applicatie','SRV-APP-01','logical','api','api:443','eth0','ERP API','110','active'),
    ('Webportaal','SRV-APP-02','logical','api','https:443','eth0','Webfrontend','120','active'),
    ('Intranet','SRV-APP-02','logical','api','https:443','eth0','Intranet','120','active'),
    ('Mailrelay','SRV-APP-02','logical','api','smtp:25','eth0','Mailservice','120','degraded'),
    ('SRV-APP-01','ERP-database','physical','ethernet','bond0','bond0','App-database','110','active'),
    ('SRV-APP-02','ERP-database','logical','ethernet','eth0','eth0','Applicatiedatabase','110','active'),
    ('ERP-database','SRV-DB-01','physical','fiber','sfp1','bond0','Database replicatie','130','active'),
    ('SRV-DB-01','FW-01 (Cisco)','physical','ethernet','mgmt0','gi1/0/24','Beheersegment','130','active'),
    ('Azure Backup','SRV-DB-01','logical','virtual','vpn','vpn0','Cloudback-up','200','active'),
    ('WS-ADM-01','FW-01 (Cisco)','physical','ethernet','nic1','gi1/0/32','Beheerwerkstation','140','active')
  ) v(source_name,target_name,kind,connection_type,source_interface,target_interface,label,vlan,status)
    on c1.name = v.source_name
  join public.components c2
    on c2.org_id = c1.org_id and c2.name = v.target_name and c2.is_demo
  where c1.org_id = p_org and c1.is_demo
    and not exists (
      select 1
      from public.topology_connections tc
      where tc.org_id = c1.org_id
        and tc.source_component_id = c1.id
        and tc.target_component_id = c2.id
        and tc.connection_type = v.connection_type
    );

  insert into public.risks (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
  select dc.org_id,dc.id,v.title,v.description,v.priority::public.risk_priority,'open','rule',v.recommendation,v.rule_key
  from public.components dc
  join (values
    ('SRV-APP-02','Upgrade voorbereiden','Windows Server 2016 wordt niet langer ondersteund.','high','Plan een gecontroleerde migratie naar een ondersteunde versie.','demo_upgrade'),
    ('FW-01 (Cisco)','Firewall firmware opvolgen','Firmware 9.14 vereist een upgradecontrole.','critical','Plan eerst een back-up en validatie van firewallregels.','demo_firewall'),
    ('ERP-database','Databaseback-up valideren','De back-upketen moet periodiek worden hersteld getest.','high','Voer een hersteltest uit en registreer het resultaat.','demo_backup'),
    ('WS-ADM-01','Beheeraccount harden','Het beheerwerkstation heeft aanvullende toegangsbescherming nodig.','normal','Harden MFA, endpointbescherming en beheergroepen.','demo_admin')
  ) v(name,title,description,priority,recommendation,rule_key) on dc.name=v.name
  where dc.org_id=p_org and dc.is_demo
  on conflict (org_id,component_id,rule_key) where source='rule' do nothing;
end $$;

revoke execute on function public.seed_demo_telemetry(uuid) from public, anon;
grant execute on function public.seed_demo_telemetry(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. seed_demo_environment koppelde afhankelijkheden op naam zonder is_demo-filter,
--    zodat een productieapparaat met een demonaam demo-afhankelijkheden kreeg.
-- ---------------------------------------------------------------------------
create or replace function public.seed_demo_environment(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_role(p_org, '{admin}') then raise exception 'Alleen beheerders mogen demodata laden'; end if;

  insert into public.components (org_id, name, type, os_or_version, criticality, owner_name, is_outdated, cert_expires_on, pos_x, pos_y, is_demo)
  select p_org, v.n, v.t::public.component_type, v.ver, v.k::public.criticality, v.o, v.old, current_date + v.cert, v.x, v.y, true
  from (values
    ('ERP-applicatie','application','v 8.2','critical','Finance IT',false,null::int,95,70),
    ('Webportaal','application','v 3.1','high','Webteam',false,14,95,150),
    ('Intranet','application','v 5.0','normal','Communicatie',false,null,95,230),
    ('Mailrelay','application','v 2.4','high','IT-beheer',false,null,95,310),
    ('SRV-APP-01','server','Ubuntu 22.04','critical','IT-beheer',false,null,285,70),
    ('SRV-APP-02','server','Windows Server 2016','high',null::text,true,null,285,190),
    ('ERP-database','database','PostgreSQL 13','critical','Finance IT',false,null,475,100),
    ('SRV-DB-01','server','Debian 11','critical','IT-beheer',false,null,475,210),
    ('Azure Backup','cloud_service','Standard','high','IT-beheer',false,null,475,320),
    ('FW-01 (Cisco)','firewall','Firmware 9.14','critical','Netwerkteam',true,null,665,210),
    ('WS-ADM-01','workstation','Windows 11','normal','IT-beheer',false,null,665,320)
  ) as v(n, t, ver, k, o, old, cert, x, y)
  on conflict (org_id, name) do nothing;

  insert into public.dependencies (org_id, component_id, depends_on_id)
  select p_org, a.id, b.id
  from (values
    ('ERP-applicatie','SRV-APP-01'),('Webportaal','SRV-APP-02'),('Intranet','SRV-APP-02'),
    ('Mailrelay','SRV-APP-02'),('SRV-APP-01','ERP-database'),('SRV-APP-02','ERP-database'),
    ('ERP-database','SRV-DB-01'),('SRV-DB-01','FW-01 (Cisco)'),('Azure Backup','SRV-DB-01'),
    ('WS-ADM-01','FW-01 (Cisco)')
  ) as v(a_name, b_name)
  join public.components a on a.org_id = p_org and a.name = v.a_name and a.is_demo
  join public.components b on b.org_id = p_org and b.name = v.b_name and b.is_demo
  on conflict (component_id, depends_on_id) do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- 4. simulate_discovery maakte fictieve apparaten in productie aan (is_demo = false)
--    en kon bij een naamconflict een productieapparaat als 'ontdekt' markeren.
-- ---------------------------------------------------------------------------
create or replace function public.simulate_discovery(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_type public.component_type; v_version text; v_count int;
begin
  if not app.has_role(p_org, '{admin}') then raise exception 'Alleen beheerders mogen de simulatie starten'; end if;
  select count(*) filter (where discovered) into v_count from public.components where org_id = p_org and is_demo;
  v_name := case v_count when 0 then 'SRV-APP-03' when 1 then 'SW-CORE-02' when 2 then 'VPN-Gateway' when 3 then 'Printserver-01' else 'Webshop' end;
  v_type := case v_count when 0 then 'server'::public.component_type when 1 then 'switch'::public.component_type
    when 2 then 'firewall'::public.component_type when 3 then 'workstation'::public.component_type else 'application'::public.component_type end;
  v_version := case v_count when 0 then 'Ubuntu 24.04' when 1 then 'Firmware onbekend' when 2 then 'Firmware onbekend' when 3 then 'Windows 11' else 'v 1.0' end;
  insert into public.components (org_id, name, type, os_or_version, discovered, criticality, is_demo)
    values (p_org, v_name, v_type, v_version, true, 'normal', true)
  on conflict (org_id, name) do update set discovered = true where public.components.is_demo;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Omgevingsgrens in de database (tussenoplossing tot ADR 0001 / Fase 3):
--    a. de omgeving van een apparaat ligt vast na aanmaak;
--    b. afhankelijkheden en verbindingen mogen demo en productie niet mengen.
-- ---------------------------------------------------------------------------
create or replace function app.prevent_environment_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.is_demo is distinct from old.is_demo then
    raise exception 'De omgeving (demo of productie) van een apparaat kan niet worden gewijzigd.';
  end if;
  return new;
end $$;

drop trigger if exists components_environment_locked on public.components;
create trigger components_environment_locked before update of is_demo on public.components
  for each row execute function app.prevent_environment_change();

create or replace function app.assert_same_environment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_a boolean; v_b boolean;
begin
  if tg_table_name = 'dependencies' then
    select is_demo into v_a from public.components where id = new.component_id and org_id = new.org_id;
    select is_demo into v_b from public.components where id = new.depends_on_id and org_id = new.org_id;
  else
    select is_demo into v_a from public.components where id = new.source_component_id and org_id = new.org_id;
    select is_demo into v_b from public.components where id = new.target_component_id and org_id = new.org_id;
  end if;
  if v_a is distinct from v_b then
    raise exception 'Demo- en productieapparaten kunnen niet aan elkaar worden gekoppeld.';
  end if;
  return new;
end $$;

drop trigger if exists dependencies_same_environment on public.dependencies;
create trigger dependencies_same_environment before insert or update of component_id, depends_on_id on public.dependencies
  for each row execute function app.assert_same_environment();
drop trigger if exists topology_connections_same_environment on public.topology_connections;
create trigger topology_connections_same_environment before insert or update of source_component_id, target_component_id on public.topology_connections
  for each row execute function app.assert_same_environment();

revoke all on function app.prevent_environment_change(), app.assert_same_environment() from public, anon;

-- ---------------------------------------------------------------------------
-- 6. Gebruikers mogen via de API alleen handmatige meetwaarden, gebeurtenissen en
--    workloads schrijven. Bronnen 'integration' en 'demo' zijn voorbehouden aan
--    databasefuncties (security definer) en toekomstige ingest.
-- ---------------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['metric_samples', 'infrastructure_events', 'component_workloads'] loop
    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check (app.has_role(org_id, ''{admin,engineer}'') and source = ''manual'')', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using (app.has_role(org_id, ''{admin,engineer}'') and source = ''manual'') with check (app.has_role(org_id, ''{admin,engineer}'') and source = ''manual'')', t);
  end loop;
end $$;

-- Terugdraaien (nieuwe migratie, deze niet bewerken):
--   drop function public.consume_ai_quota(uuid), public.create_topology_component(jsonb);
--   drop trigger components_environment_locked on public.components;
--   drop trigger dependencies_same_environment on public.dependencies;
--   drop trigger topology_connections_same_environment on public.topology_connections;
--   policies van stap 6 opnieuw aanmaken zonder "and source = 'manual'";
--   functies uit stap 2-4 terugzetten naar de versies in 20260101000000, 20261118010000 en 20261201010000.
