-- Demo 2.0 (ADR 0027): simulatiemotor, scenario's, reset en scheiding van productie.
-- Binnen één transactie staat now() stil; latere tijdstippen gaan daarom via app.demo_tick_internal(org, now() + …).
begin;

insert into auth.users (id, email) values
 ('a1a1a1a1-0000-4000-8000-000000000001', 'sim-admin@test.nl'),
 ('a1a1a1a1-0000-4000-8000-000000000002', 'sim-engineer@test.nl'),
 ('a1a1a1a1-0000-4000-8000-000000000003', 'sim-viewer@test.nl'),
 ('a1a1a1a1-0000-4000-8000-000000000004', 'sim-buiten@test.nl');

select set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000001', true);
set local role authenticated;
-- Dezelfde grens als online: een verzoek mag niet langer duren dan 8 seconden.
set local statement_timeout = '8s';
select public.create_organization('Simulatie rooktest') as prod \gset
select public.add_member_by_email(:'prod', 'sim-engineer@test.nl', 'engineer');
select public.add_member_by_email(:'prod', 'sim-viewer@test.nl', 'viewer');
select public.create_demo_organization(:'prod') as org \gset
select set_config('nexora.org', :'org', false), set_config('nexora.prod', :'prod', false);
reset statement_timeout;
reset role;

-- 1. Dataset: zes vestigingen, de nieuwe typen en de verhalen.
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert (select count(*) from public.components where org_id = v_org) = 256, 'demo heeft 256 apparaten';
  assert (select count(*) from public.locations where org_id = v_org) = 6, 'zes vestigingen';
  assert exists (select 1 from public.locations where org_id = v_org and name = 'Hoofdkantoor Amsterdam'), 'Amsterdam is het hoofdkantoor';
  assert exists (select 1 from public.locations where org_id = v_org and name = 'Kantoor Utrecht'), 'Utrecht is een kantoor';
  assert (select count(distinct type) from public.components where org_id = v_org and type in ('kubernetes', 'load_balancer', 'api_gateway', 'container')) = 4,
    'Kubernetes, load balancers, API-gateways en containers';
  assert (select count(*) from public.component_workloads w join public.components c on c.id = w.component_id
           where c.org_id = v_org and c.name like 'FRA-CTR-%') = 8, 'microservices als workload';
  assert (select count(*) from public.dependencies where org_id = v_org) > 250, 'afhankelijkheden tussen vestigingen en diensten';
  assert (select status from public.demo_simulations where org_id = v_org) = 'running', 'simulatie loopt na openen';
  assert not (select history_complete from public.demo_simulations where org_id = v_org), 'historie wordt nog aangevuld';
  assert (select min(recorded_at) from public.metric_samples where org_id = v_org and metric <> 'storage_total_gb') >= now() - interval '3 hours 1 minute',
    'bij openen alleen de laatste 3 uur';
  assert exists (select 1 from public.demo_scenarios where org_id = v_org and status = 'active' and kind = 'cpu_load'), 'verhaal: CPU-belasting loopt';
  assert (select count(*) from public.infrastructure_events where org_id = v_org and source = 'demo') = 30, '30 gebeurtenissen met een verhaal';
  -- Productie heeft geen simulatie en geen demometingen.
  assert not exists (select 1 from public.demo_simulations where org_id = current_setting('nexora.prod')::uuid), 'geen simulatie in productie';
  assert not exists (select 1 from public.metric_samples where org_id = current_setting('nexora.prod')::uuid), 'geen metingen in productie';
end $$;

-- 2. Historie aanvullen op de achtergrond (pg_cron draait als postgres, zonder verzoeklimiet).
select app.demo_backfill(:'org') as backfilled;
select app.demo_tick_all() as ticked_orgs;
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert (select history_complete from public.demo_simulations where org_id = v_org), 'historie compleet na de achtergrondtaak';
  assert (select count(*) from public.metric_samples where org_id = v_org) > 250000, 'meer dan 250.000 meetpunten';
  assert (select min(recorded_at) from public.metric_samples where org_id = v_org) < now() - interval '29 days', '30 dagen historie';
  assert (select count(distinct recorded_at) from public.metric_samples where org_id = v_org and recorded_at > now() - interval '24 hours') >= 144,
    '24 uur per 10 minuten';
  assert (select count(*) from public.metric_samples where org_id = v_org and source <> 'demo') = 0, 'alle meetpunten zijn demodata';
  -- Een apparaat dat volgens het verhaal 190 minuten offline is, heeft sindsdien geen punten.
  assert not exists (select 1 from public.metric_samples m join public.components c on c.id = m.component_id
                      where c.org_id = v_org and c.name = 'SW-TLB-02' and m.recorded_at > now() - interval '189 minutes'), 'geen punten na uitval';
  assert exists (select 1 from public.metric_samples m join public.components c on c.id = m.component_id
                  where c.org_id = v_org and c.name = 'SW-TLB-02' and m.recorded_at < now() - interval '200 minutes'), 'wel punten voor uitval';
  -- Grenzen per meetwaarde.
  assert not exists (select 1 from public.metric_samples where org_id = v_org and value < 0), 'geen negatieve waarden';
  assert not exists (select 1 from public.metric_samples where org_id = v_org and metric like '%percent' and value > 100), 'percentages tot 100';
  -- De daggemiddelden achter de voorspelling: per apparaat hoogstens 14 vakken, alleen voor leden.
  perform set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000003', true);
  assert (select count(distinct component_id) > 70 and max(n) = 14 from (
            select component_id, count(*) over (partition by component_id) as n from public.storage_daily(v_org)) d), 'daggemiddelden per apparaat';
  perform set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000004', true);
  begin perform public.storage_daily(v_org); raise exception 'fout'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000001', true);
  -- Vier systemen lopen vol (voorspelling in de app) en blijven onder de alertgrens van 90%.
  assert (select bool_and(n > 80 and hoog < 90 and stijgingen >= 25) and count(*) = 4 from (
            select count(*) as n, max(value) as hoog, count(*) filter (where value > vorige) as stijgingen from (
              select c.name, m.value, lag(m.value) over (partition by c.id order by m.recorded_at) as vorige
                from public.metric_samples m join public.components c on c.id = m.component_id
               where c.org_id = v_org and m.metric = 'storage_used_percent' and c.name in ('EHV-SRV-003', 'RDC-DB-002', 'FRA-DB-001', 'RDC-STO-002')) r
             group by name) d), 'opslag die volloopt, zonder alert';
  -- Herhaalbaar: hetzelfde tijdstip geeft dezelfde waarden.
  assert (select count(*) from (
            select * from app.demo_values(v_org, array[now() - interval '7 hours'], '{}')
            except select * from app.demo_values(v_org, array[now() - interval '7 hours'], '{}')) d) = 0, 'model is deterministisch';
  -- Ritme: op een werkdagmiddag hoger dan 's nachts (gemiddeld over alle servers).
  assert (select avg(value) from app.demo_values(v_org, array['2026-12-09 13:30+01'::timestamptz], '{}') where metric = 'cpu_percent')
       > (select avg(value) from app.demo_values(v_org, array['2026-12-09 04:00+01'::timestamptz], '{}') where metric = 'cpu_percent') + 10,
    'dagritme in CPU';
end $$;

-- 3. Verhaal -> alert: SRV-APP-02 zit boven 90 % CPU, de bestaande alertmotor maakt er een alert van.
select app.evaluate_alerts(now());
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert exists (select 1 from public.alerts a join public.alert_rules r on r.id = a.rule_id join public.components c on c.id = a.component_id
                  where a.org_id = v_org and r.rule_type = 'cpu_high' and c.name = 'SRV-APP-02' and a.status <> 'resolved'), 'CPU-alert voor SRV-APP-02';
  assert exists (select 1 from public.alerts a join public.alert_rules r on r.id = a.rule_id join public.components c on c.id = a.component_id
                  where a.org_id = v_org and r.rule_type = 'disk_full' and c.name = 'NAS-UTR-01'), 'opslagalert voor NAS-UTR-01';
end $$;

-- 4. Rechten: kijker mag de stap aanroepen (doet niets: zojuist gestapt), maar niets bedienen.
select set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000003', true);
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert (public.demo_tick(v_org) ->> 'ticked')::boolean = false, 'stap op hetzelfde moment schrijft niets';
  assert (select count(*) from public.demo_simulations where org_id = v_org) = 1, 'kijker leest de simulatie';
  begin perform public.demo_control(v_org, 'pause'); raise exception 'fout'; exception when insufficient_privilege then null; end;
  begin perform public.demo_reset(v_org, 'alerts'); raise exception 'fout'; exception when insufficient_privilege then null; end;
  begin insert into public.demo_scenarios (org_id, kind, intensity, duration_minutes, starts_at, ends_at) values (v_org, 'cpu_load', 1, 5, now(), now() + interval '5 minutes');
    raise exception 'fout'; exception when insufficient_privilege then null; end;
  begin update public.demo_simulations set status = 'paused' where org_id = v_org; raise exception 'fout'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Buitenstaander ziet niets en mag niets.
select set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000004', true);
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert (select count(*) from public.demo_simulations where org_id = v_org) = 0, 'buitenstaander ziet geen simulatie';
  assert (select count(*) from public.demo_scenarios where org_id = v_org) = 0, 'buitenstaander ziet geen scenario''s';
  begin perform public.demo_tick(v_org); raise exception 'fout'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 5. Productie: elke simulatiefunctie weigert, ook voor een beheerder.
select set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000001', true);
set local role authenticated;
do $$
declare v_prod uuid := current_setting('nexora.prod')::uuid; v_c uuid;
begin
  insert into public.components (org_id, name, type) values (v_prod, 'Echte server', 'server') returning id into v_c;
  begin perform public.demo_tick(v_prod); raise exception 'fout'; exception when raise_exception then if sqlerrm = 'fout' then raise; end if; end;
  begin perform public.demo_control(v_prod, 'start'); raise exception 'fout'; exception when raise_exception then if sqlerrm = 'fout' then raise; end if; end;
  begin perform public.demo_start_scenario(v_prod, 'device_offline', v_c, 3, 10); raise exception 'fout'; exception when raise_exception then if sqlerrm = 'fout' then raise; end if; end;
  begin perform public.demo_reset(v_prod, 'all'); raise exception 'fout'; exception when raise_exception then if sqlerrm = 'fout' then raise; end if; end;
  assert (select status from public.components where id = v_c) = 'active', 'productieapparaat onaangeroerd';
  assert not exists (select 1 from public.metric_samples where org_id = v_prod), 'geen metingen in productie';
end $$;
reset role;

-- 6. Bedienen als engineer: pauzeren, hervatten, snelheid.
select set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000002', true);
set local role authenticated;
select public.demo_control(:'org', 'pause');
reset role;
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert (select status from public.demo_simulations where org_id = v_org) = 'paused', 'gepauzeerd';
  assert (app.demo_tick_internal(v_org, now() + interval '5 minutes') ->> 'reason') = 'paused', 'gepauzeerd: geen stap';
end $$;
select set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000002', true);
set local role authenticated;
select public.demo_control(:'org', 'speed', 'fast');
select public.demo_control(:'org', 'resume');
select (public.live_state(:'org')).stamp as stamp_before \gset
reset role;
select set_config('nexora.stamp', :'stamp_before', false);
do $$
declare v_org uuid := current_setting('nexora.org')::uuid; r jsonb; v_stamp text;
begin
  assert (select status from public.demo_simulations where org_id = v_org) = 'running', 'hervat';
  assert (select speed from public.demo_simulations where org_id = v_org) = 'fast', 'snel';
  -- Snel: elke 20 seconden een stap.
  assert (app.demo_tick_internal(v_org, now() + interval '10 seconds') ->> 'reason') = 'not_due', 'te vroeg';
  r := app.demo_tick_internal(v_org, now() + interval '25 seconds');
  assert (r ->> 'ticked')::boolean and (r ->> 'steps')::int = 1, 'één stap';
  assert (r ->> 'samples')::int > 1000, 'een stap schrijft alle meetbare apparaten';
  select stamp into v_stamp from public.live_state(v_org);
  assert v_stamp <> current_setting('nexora.stamp'), 'live_state-stempel verandert bij een stap';
end $$;

-- 7. Scenario's als engineer.
select set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000002', true);
set local role authenticated;
select id as db from public.components where org_id = :'org' and name = 'RDC-DB-001' \gset
select id as k8s from public.components where org_id = :'org' and name = 'FRA-K8S-001' \gset
select id as gw from public.components where org_id = :'org' and name = 'FRA-GW-001' \gset
select id as nas from public.components where org_id = :'org' and name = 'RDC-STO-001' \gset
select id as sw from public.components where org_id = :'org' and name = 'AMS-SW-003' \gset
select public.demo_start_scenario(:'org', 'device_offline', :'db', 3, 30) as s_off \gset
select public.demo_start_scenario(:'org', 'kubernetes_workload', :'k8s', 2, 60) as s_k8s \gset
select public.demo_start_scenario(:'org', 'traffic_spike', :'gw', 3, 20) as s_spike \gset
select public.demo_start_scenario(:'org', 'storage_capacity', :'nas', 3, 120) as s_sto \gset
select public.demo_start_scenario(:'org', 'network_congestion', :'sw', 2, 15, 10, 'instant') as s_later \gset
select set_config('nexora.s_off', :'s_off', false), set_config('nexora.s_later', :'s_later', false), set_config('nexora.s_k8s', :'s_k8s', false);
do $$
declare v_org uuid := current_setting('nexora.org')::uuid; v_c uuid;
begin
  select id into v_c from public.components where org_id = v_org and name = 'RDC-DB-001';
  begin perform public.demo_start_scenario(v_org, 'database_slowdown', (select id from public.components where org_id = v_org and name = 'AMS-SW-001'), 1, 10);
    raise exception 'fout'; exception when invalid_parameter_value then null; end;
  begin perform public.demo_start_scenario(v_org, 'cpu_load', v_c, 4, 10); raise exception 'fout'; exception when invalid_parameter_value then null; end;
  begin perform public.demo_start_scenario(v_org, 'cpu_load', v_c, 1, 241); raise exception 'fout'; exception when invalid_parameter_value then null; end;
  begin perform public.demo_start_scenario(v_org, 'cpu_load', gen_random_uuid(), 1, 10); raise exception 'fout'; exception when invalid_parameter_value then null; end;
  begin perform public.demo_start_scenario(v_org, 'onzin', v_c, 1, 10); raise exception 'fout'; exception when invalid_parameter_value then null; end;
  begin perform public.demo_start_scenario(current_setting('nexora.prod')::uuid, 'cpu_load', v_c, 1, 10); raise exception 'fout';
    exception when raise_exception then if sqlerrm = 'fout' then raise; end if; end;
end $$;
reset role;

do $$
declare v_org uuid := current_setting('nexora.org')::uuid; v_db uuid; v_t timestamptz := now() + interval '10 minutes';
begin
  select id into v_db from public.components where org_id = v_org and name = 'RDC-DB-001';
  assert (select status from public.components where id = v_db) = 'offline', 'apparaat offline door scenario';
  assert (select status from public.demo_scenarios where id = current_setting('nexora.s_off')::uuid) = 'active', 'scenario actief';
  assert (select status from public.demo_scenarios where id = current_setting('nexora.s_later')::uuid) = 'scheduled', 'later scenario gepland';
  assert exists (select 1 from public.infrastructure_events where org_id = v_org and component_id = v_db and event_type = 'offline' and source = 'demo'),
    'offline-gebeurtenis';
  -- Effecten: afhankelijken van de database, containers op het cluster, achterliggende systemen bij de verkeerspiek.
  assert exists (select 1 from app.demo_effects(v_org, v_t) e join public.components c on c.id = e.component_id
                  where c.name = 'RDC-VM-001' and e.metric = 'latency_ms' and e.add_v > 0), 'afhankelijke VM merkt de uitval';
  assert exists (select 1 from app.demo_effects(v_org, v_t) e join public.components c on c.id = e.component_id
                  where c.name = 'FRA-CTR-001' and e.metric = 'cpu_percent' and e.add_v > 0), 'containers op het cluster belast';
  assert exists (select 1 from app.demo_effects(v_org, v_t) e join public.components c on c.id = e.component_id
                  where c.name = 'FRA-K8S-001' and e.metric = 'requests_per_second' and e.mul_v > 1), 'verkeerspiek raakt wat erachter zit';
  -- Waarden na de opbouw van het effect.
  perform app.demo_tick_internal(v_org, v_t);
  assert not exists (select 1 from public.metric_samples where component_id = v_db and recorded_at = (select last_tick_at from public.demo_simulations where org_id = v_org)),
    'offline apparaat krijgt geen punt';
  assert (select m.value from public.metric_samples m join public.components c on c.id = m.component_id
           where c.org_id = v_org and c.name = 'RDC-STO-001' and m.metric = 'storage_used_percent' order by m.recorded_at desc limit 1) > 95,
    'opslag loopt vol';
  assert (select m.value from public.metric_samples m join public.components c on c.id = m.component_id
           where c.org_id = v_org and c.name = 'FRA-K8S-001' and m.metric = 'pod_count' order by m.recorded_at desc limit 1)
       > (select m.value from public.metric_samples m join public.components c on c.id = m.component_id
           where c.org_id = v_org and c.name = 'FRA-K8S-001' and m.metric = 'pod_count' and m.recorded_at < now() - interval '1 hour' order by m.recorded_at desc limit 1),
    'meer pods tijdens de Kubernetes-belasting';
  -- Het geplande scenario start na 10 minuten en stopt (direct herstel) na 15 minuten.
  perform app.demo_tick_internal(v_org, now() + interval '11 minutes');
  assert (select status from public.demo_scenarios where id = current_setting('nexora.s_later')::uuid) = 'active', 'gepland scenario gestart';
  perform app.demo_tick_internal(v_org, now() + interval '26 minutes');
  assert (select status from public.demo_scenarios where id = current_setting('nexora.s_later')::uuid) = 'finished', 'direct herstel: klaar';
  -- Uitval duurt 30 minuten; daarna weer online.
  perform app.demo_tick_internal(v_org, now() + interval '31 minutes');
  assert (select status from public.components where id = v_db) = 'active', 'apparaat weer online na de duur';
  assert exists (select 1 from public.infrastructure_events where org_id = v_org and component_id = v_db and event_type = 'online' and source = 'demo'),
    'online-gebeurtenis';
end $$;

-- Stoppen en terugdraaien; herstel-scenario.
select set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000002', true);
set local role authenticated;
select public.demo_stop_scenario(:'org', :'s_k8s', true);
select public.demo_start_scenario(:'org', 'device_offline', :'sw', 1, 60) as s_off2 \gset
select public.demo_start_scenario(:'org', 'recovery', :'sw', 1, 1);
reset role;
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert (select status from public.demo_scenarios where id = current_setting('nexora.s_k8s')::uuid) = 'stopped', 'teruggedraaid';
  assert not exists (select 1 from app.demo_effects(v_org, now() + interval '40 minutes') e join public.components c on c.id = e.component_id
                      where c.name = 'FRA-CTR-001' and e.metric = 'container_restarts'), 'na terugdraaien geen effect meer';
  assert (select status from public.components where org_id = v_org and name = 'AMS-SW-003') = 'active', 'herstel brengt het apparaat terug';
  assert (select count(*) from public.demo_scenarios where org_id = v_org and component_id = (select id from public.components where org_id = v_org and name = 'AMS-SW-003')
           and status = 'active') = 0, 'geen actief scenario meer na herstel';
end $$;

-- Hoogstens 10 lopende scenario's.
select set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000002', true);
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.org')::uuid; v_c uuid; i int;
begin
  select id into v_c from public.components where org_id = v_org and name = 'AMS-SRV-001';
  for i in 1..12 loop
    begin perform public.demo_start_scenario(v_org, 'cpu_load', v_c, 1, 10, 60); exception when invalid_parameter_value then
      assert i > 1, 'de eerste mag'; assert (select count(*) from public.demo_scenarios where org_id = v_org and status in ('scheduled', 'active')) = 10, 'grens 10';
      return; end;
  end loop;
  raise exception 'grens van 10 scenario''s werkt niet';
end $$;
-- Engineer mag alerts terugzetten, niet de metingen of topologie.
select public.demo_reset(:'org', 'alerts');
do $$ begin
  begin perform public.demo_reset(current_setting('nexora.org')::uuid, 'all'); raise exception 'fout'; exception when insufficient_privilege then null; end;
  assert (select count(*) from public.alerts where org_id = current_setting('nexora.org')::uuid) = 0, 'alerts leeg';
end $$;
reset role;

-- 8. Reset door de beheerder: topologie (apparaat weg, komt terug) en alles.
select set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-4000-8000-000000000001', true);
set local role authenticated;
delete from public.components where org_id = :'org' and name = 'AMS-PRN-003';
set local statement_timeout = '8s';
select public.demo_reset(:'org', 'all');
reset statement_timeout;
reset role;
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert (select count(*) from public.components where org_id = v_org) = 256, 'topologie terug naar de dataset';
  assert (select count(*) from public.demo_scenarios where org_id = v_org) = 1, 'alleen het verhaal-scenario';
  assert (select speed from public.demo_simulations where org_id = v_org) = 'normal', 'snelheid terug naar normaal';
  assert not (select history_complete from public.demo_simulations where org_id = v_org), 'historie wordt opnieuw aangevuld';
  assert not exists (select 1 from public.components where org_id = current_setting('nexora.prod')::uuid and name like 'AMS-%'), 'productie onaangeroerd';
end $$;

-- 9. Inhalen (hoogstens 30 tussenstappen), automatisch pauzeren na 2 uur zonder handeling, opruimen.
do $$ begin
  assert (app.demo_tick_internal(current_setting('nexora.org')::uuid, now() + interval '90 minutes') ->> 'steps')::int = 30, 'inhalen is begrensd tot 30 stappen';
  assert (select last_tick_at from public.demo_simulations where org_id = current_setting('nexora.org')::uuid) = now() + interval '90 minutes', 'laatste stap valt op nu';
end $$;
-- Uitdunnen: na een uur één punt per 10 minuten per apparaat en meetwaarde.
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert (select count(*) from public.metric_samples where org_id = v_org and recorded_at > now() - interval '80 minutes' and recorded_at <= now() + interval '40 minutes') > 0, 'er zijn live punten';
  perform app.purge_demo_samples(now() + interval '100 minutes');
  assert not exists (select 1 from public.metric_samples where org_id = v_org and metric <> 'storage_total_gb'
                      and recorded_at > now() - interval '80 minutes' and recorded_at <= now() + interval '40 minutes'
                      group by component_id, metric, floor(extract(epoch from recorded_at) / 600) having count(*) > 1), 'één punt per 10 minuten';
  assert exists (select 1 from public.metric_samples where org_id = v_org and recorded_at > now() + interval '41 minutes'), 'het laatste uur blijft volledig';
end $$;
update public.demo_simulations set last_action_at = now() - interval '3 hours' where org_id = :'org';
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert (app.demo_tick_internal(v_org, now() + interval '95 minutes') ->> 'reason') = 'auto_paused', 'auto-pauze';
  assert (select status = 'paused' and auto_paused from public.demo_simulations where org_id = v_org), 'gepauzeerd met reden';
  perform app.purge_demo_samples(now() + interval '40 days');
  assert not exists (select 1 from public.metric_samples where org_id = v_org and recorded_at < now() + interval '9 days'), 'ouder dan 31 dagen opgeruimd';
end $$;

-- 10. Rechten op functies.
do $$ begin
  assert not has_function_privilege('anon', 'public.demo_tick(uuid)', 'execute'), 'anon mag niet stappen';
  assert not has_function_privilege('authenticated', 'app.demo_tick_internal(uuid, timestamptz, boolean)', 'execute'), 'interne stap niet aanroepbaar';
  assert not has_function_privilege('authenticated', 'app.demo_write_samples(uuid, timestamptz[], jsonb)', 'execute'), 'schrijven niet aanroepbaar';
  assert not has_function_privilege('authenticated', 'app.demo_tick_all(timestamptz)', 'execute'), 'cron-stap niet aanroepbaar';
  -- Een paginalading wacht nooit op het aanvullen van de historie (dat houdt de rij vast): alleen skip locked op de rij.
  assert pg_get_functiondef('public.demo_tick(uuid)'::regprocedure) like '%for update skip locked%', 'demo_tick wacht niet op een vastgehouden rij';
  assert not has_table_privilege('authenticated', 'public.demo_scenarios', 'insert'), 'geen insert op scenario''s';
  assert exists (select 1 from cron.job where jobname = 'nexora_demo_simulation'), 'cron-taak staat er';
end $$;

rollback;
