-- Rooktest Fase 8a: één gemeten status, alert bij een weggevallen verbinding, zoeken, geschiedenis en live-stand (ADR 0017).
begin;

insert into auth.users (id, email) values
  ('f8a00000-0000-4000-8000-0000000000a1', 'p8a-admin@test.nl'),
  ('f8a00000-0000-4000-8000-0000000000a2', 'p8a-viewer@test.nl'),
  ('f8a00000-0000-4000-8000-0000000000b1', 'p8a-ander@test.nl');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f8a00000-0000-4000-8000-0000000000a1', true);
select public.create_organization('Fase 8a A') as org_a \gset
select public.add_member_by_email(:'org_a', 'p8a-viewer@test.nl', 'viewer');
select public.create_demo_organization(:'org_a') as demo_a \gset
select set_config('request.jwt.claim.sub', 'f8a00000-0000-4000-8000-0000000000b1', true);
select public.create_organization('Fase 8a B') as org_b \gset
reset role;
select set_config('nexora.org_a', :'org_a', false), set_config('nexora.demo_a', :'demo_a', false), set_config('nexora.org_b', :'org_b', false);

insert into public.components (id, org_id, name, type, status, hostname, ip_address, mac_address) values
  ('f8a00000-0000-4000-8000-0000000000c1', :'org_a', 'P8A-KERN', 'switch', 'active', 'sw-kern.lan', '10.8.0.1', '02:8A:00:00:00:01'),
  ('f8a00000-0000-4000-8000-0000000000c2', :'org_a', 'P8A-HAL_1', 'switch', 'active', null, '10.8.0.2', null),
  ('f8a00000-0000-4000-8000-0000000000c3', :'org_a', 'P8A-NIET-GEMETEN', 'server', 'active', null, null, null),
  ('f8a00000-0000-4000-8000-0000000000c4', :'org_a', 'P8A-OUD-OFFLINE', 'server', 'offline', null, null, null),
  ('f8a00000-0000-4000-8000-0000000000c5', :'org_a', 'P8A-WEG', 'server', 'retired', null, null, null),
  ('f8a00000-0000-4000-8000-0000000000c6', :'org_a', 'P8A-ONDERHOUD', 'server', 'active', null, null, null),
  ('f8a00000-0000-4000-8000-0000000000b1', :'org_b', 'P8A-KERN-B', 'switch', 'active', null, '10.8.0.1', null);
insert into public.monitoring_states (component_id, org_id, last_seen_at, state, collector_checked_at) values
  ('f8a00000-0000-4000-8000-0000000000c1', :'org_a', now(), 'online', now()),
  ('f8a00000-0000-4000-8000-0000000000c2', :'org_a', now() - interval '1 hour', 'offline', now()),
  ('f8a00000-0000-4000-8000-0000000000c5', :'org_a', now(), 'online', null),
  ('f8a00000-0000-4000-8000-0000000000c6', :'org_a', now() - interval '1 hour', 'offline', null);
insert into public.maintenance_windows (org_id, name, scope_type, component_id, recurrence, starts_at, ends_at)
values (:'org_a', 'P8A', 'component', 'f8a00000-0000-4000-8000-0000000000c6', 'once', now() - interval '1 hour', now() + interval '1 hour');

create function pg_temp.health(p text) returns text language sql as $$ select health from public.device_overview where name = p $$;
create function pg_temp.act_as(p text) returns void language sql as $$ select set_config('request.jwt.claim.sub', 'f8a00000-0000-4000-8000-0000000000' || p, true) $$;

-- 1. Status komt alleen uit metingen.
do $$
declare v_demo uuid := current_setting('nexora.demo_a')::uuid;
begin
  assert pg_temp.health('P8A-KERN') = 'online' and pg_temp.health('P8A-HAL_1') = 'offline', 'gemeten';
  assert pg_temp.health('P8A-NIET-GEMETEN') = 'unmeasured', 'ingevuld "in gebruik" is geen online';
  assert pg_temp.health('P8A-OUD-OFFLINE') = 'unmeasured', 'ingevuld "offline" is geen meting';
  assert pg_temp.health('P8A-WEG') = 'retired' and pg_temp.health('P8A-ONDERHOUD') = 'maintenance', 'buiten gebruik en onderhoud gaan voor';
  assert (select health_rank from public.device_overview where name = 'P8A-HAL_1') < (select health_rank from public.device_overview where name = 'P8A-KERN'), 'offline eerst';
  -- De demo houdt haar fictieve status.
  assert not exists (select 1 from public.device_overview where org_id = v_demo and health in ('unmeasured', 'unknown')), 'demo volledig';
  assert not exists (select 1 from public.device_overview where org_id = v_demo
                      and health is distinct from case status when 'active' then 'online' else status::text end), 'demo gelijk aan de dataset';
end $$;
set local role authenticated;
do $$
begin
  perform pg_temp.act_as('a2');
  assert (select count(*) from public.device_overview where org_id = current_setting('nexora.org_a')::uuid) = 6, 'viewer ziet de eigen organisatie';
  assert pg_temp.health('P8A-ONDERHOUD') = 'maintenance', 'viewer ziet onderhoud';
  perform pg_temp.act_as('b1');
  assert not exists (select 1 from public.device_overview where org_id <> current_setting('nexora.org_b')::uuid), 'niets van een ander';
end $$;
reset role;

-- 2. Alert bij een weggevallen verbinding.
do $$
declare v_org uuid := current_setting('nexora.org_a')::uuid; v_link uuid; v_now timestamptz := now();
  c1 constant uuid := 'f8a00000-0000-4000-8000-0000000000c1'; c2 constant uuid := 'f8a00000-0000-4000-8000-0000000000c2'; r record;
begin
  assert (select duration_minutes = 10 and severity = 'warning' and enabled from public.alert_rules where org_id = v_org and default_key = 'connection_down'), 'standaardregel';
  assert (select count(*) from public.alert_rules where org_id = v_org) = 12, 'twaalf standaardregels (ADR 0028)';
  begin
    insert into public.alert_rules (org_id, rule_type, name, threshold) values (v_org, 'connection_down', 'x', 5);
    raise exception 'mag niet';
  exception when check_violation then null; end;
  begin
    insert into public.alert_rules (org_id, rule_type, name) values (v_org, 'onzin', 'x');
    raise exception 'mag niet';
  exception when check_violation then null; end;

  insert into public.topology_connections (org_id, source_component_id, target_component_id, kind, connection_type, source_interface, target_interface)
  values (v_org, c1, c2, 'physical', 'ethernet', 'Gi1', 'Gi24') returning id into v_link;
  insert into public.network_neighbours (org_id, component_id, local_port, protocol, remote_key, remote_name, status, connection_id) values
    (v_org, c1, 'Gi1', 'lldp', 'a', 'hal', 'accepted', v_link), (v_org, c2, 'Gi24', 'lldp', 'b', 'kern', 'accepted', v_link);
  insert into public.network_ports (component_id, org_id, name, status, status_since, measured_at) values
    (c1, v_org, 'Gi1', 'down', v_now - interval '9 minutes', v_now), (c2, v_org, 'Gi24', 'down', v_now - interval '9 minutes', v_now);

  -- De andere kant is zelf offline: dat meldt de offline-regel, hier geen besluit.
  assert (select firing is null from app.alert_signals(v_now + interval '2 minutes') where component_id = c1 and rule_type = 'connection_down'), 'andere kant offline';
  update public.monitoring_states set state = 'online', last_seen_at = v_now where component_id = c2;
  assert (select not firing from app.alert_signals(v_now) where component_id = c1 and rule_type = 'connection_down'), 'nog te kort';
  select * into r from app.alert_signals(v_now + interval '2 minutes') where component_id = c1 and rule_type = 'connection_down';
  assert r.firing and r.detail = 'Geen verbinding meer: Gi1 met P8A-HAL_1.', 'alert: ' || coalesce(r.detail, 'geen');
  assert (select not firing from app.alert_signals(v_now + interval '2 minutes') where component_id = c2 and rule_type = 'connection_down'), 'één kabel, één alert';
  -- Eén kant ziet het: ook dan weg.
  update public.network_ports set status = 'up' where component_id = c1;
  assert (select firing from app.alert_signals(v_now + interval '2 minutes') where component_id = c1 and rule_type = 'connection_down'), 'ook als maar één kant het meldt';
  -- Geen verse meting: geen besluit. Alleen de andere kant meet nog: die neemt het over.
  assert (select firing is null from app.alert_signals(v_now + interval '4 minutes') where component_id = c1 and rule_type = 'connection_down'), 'oude meting';
  update public.network_ports set measured_at = v_now - interval '10 minutes' where component_id = c1;
  assert (select firing from app.alert_signals(v_now + interval '2 minutes') where component_id = c2 and rule_type = 'connection_down'), 'andere kant neemt over';
  -- Een oude 'weg' van de andere kant telt niet als de verse kant 'up' meldt.
  update public.network_ports set measured_at = v_now, status = 'up' where component_id = c1;
  update public.network_ports set measured_at = v_now - interval '10 minutes' where component_id = c2;
  assert not exists (select 1 from app.alert_signals(v_now + interval '2 minutes') where rule_type = 'connection_down' and firing), 'oude weg telt niet';
  update public.network_ports set measured_at = v_now, status = 'up', status_since = v_now where org_id = v_org;
  assert (select not firing from app.alert_signals(v_now) where component_id = c1 and rule_type = 'connection_down'), 'hersteld';
  assert not exists (select 1 from app.alert_signals(v_now) where rule_type = 'connection_down' and firing), 'verder niemand';
end $$;

-- 3. Zoeken.
insert into public.hardware_inventory (org_id, component_id, category, source, inventory) values
  (:'org_a', 'f8a00000-0000-4000-8000-0000000000c3', 'server', 'agent',
   '{"system":{"serialNumber":"SN-8A-777"},"network":[{"macAddress":"02-8A-FF-00-00-33","ipAddresses":["10.8.3.3"]}]}');
insert into public.software_inventory (org_id, component_id, name, publisher) values
  (:'org_a', 'f8a00000-0000-4000-8000-0000000000c3', 'P8a Editor', 'Testmerk'), (:'org_a', 'f8a00000-0000-4000-8000-0000000000c1', 'P8a Editor', 'Testmerk'),
  (:'org_b', 'f8a00000-0000-4000-8000-0000000000b1', 'P8a Geheim', 'Ander');
insert into public.infrastructure_events (org_id, component_id, event_type, message, source, created_at)
select :'org_a', 'f8a00000-0000-4000-8000-0000000000c1', 'incident', 'P8A gebeurtenis ' || n, 'manual', now() - (n / 3) * interval '1 hour' from generate_series(0, 6) n;
insert into public.inventory_scans (org_id, component_id, scanned_at, source, software_count)
select :'org_a', 'f8a00000-0000-4000-8000-0000000000c3', now() - n * interval '1 hour', 'agent', 3 from generate_series(0, 2) n;
create function pg_temp.hits(p_q text, p_org text default 'nexora.org_a') returns text language sql as $$
  select coalesce(string_agg(title || coalesce('=' || hit, ''), '; ' order by kind, title), '') from public.search_all(current_setting(p_org)::uuid, p_q) $$;
set local role authenticated;
do $$
begin
  perform pg_temp.act_as('a2');
  assert pg_temp.hits('p8a-kern') = 'P8A-KERN=naam', pg_temp.hits('p8a-kern');
  assert pg_temp.hits('10.8.0.2') = 'P8A-HAL_1=IP 10.8.0.2', pg_temp.hits('10.8.0.2');
  assert pg_temp.hits('028a.0000.0001') like 'P8A-KERN=MAC %' and pg_temp.hits('02:8a:ff') = 'P8A-NIET-GEMETEN=MAC 02-8A-FF-00-00-33', 'MAC in elke schrijfwijze';
  assert pg_temp.hits('10.8.3') = 'P8A-NIET-GEMETEN=IP 10.8.3.3', 'IP van een netwerkadapter';
  assert pg_temp.hits('8a-777') = 'P8A-NIET-GEMETEN=serienummer SN-8A-777', 'serienummer';
  assert pg_temp.hits('p8a editor') = 'P8a Editor=2', 'software één keer, met aantal apparaten';
  assert pg_temp.hits('hal_') = 'P8A-HAL_1=naam' and pg_temp.hits('p8a_kern') = '' and pg_temp.hits('%') = '' and pg_temp.hits('%%') = '' and pg_temp.hits('x') = '', 'jokertekens zijn gewone tekens';
  assert pg_temp.hits('\\') = '' and pg_temp.hits(repeat('a', 200)) = '' and pg_temp.hits(null) = '', 'vreemde invoer';
  assert pg_temp.hits('p8a', 'nexora.org_b') = '', 'geen andere organisatie';
  perform pg_temp.act_as('b1');
  assert pg_temp.hits('p8a') = '' and pg_temp.hits('p8a', 'nexora.org_b') = 'P8A-KERN-B=naam; P8a Geheim=1', 'alleen de eigen organisatie';
end $$;

-- 4. Geschiedenis: wijzigingen met oud en nieuw, zonder kaartposities; een viewer ziet geen wijzigingen.
do $$
declare v_org uuid := current_setting('nexora.org_a')::uuid; c1 constant uuid := 'f8a00000-0000-4000-8000-0000000000c1'; r record; v_keys text[]; v_page text[]; v_at timestamptz; v_key text;
begin
  perform pg_temp.act_as('a1');
  update public.components set owner_name = 'Team Net' where id = c1;
  update public.components set pos_x = 5, pos_y = 5 where id = c1;
  select * into r from public.infrastructure_history(v_org, 'change', c1) h where h.action = 'UPDATE';
  assert r.changes = '[{"field": "owner_name", "old": null, "new": "Team Net"}]'::jsonb and r.component_name = 'P8A-KERN' and r.actor_id = 'f8a00000-0000-4000-8000-0000000000a1', 'oud en nieuw: ' || r.changes::text;
  assert (select count(*) from public.infrastructure_history(v_org, 'change', c1) h where h.action = 'UPDATE') = 1, 'verslepen telt niet';
  assert exists (select 1 from public.infrastructure_history(v_org, 'change', 'f8a00000-0000-4000-8000-0000000000c2') h where h.subject = 'topology_connections'), 'verbinding ook bij de andere kant';

  -- Bladeren: elke rij precies één keer, nieuwste eerst.
  select array_agg(h.key) into v_keys from public.infrastructure_history(v_org, p_limit => 200) h;
  assert (select count(distinct split_part(k, ':', 1)) from unnest(v_keys) k) = 3 and cardinality(v_keys) >= 18, 'gebeurtenissen, scans en wijzigingen door elkaar';
  v_page := '{}';
  for i in 1..100 loop
    select array_agg(h.key order by n), min(h.at), (array_agg(h.key order by n desc))[1] into r from
      (select x.*, row_number() over () as n from public.infrastructure_history(v_org, p_before => v_at, p_before_key => v_key, p_limit => 4) x) h;
    exit when r.array_agg is null;
    v_page := v_page || r.array_agg; v_at := r.min; v_key := r.array_agg[cardinality(r.array_agg)];
  end loop;
  assert v_page = v_keys, 'bladeren mist niets en herhaalt niets';
  assert not exists (select 1 from public.infrastructure_history(v_org, p_to => now() - interval '1 day')), 'periode';
  assert (select count(*) from public.infrastructure_history(v_org, p_q => 'hal_')) >= 1 and not exists (select 1 from public.infrastructure_history(v_org, p_q => 'bestaat%niet')), 'zoeken';

  perform pg_temp.act_as('a2');
  assert not exists (select 1 from public.infrastructure_history(v_org) h where h.kind = 'change'), 'viewer ziet geen auditregels';
  perform pg_temp.act_as('b1');
  assert not exists (select 1 from public.infrastructure_history(v_org)), 'andere organisatie ziet niets';
end $$;

-- 5. Live-stand: verandert bij een nieuwe alert, telt onderdrukte niet mee en lekt niet.
do $$
declare v_org uuid := current_setting('nexora.org_a')::uuid; v_before text; v_rule uuid; v_alert uuid;
begin
  perform pg_temp.act_as('a2');
  select stamp into v_before from public.live_state(v_org);
  assert (select stamp = v_before and alerts = 0 from public.live_state(v_org)), 'gelijk als er niets gebeurt';
  reset role;
  select id into v_rule from public.alert_rules where org_id = v_org and rule_type = 'offline';
  insert into public.alerts (org_id, rule_id, component_id, rule_type, severity, title, detail)
  values (v_org, v_rule, 'f8a00000-0000-4000-8000-0000000000c2', 'offline', 'critical', 'x', 'y') returning id into v_alert;
  insert into public.alerts (org_id, rule_id, component_id, rule_type, severity, title, detail, suppressed_reason)
  values (v_org, v_rule, 'f8a00000-0000-4000-8000-0000000000c6', 'offline', 'critical', 'x', 'y', 'maintenance');
  set local role authenticated;
  assert (select alerts = 1 and critical = 1 and stamp <> v_before from public.live_state(v_org)), 'nieuwe alert';
  perform pg_temp.act_as('b1');
  assert (select alerts = 0 from public.live_state(v_org)), 'niets van een ander';
end $$;
reset role;

set local role anon;
do $$
begin
  begin perform 1 from public.device_overview; raise exception 'mag niet'; exception when insufficient_privilege then null; end;
  begin perform public.search_all(current_setting('nexora.org_a')::uuid, 'p8a'); raise exception 'mag niet'; exception when insufficient_privilege then null; end;
  begin perform public.live_state(current_setting('nexora.org_a')::uuid); raise exception 'mag niet'; exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'Fase 8a: OK' as resultaat;
rollback;
