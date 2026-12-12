-- Rooktest Fase 7b: collector, scanbereik, scanlogboek, gevonden apparaten en bevestigen (ADR 0015).
begin;

insert into auth.users (id, email) values
  ('f7b00000-0000-4000-8000-0000000000a1', 'p7b-admin@test.nl'),
  ('f7b00000-0000-4000-8000-0000000000a2', 'p7b-viewer@test.nl'),
  ('f7b00000-0000-4000-8000-0000000000a3', 'p7b-engineer@test.nl'),
  ('f7b00000-0000-4000-8000-0000000000b1', 'p7b-ander@test.nl');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7b00000-0000-4000-8000-0000000000a1', true);
select public.create_organization('Fase 7b A') as org_a \gset
select public.add_member_by_email(:'org_a', 'p7b-viewer@test.nl', 'viewer');
select public.add_member_by_email(:'org_a', 'p7b-engineer@test.nl', 'engineer');
select set_config('request.jwt.claim.sub', 'f7b00000-0000-4000-8000-0000000000b1', true);
select public.create_organization('Fase 7b B') as org_b \gset
reset role;
select set_config('nexora.org_a', :'org_a', false);
select set_config('nexora.org_b', :'org_b', false);

insert into public.networks (id, org_id, name, cidr) values ('f7b00000-0000-4000-8000-00000000d0a1', :'org_a', 'Elders', '192.168.99.0/24');
insert into public.components (id, org_id, name, type, hostname, mac_address, vendor, network_id) values
  ('f7b00000-0000-4000-8000-00000000c0a1', :'org_a', 'P7B-COLLECTOR', 'server', null, null, null, null),
  ('f7b00000-0000-4000-8000-00000000c0a2', :'org_a', 'P7B-SWITCH', 'switch', 'p7b-sw', null, 'Handmatig', 'f7b00000-0000-4000-8000-00000000d0a1'),
  ('f7b00000-0000-4000-8000-00000000c0a3', :'org_a', 'P7B-ANDER', 'server', null, null, null, null),
  ('f7b00000-0000-4000-8000-00000000c0b1', :'org_b', 'P7B-B', 'server', 'p7b-sw', '3C:52:82:00:00:01', null, null);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7b00000-0000-4000-8000-0000000000a1', true);
select public.create_enrollment_token(:'org_a', 'f7b00000-0000-4000-8000-00000000c0a1', 30) ->> 'token' as t1 \gset
select public.create_enrollment_token(:'org_a', 'f7b00000-0000-4000-8000-00000000c0a3', 30) ->> 'token' as t2 \gset
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select public.enroll_device(:'t1', '{"agent_version":"1.1.0"}', 'ip-7b') ->> 'credential' as c1 \gset
select public.enroll_device(:'t2', '{"agent_version":"1.1.0"}', 'ip-7b') ->> 'credential' as c2 \gset
select set_config('nexora.c1', :'c1', false);
select set_config('nexora.c2', :'c2', false);
do $$
declare r jsonb;
begin
  r := public.collector_config(current_setting('nexora.c1'), '{"subnets":["10.7.0.0/24"]}', 'ip-7b');
  assert (r ->> 'status')::int = 200 and r -> 'collector' = 'false', 'nog geen collector';
  r := public.collector_report(current_setting('nexora.c1'), '{}', 'ip-7b');
  assert (r ->> 'status')::int = 403, 'zonder rol geen scanberichten';
  assert (public.collector_config('nxd_' || repeat('0', 64), '{}', 'ip-7b') ->> 'status')::int = 401, 'onbekende sleutel';
end $$;
reset role;

-- 1. Alleen beheerders wijzen aan en bepalen het bereik; alleen privéadressen.
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.org_a')::uuid; v_id uuid; v_cidr text; v_n integer;
begin
  foreach v_id in array array['f7b00000-0000-4000-8000-0000000000a2', 'f7b00000-0000-4000-8000-0000000000a3', 'f7b00000-0000-4000-8000-0000000000b1']::uuid[] loop
    perform set_config('request.jwt.claim.sub', v_id::text, true);
    begin
      insert into public.collectors (org_id, component_id) values (v_org, 'f7b00000-0000-4000-8000-00000000c0a1');
      assert false, 'alleen een beheerder wijst een collector aan';
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform set_config('request.jwt.claim.sub', 'f7b00000-0000-4000-8000-0000000000a1', true);
  begin
    insert into public.collectors (org_id, component_id) values (v_org, 'f7b00000-0000-4000-8000-00000000c0b1');
    assert false, 'geen apparaat van een andere organisatie';
  exception when foreign_key_violation then null;
  end;
  insert into public.collectors (org_id, component_id) values (v_org, 'f7b00000-0000-4000-8000-00000000c0a1') returning id into v_id;
  perform set_config('nexora.col', v_id::text, false);
  foreach v_cidr in array array['8.8.8.0/24', '10.0.0.0/8', '10.7.0.0/19', '172.32.0.0/24', '0.0.0.0/0', 'fd00::/120', '169.254.0.0/24'] loop
    begin
      insert into public.discovery_scopes (org_id, collector_id, name, cidr) values (v_org, v_id, 'Fout', v_cidr::cidr);
      assert false, format('%s hoort geweigerd te worden', v_cidr);
    exception when check_violation then null;
    end;
  end loop;
  begin
    insert into public.discovery_scopes (org_id, collector_id, name, cidr, window_start) values (v_org, v_id, 'Half venster', '10.7.9.0/24', '22:00');
    assert false, 'half tijdvenster geweigerd';
  exception when check_violation then null;
  end;
  insert into public.discovery_scopes (org_id, collector_id, name, cidr) values (v_org, v_id, 'Kantoor', '10.7.0.0/24') returning id into v_id;
  perform set_config('nexora.scope', v_id::text, false);
  begin
    update public.collectors set last_contact_at = now();
    assert false, 'gemelde velden zijn niet te wijzigen';
  exception when insufficient_privilege then null;
  end;
  -- Een tijdstip in de toekomst wordt servertijd.
  update public.discovery_scopes set scan_requested_at = 'infinity' where id = v_id;
  assert (select scan_requested_at = now() from public.discovery_scopes where id = v_id), 'servertijd';
  begin
    update public.discovery_scopes set cidr = '10.8.0.0/24';
    assert false, 'een reeks wijzigen kan niet; verwijder hem en maak een nieuwe';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$
declare v_n integer;
begin
  perform set_config('request.jwt.claim.sub', 'f7b00000-0000-4000-8000-0000000000a3', true);
  update public.discovery_scopes set rate_per_second = 100; get diagnostics v_n = row_count;
  assert v_n = 0, 'engineer wijzigt geen bereik';
  assert (select count(*) from public.discovery_scopes) = 1, 'leden zien het bereik';
  perform set_config('request.jwt.claim.sub', 'f7b00000-0000-4000-8000-0000000000b1', true);
  assert (select count(*) from public.discovery_scopes) + (select count(*) from public.collectors) = 0, 'B ziet niets';
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.discovery_scopes) = 1, 'één bereik';
  insert into public.organizations (id, name, kind, parent_id) values ('f7b00000-0000-4000-8000-00000000de00', 'P7B demo', 'demo', current_setting('nexora.org_b')::uuid);
  insert into public.components (id, org_id, name, type) values ('f7b00000-0000-4000-8000-00000000de01', 'f7b00000-0000-4000-8000-00000000de00', 'D', 'server');
  begin
    insert into public.collectors (org_id, component_id) values ('f7b00000-0000-4000-8000-00000000de00', 'f7b00000-0000-4000-8000-00000000de01');
    assert false, 'geen collector in een demo';
  exception when raise_exception then null;
  end;
end $$;

-- 2. Tijdvensters (Nederlandse tijd, ook over middernacht en zomertijd).
do $$
begin
  assert app.scan_window_end(null, null, now()) = 'infinity', 'zonder venster altijd';
  assert app.scan_window_end('22:00', '06:00', '2026-12-10 22:30+01') = '2026-12-11 06:00+01', 'avonddeel';
  assert app.scan_window_end('22:00', '06:00', '2026-12-11 05:59+01') = '2026-12-11 06:00+01', 'nachtdeel';
  assert app.scan_window_end('22:00', '06:00', '2026-12-11 06:00+01') is null, 'einde telt niet mee';
  assert app.scan_window_end('12:00', '13:00', '2026-07-01 10:30+00') = '2026-07-01 11:00+00', 'zomertijd';
  assert app.scan_window_end('12:00', '13:00', '2026-07-01 11:30+00') is null, 'erna gesloten';
  assert app.scan_window_end('22:00', '06:00', '2026-10-24 23:00+02') = '2026-10-25 06:00+01', 'nacht waarin de klok teruggaat';
end $$;

-- 3. Scannen: planning, voortgang, grenzen.
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare r jsonb; v_c text := current_setting('nexora.c1'); v_scope text := current_setting('nexora.scope'); v_hosts jsonb;
  v_scan text := 'f7b00000-0000-4000-8000-0000000005c1';
begin
  r := public.collector_config(v_c, '{"subnets":["10.7.0.0/24","onzin"]}', 'ip-7b');
  assert r -> 'collector' = 'true' and jsonb_array_length(r -> 'scopes') = 1, format('configuratie (%s)', r);
  r := public.collector_config(v_c, '{"subnets":["10.7.0.0/24"],"snmp_subnets":[]}', 'ip-7b');
  assert r #> '{scopes,0,due}' = 'true' and r #>> '{scopes,0,trigger}' = 'manual' and r #> '{scopes,0,run_for_s}' = 'null', format('gevraagde scan (%s)', r);
  assert jsonb_array_length(public.collector_config(current_setting('nexora.c2'), '{}', 'ip-7b') -> 'scopes') = 0, 'ander apparaat krijgt geen bereik';

  r := public.collector_report(v_c, jsonb_build_object('scan_id', v_scan, 'scope_id', v_scope, 'state', 'klaar'), 'ip-7b');
  assert (r ->> 'status')::int = 400, 'onbekende toestand';
  v_hosts := '[{"ip":"10.7.0.1","mac":"3c-52-82-00-00-01","methods":["ping","arp","snmp","hack"],"sys_name":"p7b-sw.lan","vendor":"Cisco","model":"C9200","serial":"FOC123","sys_descr":"Cisco\u0007 IOS","category":"network_switch"},
               {"ip":"10.7.0.2","mac":"3C:52:82:00:00:02","methods":["ping"]},
               {"ip":"10.7.0.3","methods":["ping"]},
               {"ip":"10.7.1.4","methods":["ping"]},{"ip":"8.8.8.8"},{"ip":"geen"},{"ip":"10.7.0.0/24"}]';
  r := public.collector_report(v_c, jsonb_build_object('scan_id', v_scan, 'scope_id', v_scope, 'state', 'running', 'hosts_probed', 100, 'hosts', v_hosts), 'ip-7b');
  assert r -> 'continue' = 'true' and (r ->> 'accepted')::int = 3 and (r ->> 'rejected')::int = 4, format('buiten bereik geweigerd (%s)', r);
  r := public.collector_config(v_c, '{"subnets":["10.7.0.0/24"]}', 'ip-7b');
  assert r #> '{scopes,0,due}' = 'false', 'geen tweede scan tijdens een lopende';
  r := public.collector_report(current_setting('nexora.c2'), jsonb_build_object('scan_id', v_scan, 'scope_id', v_scope, 'state', 'running'), 'ip-7b');
  assert (r ->> 'status')::int = 403, 'ander apparaat meldt niets';
  r := public.collector_report(v_c, jsonb_build_object('scan_id', v_scan, 'scope_id', v_scope, 'state', 'completed', 'hosts_probed', 9999), 'ip-7b');
  assert (r ->> 'status')::int = 200, 'afgerond';
  r := public.collector_report(v_c, jsonb_build_object('scan_id', v_scan, 'scope_id', v_scope, 'state', 'running', 'hosts', v_hosts), 'ip-7b');
  assert r -> 'continue' = 'false' and r -> 'accepted' is null, 'afgeronde scan neemt niets meer aan';
end $$;
reset role;
do $$
declare d public.discovery_candidates%rowtype; s public.discovery_scans%rowtype;
begin
  select * into s from public.discovery_scans where org_id = current_setting('nexora.org_a')::uuid;
  assert s.status = 'completed' and s.hosts_total = 254 and s.hosts_probed = 254 and s.responders = 3 and s.new_candidates = 3 and s.trigger = 'manual', format('logboek (%s)', to_jsonb(s));
  select * into d from public.discovery_candidates where host(ip_address) = '10.7.0.1';
  assert d.mac_address = '3C:52:82:00:00:01' and d.methods = '{ping,arp,snmp}' and d.sys_descr = 'Cisco IOS' and d.status = 'new', format('vondst (%s)', to_jsonb(d));
  assert (select local_subnets = '{10.7.0.0/24}' and last_contact_at is not null from public.collectors), 'lokale lijst vastgelegd';
  assert not exists (select 1 from public.components where org_id = current_setting('nexora.org_a')::uuid and name not like 'P7B-%'), 'nog niets in de inventaris';
  assert (select count(*) from public.hardware_inventory where org_id = current_setting('nexora.org_a')::uuid) = 0, 'geen hardware zonder bevestiging';
  -- Daarna: laatste scan een dag geleden, zodat de planning weer aan de beurt is.
  alter table public.discovery_scopes disable trigger scan_request;
  update public.discovery_scopes set scan_requested_at = now() - interval '2 days';
  alter table public.discovery_scopes enable trigger scan_request;
end $$;
set local role anon;
do $$ begin assert public.collector_config(current_setting('nexora.c1'), '{}', 'ip-7b') #> '{scopes,0,due}' = 'false', 'binnen het interval niet opnieuw'; end $$;
reset role;
update public.discovery_scans set started_at = now() - interval '25 hours';
set local role anon;
do $$
declare r jsonb; v_c text := current_setting('nexora.c1'); v_scope text := current_setting('nexora.scope');
begin
  r := public.collector_config(v_c, '{}', 'ip-7b');
  assert r #> '{scopes,0,due}' = 'true' and r #>> '{scopes,0,trigger}' = 'schedule', 'na het interval gepland';
  -- Zelfde MAC op een ander IP, en een IP-vondst die nu een MAC krijgt: geen dubbele vondsten.
  r := public.collector_report(v_c, jsonb_build_object('scan_id', 'f7b00000-0000-4000-8000-0000000005c2', 'scope_id', v_scope, 'state', 'running', 'hosts',
    '[{"ip":"10.7.0.9","mac":"3C:52:82:00:00:02","methods":["ping"]},{"ip":"10.7.0.3","mac":"3C:52:82:00:00:03","methods":["ping","arp"]},
      {"ip":"10.7.0.1","methods":["ping"]},{"ip":"10.7.0.1","mac":"3C:52:82:00:00:AA","serial":"FOC999","methods":["ping"]},{"ip":"10.7.0.12","mac":"3C:52:82:00:00:BB","serial":"foc123","methods":["snmp"]}]'::jsonb), 'ip-7b');
  assert (r ->> 'accepted')::int = 5, format('tweede scan (%s)', r);
  -- Een nieuwe scan vervangt een scan die niet is afgerond.
  r := public.collector_report(v_c, jsonb_build_object('scan_id', 'f7b00000-0000-4000-8000-0000000005c3', 'scope_id', v_scope, 'state', 'running'), 'ip-7b');
  assert r -> 'continue' = 'true', 'derde scan';
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.discovery_candidates) = 4, 'alleen het nieuwe MAC-adres is een nieuwe vondst';
  assert (select host(ip_address) from public.discovery_candidates where mac_address = '3C:52:82:00:00:02') = '10.7.0.9', 'IP bijgewerkt';
  assert exists (select 1 from public.discovery_candidates where mac_address = '3C:52:82:00:00:03' and host(ip_address) = '10.7.0.3'), 'MAC aangevuld';
  assert (select model = 'C9200' and host(ip_address) = '10.7.0.12' and mac_address = '3C:52:82:00:00:01' from public.discovery_candidates where serial = 'FOC123'), 'herkend aan serienummer, gegevens blijven';
  assert (select status from public.discovery_scans where client_id = 'f7b00000-0000-4000-8000-0000000005c2') = 'aborted', 'vorige scan afgebroken';
  -- Uitzetten tijdens een scan stopt hem.
  update public.collectors set enabled = false;
end $$;
set local role anon;
do $$
declare r jsonb; v_c text := current_setting('nexora.c1');
begin
  r := public.collector_report(v_c, jsonb_build_object('scan_id', 'f7b00000-0000-4000-8000-0000000005c3', 'scope_id', current_setting('nexora.scope'), 'state', 'running', 'hosts', '[{"ip":"10.7.0.77"}]'::jsonb), 'ip-7b');
  assert r -> 'continue' = 'false', 'uitgezet: stoppen';
  r := public.collector_config(v_c, '{}', 'ip-7b');
  assert r -> 'collector' = 'false' and r -> 'scopes' = '[]', 'uitgezet: geen bereik';
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from public.discovery_candidates where host(ip_address) = '10.7.0.77'), 'niets aangenomen na uitzetten';
  assert (select status from public.discovery_scans where client_id = 'f7b00000-0000-4000-8000-0000000005c3') = 'aborted', 'scan gestopt';
end $$;

-- 4. Bevestigen, koppelen, negeren.
update public.components set ip_address = '192.168.99.5' where id = 'f7b00000-0000-4000-8000-00000000c0a2';
update public.components set ip_address = null where id = 'f7b00000-0000-4000-8000-00000000c0a2';
select id as k1 from public.discovery_candidates where serial = 'FOC123' \gset
select id as k2 from public.discovery_candidates where mac_address = '3C:52:82:00:00:02' \gset
select id as k3 from public.discovery_candidates where mac_address = '3C:52:82:00:00:03' \gset
select set_config('nexora.k1', :'k1', false), set_config('nexora.k2', :'k2', false), set_config('nexora.k3', :'k3', false);
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.org_a')::uuid; k1 uuid := current_setting('nexora.k1'); k2 uuid := current_setting('nexora.k2'); k3 uuid := current_setting('nexora.k3'); v_id uuid; v_user text;
begin
  perform set_config('request.jwt.claim.sub', 'f7b00000-0000-4000-8000-0000000000a2', true);
  assert (select count(*) from public.discovery_candidates) = 4 and (select count(*) from public.discovery_scans) = 3, 'viewer leest mee';
  assert (select component_name || kind from public.candidate_matches(v_org) where candidate_id = k1) = 'P7B-SWITCHhostname', 'voorstel op naam, niet uit organisatie B';
  assert (select jsonb_object_agg(bucket, total) from public.candidate_counts(v_org)) = '{"nieuw":3,"bekend":1}', 'tellingen';
  assert (select ip = '10.7.0.12' and component_name = 'P7B-SWITCH' and match_kind = 'hostname' and collector_name = 'P7B-COLLECTOR' and scope_name = 'Kantoor' and total = 1
            from public.candidate_list(v_org, 'bekend', 50, 0)), 'lijst met voorstel';
  assert (select count(*) = 2 and min(total) = 3 from public.candidate_list(v_org, 'nieuw', 2, 0)), 'lijst per pagina';
  assert (select id = k2 from public.candidate_list(v_org, 'genegeerd', 1, 0, k2)), 'één regel ophalen';
  foreach v_user in array array['f7b00000-0000-4000-8000-0000000000a2', 'f7b00000-0000-4000-8000-0000000000b1'] loop
    perform set_config('request.jwt.claim.sub', v_user, true);
    begin perform public.accept_candidate(v_org, k2, 'X', 'server'); assert false, 'geen recht'; exception when raise_exception then null; end;
    begin perform public.link_candidate(v_org, k2, 'f7b00000-0000-4000-8000-00000000c0a3'); assert false, 'geen recht'; exception when raise_exception then null; end;
    begin perform public.set_candidate_status(v_org, k2, 'ignored'); assert false, 'geen recht'; exception when raise_exception then null; end;
  end loop;
  assert (select count(*) from public.discovery_candidates) + (select count(*) from public.discovery_scans) + (select count(*) from public.candidate_matches(v_org))
       + (select count(*) from public.candidate_list(v_org, 'nieuw', 50, 0)) + (select count(*) from public.candidate_counts(v_org)) = 0, 'B ziet niets';
  begin update public.discovery_candidates set status = 'accepted'; assert false, 'niet rechtstreeks'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub', 'f7b00000-0000-4000-8000-0000000000a3', true);
  begin perform public.link_candidate(v_org, k1, 'f7b00000-0000-4000-8000-00000000c0b1'); assert false, 'niet aan een apparaat van B'; exception when raise_exception then null; end;
  perform public.link_candidate(v_org, k1, 'f7b00000-0000-4000-8000-00000000c0a2');
  assert (select vendor = 'Handmatig' and model = 'C9200' and hostname = 'p7b-sw' and mac_address = '3C:52:82:00:00:01' and ip_address is null
            from public.components where id = 'f7b00000-0000-4000-8000-00000000c0a2'), 'alleen lege velden, en geen IP buiten het netwerk';
  begin perform public.accept_candidate(v_org, k1, 'Dubbel', 'server'); assert false, 'niet twee keer'; exception when raise_exception then null; end;

  v_id := public.accept_candidate(v_org, k2, 'P7B-NIEUW', 'printer');
  assert (select source from public.hardware_inventory where component_id = v_id) = 'collector', 'bron collector';
  assert (select component_id = v_id and component_name = 'P7B-NIEUW' from public.candidate_list(v_org, 'toegevoegd', 50, 0) where id = k2), 'toegevoegd met apparaat';
  assert (select host(ip_address) = '10.7.0.9' and mac_address = '3C:52:82:00:00:02' and not is_demo from public.components where id = v_id), 'apparaat aangemaakt';
  perform set_config('nexora.new', v_id::text, false);
  perform public.set_candidate_status(v_org, k3, 'ignored');
  perform public.set_candidate_status(v_org, k3, 'new');
  assert (select status = 'new' and decided_by is null from public.discovery_candidates where id = k3), 'teruggezet';
  perform public.set_candidate_status(v_org, k3, 'ignored');
end $$;
reset role;
do $$
begin
  delete from public.components where id = current_setting('nexora.new')::uuid;
  assert (select status = 'new' and component_id is null from public.discovery_candidates where id = current_setting('nexora.k2')::uuid), 'apparaat verwijderd: weer onbevestigd';
  assert (select count(*) from public.audit_log where table_name = 'discovery_candidates') >= 4, 'beslissingen in het auditlog';
  assert (select count(*) from public.audit_log where table_name = 'collectors') = 2, 'meldingen van de collector staan niet in het auditlog';

  -- 5. Opruimen.
  update public.discovery_candidates set last_seen_at = now() - interval '91 days';
  update public.discovery_scans set started_at = now() - interval '91 days' where client_id = 'f7b00000-0000-4000-8000-0000000005c1';
  update public.discovery_scans set status = 'running', last_report_at = now() - interval '16 minutes' where client_id = 'f7b00000-0000-4000-8000-0000000005c3';
  perform app.purge_discovery();
  assert (select array_agg(id) from public.discovery_candidates) = array[current_setting('nexora.k1')::uuid], 'alleen de gekoppelde vondst blijft';
  assert (select count(*) from public.discovery_scans) = 2 and not exists (select 1 from public.discovery_scans where status = 'running'), 'logboek opgeruimd';
end $$;
set local role anon;
do $$ begin
  begin perform 1 from public.discovery_candidates; assert false, 'anon leest niets'; exception when insufficient_privilege then null; end;
  begin perform app.purge_discovery(); assert false, 'intern'; exception when insufficient_privilege then null; end;
end $$;

rollback;
