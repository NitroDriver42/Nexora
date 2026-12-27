-- Bediening van de simulatie terwijl een andere sessie de simulatie vasthoudt (ADR 0027).
-- Een slot van een andere sessie is alleen te testen met vastgelegde rijen: daarom geen transactie met rollback, maar
-- een eigen kleine demo die aan het eind (en vooraf, na een afgebroken run) wordt opgeruimd.
\set ON_ERROR_STOP 1
\setenv PGHOST :HOST
\setenv PGPORT :PORT
\setenv PGUSER :USER
\setenv PGDATABASE :DBNAME
\setenv PGPASSWORD postgres

delete from public.organizations where id = 'b2b2b2b2-0000-4000-8000-0000000000d0';
delete from public.organizations where id = 'b2b2b2b2-0000-4000-8000-0000000000a0';
delete from auth.users where id = 'b2b2b2b2-0000-4000-8000-000000000001';

insert into auth.users (id, email) values ('b2b2b2b2-0000-4000-8000-000000000001', 'slot-admin@test.nl');
insert into public.organizations (id, name) values ('b2b2b2b2-0000-4000-8000-0000000000a0', 'Slottest');
insert into public.organizations (id, name, kind, parent_id)
values ('b2b2b2b2-0000-4000-8000-0000000000d0', 'Slottest (demo)', 'demo', 'b2b2b2b2-0000-4000-8000-0000000000a0');
insert into public.memberships (org_id, user_id, role)
values ('b2b2b2b2-0000-4000-8000-0000000000a0', 'b2b2b2b2-0000-4000-8000-000000000001', 'admin') on conflict do nothing;
insert into public.components (id, org_id, name, type)
values ('b2b2b2b2-0000-4000-8000-0000000000c0', 'b2b2b2b2-0000-4000-8000-0000000000d0', 'SLOT-SRV-01', 'server');
insert into public.demo_simulations (org_id) values ('b2b2b2b2-0000-4000-8000-0000000000d0') on conflict do nothing;
update public.demo_simulations set history_complete = true where org_id = 'b2b2b2b2-0000-4000-8000-0000000000d0';

select set_config('request.jwt.claim.sub', 'b2b2b2b2-0000-4000-8000-000000000001', false);
set role authenticated;
select public.demo_start_scenario('b2b2b2b2-0000-4000-8000-0000000000d0', 'cpu_load', 'b2b2b2b2-0000-4000-8000-0000000000c0', 1, 30, 60) as scenario \gset
select set_config('nexora.scenario', :'scenario', false);
reset role;
update public.demo_simulations set history_complete = false where org_id = 'b2b2b2b2-0000-4000-8000-0000000000d0';

-- 1. De demo wordt opgebouwd (een andere sessie houdt de rij vast): elke bediening weigert meteen, met uitleg.
\! psql -qAt -c "begin; select 1 from public.demo_simulations where org_id = 'b2b2b2b2-0000-4000-8000-0000000000d0' for update; select pg_sleep(6); commit" > /dev/null &
select pg_sleep(1.5);
set role authenticated;
do $$
declare v_org uuid := 'b2b2b2b2-0000-4000-8000-0000000000d0'; v_c uuid := 'b2b2b2b2-0000-4000-8000-0000000000c0';
  v_begin timestamptz := clock_timestamp(); v_call text; v_n integer := 0;
begin
  foreach v_call in array array[
    format('select public.demo_control(%L, ''pause'')', v_org),
    format('select public.demo_control(%L, ''speed'', ''fast'')', v_org),
    format('select public.demo_start_scenario(%L, ''cpu_load'', %L, 1, 10)', v_org, v_c),
    format('select public.demo_stop_scenario(%L, %L, true)', v_org, current_setting('nexora.scenario')),
    format('select public.demo_reset(%L, ''alerts'')', v_org)] loop
    begin
      execute v_call;
      raise exception 'niet geweigerd: %', v_call;
    exception when lock_not_available then
      assert sqlerrm like 'De demo wordt nog opgebouwd%', 'uitleg voor de gebruiker: ' || sqlerrm;
      v_n := v_n + 1;
    end;
  end loop;
  assert v_n = 5, 'alle bediening weigert';
  assert clock_timestamp() - v_begin < interval '2 seconds', 'zonder te wachten';
end $$;
reset role;
select pg_sleep(6);

-- 2. Niets half uitgevoerd, en zonder slot werkt de bediening ook als de historie nog niet compleet is.
do $$
begin
  assert (select status from public.demo_scenarios where id = current_setting('nexora.scenario')::uuid) = 'scheduled', 'scenario ongewijzigd';
  assert (select count(*) from public.demo_scenarios where org_id = 'b2b2b2b2-0000-4000-8000-0000000000d0') = 1, 'geen scenario toegevoegd';
end $$;
set role authenticated;
select public.demo_control('b2b2b2b2-0000-4000-8000-0000000000d0', 'speed', 'fast');
reset role;

-- 3. Historie compleet: een kort slot (een simulatiestap) laat de bediening wachten, niet weigeren.
update public.demo_simulations set history_complete = true where org_id = 'b2b2b2b2-0000-4000-8000-0000000000d0';
\! psql -qAt -c "begin; select 1 from public.demo_simulations where org_id = 'b2b2b2b2-0000-4000-8000-0000000000d0' for update; select pg_sleep(4); commit" > /dev/null &
select pg_sleep(1.5);
set role authenticated;
do $$
declare v_begin timestamptz := clock_timestamp();
begin
  perform public.demo_control('b2b2b2b2-0000-4000-8000-0000000000d0', 'pause');
  assert clock_timestamp() - v_begin > interval '1 second', 'wachtte op het slot';
  perform public.demo_stop_scenario('b2b2b2b2-0000-4000-8000-0000000000d0', current_setting('nexora.scenario')::uuid, true);
end $$;
reset role;
do $$
begin
  assert (select status from public.demo_simulations where org_id = 'b2b2b2b2-0000-4000-8000-0000000000d0') = 'paused', 'gepauzeerd na het wachten';
  assert (select status from public.demo_scenarios where id = current_setting('nexora.scenario')::uuid) = 'stopped', 'scenario gestopt';
end $$;

delete from public.organizations where id = 'b2b2b2b2-0000-4000-8000-0000000000d0';
delete from public.organizations where id = 'b2b2b2b2-0000-4000-8000-0000000000a0';
delete from auth.users where id = 'b2b2b2b2-0000-4000-8000-000000000001';
\echo 'demo_controls_lock_smoke: geslaagd'
