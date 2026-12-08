-- Hardware-inventory RPC/RLS smoke test. Run after supabase db reset with psql.
begin;

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'hardware-admin@test.nl'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'hardware-viewer@test.nl'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'hardware-outsider@test.nl');

select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
set local role authenticated;
select public.create_organization('Hardware test') as org \gset
select public.add_member_by_email(:'org', 'hardware-viewer@test.nl', 'viewer');

select public.create_manual_hardware(
  :'org', 'MANUAL-LAPTOP', 'laptop',
  '{"system":{"hostname":"MANUAL-LAPTOP","manufacturer":"Test manufacturer"},"processor":{},"memory":{},"storage":[],"volumes":[],"network":[],"gpu":[],"warnings":[]}'::jsonb
) as manual_component \gset
select public.update_manual_hardware(
  :'org', :'manual_component', 'MANUAL-DESKTOP', 'desktop',
  '{"system":{"hostname":"MANUAL-DESKTOP","manufacturer":"Updated manufacturer","model":"Updated model","managementIpAddress":"192.168.10.20"},"processor":{"model":"Updated CPU"},"memory":{"totalBytes":17179869184},"storage":[],"volumes":[],"network":[{"macAddress":"00:11:22:33:44:55","ipAddresses":["192.168.10.20"]}],"gpu":[],"warnings":[]}'::jsonb
);

select public.save_agent_hardware(
  :'org', '123e4567-e89b-42d3-a456-426614174000', '1.0.0', 'laptop',
  '{"system":{"hostname":"AGENT-LAPTOP","manufacturer":"Observed manufacturer","operatingSystem":"Observed OS","osVersion":"1"},"processor":{},"memory":{},"storage":[],"volumes":[],"network":[],"gpu":[],"warnings":[]}'::jsonb,
  '[{"name":"Observed application","version":"1.0"}]'::jsonb
);
select public.save_agent_hardware(
  :'org', '123e4567-e89b-42d3-a456-426614174000', '1.0.0', 'laptop',
  '{"system":{"hostname":"AGENT-LAPTOP","manufacturer":"Observed manufacturer","operatingSystem":"Observed OS","osVersion":"2"},"processor":{},"memory":{},"storage":[],"volumes":[],"network":[],"gpu":[],"warnings":[]}'::jsonb,
  '[{"name":"Updated application","version":"2.0"}]'::jsonb
);

do $$ begin
  assert (select count(*) from public.hardware_inventory) = 2, 'manual and agent hardware should both be saved';
  assert (select count(*) from public.hardware_agents) = 1, 'repeated scans should reuse the agent';
  assert (select count(*) from public.inventory_scans) = 2, 'each successful scan should be recorded';
  assert (select count(*) from public.software_inventory where name = 'Updated application') = 1, 'software should reflect the latest scan';
  assert not has_table_privilege('authenticated', 'public.hardware_inventory', 'INSERT'), 'direct inventory writes should be denied';
end $$;

select public.deactivate_hardware_agent(:'org', (select id from public.hardware_agents limit 1));
do $$ declare ok boolean := false; begin
  begin
    perform public.save_agent_hardware(
      (select id from public.organizations limit 1), '123e4567-e89b-42d3-a456-426614174000', '1.0.0', 'laptop',
      '{"system":{"hostname":"AGENT-LAPTOP"},"warnings":[]}'::jsonb, '[]'::jsonb
    );
  exception when others then ok := true;
  end;
  assert ok, 'a deactivated agent must not be allowed to sync again';
end $$;

select public.activate_hardware_agent(:'org', (select id from public.hardware_agents limit 1));
select public.save_agent_hardware(
  :'org', '123e4567-e89b-42d3-a456-426614174000', '1.0.0', 'laptop',
  '{"system":{"hostname":"AGENT-LAPTOP","manufacturer":"Observed manufacturer"},"warnings":[]}'::jsonb,
  '[{"name":"Reactivated application","version":"3.0"}]'::jsonb
);
do $$ begin
  assert (select enabled from public.hardware_agents limit 1), 'an authorized user should be able to reactivate an agent';
end $$;

reset role;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
set local role authenticated;
do $$ declare ok boolean := false; begin
  assert (select count(*) from public.hardware_inventory) = 2, 'organization members should be able to read inventory';
  begin
    perform public.create_manual_hardware(
      (select id from public.organizations limit 1), 'VIEWER-DEVICE', 'laptop', '{"system":{"hostname":"VIEWER"}}'::jsonb
    );
  exception when others then ok := true;
  end;
  assert ok, 'viewers must not be able to create hardware';
end $$;

reset role;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true);
set local role authenticated;
do $$ begin
  assert (select count(*) from public.hardware_inventory) = 0, 'non-members must not see organization hardware';
  assert (select count(*) from public.software_inventory) = 0, 'non-members must not see organization software';
end $$;

rollback;
