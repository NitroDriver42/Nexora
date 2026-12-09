-- Rooktest Fase 6a: sleutels, enrollment, ingest en statusafleiding (ADR 0012).
begin;

insert into auth.users (id, email) values
  ('f6000000-0000-4000-8000-0000000000a1', 'p6-admin@test.nl'),
  ('f6000000-0000-4000-8000-0000000000a2', 'p6-viewer@test.nl'),
  ('f6000000-0000-4000-8000-0000000000b1', 'p6-ander@test.nl');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-8000-0000000000a1', true);
select public.create_organization('Fase 6a A') as org_a \gset
select public.add_member_by_email(:'org_a', 'p6-viewer@test.nl', 'viewer');
select public.create_demo_organization(:'org_a') as demo_a \gset
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-8000-0000000000b1', true);
select public.create_organization('Fase 6a B') as org_b \gset
reset role;

insert into public.components (id, org_id, name, type, hostname, mac_address) values
  ('f6000000-0000-4000-8000-00000000c0a1', :'org_a', 'P6-SRV-A1', 'server', 'p6-srv-a1', '00:11:22:33:44:a1'),
  ('f6000000-0000-4000-8000-00000000c0a2', :'org_a', 'P6-SRV-A2', 'server', 'dubbel', null),
  ('f6000000-0000-4000-8000-00000000c0a3', :'org_a', 'P6-SRV-A3', 'server', 'DUBBEL', null),
  ('f6000000-0000-4000-8000-00000000c0b1', :'org_b', 'P6-SRV-B1', 'server', 'p6-srv-a1', null);
select set_config('nexora.org_a', :'org_a', false);
select set_config('nexora.org_b', :'org_b', false);
select set_config('nexora.demo_a', :'demo_a', false);

-- 1. Sleutels: alleen beheerders, alleen productie, alleen de hash opgeslagen en niet leesbaar.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-8000-0000000000a1', true);
select public.create_integration_key(:'org_a', 'Test-integratie') ->> 'token' as key_a \gset
select set_config('nexora.key_a', :'key_a', false);
do $$
declare v_org uuid := current_setting('nexora.org_a')::uuid; v_key text := current_setting('nexora.key_a');
begin
  assert v_key ~ '^nxk_[0-9a-f]{64}$', 'sleutelformaat';
  assert (select prefix from public.integration_keys where org_id = v_org) = left(v_key, 12), 'voorvoegsel zichtbaar';
  begin
    perform secret_hash from public.integration_keys;
    assert false, 'hash mag niet leesbaar zijn';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.create_integration_key(current_setting('nexora.demo_a')::uuid, 'Demo');
    assert false, 'geen sleutels in de demo';
  exception when raise_exception then null;
  end;
  begin
    insert into public.integration_keys (org_id, name, prefix, secret_hash) values (v_org, 'x', 'nxk_00000000', '\x00');
    assert false, 'direct schrijven geweigerd';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from public.integration_keys k where k.secret_hash = convert_to(current_setting('nexora.key_a'), 'UTF8')), 'token niet als platte tekst';
  assert exists (select 1 from public.integration_keys k where k.secret_hash = sha256(convert_to(current_setting('nexora.key_a'), 'UTF8'))), 'SHA-256 opgeslagen';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-8000-0000000000a2', true);
do $$
begin
  perform public.create_integration_key(current_setting('nexora.org_a')::uuid, 'Viewer');
  assert false, 'viewer mag geen sleutel maken';
exception when insufficient_privilege then null;
end $$;
-- Viewer ziet de sleutels niet (alleen beheerders).
do $$ begin assert (select count(*) from public.integration_keys) = 0, 'viewer ziet geen sleutels'; end $$;
reset role;

-- 2. Ingest zonder sessie (anon): organisatiegrens, validatie, idempotentie.
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare v_key text := current_setting('nexora.key_a'); r jsonb;
begin
  r := public.ingest('nxk_' || repeat('0', 64), '{"schema":"1","sequence":1}', 'ip-test');
  assert (r ->> 'status')::int = 401, 'onbekende sleutel 401';

  -- Apparaat uit organisatie B is voor sleutel A niet te vinden.
  r := public.ingest(v_key, '{"schema":"1","sequence":1,"device":{"component_id":"f6000000-0000-4000-8000-00000000c0b1"}}', 'ip-test');
  assert (r ->> 'status')::int = 404, format('ander org-apparaat 404 (%s)', r);

  -- Dubbele hostname binnen de organisatie: nooit raden.
  r := public.ingest(v_key, '{"schema":"1","sequence":2,"device":{"hostname":"dubbel"}}', 'ip-test');
  assert (r ->> 'status')::int = 409, format('dubbelzinnig 409 (%s)', r);

  -- Hostname komt in A en B voor, maar alleen A telt: 202. Eén onbekende en één te oude meting worden geweigerd.
  r := public.ingest(v_key, jsonb_build_object('schema', '1', 'sequence', 3,
        'device', jsonb_build_object('hostname', 'P6-SRV-A1'),
        'heartbeat', jsonb_build_object('interval_s', 60, 'uptime_s', 1000),
        'metrics', jsonb_build_array(
          jsonb_build_object('name', 'cpu_percent', 'value', 41.5, 'unit', '%'),
          jsonb_build_object('name', 'memory_percent', 'value', 70),
          jsonb_build_object('name', 'wachtwoord', 'value', 1),
          jsonb_build_object('name', 'cpu_percent', 'value', 10, 'at', (now() - interval '3 days')::text)),
        'inventory', jsonb_build_object('os', jsonb_build_object('name', 'Windows Server', 'version', '2022'),
          'software', jsonb_build_array(jsonb_build_object('name', 'Nginx', 'version', '1.24', 'vendor', 'F5')))), 'ip-test');
  assert (r ->> 'status')::int = 202, format('ingest 202 (%s)', r);
  assert r ->> 'matched_on' = 'hostname', 'gekoppeld op hostname';
  assert (r ->> 'accepted_metrics')::int = 2 and (r ->> 'rejected_metrics')::int = 2, format('2 aangenomen, 2 geweigerd (%s)', r);

  -- Zelfde volgnummer: zelfde antwoord, niets dubbel.
  r := public.ingest(v_key, jsonb_build_object('schema', '1', 'sequence', 3, 'device', jsonb_build_object('hostname', 'P6-SRV-A1'),
        'metrics', jsonb_build_array(jsonb_build_object('name', 'cpu_percent', 'value', 99))), 'ip-test');
  assert (r ->> 'duplicate')::boolean and (r ->> 'accepted_metrics')::int = 2, format('duplicaat herkend (%s)', r);

  r := public.ingest(v_key, '{"schema":"2","sequence":4}', 'ip-test');
  assert (r ->> 'status')::int = 400, 'onbekend schema 400';
  begin
    perform 1 from public.monitoring_states;
    assert false, 'anon leest geen monitoringtoestand';
  exception when insufficient_privilege then null;
  end;
  begin
    perform app.evaluate_monitoring();
    assert false, 'anon mag niet evalueren';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
declare v_a uuid := 'f6000000-0000-4000-8000-00000000c0a1';
begin
  assert (select count(*) from public.metric_samples where component_id = v_a and source = 'integration') = 2, 'precies 2 metingen opgeslagen';
  assert (select count(*) from public.metric_samples where component_id = 'f6000000-0000-4000-8000-00000000c0b1') = 0, 'niets in organisatie B';
  assert (select os_or_version from public.components where id = v_a) = 'Windows Server 2022', 'besturingssysteem bijgewerkt';
  assert (select count(*) from public.software_inventory where component_id = v_a) = 1, 'software opgeslagen';
  assert (select state from public.monitoring_states where component_id = v_a) = 'online', 'eerste heartbeat: online';
  assert (select count(*) from public.infrastructure_events where component_id = v_a and source = 'integration') = 1, 'gebeurtenis monitoring gestart';
  assert (select last_used_at from public.integration_keys where org_id = current_setting('nexora.org_a')::uuid) is not null, 'laatst gebruikt bijgewerkt';
end $$;

-- 3. Enrollment: eenmalig token wordt een apparaatcredential, gebonden aan één apparaat.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-8000-0000000000a1', true);
select public.create_enrollment_token(:'org_a', 'f6000000-0000-4000-8000-00000000c0a2', 30) ->> 'token' as enroll_token \gset
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select public.enroll_device(:'enroll_token', '{"agent_version":"0.1.0"}', 'ip-test') ->> 'credential' as cred \gset
select set_config('nexora.cred', :'cred', false);
select set_config('nexora.enroll', :'enroll_token', false);
do $$
declare r jsonb;
begin
  assert current_setting('nexora.cred') ~ '^nxd_[0-9a-f]{64}$', 'credentialformaat';
  r := public.enroll_device(current_setting('nexora.enroll'), '{}', 'ip-test');
  assert (r ->> 'status')::int = 401, 'token is eenmalig';
  -- Het credential schrijft altijd naar het eigen apparaat, wat de payload ook beweert.
  r := public.ingest(current_setting('nexora.cred'), '{"schema":"1","sequence":1,"device":{"component_id":"f6000000-0000-4000-8000-00000000c0b1"},"heartbeat":{"interval_s":30},"metrics":[{"name":"cpu_percent","value":5}]}', 'ip-test');
  assert (r ->> 'status')::int = 202 and r ->> 'component_id' = 'f6000000-0000-4000-8000-00000000c0a2', format('credential gebonden aan apparaat (%s)', r);
end $$;
reset role;
do $$ begin assert (select count(*) from public.metric_samples where component_id = 'f6000000-0000-4000-8000-00000000c0b1') = 0, 'credential schrijft nooit naar B'; end $$;

-- Opnieuw aansluiten vervangt; intrekken werkt direct.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-8000-0000000000a1', true);
select public.create_enrollment_token(:'org_a', 'f6000000-0000-4000-8000-00000000c0a2', 30) ->> 'token' as enroll2 \gset
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select public.enroll_device(:'enroll2', '{}', 'ip-test') ->> 'credential' as cred2 \gset
select set_config('nexora.cred2', :'cred2', false);
do $$
begin
  assert (public.ingest(current_setting('nexora.cred'), '{"schema":"1","sequence":2}', 'ip-test') ->> 'status')::int = 401, 'vervangen credential geweigerd';
  assert (public.ingest(current_setting('nexora.cred2'), '{"schema":"1","sequence":1}', 'ip-test') ->> 'status')::int = 202, 'nieuw credential werkt';
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-8000-0000000000a1', true);
select id as cred2_id from public.device_credentials where revoked_at is null and component_id = 'f6000000-0000-4000-8000-00000000c0a2' \gset
select public.revoke_device_credential(:'org_a', :'cred2_id');
select id as key_id from public.integration_keys limit 1 \gset
select public.revoke_integration_key(:'org_a', :'key_id');
reset role;
set local role anon;
do $$
begin
  assert (public.ingest(current_setting('nexora.cred2'), '{"schema":"1","sequence":9}', 'ip-test') ->> 'status')::int = 401, 'ingetrokken credential direct geweigerd';
  assert (public.ingest(current_setting('nexora.key_a'), '{"schema":"1","sequence":9}', 'ip-test') ->> 'status')::int = 401, 'ingetrokken sleutel direct geweigerd';
end $$;
reset role;

-- 4. Statusafleiding met hysterese en onderhoud.
do $$
declare v_a uuid := 'f6000000-0000-4000-8000-00000000c0a1'; v_t0 timestamptz;
begin
  update public.monitoring_states set last_seen_at = now(), interval_s = 60, state = 'online', candidate_state = null, candidate_count = 0 where component_id = v_a;
  v_t0 := now();
  assert app.derive_monitoring_state(v_t0, 60, v_t0 + interval '119 seconds') = 'online', '< 2x online';
  assert app.derive_monitoring_state(v_t0, 60, v_t0 + interval '121 seconds') = 'unknown', '2-5x onbekend';
  assert app.derive_monitoring_state(v_t0, 60, v_t0 + interval '301 seconds') = 'offline', '> 5x offline';

  perform app.evaluate_monitoring(v_t0 + interval '3 minutes');
  assert (select state from public.monitoring_states where component_id = v_a) = 'online', 'één afwijking verandert nog niets';
  perform app.evaluate_monitoring(v_t0 + interval '4 minutes');
  assert (select state from public.monitoring_states where component_id = v_a) = 'unknown', 'tweede afwijking: onbekend';
  perform app.evaluate_monitoring(v_t0 + interval '10 minutes');
  perform app.evaluate_monitoring(v_t0 + interval '11 minutes');
  assert (select state from public.monitoring_states where component_id = v_a) = 'offline', 'offline na twee evaluaties';
  assert exists (select 1 from public.infrastructure_events where component_id = v_a and event_type = 'offline' and severity = 'critical'), 'offline-gebeurtenis';

  -- Eén goede meting tussendoor zet de teller terug (geen flapperen).
  perform app.evaluate_monitoring(v_t0 + interval '30 seconds');
  perform app.evaluate_monitoring(v_t0 + interval '20 minutes');
  assert (select state from public.monitoring_states where component_id = v_a) = 'offline', 'blijft offline';
  perform app.evaluate_monitoring(v_t0 + interval '30 seconds');
  perform app.evaluate_monitoring(v_t0 + interval '40 seconds');
  assert (select state from public.monitoring_states where component_id = v_a) = 'online', 'weer online na twee goede evaluaties';

  -- Onderhoud: toestand verandert wel, maar geen gebeurtenis.
  update public.components set status = 'maintenance' where id = v_a;
  delete from public.infrastructure_events where component_id = v_a;
  perform app.evaluate_monitoring(v_t0 + interval '10 minutes');
  perform app.evaluate_monitoring(v_t0 + interval '11 minutes');
  assert (select state from public.monitoring_states where component_id = v_a) = 'offline', 'toestand bijgehouden in onderhoud';
  assert not exists (select 1 from public.infrastructure_events where component_id = v_a), 'geen gebeurtenis tijdens onderhoud';
end $$;

-- 5. Leden lezen de toestand van de eigen organisatie, niet die van een ander.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-8000-0000000000b1', true);
do $$ begin assert (select count(*) from public.monitoring_states) = 0, 'B ziet niets van A'; end $$;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-8000-0000000000a2', true);
do $$ begin assert (select count(*) from public.monitoring_states) = 2, 'viewer van A ziet de toestand'; end $$;
reset role;

-- 6. De planner staat aan.
do $$ begin assert exists (select 1 from cron.job where jobname = 'nexora_evaluate_monitoring' and schedule = '* * * * *'), 'cron-job ingepland'; end $$;

rollback;
