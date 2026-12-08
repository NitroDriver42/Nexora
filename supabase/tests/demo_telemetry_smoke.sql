begin;

insert into auth.users (id,email) values
 ('dddddddd-dddd-dddd-dddd-dddddddddddd','demo-admin@test.nl'),
 ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee','demo-viewer@test.nl');

select set_config('request.jwt.claim.sub','dddddddd-dddd-dddd-dddd-dddddddddddd',true);
set local role authenticated;
select public.create_organization('Demodata rooktest') as org \gset
-- psql-variabelen worden binnen DO $$ … $$ niet vervangen; daarom via een instelling.
select set_config('nexora.test_org', :'org', false);
select public.seed_demo_environment(:'org');

do $$ begin
  assert (select count(*) from public.metric_samples m join public.components c on c.id=m.component_id where c.org_id = current_setting('nexora.test_org')::uuid) = 0,
    'nieuwe demo-omgeving bevat voor seed geen metingen';
end $$;

select public.seed_demo_telemetry(:'org');

do $$ begin
  assert (select count(*) from public.metric_samples m join public.components c on c.id=m.component_id where c.org_id=current_setting('nexora.test_org')::uuid) > 15000,
    'seed levert meer dan 15000 meetpunten';
  assert not exists (select 1 from public.metric_samples m join public.components c on c.id=m.component_id where c.org_id=current_setting('nexora.test_org')::uuid and m.source <> 'demo'),
    'alle meetpunten zijn demodata';
  assert exists (select 1 from public.metric_samples m join public.components c on c.id=m.component_id where c.org_id=current_setting('nexora.test_org')::uuid and m.recorded_at > now()-interval '1 minute'),
    'nieuwste meting is minder dan een minuut oud';
  assert (select count(*) from public.infrastructure_events e join public.components c on c.id=e.component_id where c.org_id=current_setting('nexora.test_org')::uuid and e.source='demo') = 7,
    'exact zeven demo-gebeurtenissen';
  assert (select count(*) from public.component_workloads w join public.components c on c.id=w.component_id where c.org_id=current_setting('nexora.test_org')::uuid and c.is_demo) >= 13,
    'ten minste 13 demo-workloads';
  assert (select count(*) from public.topology_connections tc where tc.org_id=current_setting('nexora.test_org')::uuid) >= 10,
    'ten minste 10 demo-verbindingen';
  assert (select count(*) from public.audit_log where org_id=current_setting('nexora.test_org')::uuid and table_name='metric_samples') = 0,
    'geen auditruis voor metric_samples';
end $$;

select public.seed_demo_telemetry(:'org');
do $$ begin
  assert (select count(*) from public.metric_samples m join public.components c on c.id=m.component_id where c.org_id=current_setting('nexora.test_org')::uuid) <= 18000,
    'tweede aanroep verdubbelt metingen niet';
end $$;

select public.add_member_by_email(:'org','demo-viewer@test.nl','viewer');
reset role;
select set_config('request.jwt.claim.sub','eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',true);
set local role authenticated;
do $$ begin
  begin perform public.seed_demo_telemetry(current_setting('nexora.test_org')::uuid); exception when others then return; end;
  raise exception 'viewer mag demodata niet verversen';
end $$;

rollback;
