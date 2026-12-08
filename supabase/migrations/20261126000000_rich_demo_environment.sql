-- Vul de bestaande fictieve testomgeving zodat alle dashboards volwaardige data tonen.
-- Productie blijft leeg zolang er geen is_demo = false componenten zijn geregistreerd.

insert into public.component_workloads (org_id, component_id, kind, name, version, status, description, source)
select c.org_id, c.id, v.kind::text, v.name, v.version, v.status, v.description, 'manual'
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
) as v(component_name, kind, name, version, status, description)
  on c.name = v.component_name
where c.is_demo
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
) as v(source_name, target_name, kind, connection_type, source_interface, target_interface, label, vlan, status)
  on c1.name = v.source_name
join public.components c2 on c2.org_id = c1.org_id and c2.name = v.target_name
where c1.is_demo
  and not exists (
    select 1 from public.topology_connections tc
    where tc.org_id = c1.org_id
      and tc.source_component_id = c1.id
      and tc.target_component_id = c2.id
      and tc.connection_type = v.connection_type
  );

insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
select c.org_id, c.id, m.metric, m.value, m.unit, 'integration',
       now() - (g.n * interval '2 hours')
from public.components c
cross join generate_series(0, 180) g(n)
cross join lateral (
  select
    metric,
    round(
      case metric
        when 'cpu_percent' then 28 + (ascii(substr(c.name, 1, 1)) % 35) + (g.n % 11) * 0.7
        when 'memory_percent' then 48 + (ascii(substr(c.name, 2, 1)) % 28) + (g.n % 9) * 0.5
        when 'storage_used_percent' then 42 + (ascii(substr(c.name, 3, 1)) % 36) + (g.n % 7) * 0.4
        when 'network_in_mbps' then 18 + (ascii(substr(c.name, 1, 1)) % 24) + (g.n % 13) * 1.2
        when 'network_out_mbps' then 8 + (ascii(substr(c.name, 2, 1)) % 18) + (g.n % 10) * 0.8
        when 'latency_ms' then 4 + (ascii(substr(c.name, 3, 1)) % 18) + (g.n % 5) * 0.3
        when 'packet_loss_percent' then (g.n % 17) * 0.01
        when 'uptime_percent' then 99.2 + (g.n % 8) * 0.08
        when 'active_connections' then 12 + (ascii(substr(c.name, 1, 1)) % 70) + (g.n % 20)
        else 100
      end::numeric,
      2
    ) as value,
    unit
  from (values
    ('cpu_percent','%'), ('memory_percent','%'), ('storage_used_percent','%'),
    ('network_in_mbps','Mb/s'), ('network_out_mbps','Mb/s'), ('latency_ms','ms'),
    ('packet_loss_percent','%'), ('uptime_percent','%'), ('active_connections','connections')
  ) x(metric, unit)
) m
where c.is_demo;

insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
select c.org_id, c.id, 'storage_total_gb',
       case c.type
         when 'database' then 2000
         when 'server' then 1000
         when 'cloud_service' then 5000
         else 500
       end,
       'GB', 'integration', now()
from public.components c
where c.is_demo;

insert into public.infrastructure_events
  (org_id, component_id, event_type, severity, message, source, created_at)
select c.org_id, c.id, e.event_type, v.severity, v.message, 'integration', now() - v.age
from public.components c
join (values
  ('ERP-applicatie','warning','Certificaat binnenkort verlopen',interval '35 minutes'),
  ('SRV-APP-02','warning','CPU- en geheugendruk boven de normale waarde',interval '1 hour'),
  ('FW-01 (Cisco)','critical','Beveiligingsregel geblokkeerd ongekende uitgaande verbinding',interval '2 hours'),
  ('ERP-database','info','Back-upcontrole met succes afgerond',interval '3 hours'),
  ('Mailrelay','warning','Tijdelijke vertraging bij uitgaande e-mail',interval '5 hours'),
  ('Azure Backup','info','Cloudbackup voltooid',interval '7 hours'),
  ('Webportaal','info','Nieuwe applicatierelease geïnstalleerd',interval '1 day')
) as v(component_name, severity, message, age)
  on c.name = v.component_name
cross join lateral (
  select case v.severity
           when 'critical' then 'incident'
           when 'warning' then 'warning'
           else 'configuration_changed'
         end::text as event_type
) e
where c.is_demo;

insert into public.risks
  (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
select c.org_id, c.id, v.title, v.description, v.priority::public.risk_priority,
       'open', 'rule', v.recommendation, v.rule_key
from public.components c
join (values
  ('SRV-APP-02','Upgrade voorbereiden','Windows Server 2016 wordt niet langer ondersteund.','high','Plan een gecontroleerde migratie naar een ondersteunde versie.','demo_upgrade'),
  ('FW-01 (Cisco)','Firewall firmware opvolgen','Firmware 9.14 vereist een upgradecontrole.','critical','Plan eerst een back-up en validatie van firewallregels.','demo_firewall'),
  ('ERP-database','Databaseback-up valideren','De back-upketen moet periodiek worden hersteld getest.','high','Voer een hersteltest uit en registreer het resultaat.','demo_backup'),
  ('WS-ADM-01','Beheeraccount harden','Het beheerwerkstation heeft aanvullende toegangsbescherming nodig.','normal','Harden MFA, endpointbescherming en beheergroepen.','demo_admin')
) as v(component_name, title, description, priority, recommendation, rule_key)
  on c.name = v.component_name
where c.is_demo
on conflict (org_id, component_id, rule_key) where source = 'rule' do nothing;
