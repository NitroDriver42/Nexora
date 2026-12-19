-- Rooktest Fase 3b: netwerkmodel en de centrale demo-dataset (master prompt §6.3, ADR 0009).
-- Controleert de invarianten: geen verweesde rijen, status overal gelijk, 30 dagen historie, productie leeg.
begin;

insert into auth.users (id, email) values
  ('f3b00000-0000-4000-8000-0000000000b1', 'p3b-admin@test.nl'),
  ('f3b00000-0000-4000-8000-0000000000b2', 'p3b-engineer@test.nl'),
  ('f3b00000-0000-4000-8000-0000000000b3', 'p3b-viewer@test.nl'),
  ('f3b00000-0000-4000-8000-0000000000b4', 'p3b-vreemde@test.nl');

select set_config('request.jwt.claim.sub', 'f3b00000-0000-4000-8000-0000000000b1', true);
set local role authenticated;
select public.create_organization('Fase 3b test') as org \gset
select public.add_member_by_email(:'org', 'p3b-engineer@test.nl', 'engineer');
select public.add_member_by_email(:'org', 'p3b-viewer@test.nl', 'viewer');
select public.create_demo_organization(:'org') as sandbox \gset
select set_config('nexora.test_org', :'org', false);
select set_config('nexora.test_sandbox', :'sandbox', false);
reset role;
-- Historie voorbij de laatste 3 uur vult pg_cron aan (ADR 0027); hier direct.
select app.demo_backfill(:'sandbox');

-- 1. Omvang en samenhang van de dataset (als eigenaar, zonder RLS).
do $$
declare v_sb uuid := current_setting('nexora.test_sandbox')::uuid; v_org uuid := current_setting('nexora.test_org')::uuid;
begin
  assert (select count(*) from public.components where org_id = v_sb) = (select count(*) from app.demo_catalog()), 'alle catalogusapparaten staan in de demo';
  assert (select count(*) from public.components where org_id = v_sb) between 200 and 300, '200-300 apparaten (ADR 0027: zes vestigingen)';
  assert (select count(*) from public.locations where org_id = v_sb) = 6, 'zes vestigingen';
  assert (select count(*) from public.networks where org_id = v_sb) = 20, 'twintig netwerken';
  assert (select count(distinct department) from public.components where org_id = v_sb) = 9, 'negen afdelingen';
  assert (select count(distinct type) from public.components where org_id = v_sb) >= 10, 'gevarieerde apparaattypen';
  assert not exists (select 1 from public.components where org_id = v_sb and owner_name is null and name <> 'SRV-APP-02'), 'eigenaar per apparaat (behalve het bewuste voorbeeld)';

  -- Productie blijft volledig leeg.
  assert not exists (select 1 from public.components where org_id = v_org), 'geen apparaten in productie';
  assert not exists (select 1 from public.locations where org_id = v_org), 'geen locaties in productie';
  assert not exists (select 1 from public.networks where org_id = v_org), 'geen netwerken in productie';
  assert not exists (select 1 from public.metric_samples where org_id = v_org), 'geen metingen in productie';
  assert not exists (select 1 from public.infrastructure_events where org_id = v_org), 'geen gebeurtenissen in productie';

  -- Fysieke apparaten: locatie, netwerk, IP in het netwerk, netwerk op dezelfde locatie, hardware-inventaris.
  assert not exists (
    select 1 from public.components c join app.demo_catalog() k on k.name = c.name
    left join public.networks n on n.id = c.network_id
    where c.org_id = v_sb and k.category is not null
      and (c.location_id is null or n.id is null or not (c.ip_address << n.cidr) or n.location_id <> c.location_id)), 'fysieke apparaten hebben een kloppend netwerk';
  assert not exists (
    select 1 from public.components c join app.demo_catalog() k on k.name = c.name
    where c.org_id = v_sb and k.category is not null
      and not exists (select 1 from public.hardware_inventory h where h.component_id = c.id and h.source = 'demo')), 'hardware-inventaris per fysiek apparaat';
  assert not exists (select 1 from public.components where org_id = v_sb and purchased_on is not null and warranty_until < purchased_on), 'garantie na aanschaf';
  assert (select count(*) from public.components where org_id = v_sb and warranty_until < current_date) > 0, 'enkele apparaten zonder garantie';
  assert (select count(distinct ip_address) from public.components where org_id = v_sb and ip_address is not null)
    = (select count(*) from public.components where org_id = v_sb and ip_address is not null), 'unieke IP-adressen';

  -- Software: besturingssysteem op elk apparaat met inventaris; enkele verouderde versies.
  assert not exists (
    select 1 from public.components c join public.hardware_inventory h on h.component_id = c.id
    where c.org_id = v_sb and h.category in ('laptop', 'desktop', 'server', 'virtual_machine')
      and not exists (select 1 from public.software_inventory s where s.component_id = c.id and s.category in ('Besturingssysteem', 'Hypervisor'))), 'besturingssysteem in de software-inventaris';
  assert exists (select 1 from public.software_inventory where org_id = v_sb and name = 'Google Chrome' and version like '118%'), 'verouderde browser aanwezig';
  assert exists (select 1 from public.software_inventory where org_id = v_sb and name = 'PostgreSQL' and version like '13%'), 'end-of-life database aanwezig';

  -- Geen verweesde rijen: alles verwijst naar een apparaat in dezelfde demo-organisatie.
  assert not exists (select 1 from public.metric_samples m where m.org_id = v_sb
    and not exists (select 1 from public.components c where c.id = m.component_id and c.org_id = v_sb)), 'metingen zonder apparaat';
  assert not exists (select 1 from public.infrastructure_events e where e.org_id = v_sb
    and (e.component_id is null or not exists (select 1 from public.components c where c.id = e.component_id and c.org_id = v_sb))), 'gebeurtenissen zonder apparaat';
  assert not exists (select 1 from public.topology_connections t where t.org_id = v_sb
    and not exists (select 1 from public.components c where c.id = t.target_component_id and c.org_id = v_sb)), 'verbindingen zonder apparaat';
  assert not exists (select 1 from public.software_inventory s where s.org_id = v_sb
    and not exists (select 1 from public.components c where c.id = s.component_id and c.org_id = v_sb)), 'software zonder apparaat';

  -- Status is overal gelijk: offline apparaten melden niets recents, actieve apparaten wel; verbindingen volgen.
  assert not exists (select 1 from public.components c where c.org_id = v_sb and c.status = 'offline'
    and exists (select 1 from public.metric_samples m where m.component_id = c.id and m.recorded_at > now() - interval '3 hours')), 'offline apparaat zonder recente meting';
  assert not exists (select 1 from public.components c where c.org_id = v_sb and c.status in ('active', 'maintenance')
    and not exists (select 1 from public.metric_samples m where m.component_id = c.id and m.recorded_at > now() - interval '15 minutes')), 'actief apparaat met recente meting';
  assert not exists (select 1 from public.topology_connections t join public.components a on a.id = t.source_component_id
    join public.components b on b.id = t.target_component_id
    where t.org_id = v_sb and (a.status = 'offline' or b.status = 'offline') and t.status <> 'offline'), 'verbinding naar offline apparaat is offline';
  assert (select count(*) from public.components where org_id = v_sb and status = 'offline') = 7, 'zeven offline apparaten (open storing + twee vermiste laptops)';

  -- Historie: 30 dagen, getrapt.
  assert (select min(recorded_at) from public.metric_samples where org_id = v_sb) < now() - interval '29 days', '30 dagen historie';
  assert (select count(distinct recorded_at) from public.metric_samples where org_id = v_sb and recorded_at > now() - interval '24 hours') >= 140, 'laatste 24 uur per 10 minuten';
  assert (select max(value) from public.metric_samples m join public.components c on c.id = m.component_id
    where c.name = 'NAS-UTR-01' and c.org_id = v_sb and m.metric = 'storage_used_percent' and m.recorded_at > now() - interval '15 minutes') > 90, 'bijna volle schijf';
  assert not exists (select 1 from public.metric_samples m join public.components c on c.id = m.component_id
    where c.org_id = v_sb and c.type = 'other' and m.metric = 'cpu_percent'), 'printer heeft geen CPU-meting';

  -- Verhaal: open storing in Tilburg met afhankelijke waarschuwingen.
  assert exists (select 1 from public.infrastructure_events e join public.components c on c.id = e.component_id
    where c.org_id = v_sb and c.name = 'SW-TLB-02' and e.severity = 'critical'), 'storing SW-TLB-02 vastgelegd';
  assert (select count(*) from public.dependencies d join public.components b on b.id = d.depends_on_id
    join public.components a on a.id = d.component_id where b.name = 'SW-TLB-02' and b.org_id = v_sb and a.status = 'offline') = 4, 'afhankelijken van SW-TLB-02 zijn offline';
end $$;

-- 2. Idempotent: opnieuw laden en verversen dupliceert niets en geeft geen auditruis op apparaten.
select count(*) as audit_before from public.audit_log where org_id = :'sandbox' and table_name in ('components', 'locations', 'networks') \gset
select set_config('nexora.audit_before', :'audit_before', false);
select set_config('request.jwt.claim.sub', 'f3b00000-0000-4000-8000-0000000000b1', true);
set local role authenticated;
select public.seed_demo_environment(:'sandbox');
select public.seed_demo_telemetry(:'sandbox');
reset role;
do $$
declare v_sb uuid := current_setting('nexora.test_sandbox')::uuid;
begin
  assert (select count(*) from public.components where org_id = v_sb) = 256, 'geen extra apparaten';
  assert (select count(*) from public.software_inventory where org_id = v_sb) = 523, 'geen dubbele software';
  assert (select count(*) from public.topology_connections where org_id = v_sb) = 302, 'geen dubbele verbindingen';
  assert (select count(*) from public.audit_log where org_id = v_sb and table_name in ('components', 'locations', 'networks'))
    = current_setting('nexora.audit_before')::bigint, 'verversen schrijft geen auditregels voor apparaten';
end $$;

-- 3. Oude sandbox (Fase 3, 11 apparaten zonder locatie) wordt bij verversen aangevuld, niet verdubbeld.
do $$
declare v_old uuid; v_prod uuid;
begin
  -- Tweede productie-organisatie met een sandbox in het oude model.
  insert into public.organizations (name) values ('Oud model') returning id into v_prod;
  insert into public.memberships (org_id, user_id, role) values (v_prod, 'f3b00000-0000-4000-8000-0000000000b1', 'admin');
  insert into public.organizations (name, kind, parent_id) values ('Oud model (demo)', 'demo', v_prod) returning id into v_old;
  insert into public.components (org_id, name, type, os_or_version, criticality, owner_name)
    values (v_old, 'FW-01 (Cisco)', 'firewall', 'Firmware 9.14', 'critical', 'Netwerkteam'),
           (v_old, 'ERP-applicatie', 'application', 'v 8.2', 'critical', 'Finance IT');
  perform set_config('nexora.old_sandbox', v_old::text, false);
end $$;
select set_config('request.jwt.claim.sub', 'f3b00000-0000-4000-8000-0000000000b1', true);
set local role authenticated;
select public.seed_demo_telemetry(current_setting('nexora.old_sandbox')::uuid);
reset role;
do $$
declare v_old uuid := current_setting('nexora.old_sandbox')::uuid;
begin
  assert (select count(*) from public.components where org_id = v_old) = 256, 'oude sandbox aangevuld tot de volledige dataset';
  assert (select location_id is not null and network_id is not null and ip_address is not null and department is not null
    from public.components where org_id = v_old and name = 'FW-01 (Cisco)'), 'bestaand demo-apparaat krijgt locatie en netwerk';
end $$;

-- 4. Netwerkregels in de database.
select set_config('request.jwt.claim.sub', 'f3b00000-0000-4000-8000-0000000000b2', true);
set local role authenticated;
do $$
declare v_sb uuid := current_setting('nexora.test_sandbox')::uuid; v_org uuid := current_setting('nexora.test_org')::uuid;
  v_utr uuid; v_tlb_net uuid; v_loc uuid;
begin
  select id into v_utr from public.locations where org_id = v_sb and name = 'Kantoor Utrecht';
  select id into v_tlb_net from public.networks where org_id = v_sb and name = 'TLB-Werkplekken';

  begin
    insert into public.components (org_id, name, type, location_id, network_id) values (v_sb, 'Fout-locatie', 'server', v_utr, v_tlb_net);
    raise exception 'netwerk van een andere locatie toegestaan';
  exception when raise_exception then if sqlerrm <> 'Het netwerk hoort bij een andere locatie dan het apparaat.' then raise; end if; end;

  begin
    insert into public.components (org_id, name, type, location_id, network_id, ip_address)
      values (v_sb, 'Fout-ip', 'server', v_utr, (select id from public.networks where org_id = v_sb and name = 'UTR-Servers'), '192.168.1.5');
    raise exception 'IP buiten het netwerk toegestaan';
  exception when raise_exception then if sqlerrm not like 'Het IP-adres % ligt niet in netwerk %' then raise; end if; end;

  -- Netwerk van de demo koppelen aan een productieapparaat: samengestelde FK weigert.
  begin
    insert into public.components (org_id, name, type, network_id) values (v_org, 'Lek-test', 'server', v_tlb_net);
    raise exception 'demonetwerk aan productieapparaat gekoppeld';
  exception when foreign_key_violation then null; end;

  -- Engineer mag in productie een eigen locatie en netwerk vastleggen.
  insert into public.locations (org_id, name) values (v_org, 'Kantoor') returning id into v_loc;
  insert into public.networks (org_id, location_id, name, cidr, vlan_id, gateway) values (v_org, v_loc, 'LAN', '192.168.10.0/24', 10, '192.168.10.1');
  begin
    insert into public.networks (org_id, name, cidr, gateway) values (v_org, 'Fout-gateway', '192.168.20.0/24', '10.0.0.1');
    raise exception 'gateway buiten het netwerk toegestaan';
  exception when check_violation then null; end;

  -- Demo-hardware-inventaris is niet via de API te schrijven.
  begin
    insert into public.hardware_inventory (org_id, component_id, category, source, inventory)
      values (v_sb, (select id from public.components where org_id = v_sb and name = 'SRV-DB-01'), 'server', 'demo', '{}');
    raise exception 'hardware-inventaris direct schrijfbaar';
  exception when insufficient_privilege then null; end;
end $$;

-- 5. Rechten: viewer leest, schrijft niet; buitenstaander ziet niets.
select set_config('request.jwt.claim.sub', 'f3b00000-0000-4000-8000-0000000000b3', true);
do $$
declare v_sb uuid := current_setting('nexora.test_sandbox')::uuid; v_org uuid := current_setting('nexora.test_org')::uuid;
begin
  assert (select count(*) from public.locations where org_id = v_sb) = 6, 'viewer leest demolocaties';
  assert (select count(*) from public.networks where org_id = v_sb) = 20, 'viewer leest demonetwerken';
  begin
    insert into public.locations (org_id, name) values (v_org, 'Viewer-locatie');
    raise exception 'viewer mocht een locatie toevoegen';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub', 'f3b00000-0000-4000-8000-0000000000b4', true);
do $$ begin
  assert not exists (select 1 from public.locations), 'buitenstaander ziet geen locaties';
  assert not exists (select 1 from public.networks), 'buitenstaander ziet geen netwerken';
end $$;

reset role;
set local role anon;
do $$ begin
  begin
    perform 1 from public.locations;
    raise exception 'anon kan locaties lezen';
  exception when insufficient_privilege then null; end;
end $$;

rollback;
