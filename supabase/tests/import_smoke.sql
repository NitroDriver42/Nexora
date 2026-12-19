-- Rooktest Fase 8c: apparaten importeren (ADR 0029). Rechten, alles-of-niets, alleen genoemde kolommen, nooit verwijderen.
begin;

insert into auth.users (id, email) values
  ('f8c00000-0000-4000-8000-0000000000a1', 'p8c-admin@test.nl'),
  ('f8c00000-0000-4000-8000-0000000000a2', 'p8c-viewer@test.nl'),
  ('f8c00000-0000-4000-8000-0000000000a3', 'p8c-engineer@test.nl'),
  ('f8c00000-0000-4000-8000-0000000000b1', 'p8c-ander@test.nl');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f8c00000-0000-4000-8000-0000000000a1', true);
select public.create_organization('Fase 8c A') as org_a \gset
select public.add_member_by_email(:'org_a', 'p8c-viewer@test.nl', 'viewer');
select public.add_member_by_email(:'org_a', 'p8c-engineer@test.nl', 'engineer');
select public.create_demo_organization(:'org_a') as demo_a \gset
select set_config('request.jwt.claim.sub', 'f8c00000-0000-4000-8000-0000000000b1', true);
select public.create_organization('Fase 8c B') as org_b \gset
reset role;
select set_config('nexora.org_a', :'org_a', false), set_config('nexora.demo_a', :'demo_a', false), set_config('nexora.org_b', :'org_b', false);

insert into public.components (id, org_id, name, type, owner_name, ip_address, description) values
  ('f8c00000-0000-4000-8000-0000000000c1', :'org_a', 'P8C-SRV', 'server', 'Jan', '10.8.12.1', 'blijft staan'),
  ('f8c00000-0000-4000-8000-0000000000c2', :'org_a', 'P8C-NIET-IN-BESTAND', 'server', null, null, null),
  ('f8c00000-0000-4000-8000-0000000000b1', :'org_b', 'P8C-ANDER', 'server', 'Bea', null, null);
insert into public.locations (id, org_id, name) values ('f8c00000-0000-4000-8000-0000000000d1', :'org_a', 'P8C-DC');

create function pg_temp.act_as(p text) returns void language sql as $$ select set_config('request.jwt.claim.sub', 'f8c00000-0000-4000-8000-0000000000' || p, true) $$;

set local role authenticated;
do $$
declare
  v_org uuid := current_setting('nexora.org_a')::uuid;
  v_demo uuid := current_setting('nexora.demo_a')::uuid;
  v_other uuid := current_setting('nexora.org_b')::uuid;
  v_result jsonb;
  v_before integer;
begin
  -- 1. Een viewer mag niet importeren, ook niet via de functie.
  perform pg_temp.act_as('a2');
  begin
    perform public.import_components(v_org, '[{"name":"P8C-VIEWER","patch":{}}]');
    assert false, 'viewer mag niet importeren';
  exception when insufficient_privilege then null;
  end;

  -- 2. Engineer: één nieuw apparaat, één bijgewerkt; alleen de genoemde kolommen veranderen.
  perform pg_temp.act_as('a3');
  select count(*) into v_before from public.components where org_id = v_org;
  v_result := public.import_components(v_org, jsonb_build_array(
    jsonb_build_object('id', 'f8c00000-0000-4000-8000-0000000000c1', 'patch', jsonb_build_object('owner_name', 'Piet', 'location_id', 'f8c00000-0000-4000-8000-0000000000d1')),
    jsonb_build_object('name', 'P8C-FW', 'patch', jsonb_build_object('type', 'firewall', 'ip_address', '10.8.12.254', 'criticality', 'critical'))
  ));
  assert v_result = '{"created": 1, "updated": 1}'::jsonb, 'telling: ' || v_result::text;
  assert (select owner_name = 'Piet' and description = 'blijft staan' and ip_address = '10.8.12.1'::inet and type = 'server'
                 and location_id = 'f8c00000-0000-4000-8000-0000000000d1'
            from public.components where id = 'f8c00000-0000-4000-8000-0000000000c1'), 'alleen genoemde kolommen gewijzigd';
  assert (select type = 'firewall' and criticality = 'critical' and ip_address = '10.8.12.254'::inet and not is_demo
            from public.components where org_id = v_org and name = 'P8C-FW'), 'nieuw apparaat';
  assert exists (select 1 from public.components where id = 'f8c00000-0000-4000-8000-0000000000c2'), 'niets verwijderd';
  assert (select count(*) from public.components where org_id = v_org) = v_before + 1, 'precies één erbij';

  -- 3. Standaardwaarden voor een nieuw apparaat zonder type of belang.
  perform public.import_components(v_org, '[{"name":"P8C-KAAL","patch":{}}]');
  assert (select type = 'other' and criticality = 'normal' from public.components where org_id = v_org and name = 'P8C-KAAL'), 'standaardwaarden';

  -- 4. Alles of niets: een fout halverwege laat geen enkele wijziging achter.
  begin
    perform public.import_components(v_org, jsonb_build_array(
      jsonb_build_object('name', 'P8C-HALF', 'patch', '{}'::jsonb),
      jsonb_build_object('name', 'P8C-KAPOT', 'patch', jsonb_build_object('type', 'broodrooster'))
    ));
    assert false, 'ongeldig type moet falen';
  exception when invalid_text_representation then null;
  end;
  assert not exists (select 1 from public.components where name = 'P8C-HALF'), 'niets half opgeslagen';

  -- 5. Een bestaande naam als "nieuw" faalt op de unieke naam, en een id van een andere organisatie bestaat hier niet.
  begin
    perform public.import_components(v_org, '[{"name":"P8C-SRV","patch":{}}]');
    assert false, 'dubbele naam moet falen';
  exception when unique_violation then null;
  end;
  begin
    perform public.import_components(v_org, '[{"id":"f8c00000-0000-4000-8000-0000000000b1","patch":{"owner_name":"Overgenomen"}}]');
    assert false, 'apparaat van een ander mag niet';
  exception when raise_exception then null;
  end;

  -- 6. Een andere organisatie als doel: geen rechten. Het apparaat van B is onaangeroerd.
  begin
    perform public.import_components(v_other, '[{"name":"P8C-INBRAAK","patch":{}}]');
    assert false, 'andere organisatie mag niet';
  exception when insufficient_privilege then null;
  end;

  -- 7. Te veel rijen of geen lijst: geweigerd.
  begin
    perform public.import_components(v_org, (select jsonb_agg(jsonb_build_object('name', 'P8C-X' || g, 'patch', '{}'::jsonb)) from generate_series(1, 1001) g));
    assert false, 'meer dan 1000 rijen';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.import_components(v_org, '{"name":"P8C-GEEN-LIJST"}');
    assert false, 'geen lijst';
  exception when invalid_parameter_value then null;
  end;

  -- 8. De demo-omgeving: import komt in de demo terecht en is daar demo.
  perform public.import_components(v_demo, '[{"name":"P8C-DEMO-IMPORT","patch":{"type":"router"}}]');
  assert (select is_demo from public.components where org_id = v_demo and name = 'P8C-DEMO-IMPORT'), 'demo-import is demo';
  assert not exists (select 1 from public.components where org_id = v_org and name = 'P8C-DEMO-IMPORT'), 'niet in productie';
end $$;
reset role;

do $$
begin
  assert (select owner_name from public.components where id = 'f8c00000-0000-4000-8000-0000000000b1') = 'Bea', 'B onaangeroerd';
  assert not has_function_privilege('anon', 'public.import_components(uuid, jsonb)', 'execute'), 'anon mag niet';
  assert (select not prosecdef from pg_proc where oid = 'public.import_components(uuid, jsonb)'::regprocedure), 'security invoker: RLS blijft gelden';
  -- De wijzigingen staan in de auditlog.
  assert exists (select 1 from public.audit_log where table_name = 'components' and action = 'UPDATE' and (new_data ->> 'name') = 'P8C-SRV'), 'auditlog';
end $$;

select 'Fase 8c: OK' as resultaat;
rollback;
