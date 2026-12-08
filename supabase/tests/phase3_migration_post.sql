-- Fase 3 migratietest, deel 2: draai na de fase 3-migratie op de database van deel 1.
begin;
select org::text as org from phase3_test.meta \gset
select set_config('nexora.test_org', :'org', false);

do $$
declare
  v_org uuid := current_setting('nexora.test_org')::uuid;
  v_sandbox uuid;
  v_row record;
  v_demo bigint; v_prod bigint;
begin
  select id into v_sandbox from public.organizations where parent_id = v_org;
  assert v_sandbox is not null, 'sandbox-organisatie aangemaakt';
  assert (select kind from public.organizations where id = v_sandbox) = 'demo', 'sandbox is soort demo';
  assert (select name from public.organizations where id = v_sandbox) = 'Migratietest (demo)', 'naam sandbox';
  assert (select kind from public.organizations where id = v_org) = 'production', 'bestaande organisatie is productie';
  assert not exists (select 1 from public.memberships where org_id = v_sandbox), 'geen eigen leden in de sandbox';

  for v_row in select * from phase3_test.expect loop
    execute format('select count(*) filter (where org_id = $1), count(*) filter (where org_id = $2) from public.%I', v_row.tbl)
      into v_demo, v_prod using v_sandbox, v_org;
    assert v_demo = v_row.demo, format('%s: %s demorijen verwacht in de sandbox, %s gevonden', v_row.tbl, v_row.demo, v_demo);
    assert v_prod = v_row.prod, format('%s: %s productierijen verwacht, %s gevonden', v_row.tbl, v_row.prod, v_prod);
  end loop;

  assert not exists (select 1 from public.components where org_id = v_sandbox and not is_demo), 'sandbox bevat alleen demo-apparaten';
  assert not exists (select 1 from public.components where org_id = v_org and is_demo), 'productie bevat geen demo-apparaten meer';
  assert not exists (select 1 from public.automation_tasks t join public.automation_rules r on r.id = t.rule_id where r.org_id <> t.org_id),
    'taken wijzen naar regels in dezelfde organisatie';
  assert (select count(*) from public.automation_rules where org_id = v_sandbox) = 5, 'sandbox heeft de vijf standaardregels';
end $$;

-- De viewer van productie ziet de sandbox (rechten volgen de productie-organisatie), maar mag er niet schrijven.
select set_config('request.jwt.claim.sub', 'f3000000-0000-4000-8000-000000000002', true);
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.test_org')::uuid; v_sandbox uuid;
begin
  select id into v_sandbox from public.organizations where parent_id = v_org;
  assert v_sandbox is not null, 'viewer ziet de sandbox-organisatie';
  assert (select count(*) from public.components where org_id = v_sandbox) >= 11, 'viewer ziet de demo-apparaten';
  begin
    insert into public.components (org_id, name, type) values (v_sandbox, 'VIEWER-POGING', 'server');
    raise exception 'viewer kon schrijven in de sandbox';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
