-- Rooktest Topologie 2.0 (ADR 0025): topology_metric_latest, topology_metric_series en topology_metric_stats.
-- Toegang alleen voor leden, juiste waarden ten opzichte van de ruwe metingen, en grenzen op periode en aantallen.
begin;

insert into auth.users (id, email) values
  ('f2500000-0000-4000-8000-0000000000c1', 'topo-admin@test.nl'),
  ('f2500000-0000-4000-8000-0000000000c2', 'topo-viewer@test.nl'),
  ('f2500000-0000-4000-8000-0000000000c3', 'topo-vreemde@test.nl');

select set_config('request.jwt.claim.sub', 'f2500000-0000-4000-8000-0000000000c1', true);
set local role authenticated;
select public.create_organization('Topologie test') as org \gset
select public.add_member_by_email(:'org', 'topo-viewer@test.nl', 'viewer');
select public.create_demo_organization(:'org') as sandbox \gset
select set_config('nexora.test_sandbox', :'sandbox', false);
reset role;

-- 1. Een viewer krijgt de laatste waarde per apparaat, reeksen en percentielen van de demo.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f2500000-0000-4000-8000-0000000000c2', true);
do $$
declare
  v_sb uuid := current_setting('nexora.test_sandbox')::uuid;
  v_device uuid; v_other uuid; v_n int; v_raw numeric; v_val numeric; v_p50 numeric; v_p99 numeric; v_min numeric; v_max numeric;
begin
  select id into v_device from public.components where org_id = v_sb and name = 'SRV-APP-01';
  select id into v_other from public.components where org_id = v_sb and name = 'SRV-DB-01';
  assert v_device is not null and v_other is not null, 'demo-apparaten aanwezig';

  -- Laatste waarde: precies één rij per apparaat en meetwaarde, gelijk aan de nieuwste ruwe meting.
  select count(*) into v_n from public.topology_metric_latest(v_sb, now() - interval '1 hour') l where l.component_id = v_device and l.metric = 'cpu_percent';
  assert v_n = 1, format('één laatste CPU-waarde per apparaat (%s)', v_n);
  select value into v_raw from public.metric_samples where org_id = v_sb and component_id = v_device and metric = 'cpu_percent' order by recorded_at desc limit 1;
  select l.value into v_val from public.topology_metric_latest(v_sb, now() - interval '1 hour') l where l.component_id = v_device and l.metric = 'cpu_percent';
  assert v_raw = v_val, format('laatste waarde gelijk aan nieuwste meting (%s vs %s)', v_raw, v_val);

  -- Reeks per apparaat: alleen de gevraagde apparaten, en het gemiddelde klopt met de ruwe metingen.
  select count(distinct s.component_id) into v_n from public.topology_metric_series(v_sb, '{cpu_percent}', now() - interval '24 hours', now(), interval '1 hour', array[v_device, v_other]) s;
  assert v_n = 2, format('twee apparaten vergeleken (%s)', v_n);
  select round(avg(value), 2) into v_raw from public.metric_samples where org_id = v_sb and component_id = v_device and metric = 'cpu_percent' and recorded_at >= now() - interval '24 hours';
  select round(sum(s.avg_value * s.samples) / sum(s.samples), 2) into v_val from public.topology_metric_series(v_sb, '{cpu_percent}', now() - interval '24 hours', now(), interval '1 hour', array[v_device]) s;
  assert abs(v_raw - v_val) < 0.05, format('gemiddelde per apparaat gelijk aan ruwe data (%s vs %s)', v_raw, v_val);

  -- Over de hele organisatie: component_id leeg, minimum ≤ gemiddelde ≤ maximum.
  assert not exists (select 1 from public.topology_metric_series(v_sb, '{latency_ms}', now() - interval '6 hours', now(), interval '10 minutes') s
                      where s.component_id is not null or s.min_value > s.avg_value or s.avg_value > s.max_value), 'reeks over organisatie consistent';

  -- Een eigen periode met eind: niets na het eind.
  assert not exists (select 1 from public.topology_metric_series(v_sb, '{cpu_percent}', now() - interval '3 days', now() - interval '2 days', interval '1 hour') s
                      where s.bucket >= now() - interval '2 days'), 'eind van de periode gerespecteerd';

  -- Percentielen: oplopend en binnen minimum en maximum; per apparaat één rij.
  select p50, p99, min_value, max_value into v_p50, v_p99, v_min, v_max from public.topology_metric_stats(v_sb, '{latency_ms}', now() - interval '24 hours', now()) where metric = 'latency_ms';
  assert v_min <= v_p50 and v_p50 <= v_p99 and v_p99 <= v_max, format('percentielen oplopend (%s, %s, %s, %s)', v_min, v_p50, v_p99, v_max);
  select count(*) into v_n from public.topology_metric_stats(v_sb, '{cpu_percent}', now() - interval '24 hours', now(), true) where component_id = v_device;
  assert v_n = 1, 'per apparaat één rij';
end $$;

-- 2. Geen toegang voor niet-leden.
select set_config('request.jwt.claim.sub', 'f2500000-0000-4000-8000-0000000000c3', true);
do $$
declare v_sb uuid := current_setting('nexora.test_sandbox')::uuid;
begin
  begin perform public.topology_metric_latest(v_sb, now() - interval '1 hour'); assert false, 'latest: niet-lid geweigerd';
  exception when insufficient_privilege then null; end;
  begin perform public.topology_metric_series(v_sb, '{cpu_percent}', now() - interval '1 hour', now(), interval '1 minute'); assert false, 'series: niet-lid geweigerd';
  exception when insufficient_privilege then null; end;
  begin perform public.topology_metric_stats(v_sb, '{cpu_percent}', now() - interval '1 hour', now()); assert false, 'stats: niet-lid geweigerd';
  exception when insufficient_privilege then null; end;
end $$;

-- 3. Grenzen.
select set_config('request.jwt.claim.sub', 'f2500000-0000-4000-8000-0000000000c2', true);
do $$
declare v_sb uuid := current_setting('nexora.test_sandbox')::uuid;
begin
  begin perform public.topology_metric_latest(v_sb, now() - interval '7 days'); assert false, 'latest: te ver terug geweigerd';
  exception when invalid_parameter_value then null; end;
  begin perform public.topology_metric_series(v_sb, '{cpu_percent}', now() - interval '30 days', now(), interval '1 minute'); assert false, 'te veel tijdvakken geweigerd';
  exception when invalid_parameter_value then null; end;
  begin perform public.topology_metric_series(v_sb, '{cpu_percent}', now() - interval '40 days', now() - interval '39 days', interval '1 hour'); assert false, 'ouder dan 31 dagen geweigerd';
  exception when invalid_parameter_value then null; end;
  begin perform public.topology_metric_series(v_sb, '{cpu_percent}', now(), now() - interval '1 hour', interval '1 minute'); assert false, 'eind voor begin geweigerd';
  exception when invalid_parameter_value then null; end;
  begin perform public.topology_metric_series(v_sb, '{cpu_percent}', now() - interval '1 hour', now(), interval '1 minute', array[]::uuid[]); assert false, 'lege apparatenlijst geweigerd';
  exception when invalid_parameter_value then null; end;
  begin perform public.topology_metric_series(v_sb, '{cpu_percent}', now() - interval '1 hour', now(), interval '1 minute',
      array_fill(gen_random_uuid(), array[9])); assert false, 'meer dan 8 apparaten geweigerd';
  exception when invalid_parameter_value then null; end;
  begin perform public.topology_metric_stats(v_sb, '{cpu_percent,memory_percent,latency_ms,network_in_mbps,network_out_mbps}', now() - interval '1 hour', now()); assert false, 'meer dan 4 meetwaarden geweigerd';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;

-- 4. anon mag geen van de functies aanroepen.
do $$
begin
  assert not has_function_privilege('anon', 'public.topology_metric_latest(uuid, timestamptz)', 'execute'), 'anon: latest';
  assert not has_function_privilege('anon', 'public.topology_metric_series(uuid, text[], timestamptz, timestamptz, interval, uuid[])', 'execute'), 'anon: series';
  assert not has_function_privilege('anon', 'public.topology_metric_stats(uuid, text[], timestamptz, timestamptz, boolean)', 'execute'), 'anon: stats';
  assert has_function_privilege('authenticated', 'public.topology_metric_stats(uuid, text[], timestamptz, timestamptz, boolean)', 'execute'), 'authenticated wel';
end $$;

rollback;
