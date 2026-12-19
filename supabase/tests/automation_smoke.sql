-- NEXORA automatisering: draai na `supabase db reset`.
begin;

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'automation-admin@test.nl'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'automation-viewer@test.nl');

select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
set local role authenticated;
select public.create_organization('Automatisering test') as org \gset
select public.add_member_by_email(:'org', 'automation-viewer@test.nl', 'viewer');
-- Fase 3: demodata staat in de sandbox-organisatie; vanaf hier test :org de sandbox.
select public.create_demo_organization(:'org') as org \gset
select public.run_automations(:'org');

do $$ begin
  assert (select count(*) from public.automation_rules) = 26, 'productie en sandbox krijgen elk vijf standaardregels en acht bij alerts (ADR 0028)';
  assert (select count(*) from public.automation_tasks where status = 'pending') > 0, 'demodata levert voorstellen op';
  assert (select count(*) from public.automation_tasks where status = 'applied' and decided_by is null) > 0, 'automatische interne acties blijven als automatisch herkenbaar';
end $$;

reset role;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
set local role authenticated;
do $$ declare ok boolean := false; begin
  assert (select count(*) from public.automation_tasks) > 0, 'viewer mag voorstellen lezen';
  begin perform public.approve_task((select id from public.automation_tasks where status = 'pending' limit 1));
  exception when others then ok := true; end;
  assert ok, 'viewer mag geen voorstel goedkeuren';
end $$;

reset role;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
set local role authenticated;
select public.approve_task((select id from public.automation_tasks where status = 'pending' order by created_at limit 1));
select public.simulate_discovery(:'org');
do $$ begin
  assert (select count(*) from public.automation_tasks where status = 'applied' and decided_by is not null) > 0, 'goedkeuring wordt met beslisser opgeslagen';
  assert exists (select 1 from public.components where discovered), 'simulatie voegt een ontdekt apparaat toe';
end $$;

rollback;
