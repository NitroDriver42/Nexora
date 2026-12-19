-- NEXORA: rooktest voor rechten en regels. Draai op een LEGE lokale database:
--   supabase db reset
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls_smoke.sql
-- Alles draait in een transactie en wordt teruggedraaid. Geen uitvoer + "ROLLBACK" = alles geslaagd.
begin;

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.nl'),
  ('22222222-2222-2222-2222-222222222222', 'engineer@test.nl'),
  ('33333333-3333-3333-3333-333333333333', 'viewer@test.nl'),
  ('44444444-4444-4444-4444-444444444444', 'vreemde@test.nl');

-- Admin maakt organisatie + demo, voegt engineer en viewer toe
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
set local role authenticated;
select public.create_organization('Testorg') as org \gset
select public.add_member_by_email(:'org', 'engineer@test.nl', 'engineer');
select public.add_member_by_email(:'org', 'viewer@test.nl', 'viewer');
-- Fase 3: demodata staat in een eigen sandbox-organisatie; rollen volgen de productie-organisatie.
select public.create_demo_organization(:'org');

do $$ begin
  -- Fase 3b: centrale demo-dataset (app.demo_catalog), deterministisch.
  assert (select count(*) from components) = 256, 'demo moet 256 apparaten bevatten (ADR 0027: zes vestigingen)';
  assert (select count(*) from dependencies) = 266, 'demo moet 266 afhankelijkheden bevatten';
  assert (select count(*) from impact_of((select id from components where name like 'FW-01%'))) = 55, 'uitval firewall raakt 55 apparaten';
  assert (select count(*) from risk_findings) = 81, 'demo moet 81 regelrisicos opleveren (60 SPOF, 17 verouderd, 3 certificaten, 1 zonder eigenaar)';
  assert (select count(*) from audit_log) > 0, 'admin moet de auditlog kunnen lezen';
end $$;

-- Engineer: mag bewerken, geen leden beheren
reset role;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
set local role authenticated;
do $$ declare ok boolean := false; begin
  insert into components (org_id, name, type) select id, 'SRV-NIEUW', 'server' from organizations where kind = 'demo';
  assert (select count(*) from components) = 257, 'engineer moet kunnen toevoegen';
  begin perform public.add_member_by_email((select id from organizations where kind = 'production'), 'vreemde@test.nl', 'viewer');
  exception when others then ok := true; end;
  assert ok, 'engineer mag geen leden toevoegen';
end $$;

-- Viewer: alleen lezen
reset role;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
set local role authenticated;
do $$ declare ok boolean := false; begin
  assert (select count(*) from components) = 257, 'viewer moet kunnen lezen';
  begin insert into components (org_id, name, type) select id, 'HACK', 'server' from organizations where kind = 'demo';
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'viewer mag niet toevoegen';
  delete from components where name = 'WS-ADM-01';
  assert (select count(*) from components) = 257, 'viewer mag niet verwijderen';
  assert (select count(*) from audit_log) = 0, 'viewer mag de auditlog niet zien';
end $$;

-- Vreemde gebruiker: ziet niets van deze organisatie
reset role;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', true);
set local role authenticated;
do $$ declare ok boolean := false; begin
  assert (select count(*) from components) = 0, 'vreemde mag geen componenten zien';
  assert (select count(*) from risk_findings) = 0, 'vreemde mag geen bevindingen zien';
  begin insert into components (org_id, name, type) select id, 'HACK', 'server' from public.organizations;
  exception when others then ok := true; end;
  -- organizations is voor hem leeg, dus de insert hierboven voegt niets toe
  assert (select count(*) from components) = 0, 'vreemde mag niets toevoegen';
end $$;

-- Laatste beheerder blijft beschermd; afhankelijkheid over organisaties heen kan niet
reset role;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
set local role authenticated;
do $$ declare ok boolean := false; begin
  begin update memberships set role = 'viewer' where user_id = '11111111-1111-1111-1111-111111111111';
  exception when others then ok := true; end;
  assert ok, 'laatste beheerder mag niet worden gedegradeerd';
end $$;

-- Fase 1: de topologierpc is transactioneel en rolegecontroleerd
reset role;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
set local role authenticated;
do $$ declare ok boolean := false; begin
  begin
    perform app.create_topology_component(jsonb_build_object(
      'name','VIEWER-NIET-TOEGESTAAN','type','server','status','active','criticality','normal',
      'connections','[]'::jsonb,'workloads','[]'::jsonb,'isDemo',false
    ));
  exception when others then ok := true; end;
  assert ok, 'viewer mag de topologierpc niet aanroepen';
  assert (select count(*) from components where name = 'VIEWER-NIET-TOEGESTAAN') = 0, 'viewer RPC moet niets aanmaken';
end $$;

reset role;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
set local role authenticated;
do $$ declare
  ok boolean := false;
  before_count integer;
  after_count integer;
begin
  before_count := (select count(*) from components);
  begin
    perform app.create_topology_component(jsonb_build_object(
      'name','TRANSACTION-TEST','type','server','status','active','criticality','normal',
      'connections',jsonb_build_array(jsonb_build_object('targetId','00000000-0000-4000-8000-000000000000','kind','physical','connectionType','ethernet')),
      'workloads',jsonb_build_array(jsonb_build_object('kind','service','name','TEST-SERVICE','status','running')),
      'isDemo',false
    ));
  exception when others then ok := true; end;
  after_count := (select count(*) from components);
  assert ok, 'een ongeldige verbinding moet de RPC laten falen';
  assert after_count = before_count, 'fout halverwege RPC mag niets achterlaten';
end $$;

reset role;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
set local role authenticated;
do $$ declare ok boolean; begin
  ok := app.consume_ai_quota((select id from organizations where kind = 'production'), 2, 60);
  assert ok, 'eerste AI-aanroep moet binnen quota vallen';
  ok := app.consume_ai_quota((select id from organizations where kind = 'production'), 2, 60);
  assert ok, 'tweede AI-aanroep moet binnen quota vallen';
  ok := app.consume_ai_quota((select id from organizations where kind = 'production'), 2, 60);
  assert not ok, 'derde AI-aanroep moet het quota overschrijden';
end $$;

rollback;
