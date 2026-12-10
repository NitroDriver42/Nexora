-- Rooktest Fase 7a: hardware via de ingest, afmelden, agentoverzicht en signalering van dubbele apparaten (ADR 0014).
begin;

insert into auth.users (id, email) values
  ('f7000000-0000-4000-8000-0000000000a1', 'p7-admin@test.nl'),
  ('f7000000-0000-4000-8000-0000000000a2', 'p7-viewer@test.nl'),
  ('f7000000-0000-4000-8000-0000000000a3', 'p7-engineer@test.nl'),
  ('f7000000-0000-4000-8000-0000000000b1', 'p7-ander@test.nl');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7000000-0000-4000-8000-0000000000a1', true);
select public.create_organization('Fase 7a A') as org_a \gset
select public.add_member_by_email(:'org_a', 'p7-viewer@test.nl', 'viewer');
select public.add_member_by_email(:'org_a', 'p7-engineer@test.nl', 'engineer');
select set_config('request.jwt.claim.sub', 'f7000000-0000-4000-8000-0000000000b1', true);
select public.create_organization('Fase 7a B') as org_b \gset
reset role;
select set_config('nexora.org_a', :'org_a', false);
select set_config('nexora.org_b', :'org_b', false);

insert into public.components (id, org_id, name, type, hostname, mac_address, vendor, status) values
  ('f7000000-0000-4000-8000-00000000c0a1', :'org_a', 'P7-SRV-1', 'server', null, null, 'Handmatig ingevuld', 'active'),
  ('f7000000-0000-4000-8000-00000000c0a2', :'org_a', 'P7-SRV-2', 'server', 'p7-srv-2', null, null, 'active'),
  ('f7000000-0000-4000-8000-00000000c0a3', :'org_a', 'P7-OUD', 'server', 'p7-echt', '3C:52:82:11:22:33', null, 'retired'),
  ('f7000000-0000-4000-8000-00000000c0b1', :'org_b', 'P7-B', 'server', 'p7-echt', '3C:52:82:11:22:33', null, 'active');
-- Handmatig vastgelegde velden die een agent niet kent.
insert into public.hardware_inventory (org_id, component_id, category, source, inventory)
values (:'org_a', 'f7000000-0000-4000-8000-00000000c0a1', 'nas', 'manual', '{"system":{"notes":"Rek 3","firmwareVersion":"1.2","serialNumber":"OUD"}}');

-- 1. Twee apparaten aansluiten.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7000000-0000-4000-8000-0000000000a1', true);
select public.create_enrollment_token(:'org_a', 'f7000000-0000-4000-8000-00000000c0a1', 30) ->> 'token' as t1 \gset
select public.create_enrollment_token(:'org_a', 'f7000000-0000-4000-8000-00000000c0a2', 30) ->> 'token' as t2 \gset
select public.create_integration_key(:'org_a', 'P7') ->> 'token' as ikey \gset
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select public.enroll_device(:'t1', '{"agent_version":"1.0.0"}', 'ip-7') ->> 'credential' as c1 \gset
select public.enroll_device(:'t2', '{"agent_version":"1.0.0"}', 'ip-7') ->> 'credential' as c2 \gset
select set_config('nexora.c1', :'c1', false);
select set_config('nexora.c2', :'c2', false);
select set_config('nexora.ikey', :'ikey', false);

-- 2. Hardware via de ingest: grenzen en opslag.
do $$
declare r jsonb; v_hw jsonb := '{"category":"server","system":{"hostname":"P7-ECHT","manufacturer":"Dell","model":"R650","serialNumber":"SN-7777","uuid":"4c4c4544-0042-3510-8054-b4c04f4d3032"},
  "network":[{"name":"vmnet","macAddress":"00:50:56:C0:00:08"},{"name":"eth0","macAddress":"3c-52-82-11-22-33"}],"warnings":["geen TPM"]}';
begin
  r := public.ingest(current_setting('nexora.c1'), '{"schema":"1","sequence":1,"inventory":{"hardware":[]}}', 'ip-7');
  assert (r ->> 'status')::int = 400, format('hardware moet een object zijn (%s)', r);
  r := public.ingest(current_setting('nexora.c1'), '{"schema":"1","sequence":1,"inventory":{"hardware":null}}', 'ip-7');
  assert (r ->> 'status')::int = 400, 'null geweigerd';
  r := public.ingest(current_setting('nexora.c1'), '{"schema":"1","sequence":1,"inventory":{"hardware":{"wachtwoorden":[]}}}', 'ip-7');
  assert (r ->> 'status')::int = 400, 'onbekende sleutel geweigerd';
  r := public.ingest(current_setting('nexora.c1'), '{"schema":"1","sequence":1,"inventory":{"hardware":{"category":"raket"}}}', 'ip-7');
  assert (r ->> 'status')::int = 400, 'onbekende categorie geweigerd';
  r := public.ingest(current_setting('nexora.c1'), jsonb_build_object('schema', '1', 'sequence', 1, 'inventory',
         jsonb_build_object('hardware', jsonb_build_object('warnings', jsonb_build_array(repeat('x', 300001))))), 'ip-7');
  assert (r ->> 'status')::int = 400, 'te groot geweigerd';

  r := public.ingest(current_setting('nexora.c1'), jsonb_build_object('schema', '1', 'sequence', 2, 'agent', '{"version":"1.0.1"}'::jsonb,
         'heartbeat', '{"interval_s":60}'::jsonb, 'inventory', jsonb_build_object('hardware', v_hw)), 'ip-7');
  assert (r ->> 'status')::int = 202, format('hardware aangenomen (%s)', r);
  r := public.ingest(current_setting('nexora.c2'), jsonb_build_object('schema', '1', 'sequence', 1, 'inventory', jsonb_build_object('hardware', v_hw)), 'ip-7');
  assert (r ->> 'status')::int = 202, 'tweede apparaat';
end $$;
reset role;
do $$
declare h public.hardware_inventory%rowtype; c public.components%rowtype;
begin
  select * into h from public.hardware_inventory where component_id = 'f7000000-0000-4000-8000-00000000c0a1';
  assert h.source = 'agent', 'bron agent';
  assert h.category = 'nas', 'bestaande categorie blijft';
  assert h.inventory #>> '{system,notes}' = 'Rek 3' and h.inventory #>> '{system,firmwareVersion}' = '1.2', 'handmatige velden blijven';
  assert h.inventory #>> '{system,serialNumber}' = 'SN-7777', 'gemeld serienummer';
  assert not h.inventory ? 'category', 'categorie staat in de kolom';
  select * into c from public.components where id = h.component_id;
  assert c.hostname = 'P7-ECHT' and c.model = 'R650', 'lege velden aangevuld';
  assert c.vendor = 'Handmatig ingevuld', 'ingevuld veld niet overschreven';
  assert (select hostname from public.components where id = 'f7000000-0000-4000-8000-00000000c0a2') = 'p7-srv-2', 'hostname niet overschreven';
  assert (select count(*) from public.inventory_scans where component_id = h.component_id and source = 'agent' and warnings = '["geen TPM"]') = 1, 'scan vastgelegd';
  assert (select agent_version from public.device_credentials where component_id = h.component_id) = '1.0.1', 'agentversie bijgewerkt';
end $$;

-- Een integratiesleutel kan hetzelfde, maar krijgt de bron 'integration'.
set local role anon;
do $$
declare r jsonb := public.ingest(current_setting('nexora.ikey'), '{"schema":"1","sequence":1,"device":{"component_id":"f7000000-0000-4000-8000-00000000c0a1"},"inventory":{"hardware":{"system":{"serialNumber":"SN-7777","hostname":"p7-echt"},"network":[{"macAddress":"3C:52:82:11:22:33"}]}}}', 'ip-7');
begin assert (r ->> 'status')::int = 202, format('integratie (%s)', r); end $$;
reset role;
do $$ begin assert (select source from public.hardware_inventory where component_id = 'f7000000-0000-4000-8000-00000000c0a1') = 'integration', 'bron integration'; end $$;

-- 3. Signalen: dubbel serienummer en MAC, verwisselde hostname; geen virtuele adapters, buitengebruik of andere organisatie.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7000000-0000-4000-8000-0000000000a2', true);
do $$
declare v_org uuid := current_setting('nexora.org_a')::uuid; v_ids uuid[] := array['f7000000-0000-4000-8000-00000000c0a1', 'f7000000-0000-4000-8000-00000000c0a2']::uuid[];
begin
  assert (select component_ids from public.device_identity_signals(v_org) where kind = 'serial' and value = 'SN-7777') = v_ids, 'dubbel serienummer, alleen actieve apparaten van A';
  assert (select component_ids from public.device_identity_signals(v_org) where kind = 'mac') = v_ids, 'dubbel MAC-adres, zonder VMware-adapter';
  assert (select component_ids from public.device_identity_signals(v_org) where kind = 'mismatch') = v_ids[2:2], 'afwijkende hostname gemeld';
  assert not exists (select 1 from public.device_identity_signals(v_org) where kind = 'hostname'), 'geen dubbele hostname';
end $$;
reset role;
update public.hardware_inventory set inventory = jsonb_set(inventory, '{system,serialNumber}', '"To Be Filled By O.E.M."') where org_id = :'org_a';
set local role authenticated;
do $$ begin assert not exists (select 1 from public.device_identity_signals(current_setting('nexora.org_a')::uuid) where kind = 'serial'), 'opvulwaarde telt niet'; end $$;

-- 4. Agentoverzicht: alle leden, niemand anders, zonder sleutelgegevens.
do $$
begin
  assert (select count(*) from public.device_credentials) = 0, 'viewer ziet geen credentials';
  assert (select count(*) from public.agent_overview(current_setting('nexora.org_a')::uuid)) = 2, 'viewer ziet twee agents';
  assert (select agent_version from public.agent_overview(current_setting('nexora.org_a')::uuid) where component_name = 'P7-SRV-1') = '1.0.1', 'versie zichtbaar';
  perform set_config('request.jwt.claim.sub', 'f7000000-0000-4000-8000-0000000000a3', true);
  assert (select count(*) from public.agent_overview(current_setting('nexora.org_a')::uuid)) = 2, 'engineer ziet twee agents';
  perform set_config('request.jwt.claim.sub', 'f7000000-0000-4000-8000-0000000000b1', true);
  assert (select count(*) from public.agent_overview(current_setting('nexora.org_a')::uuid)) = 0, 'B ziet geen agents van A';
  assert (select count(*) from public.device_identity_signals(current_setting('nexora.org_a')::uuid)) = 0, 'B ziet geen signalen van A';
  begin
    perform app.save_reported_hardware(current_setting('nexora.org_a')::uuid, 'f7000000-0000-4000-8000-00000000c0a1', 'agent', '{}', now());
    assert false, 'interne functie is niet aanroepbaar';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 5. Afmelden door het apparaat zelf.
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
begin
  begin
    perform public.agent_overview(current_setting('nexora.org_a')::uuid);
    assert false, 'anon leest geen overzicht';
  exception when insufficient_privilege then null;
  end;
  assert (public.unenroll_device('nxd_' || repeat('0', 64), 'ip-7') ->> 'status')::int = 401, 'onbekende sleutel';
  assert (public.unenroll_device(current_setting('nexora.ikey'), 'ip-7') ->> 'status')::int = 401, 'integratiesleutel kan niet afmelden';
  assert (public.unenroll_device(current_setting('nexora.c1'), 'ip-7') ->> 'status')::int = 200, 'afgemeld';
  assert (public.unenroll_device(current_setting('nexora.c1'), 'ip-7') ->> 'status')::int = 401, 'tweede keer geweigerd';
  assert (public.ingest(current_setting('nexora.c1'), '{"schema":"1","sequence":9}', 'ip-7') ->> 'status')::int = 401, 'afgemelde agent schrijft niets meer';
  assert (public.ingest(current_setting('nexora.c2'), '{"schema":"1","sequence":9}', 'ip-7') ->> 'status')::int = 202, 'andere agent werkt door';
end $$;
reset role;
do $$
begin
  assert (select revoked_reason from public.device_credentials where component_id = 'f7000000-0000-4000-8000-00000000c0a1') = 'Afgemeld door het apparaat', 'reden vastgelegd';
  assert exists (select 1 from public.audit_log where org_id = current_setting('nexora.org_a')::uuid and table_name = 'device_credentials' and new_data ->> 'revoked_reason' = 'Afgemeld door het apparaat'), 'auditregel';
end $$;

rollback;
