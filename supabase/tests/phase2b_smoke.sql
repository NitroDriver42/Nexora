-- Rooktest Fase 2b: rate limiting, approve_all_tasks en health_check.
begin;

insert into auth.users (id,email) values
 ('b2b00000-0000-4000-8000-000000000001','p2b-admin@test.nl'),
 ('b2b00000-0000-4000-8000-000000000002','p2b-viewer@test.nl');

-- 1. Inloglimiet als anonieme gebruiker: 10 pogingen per account+IP per 15 minuten.
set local role anon;
do $$
declare i int; v int; ip text := repeat('a', 64); acc text := repeat('b', 64);
begin
  for i in 1..10 loop
    assert public.check_auth_rate_limit('login', ip, acc) = 0, 'poging ' || i || ' toegestaan';
  end loop;
  v := public.check_auth_rate_limit('login', ip, acc);
  assert v > 0 and v <= 900, 'elfde poging geweigerd met Retry-After (' || v || ')';
  assert public.check_auth_rate_limit('login', ip, repeat('c', 64)) = 0, 'ander account op hetzelfde IP mag nog';
  begin
    perform public.check_auth_rate_limit('login', 'geen-hash', acc);
    raise exception 'ongeldige sleutel geaccepteerd';
  exception when raise_exception then
    if sqlerrm = 'ongeldige sleutel geaccepteerd' then raise; end if;
  end;
  assert (public.health_check() ->> 'database') = 'ok', 'health_check werkt zonder sessie';
end $$;
reset role;

-- De implementaties zijn niet via de API (schema public) bereikbaar.
do $$ begin
  assert to_regprocedure('public.seed_demo_telemetry_impl(uuid)') is null, 'impl staat niet in public';
  assert to_regprocedure('app.seed_demo_telemetry_impl(uuid)') is not null, 'impl staat in app';
end $$;

select set_config('request.jwt.claim.sub','b2b00000-0000-4000-8000-000000000001',true);
set local role authenticated;
select public.create_organization('Fase 2b rooktest') as org \gset
select set_config('nexora.test_org', :'org', false);
select public.add_member_by_email(:'org','p2b-viewer@test.nl','viewer');
-- Fase 3: demo-acties werken in de sandbox-organisatie; vanaf hier is :org de sandbox.
select public.create_demo_organization(:'org') as org \gset
select set_config('nexora.test_org', :'org', false);

-- 2. Viewer: geweigerd, en zijn pogingen verbruiken niet de limiet van de beheerder.
reset role;
select set_config('request.jwt.claim.sub','b2b00000-0000-4000-8000-000000000002',true);
set local role authenticated;
do $$
declare i int;
begin
  for i in 1..8 loop
    begin
      perform public.seed_demo_telemetry(current_setting('nexora.test_org')::uuid);
      raise exception 'viewer mocht demodata verversen';
    exception when raise_exception then
      if sqlerrm = 'viewer mocht demodata verversen' then raise; end if;
    end;
  end loop;
  begin
    perform public.approve_all_tasks(current_setting('nexora.test_org')::uuid);
    raise exception 'viewer mocht alles goedkeuren';
  exception when raise_exception then
    if sqlerrm = 'viewer mocht alles goedkeuren' then raise; end if;
  end;
end $$;

-- 3. Beheerder: 6 verversingen per uur, de zevende wordt geweigerd.
reset role;
select set_config('request.jwt.claim.sub','b2b00000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.test_org')::uuid; i int; v_pending int; v_done int;
begin
  for i in 1..6 loop perform public.seed_demo_telemetry(v_org); end loop;
  begin
    perform public.seed_demo_telemetry(v_org);
    raise exception 'zevende verversing toegestaan';
  exception when raise_exception then
    if sqlerrm not like 'Te veel verzoeken%' then raise; end if;
  end;

  -- 4. approve_all_tasks keurt alle openstaande voorstellen in één aanroep goed.
  perform public.run_automations(v_org);
  select count(*) into v_pending from public.automation_tasks where org_id = v_org and status = 'pending';
  assert v_pending > 0, 'er zijn openstaande voorstellen om te testen';
  v_done := public.approve_all_tasks(v_org);
  assert v_done = v_pending, 'alle voorstellen goedgekeurd (' || v_done || '/' || v_pending || ')';
  assert not exists (select 1 from public.automation_tasks where org_id = v_org and status = 'pending'), 'niets meer open';
  assert (select count(*) from public.automation_tasks where org_id = v_org and status = 'applied' and decided_by = auth.uid()) >= v_done, 'beslisser vastgelegd';
end $$;

rollback;
