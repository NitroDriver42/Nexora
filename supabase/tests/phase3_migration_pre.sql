-- Fase 3 migratietest, deel 1 (zie docs/TESTEN.md): bouwt de toestand van vóór fase 3 op.
-- Draai op een database met migraties t/m 20261209000000, daarna de fase 3-migratie, daarna deel 2.
-- Deze stap bewaart (commit) testdata: alleen op een wegwerpdatabase gebruiken.
begin;
insert into auth.users (id, email) values
  ('f3000000-0000-4000-8000-000000000001', 'p3m-admin@test.nl'),
  ('f3000000-0000-4000-8000-000000000002', 'p3m-viewer@test.nl');

select set_config('request.jwt.claim.sub', 'f3000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.create_organization('Migratietest') as org \gset
select public.add_member_by_email(:'org', 'p3m-viewer@test.nl', 'viewer');
-- Oud model: demo en productie in dezelfde organisatie.
select public.seed_demo_environment(:'org');
select public.seed_demo_telemetry(:'org');
select public.simulate_discovery(:'org');
select public.run_automations(:'org');
select public.save_agent_hardware(
  :'org', '123e4567-e89b-42d3-a456-426614174999', '1.0.0', 'laptop',
  '{"system":{"hostname":"PROD-LAPTOP","manufacturer":"Fabrikant"},"processor":{},"memory":{},"storage":[],"volumes":[],"network":[],"gpu":[],"warnings":[]}'::jsonb,
  '[{"name":"Kantoorpakket","version":"1.0"}]'::jsonb);
insert into public.components (org_id, name, type, is_demo) values (:'org', 'PROD-SRV', 'server', false), (:'org', 'PROD-DB', 'database', false);
insert into public.dependencies (org_id, component_id, depends_on_id)
  select :'org', a.id, b.id from public.components a, public.components b
   where a.org_id = :'org' and b.org_id = :'org' and a.name = 'PROD-SRV' and b.name = 'PROD-DB';
insert into public.risks (org_id, title) values (:'org', 'Risico zonder apparaat (blijft in productie)');
reset role;
-- Demo-hardware kan via de API niet; als beheerder toevoegen om het verhuizen te testen.
insert into public.hardware_inventory (org_id, component_id, category, source)
  select org_id, id, 'server', 'manual' from public.components where org_id = :'org' and name = 'SRV-APP-01';

-- Verwachting vastleggen: per tabel het aantal demo- en productierijen.
create schema phase3_test;
create table phase3_test.meta as select :'org'::uuid as org;
create table phase3_test.expect (tbl text primary key, demo bigint not null, prod bigint not null);
insert into phase3_test.expect
select 'components', count(*) filter (where is_demo), count(*) filter (where not is_demo) from public.components where org_id = :'org'
union all select 'dependencies', count(*) filter (where c.is_demo), count(*) filter (where not c.is_demo) from public.dependencies t join public.components c on c.id = t.component_id where t.org_id = :'org'
union all select 'topology_connections', count(*) filter (where c.is_demo), count(*) filter (where not c.is_demo) from public.topology_connections t join public.components c on c.id = t.source_component_id where t.org_id = :'org'
union all select 'component_workloads', count(*) filter (where c.is_demo), count(*) filter (where not c.is_demo) from public.component_workloads t join public.components c on c.id = t.component_id where t.org_id = :'org'
union all select 'metric_samples', count(*) filter (where c.is_demo), count(*) filter (where not c.is_demo) from public.metric_samples t join public.components c on c.id = t.component_id where t.org_id = :'org'
union all select 'infrastructure_events', count(*) filter (where coalesce(c.is_demo, t.source = 'demo')), count(*) filter (where not coalesce(c.is_demo, t.source = 'demo')) from public.infrastructure_events t left join public.components c on c.id = t.component_id where t.org_id = :'org'
union all select 'risks', count(*) filter (where coalesce(c.is_demo, false)), count(*) filter (where not coalesce(c.is_demo, false)) from public.risks t left join public.components c on c.id = t.component_id where t.org_id = :'org'
union all select 'hardware_inventory', count(*) filter (where c.is_demo), count(*) filter (where not c.is_demo) from public.hardware_inventory t join public.components c on c.id = t.component_id where t.org_id = :'org'
union all select 'software_inventory', count(*) filter (where c.is_demo), count(*) filter (where not c.is_demo) from public.software_inventory t join public.components c on c.id = t.component_id where t.org_id = :'org'
union all select 'inventory_scans', count(*) filter (where c.is_demo), count(*) filter (where not c.is_demo) from public.inventory_scans t join public.components c on c.id = t.component_id where t.org_id = :'org'
union all select 'hardware_agents', count(*) filter (where c.is_demo), count(*) filter (where not c.is_demo) from public.hardware_agents t join public.components c on c.id = t.component_id where t.org_id = :'org'
union all select 'automation_tasks', count(*) filter (where c.is_demo), count(*) filter (where not c.is_demo) from public.automation_tasks t join public.components c on c.id = t.component_id where t.org_id = :'org';

do $$ begin
  assert (select demo from phase3_test.expect where tbl = 'components') >= 11, 'demodata aanwezig';
  assert (select prod from phase3_test.expect where tbl = 'components') = 3, 'drie productieapparaten';
  assert (select demo from phase3_test.expect where tbl = 'metric_samples') > 15000, 'demotelemetrie aanwezig';
  assert (select demo from phase3_test.expect where tbl = 'automation_tasks') > 0, 'demotaken aanwezig';
  assert (select demo from phase3_test.expect where tbl = 'hardware_inventory') = 1, 'demo-hardware aanwezig';
  assert (select prod from phase3_test.expect where tbl = 'software_inventory') = 1, 'productiesoftware aanwezig';
end $$;
commit;
