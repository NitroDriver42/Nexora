-- Rooktest Fase 2a: P0-reparaties (zie docs/audit/2026-12-08-fase-0-1-audit.md §3 punt 1-3).
begin;

insert into auth.users (id,email) values
 ('a2a00000-0000-4000-8000-000000000001','p2a-admin@test.nl'),
 ('a2a00000-0000-4000-8000-000000000002','p2a-engineer@test.nl'),
 ('a2a00000-0000-4000-8000-000000000003','p2a-viewer@test.nl'),
 ('a2a00000-0000-4000-8000-000000000004','p2a-vreemd@test.nl');

select set_config('request.jwt.claim.sub','a2a00000-0000-4000-8000-000000000001',true);
set local role authenticated;
select public.create_organization('Fase 2a rooktest') as org \gset
select set_config('nexora.test_org', :'org', false);
select public.add_member_by_email(:'org','p2a-engineer@test.nl','engineer');
select public.add_member_by_email(:'org','p2a-viewer@test.nl','viewer');
-- Fase 3: demo is een eigen organisatie (sandbox) bij de productie-organisatie; maakt ook demodata en telemetrie.
select public.create_demo_organization(:'org') as sandbox \gset
select set_config('nexora.test_sandbox', :'sandbox', false);

-- Een productieapparaat.
insert into public.components (org_id, name, type) values (:'org', 'PROD-CANARY-SRV', 'server');

do $$
declare v_org uuid := current_setting('nexora.test_org')::uuid; v_sb uuid := current_setting('nexora.test_sandbox')::uuid; v_id uuid; v_prod uuid; v_demo uuid;
begin
  -- 1. Wrappers in public zijn aanwezig en werken.
  assert to_regprocedure('public.consume_ai_quota(uuid)') is not null, 'public.consume_ai_quota ontbreekt';
  assert to_regprocedure('public.create_topology_component(jsonb)') is not null, 'public.create_topology_component ontbreekt';
  assert public.consume_ai_quota(v_org) = true, 'eerste AI-verzoek wordt toegestaan';

  v_id := public.create_topology_component(jsonb_build_object(
    'orgId',v_sb,'name','DEMO-CANARY-TOPO','type','switch','macAddress','00:11:22:33:44:55',
    'connections','[]'::jsonb,'workloads',jsonb_build_array(jsonb_build_object('kind','service','name','SNMP','status','running'))));
  assert v_id is not null, 'topologie-apparaat aangemaakt';
  assert (select is_demo from public.components where id = v_id), 'apparaat in de sandbox is demo';
  assert exists (select 1 from public.infrastructure_events where component_id = v_id and event_type = 'component_added'), 'gebeurtenis in dezelfde transactie';

  -- 2. Demo-seed en telemetrie (via create_demo_organization) staan in de sandbox en raken productie niet.
  assert (select count(*) from public.metric_samples where org_id = v_sb and source = 'demo') > 15000, 'demotelemetrie aanwezig';
  select id into v_prod from public.components where org_id = v_org and name = 'PROD-CANARY-SRV';
  assert not exists (select 1 from public.metric_samples where component_id = v_prod), 'geen demometingen op productie';
  assert not exists (
    select 1 from public.dependencies d join public.components a on a.id = d.component_id join public.components b on b.id = d.depends_on_id
    where a.is_demo <> b.is_demo), 'geen gemengde afhankelijkheden na seed';

  -- 3. simulate_discovery maakt alleen demo-apparaten.
  perform public.simulate_discovery(v_sb);
  assert not exists (select 1 from public.components where discovered and not is_demo), 'ontdekte apparaten zijn demo';

  -- 4. Omgeving ligt vast en mag niet mengen.
  select id into v_demo from public.components where org_id = v_sb and name = 'SRV-DB-01' and is_demo;
  begin
    update public.components set is_demo = false where id = v_demo;
    raise exception 'is_demo kon worden gewijzigd';
  exception when raise_exception then
    if sqlerrm = 'is_demo kon worden gewijzigd' then raise; end if;
  end;
  begin
    insert into public.dependencies (org_id, component_id, depends_on_id) values (v_org, v_prod, v_demo);
    raise exception 'gemengde afhankelijkheid toegestaan';
  exception when others then
    if sqlerrm = 'gemengde afhankelijkheid toegestaan' then raise; end if;
  end;
  begin
    insert into public.topology_connections (org_id, source_component_id, target_component_id, kind) values (v_org, v_demo, v_prod, 'physical');
    raise exception 'gemengde verbinding toegestaan';
  exception when others then
    if sqlerrm = 'gemengde verbinding toegestaan' then raise; end if;
  end;
end $$;

-- 5. Engineer: handmatige meting mag, gespoofde integratie- of demobron niet.
reset role;
select set_config('request.jwt.claim.sub','a2a00000-0000-4000-8000-000000000002',true);
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.test_org')::uuid; v_prod uuid;
begin
  select id into v_prod from public.components where org_id = v_org and name = 'PROD-CANARY-SRV';
  insert into public.metric_samples (org_id, component_id, metric, value, source) values (v_org, v_prod, 'cpu_percent', 10, 'manual');
  begin
    insert into public.metric_samples (org_id, component_id, metric, value, source) values (v_org, v_prod, 'cpu_percent', 10, 'integration');
    raise exception 'engineer kon integratiebron schrijven';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.infrastructure_events (org_id, component_id, event_type, message, source) values (v_org, v_prod, 'online', 'x', 'demo');
    raise exception 'engineer kon demobron schrijven';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 6. Viewer en vreemde gebruiker: geen schrijfacties via de nieuwe wrappers.
reset role;
select set_config('request.jwt.claim.sub','a2a00000-0000-4000-8000-000000000003',true);
set local role authenticated;
do $$ begin
  begin
    perform public.create_topology_component(jsonb_build_object('name','VIEWER-X','type','server'));
    raise exception 'viewer kon een apparaat aanmaken';
  exception when raise_exception then
    if sqlerrm = 'viewer kon een apparaat aanmaken' then raise; end if;
  end;
end $$;

reset role;
select set_config('request.jwt.claim.sub','a2a00000-0000-4000-8000-000000000004',true);
set local role authenticated;
do $$ begin
  begin
    perform public.consume_ai_quota(current_setting('nexora.test_org')::uuid);
    raise exception 'vreemde gebruiker kon AI-quota van een andere organisatie gebruiken';
  exception when raise_exception then
    if sqlerrm like 'vreemde gebruiker%' then raise; end if;
  end;
  assert not exists (select 1 from public.components where org_id = current_setting('nexora.test_org')::uuid), 'vreemde gebruiker ziet geen apparaten';
end $$;

-- 7. Het AI-limiet (30 per uur) is niet door de client op te hogen.
reset role;
select set_config('request.jwt.claim.sub','a2a00000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.test_org')::uuid; i int; v_last boolean;
begin
  for i in 1..40 loop v_last := public.consume_ai_quota(v_org); end loop;
  assert v_last = false, 'limiet van 30 per venster wordt afgedwongen';
end $$;

rollback;
