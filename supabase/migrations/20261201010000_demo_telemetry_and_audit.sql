alter table public.metric_samples drop constraint if exists metric_samples_source_check;
alter table public.metric_samples add constraint metric_samples_source_check check (source in ('manual','integration','demo'));

alter table public.infrastructure_events drop constraint if exists infrastructure_events_source_check;
alter table public.infrastructure_events add constraint infrastructure_events_source_check check (source in ('manual','integration','demo'));

alter table public.component_workloads drop constraint if exists component_workloads_source_check;
alter table public.component_workloads add constraint component_workloads_source_check check (source in ('manual','integration','demo'));

update public.metric_samples m
set source = 'demo'
from public.components c
where m.component_id = c.id and m.org_id = c.org_id and c.is_demo and m.source = 'integration';

update public.infrastructure_events e
set source = 'demo'
from public.components c
where e.component_id = c.id and e.org_id = c.org_id and c.is_demo and e.source = 'integration';

drop trigger if exists audit on public.metric_samples;
drop trigger if exists audit on public.infrastructure_events;
delete from public.audit_log where table_name = 'metric_samples';

create or replace function public.seed_demo_telemetry(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  if not app.has_role(p_org, array['admin'::public.member_role]) then
    raise exception 'Alleen beheerders mogen de demodata verversen';
  end if;

  delete from public.metric_samples m
  using public.components c
  where m.org_id = p_org and m.component_id = c.id and c.org_id = p_org and c.is_demo and m.source = 'demo';

  delete from public.infrastructure_events e
  using public.components c
  where e.org_id = p_org and e.component_id = c.id and c.org_id = p_org and c.is_demo and e.source = 'demo';

  for c in select * from public.components c where c.org_id = p_org and c.is_demo loop
    insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
    select p_org, c.id, m.metric,
      round((
        case m.metric
          when 'cpu_percent' then 28 + (ascii(substr(c.name,1,1)) % 35) + (g.n % 11) * 0.7
          when 'memory_percent' then 48 + (ascii(substr(c.name,2,1)) % 28) + (g.n % 9) * 0.5
          when 'storage_used_percent' then 42 + (ascii(substr(c.name,3,1)) % 36) + (g.n % 7) * 0.4
          when 'network_in_mbps' then 18 + (ascii(substr(c.name,1,1)) % 24) + (g.n % 13) * 1.2
          when 'network_out_mbps' then 8 + (ascii(substr(c.name,2,1)) % 18) + (g.n % 10) * 0.8
          when 'latency_ms' then 4 + (ascii(substr(c.name,3,1)) % 18) + (g.n % 5) * 0.3
          when 'packet_loss_percent' then (g.n % 17) * 0.01
          when 'uptime_percent' then 99.2 + (g.n % 8) * 0.08
          when 'active_connections' then 12 + (ascii(substr(c.name,1,1)) % 70) + (g.n % 20)
        end)::numeric, 2),
      m.unit, 'demo', now() - (g.n * interval '10 minutes')
    from generate_series(0,180) g(n)
    cross join lateral (select * from (values
      ('cpu_percent','%'),('memory_percent','%'),('storage_used_percent','%'),
      ('network_in_mbps','Mb/s'),('network_out_mbps','Mb/s'),('latency_ms','ms'),
      ('packet_loss_percent','%'),('uptime_percent','%'),('active_connections','connections')
    ) x(metric,unit)) m;

    insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
    values (p_org, c.id, 'storage_total_gb',
      case c.type when 'database' then 2000 when 'server' then 1000 when 'cloud_service' then 5000 else 500 end,
      'GB','demo',now());
  end loop;

  insert into public.infrastructure_events (org_id, component_id, event_type, severity, message, source, created_at)
  select c.org_id, c.id, v.event_type, v.severity, v.message, 'demo', now() - v.age
  from public.components c
  join (values
    ('ERP-applicatie','configuration_changed','info','Back-upcontrole met succes afgerond',interval '35 minutes'),
    ('SRV-APP-02','warning','warning','CPU- en geheugendruk boven de normale waarde',interval '1 hour'),
    ('FW-01 (Cisco)','incident','critical','Beveiligingsregel blokkeert ongekende uitgaande verbinding',interval '2 hours'),
    ('ERP-database','configuration_changed','info','Databaseback-up voltooid',interval '3 hours'),
    ('Mailrelay','warning','warning','Tijdelijke vertraging bij uitgaande e-mail',interval '5 hours'),
    ('Azure Backup','configuration_changed','info','Cloudbackup voltooid',interval '7 hours'),
    ('Webportaal','configuration_changed','info','Nieuwe applicatierelease geïnstalleerd',interval '1 day')
  ) v(name,event_type,severity,message,age) on c.name = v.name
  where c.org_id = p_org and c.is_demo;

  insert into public.component_workloads (org_id, component_id, kind, name, version, status, description, source)
  select c.org_id, c.id, v.kind::text, v.name, v.version, v.status, v.description, 'demo'
  from public.components c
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
  ) v(component_name,kind,name,version,status,description) on c.name = v.component_name
  where c.org_id = p_org and c.is_demo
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
    on c2.org_id = c1.org_id and c2.name = v.target_name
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
  select c.org_id,c.id,v.title,v.description,v.priority::public.risk_priority,'open','rule',v.recommendation,v.rule_key
  from public.components c
  join (values
    ('SRV-APP-02','Upgrade voorbereiden','Windows Server 2016 wordt niet langer ondersteund.','high','Plan een gecontroleerde migratie naar een ondersteunde versie.','demo_upgrade'),
    ('FW-01 (Cisco)','Firewall firmware opvolgen','Firmware 9.14 vereist een upgradecontrole.','critical','Plan eerst een back-up en validatie van firewallregels.','demo_firewall'),
    ('ERP-database','Databaseback-up valideren','De back-upketen moet periodiek worden hersteld getest.','high','Voer een hersteltest uit en registreer het resultaat.','demo_backup'),
    ('WS-ADM-01','Beheeraccount harden','Het beheerwerkstation heeft aanvullende toegangsbescherming nodig.','normal','Harden MFA, endpointbescherming en beheergroepen.','demo_admin')
  ) v(name,title,description,priority,recommendation,rule_key) on c.name=v.name
  where c.org_id=p_org and c.is_demo
  on conflict (org_id,component_id,rule_key) where source='rule' do nothing;
end $$;

revoke execute on function public.seed_demo_telemetry(uuid) from public, anon;
grant execute on function public.seed_demo_telemetry(uuid) to authenticated;

comment on table public.metric_samples is 'Ruwe meetwaarden. Bewaartermijn: configureer periodieke retentie of archivering buiten de applicatie.';
