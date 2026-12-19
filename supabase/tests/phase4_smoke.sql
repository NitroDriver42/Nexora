-- Rooktest Fase 4: themavoorkeur per gebruiker en public.metric_series.
begin;

insert into auth.users (id, email) values
  ('f4000000-0000-4000-8000-0000000000c1', 'p4-admin@test.nl'),
  ('f4000000-0000-4000-8000-0000000000c2', 'p4-viewer@test.nl'),
  ('f4000000-0000-4000-8000-0000000000c3', 'p4-vreemde@test.nl');

select set_config('request.jwt.claim.sub', 'f4000000-0000-4000-8000-0000000000c1', true);
set local role authenticated;
select public.create_organization('Fase 4 test') as org \gset
select public.add_member_by_email(:'org', 'p4-viewer@test.nl', 'viewer');
select public.create_demo_organization(:'org') as sandbox \gset
select set_config('nexora.test_org', :'org', false);
select set_config('nexora.test_sandbox', :'sandbox', false);
reset role;
-- De historie voorbij de laatste 3 uur vult pg_cron aan (ADR 0027); hier direct.
select app.demo_backfill(:'sandbox');

-- 1. Themavoorkeur: standaard Systeem, alleen geldige waarden, alleen het eigen profiel.
do $$
begin
  assert (select theme_mode from public.profiles where id = 'f4000000-0000-4000-8000-0000000000c1') = 'system', 'standaard is system';
  begin
    update public.profiles set theme_mode = 'aero' where id = 'f4000000-0000-4000-8000-0000000000c1';
    assert false, 'ongeldige modus geweigerd';
  exception when check_violation then null;
  end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f4000000-0000-4000-8000-0000000000c2', true);
update public.profiles set theme_mode = 'dark' where id = 'f4000000-0000-4000-8000-0000000000c2';
-- Het profiel van een ander mag niet veranderen (RLS: 0 rijen).
update public.profiles set theme_mode = 'light' where id = 'f4000000-0000-4000-8000-0000000000c1';
reset role;
do $$
begin
  assert (select theme_mode from public.profiles where id = 'f4000000-0000-4000-8000-0000000000c2') = 'dark', 'eigen keuze opgeslagen';
  assert (select theme_mode from public.profiles where id = 'f4000000-0000-4000-8000-0000000000c1') = 'system', 'profiel van een ander ongewijzigd';
end $$;

-- 2. metric_series: leden (ook viewer) krijgen samengevatte reeksen van de demo.
set local role authenticated;
do $$
declare v_sb uuid := current_setting('nexora.test_sandbox')::uuid; v_points int; v_raw numeric; v_series numeric;
begin
  select count(*) into v_points from public.metric_series(v_sb, '{cpu_percent,network_in_mbps}', now() - interval '24 hours', interval '10 minutes');
  assert v_points between 250 and 300, format('24 uur in tijdvakken van 10 min, 2 meetwaarden (%s)', v_points);
  select count(*) into v_points from public.metric_series(v_sb, '{cpu_percent}', now() - interval '30 days', interval '4 hours');
  -- Demo 2.0 (ADR 0027): ouder dan 24 uur één punt per 12 uur, dus 6 tijdvakken in het laatste etmaal plus 58 daarvoor.
  assert v_points between 60 and 70, format('30 dagen in tijdvakken van 4 uur (%s)', v_points);
  -- Het gemiddelde klopt met de ruwe metingen (RLS-zichtbaar) in hetzelfde venster.
  select round(avg(value), 2) into v_raw from public.metric_samples where org_id = v_sb and metric = 'cpu_percent' and recorded_at >= now() - interval '24 hours';
  select round(sum(avg_value * samples) / sum(samples), 2) into v_series from public.metric_series(v_sb, '{cpu_percent}', now() - interval '24 hours', interval '10 minutes');
  assert abs(v_raw - v_series) < 0.05, format('gemiddelde gelijk aan ruwe data (%s vs %s)', v_raw, v_series);
end $$;

-- 3. Geen toegang voor niet-leden; grenzen op tijdvak, periode en aantal meetwaarden.
select set_config('request.jwt.claim.sub', 'f4000000-0000-4000-8000-0000000000c3', true);
do $$
declare v_sb uuid := current_setting('nexora.test_sandbox')::uuid;
begin
  begin
    perform public.metric_series(v_sb, '{cpu_percent}', now() - interval '1 hour', interval '10 minutes');
    assert false, 'niet-lid geweigerd';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', 'f4000000-0000-4000-8000-0000000000c2', true);
do $$
declare v_sb uuid := current_setting('nexora.test_sandbox')::uuid;
begin
  begin perform public.metric_series(v_sb, '{cpu_percent}', now() - interval '30 days', interval '1 minute'); assert false, 'te veel punten geweigerd';
  exception when invalid_parameter_value then null; end;
  begin perform public.metric_series(v_sb, '{cpu_percent}', now() - interval '90 days', interval '1 day'); assert false, 'periode > 31 dagen geweigerd';
  exception when invalid_parameter_value then null; end;
  begin perform public.metric_series(v_sb, '{}', now() - interval '1 hour', interval '10 minutes'); assert false, 'lege lijst geweigerd';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;

-- 4. anon mag de functie niet aanroepen.
do $$
begin
  assert not has_function_privilege('anon', 'public.metric_series(uuid, text[], timestamptz, interval, uuid)', 'execute'), 'anon heeft geen execute';
  assert has_function_privilege('authenticated', 'public.metric_series(uuid, text[], timestamptz, interval, uuid)', 'execute'), 'authenticated wel';
end $$;

rollback;
