-- Rooktest Fase 7c: blijvend meten door de collector, poorten, verbindingsvoorstellen en opruimen (ADR 0016).
begin;

insert into auth.users (id, email) values
  ('f7c00000-0000-4000-8000-0000000000a1', 'p7c-admin@test.nl'),
  ('f7c00000-0000-4000-8000-0000000000a2', 'p7c-viewer@test.nl'),
  ('f7c00000-0000-4000-8000-0000000000b1', 'p7c-ander@test.nl');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7c00000-0000-4000-8000-0000000000a1', true);
select public.create_organization('Fase 7c A') as org_a \gset
select public.add_member_by_email(:'org_a', 'p7c-viewer@test.nl', 'viewer');
select set_config('request.jwt.claim.sub', 'f7c00000-0000-4000-8000-0000000000b1', true);
select public.create_organization('Fase 7c B') as org_b \gset
reset role;
select set_config('nexora.org_a', :'org_a', false), set_config('nexora.org_b', :'org_b', false);

-- c0: collector, c1 en c2: switches, c3: printer, c4: toegestaan maar met eigen agent, b1: andere organisatie.
insert into public.components (id, org_id, name, type, hostname, mac_address) values
  ('f7c00000-0000-4000-8000-0000000000c0', :'org_a', 'P7C-COLLECTOR', 'server', null, null),
  ('f7c00000-0000-4000-8000-0000000000c1', :'org_a', 'P7C-SW1', 'switch', 'sw1', '02:7C:00:00:00:01'),
  ('f7c00000-0000-4000-8000-0000000000c2', :'org_a', 'P7C-SW2', 'switch', 'sw2.lan', null),
  ('f7c00000-0000-4000-8000-0000000000c3', :'org_a', 'P7C-PRINTER', 'other', null, null),
  ('f7c00000-0000-4000-8000-0000000000c4', :'org_a', 'P7C-PC', 'server', null, null),
  ('f7c00000-0000-4000-8000-0000000000b1', :'org_b', 'P7C-B', 'switch', 'sw9', '02:7C:00:00:00:09');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7c00000-0000-4000-8000-0000000000a1', true);
select public.create_enrollment_token(:'org_a', 'f7c00000-0000-4000-8000-0000000000c0', 30) ->> 'token' as t0 \gset
select public.create_enrollment_token(:'org_a', 'f7c00000-0000-4000-8000-0000000000c4', 30) ->> 'token' as t4 \gset
insert into public.collectors (org_id, component_id) values (:'org_a', 'f7c00000-0000-4000-8000-0000000000c0') returning id as col \gset
insert into public.discovery_scopes (org_id, collector_id, name, cidr) values (:'org_a', :'col', 'Kantoor', '10.7.12.0/24') returning id as scope \gset
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select public.enroll_device(:'t0', '{"agent_version":"1.2.0"}', 'ip-7c') ->> 'credential' as k0 \gset
select public.enroll_device(:'t4', '{"agent_version":"1.2.0"}', 'ip-7c') ->> 'credential' as k4 \gset
reset role;
select set_config('nexora.k0', :'k0', false), set_config('nexora.k4', :'k4', false), set_config('nexora.scope', :'scope', false), set_config('nexora.col', :'col', false);

insert into public.discovery_candidates (org_id, collector_id, scope_id, ip_address, mac_address, sys_name, status, component_id, last_seen_at)
select :'org_a', :'col', :'scope', v.ip::inet, v.mac, v.name, v.status, v.component::uuid, now() - interval '1 hour'
  from (values ('10.7.12.1', '02:7C:00:00:00:01', 'sw1', 'accepted', 'f7c00000-0000-4000-8000-0000000000c1'),
               ('10.7.12.2', '02:7C:00:00:00:02', 'sw2', 'accepted', 'f7c00000-0000-4000-8000-0000000000c2'),
               ('10.7.12.3', '02:7C:00:00:00:03', null, 'accepted', 'f7c00000-0000-4000-8000-0000000000c3'),
               ('10.7.12.4', '02:7C:00:00:00:04', null, 'accepted', 'f7c00000-0000-4000-8000-0000000000c4'),
               ('10.7.12.5', '02:7C:00:00:00:05', 'onbevestigd', 'new', null)) v(ip, mac, name, status, component);

-- Korte schrijfwijze: stuur als collector k0.
create function pg_temp.measure(p jsonb) returns jsonb language sql as $$ select public.collector_measure(current_setting('nexora.k0'), p, 'ip-7c') $$;
create function pg_temp.dev(p_nr text, p_up boolean, p_extra jsonb default '{}') returns jsonb language sql as $$
  select pg_temp.measure(jsonb_build_object('devices', jsonb_build_array(jsonb_build_object('id', 'f7c00000-0000-4000-8000-0000000000' || p_nr, 'reachable', p_up) || p_extra))) $$;
create function pg_temp.state(p_nr text) returns text language sql as $$ select state from public.monitoring_states where component_id = ('f7c00000-0000-4000-8000-0000000000' || p_nr)::uuid $$;

-- 1. Alleen bevestigde apparaten, zonder eigen agent, binnen een subnet dat aanstaat.
do $$
declare r jsonb; c_c1 constant uuid := 'f7c00000-0000-4000-8000-0000000000c1';
begin
  assert (public.collector_measure('nxd_' || repeat('0', 64), '{}', 'ip-7c') ->> 'status')::int = 401, 'onbekende sleutel';
  r := public.collector_measure(current_setting('nexora.k4'), '{"targets":true}', 'ip-7c');
  assert r -> 'collector' = 'false' and r -> 'targets' = '[]', 'een gewone agent krijgt geen lijst';
  r := pg_temp.measure('{"targets":true}');
  assert (select array_agg(t ->> 'ip') from jsonb_array_elements(r -> 'targets') t) = array['10.7.12.1', '10.7.12.2', '10.7.12.3'], 'lijst: ' || (r ->> 'targets');
  assert r -> 'targets' -> 0 = jsonb_build_object('id', c_c1, 'ip', '10.7.12.1', 'mac', '02:7C:00:00:00:01', 'snmp', true, 'ports', '[]'::jsonb), 'vorm van een doel';

  update public.components set collector_monitoring = false where id = c_c1;
  assert jsonb_array_length(pg_temp.measure('{"targets":true}') -> 'targets') = 2, 'uitgezet apparaat niet meten';
  assert (pg_temp.dev('c1', true) ->> 'rejected')::int = 1, 'en niets aannemen';
  update public.components set collector_monitoring = true where id = c_c1;
  update public.discovery_scopes set enabled = false where id = current_setting('nexora.scope')::uuid;
  assert pg_temp.measure('{"targets":true}') -> 'targets' = '[]', 'subnet uit: niets meten';
  update public.discovery_scopes set enabled = true where id = current_setting('nexora.scope')::uuid;
  update public.collectors set enabled = false where id = current_setting('nexora.col')::uuid;
  assert pg_temp.measure('{"targets":true}') -> 'collector' = 'false', 'collector uit';
  update public.collectors set enabled = true where id = current_setting('nexora.col')::uuid;

  assert (pg_temp.dev('c4', true) ->> 'rejected')::int = 1, 'apparaat met eigen agent';
  assert (pg_temp.dev('b1', true) ->> 'rejected')::int = 1, 'andere organisatie';
  assert (pg_temp.measure('{"devices":[{"id":"geen-uuid","reachable":true}]}') ->> 'rejected')::int = 1, 'kapotte id telt als geweigerd';
  assert (pg_temp.measure('{"devices":{}}') ->> 'status')::int = 400, 'verkeerde vorm';
  assert (pg_temp.measure(jsonb_build_object('devices', (select jsonb_agg('{}'::jsonb) from generate_series(1, 101)))) ->> 'status')::int = 413, 'te groot';
  assert not exists (select 1 from public.monitoring_states where org_id = current_setting('nexora.org_b')::uuid), 'niets bij B';
end $$;

-- 2. Toestand: online, offline, en onbekend als de collector zelf zwijgt.
do $$
declare r jsonb; v_now timestamptz; c_c1 constant uuid := 'f7c00000-0000-4000-8000-0000000000c1'; v_n integer;
begin
  r := pg_temp.dev('c1', true, '{"uptime_s":86400}');
  assert (r ->> 'accepted')::int = 1 and pg_temp.state('c1') = 'online', 'online';
  assert (select uptime_s = 86400 and interval_s = 60 and collector_problem is null from public.monitoring_states where component_id = c_c1), 'uptime';
  -- Nooit bereikt: 'laatst gezien' is de scan, niet nu.
  perform pg_temp.dev('c3', false, '{"problem":"other_device"}');
  assert (select last_seen_at = now() - interval '1 hour' and state = 'offline' and collector_problem = 'other_device'
            from public.monitoring_states where component_id = 'f7c00000-0000-4000-8000-0000000000c3'), 'laatst gezien door de scan';

  -- Wel gemeten, geen antwoord: na 5 minuten offline.
  perform pg_temp.dev('c1', false);
  update public.monitoring_states set last_seen_at = now() - interval '6 minutes', collector_checked_at = clock_timestamp() where component_id = c_c1;
  perform app.evaluate_monitoring(); perform app.evaluate_monitoring();
  assert pg_temp.state('c1') = 'offline', 'offline';
  assert (select message from public.infrastructure_events where component_id = c_c1 and event_type = 'offline') like 'Offline: geen antwoord aan de collector sinds %', 'gebeurtenis offline';
  -- De collector zwijgt: we weten het niet meer, en dat geeft geen gebeurtenis per apparaat.
  select count(*) into v_n from public.infrastructure_events;
  v_now := now() + interval '10 minutes';
  perform app.evaluate_monitoring(v_now); perform app.evaluate_monitoring(v_now);
  assert pg_temp.state('c1') = 'unknown' and pg_temp.state('c3') = 'unknown', 'zwijgende collector is onbekend';
  assert (select count(*) from public.infrastructure_events where component_id in (c_c1, 'f7c00000-0000-4000-8000-0000000000c3')) = v_n, 'geen gebeurtenis per apparaat';
  -- De collector is terug, het apparaat nog steeds weg: weer offline, zonder tweede gebeurtenis.
  perform pg_temp.dev('c1', false);
  perform app.evaluate_monitoring(); perform app.evaluate_monitoring();
  assert pg_temp.state('c1') = 'offline', 'nog steeds offline';
  assert (select count(*) from public.infrastructure_events where component_id = c_c1 and event_type = 'offline') = 1, 'uitval één keer gemeld';
  -- Terug na een echte storing: die gebeurtenis hoort er wel bij.
  perform pg_temp.dev('c1', true);
  perform app.evaluate_monitoring(); perform app.evaluate_monitoring();
  assert pg_temp.state('c1') = 'online', 'weer online';
  assert (select count(*) from public.infrastructure_events where component_id = c_c1 and message like 'Weer online: het apparaat antwoordt%') = 1, 'herstel gemeld';
end $$;

-- 3. Eén alert bij de collector, niet bij elk apparaat.
do $$
declare v_now timestamptz := now() + interval '30 minutes'; c_c0 constant uuid := 'f7c00000-0000-4000-8000-0000000000c0';
begin
  insert into public.monitoring_states (component_id, org_id, interval_s, last_seen_at) values (c_c0, current_setting('nexora.org_a')::uuid, 60, v_now);
  perform app.evaluate_monitoring(v_now); perform app.evaluate_monitoring(v_now);
  assert pg_temp.state('c1') = 'unknown' and pg_temp.state('c0') = 'online', 'uitgangspunt';
  assert (select firing and detail = 'De collector op dit apparaat meet niet meer. Apparaten zonder actuele status: 2.'
            from app.alert_signals(v_now) where component_id = c_c0 and rule_type = 'heartbeat_missing'), 'signaal bij de collector';
  assert not exists (select 1 from app.alert_signals(v_now) where org_id = current_setting('nexora.org_a')::uuid and component_id <> c_c0
                                                               and rule_type in ('offline', 'heartbeat_missing') and firing), 'niet bij de apparaten';
  -- De collector is terug. Zolang de toestand nog niet is bijgewerkt, geeft dat geen alert per apparaat.
  perform pg_temp.dev('c1', true);
  assert pg_temp.state('c1') = 'unknown' and (select state_since from public.monitoring_states where component_id = 'f7c00000-0000-4000-8000-0000000000c1') = v_now, 'nog niet bijgewerkt';
  update public.monitoring_states set state_since = now() - interval '30 minutes' where component_id = 'f7c00000-0000-4000-8000-0000000000c1';
  assert not exists (select 1 from app.alert_signals(now()) where component_id = 'f7c00000-0000-4000-8000-0000000000c1' and rule_type in ('offline', 'heartbeat_missing') and firing),
    'geen alert per apparaat bij terugkeer';
  assert (select not firing from app.alert_signals(now()) where component_id = c_c0 and rule_type = 'heartbeat_missing'), 'meten hervat';
  delete from public.monitoring_states where component_id = c_c0;
end $$;

-- 4. Een agent op het apparaat neemt het over; daarna is de collector niet meer de bron.
do $$
declare c_c3 constant uuid := 'f7c00000-0000-4000-8000-0000000000c3'; v_sub text := 'f7c00000-0000-4000-8000-0000000000a1'; v_key text; r jsonb;
begin
  perform set_config('request.jwt.claim.sub', v_sub, true);
  v_key := public.enroll_device(public.create_enrollment_token(current_setting('nexora.org_a')::uuid, c_c3, 30) ->> 'token', '{"agent_version":"1.2.0"}', 'ip-7c') ->> 'credential';
  r := public.ingest(v_key, '{"schema":"1","sequence":1,"heartbeat":{"interval_s":60}}', 'ip-7c');
  assert (r ->> 'status')::int = 202, 'ingest';
  assert (select collector_checked_at is null and collector_problem is null from public.monitoring_states where component_id = c_c3), 'agent is de bron';
  assert (pg_temp.dev('c3', false) ->> 'rejected')::int = 1, 'collector meet niet meer mee';
  perform app.evaluate_monitoring();
  assert pg_temp.state('c3') is not null, 'toestand van de agent blijft';
end $$;

-- 5. Metingen: bekende namen, eigen apparaten, één keer per tijdstip.
do $$
declare r jsonb; m jsonb; c_c1 constant text := 'f7c00000-0000-4000-8000-0000000000c1';
begin
  m := jsonb_build_object('id', c_c1, 'name', 'latency_ms', 'value', 1.4, 'at', now());
  r := pg_temp.measure(jsonb_build_object('metrics', jsonb_build_array(m, m,
    m || '{"name":"memory_percent"}', m || '{"value":"veel"}', m || '{"at":"gisteren-ish"}', m || jsonb_build_object('at', now() - interval '2 days'),
    m || '{"id":"f7c00000-0000-4000-8000-0000000000b1"}', m || '{"name":"cpu_percent","value":97}')));
  assert (r ->> 'rejected')::int = 5, 'geweigerd: ' || (r ->> 'rejected');
  assert (select array_agg(metric || ' ' || value || unit || ' ' || source order by metric) from public.metric_samples where component_id = c_c1::uuid)
    = array['cpu_percent 97% integration', 'latency_ms 1.4ms integration'], 'opgeslagen metingen';
end $$;

-- 6. Verbindingen: beide kanten één voorstel, herkend op MAC of naam.
do $$
declare v_org uuid := current_setting('nexora.org_a')::uuid; r record; v_id uuid; v_con uuid; v_mirror uuid; v_old uuid;
        c_c1 constant uuid := 'f7c00000-0000-4000-8000-0000000000c1'; c_c2 constant uuid := 'f7c00000-0000-4000-8000-0000000000c2';
begin
  perform set_config('request.jwt.claim.sub', 'f7c00000-0000-4000-8000-0000000000a1', true);
  perform pg_temp.dev('c1', true, '{"ports":[{"name":"Gi1","alias":"naar sw2","status":"up","speed_mbps":1000,"in_mbps":12.34567,"out_mbps":null}],
    "neighbours":[{"port":"Gi1","protocol":"lldp","name":"SW2.lan","mac":null,"remote_port":"Gi24"},
                  {"port":"Gi2","protocol":"lldp","name":"onbekend-ap","mac":"02:7c:00:00:00:77","remote_port":"eth0"},
                  {"port":"","protocol":"lldp","name":"x"},{"port":"Gi3","protocol":"raar","name":"x"},{"port":"Gi4","protocol":"cdp"}]}');
  perform pg_temp.dev('c2', true, '{"neighbours":[{"port":"Gi24","protocol":"cdp","name":"heet-anders","mac":"02:7C:00:00:00:01","remote_port":"Gi1"}]}');
  assert (select in_mbps = 12.346 and out_mbps is null and alias = 'naar sw2' from public.network_ports where component_id = c_c1 and name = 'Gi1'), 'poort';
  assert (select count(*) from public.network_neighbours where org_id = v_org) = 3, 'ongeldige buren overgeslagen';
  assert (select count(*) from public.neighbour_list(v_org, 'new')) = 2, 'beide kanten zijn één voorstel';
  select * into r from public.neighbour_list(v_org, 'new') where remote_id is not null;
  assert r.component_id in (c_c1, c_c2) and r.remote_id in (c_c1, c_c2) and not r.existing, 'herkend';
  assert (select remote_id is null from public.neighbour_list(v_org, 'new') where remote_name = 'onbekend-ap'), 'onbekend blijft onbekend';

  -- Bestaat de kabel al zonder poorten, dan worden die aangevuld in plaats van een tweede kabel.
  insert into public.topology_connections (org_id, source_component_id, target_component_id, kind, label) values (v_org, c_c2, c_c1, 'physical', 'Mijn kabel') returning id into v_old;
  select id into v_id from public.network_neighbours where component_id = c_c1 and local_port = 'Gi1';
  select id into v_mirror from public.network_neighbours where component_id = c_c2;
  assert (select existing from public.neighbour_list(v_org, 'new') where remote_id is not null), 'bestaande kabel gezien';
  v_con := public.accept_neighbour(v_org, v_id, c_c2);
  assert v_con = v_old and (select source_interface = 'Gi24' and target_interface = 'Gi1' and label = 'Mijn kabel' from public.topology_connections where id = v_old), 'aangevuld';
  assert (select status = 'accepted' and connection_id = v_old from public.network_neighbours where id = v_mirror), 'andere kant ook bevestigd';
  assert (select count(*) from public.neighbour_list(v_org, 'accepted')) = 1 and (select count(*) from public.neighbour_list(v_org, 'new')) = 1, 'lijsten';
  assert (pg_temp.measure('{"targets":true}') -> 'targets' -> 0 -> 'ports') = '["Gi1"]', 'bevestigde poort wordt gevolgd';
  begin
    perform public.accept_neighbour(v_org, v_id, c_c2);
    assert false, 'niet twee keer bevestigen';
  exception when raise_exception then null;
  end;

  -- De poort valt uit en komt terug; daartussen blijft een handmatige stand staan.
  perform pg_temp.dev('c1', true, '{"ports":[{"name":"Gi1","status":"down"}]}');
  assert (select status from public.topology_connections where id = v_old) = 'offline', 'verbinding weg';
  assert (select count(*) from public.infrastructure_events where component_id = c_c1 and message = 'Verbinding via Gi1 met P7C-SW2 is weggevallen.') = 1, 'gebeurtenis';
  perform pg_temp.dev('c1', true, '{"ports":[{"name":"Gi1","status":"up"}]}');
  assert (select status from public.topology_connections where id = v_old) = 'active', 'verbinding terug';
  update public.topology_connections set status = 'degraded' where id = v_old;
  perform pg_temp.dev('c1', true, '{"ports":[{"name":"Gi1","status":"up"}]}');
  assert (select status from public.topology_connections where id = v_old) = 'degraded', 'handmatige stand blijft';

  -- Verbinding verwijderd: weer een voorstel. Negeren geldt voor beide kanten.
  delete from public.topology_connections where id = v_old;
  assert (select count(*) from public.network_neighbours where org_id = v_org and status = 'new') = 3, 'weer voorstellen';
  perform public.set_neighbour_status(v_org, v_id, 'ignored');
  assert (select status from public.network_neighbours where id = v_mirror) = 'ignored', 'beide kanten genegeerd';
  v_con := public.accept_neighbour(v_org, v_id, c_c2);
  assert (select source_component_id = c_c1 and source_interface = 'Gi1' and target_interface = 'Gi24' and kind = 'physical' from public.topology_connections where id = v_con), 'nieuwe verbinding';
  begin
    perform public.accept_neighbour(v_org, (select id from public.network_neighbours where local_port = 'Gi2' and org_id = v_org), 'f7c00000-0000-4000-8000-0000000000b1');
    assert false, 'geen apparaat van een andere organisatie';
  exception when raise_exception then null;
  end;
end $$;

-- 7. Rollen en organisatiegrens.
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.org_a')::uuid; v_id uuid;
begin
  perform set_config('request.jwt.claim.sub', 'f7c00000-0000-4000-8000-0000000000a2', true);
  assert (select count(*) from public.network_ports) = 1 and (select count(*) from public.neighbour_list(v_org, 'new')) = 1, 'leden lezen mee';
  assert (select count(*) from public.monitored_devices(v_org)) = 2, 'leden zien wat er gemeten wordt';
  select id into v_id from public.network_neighbours where status = 'new' limit 1;
  begin
    perform public.accept_neighbour(v_org, v_id, 'f7c00000-0000-4000-8000-0000000000c3');
    assert false, 'lezer bevestigt niet';
  exception when insufficient_privilege or raise_exception then null;
  end;
  begin
    update public.network_neighbours set status = 'ignored';
    assert false, 'niet rechtstreeks schrijven';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from app.collector_targets;
    assert false, 'de view is intern';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', 'f7c00000-0000-4000-8000-0000000000b1', true);
  assert (select count(*) from public.network_ports) + (select count(*) from public.network_neighbours)
       + (select count(*) from public.monitored_devices(v_org)) + (select count(*) from public.neighbour_list(v_org, 'new')) = 0, 'B ziet niets van A';
  begin
    perform public.set_neighbour_status(v_org, v_id, 'ignored');
    assert false, 'B wijzigt niets bij A';
  exception when insufficient_privilege or raise_exception then null;
  end;
end $$;
reset role;

-- 8. Niet meer meten: toestand en alert vervallen, historie wordt afgesloten. Opruimen volgt de bewaartermijnen.
do $$
declare c_c1 constant uuid := 'f7c00000-0000-4000-8000-0000000000c1'; v_org uuid := current_setting('nexora.org_a')::uuid;
        c_demo constant uuid := 'f7c00000-0000-4000-8000-00000000de00';
begin
  update public.components set collector_monitoring = false where id = c_c1;
  perform app.evaluate_monitoring();
  assert pg_temp.state('c1') is null, 'geen toestand meer';
  assert not exists (select 1 from public.monitoring_state_history where component_id = c_c1 and ended_at is null), 'historie afgesloten';
  assert (select not firing from app.alert_signals(now()) where component_id = c_c1 and rule_type = 'offline'), 'open alert sluit';

  insert into public.organizations (id, name, kind, parent_id) values (c_demo, 'P7C demo', 'demo', current_setting('nexora.org_b')::uuid);
  insert into public.components (id, org_id, name, type) values ('f7c00000-0000-4000-8000-00000000de01', c_demo, 'D', 'server');
  insert into public.metric_samples (org_id, component_id, metric, value, source, recorded_at) values
    (v_org, c_c1, 'cpu_percent', 1, 'integration', now() - interval '31 days'), (v_org, c_c1, 'cpu_percent', 2, 'integration', now() - interval '29 days'),
    (c_demo, 'f7c00000-0000-4000-8000-00000000de01', 'cpu_percent', 3, 'demo', now() - interval '31 days');
  assert app.purge_metric_samples() >= 1, 'oude metingen weg';
  assert (select array_agg(value order by value) from public.metric_samples where metric = 'cpu_percent' and recorded_at < now() - interval '1 day' and org_id in (v_org, c_demo)) = array[2, 3]::numeric[], '30 dagen, demo ongemoeid';
  perform app.purge_discovery(now() + interval '8 days');
  assert not exists (select 1 from public.network_ports where org_id = v_org), 'oude poorten weg';
  perform app.purge_discovery(now() + interval '91 days');
  assert (select count(*) from public.network_neighbours where org_id = v_org) = 2, 'alleen bevestigde buren blijven';
end $$;

rollback;
\echo 'Fase 7c: OK'
