-- Hardware inventory is stored separately from the existing component graph.
create table public.hardware_agents (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations on delete cascade,
  agent_uid     uuid not null,
  component_id  uuid not null,
  version       text not null,
  enabled       boolean not null default true,
  registered_by uuid references public.profiles on delete set null default auth.uid(),
  last_seen_at  timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (org_id, agent_uid),
  unique (component_id),
  unique (id, org_id),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);

create table public.hardware_inventory (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations on delete cascade,
  component_id   uuid not null,
  agent_id       uuid,
  category       text not null check (category in (
                   'laptop', 'desktop', 'server', 'virtual_machine', 'network_switch',
                   'router', 'firewall', 'nas', 'access_point', 'printer', 'other')),
  source         text not null check (source in ('manual', 'agent')),
  inventory      jsonb not null default '{}'::jsonb check (jsonb_typeof(inventory) = 'object'),
  last_scanned_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (component_id),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade,
  foreign key (agent_id, org_id) references public.hardware_agents (id, org_id) on delete set null (agent_id)
);

create table public.software_inventory (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations on delete cascade,
  component_id     uuid not null,
  name             text not null check (char_length(name) between 1 and 300),
  publisher        text,
  version          text,
  install_date     text,
  install_location text,
  category         text,
  inventoried_at   timestamptz not null default now(),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
create index software_inventory_component_idx on public.software_inventory (org_id, component_id, name);
create index hardware_inventory_org_updated_idx on public.hardware_inventory (org_id, updated_at desc);
create index hardware_inventory_org_category_idx on public.hardware_inventory (org_id, category);

create table public.inventory_scans (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations on delete cascade,
  component_id   uuid not null,
  agent_id       uuid,
  source         text not null check (source in ('manual', 'agent')),
  software_count integer not null default 0 check (software_count >= 0),
  warnings       jsonb not null default '[]'::jsonb check (jsonb_typeof(warnings) = 'array'),
  scanned_at     timestamptz not null default now(),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade,
  foreign key (agent_id, org_id) references public.hardware_agents (id, org_id) on delete set null (agent_id)
);
create index inventory_scans_component_idx on public.inventory_scans (org_id, component_id, scanned_at desc);

alter table public.hardware_agents enable row level security;
alter table public.hardware_inventory enable row level security;
alter table public.software_inventory enable row level security;
alter table public.inventory_scans enable row level security;

do $$ declare t text; begin
  foreach t in array array['hardware_agents', 'hardware_inventory', 'software_inventory', 'inventory_scans'] loop
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using (app.is_member(org_id))', t);
  end loop;
end $$;

revoke all on public.hardware_agents, public.hardware_inventory, public.software_inventory,
  public.inventory_scans from anon, authenticated;
grant select on public.hardware_agents, public.hardware_inventory,
  public.software_inventory, public.inventory_scans to authenticated;

create trigger hardware_agents_touch before update on public.hardware_agents
  for each row execute function app.touch_updated_at();
create trigger hardware_inventory_touch before update on public.hardware_inventory
  for each row execute function app.touch_updated_at();

create function public.create_manual_hardware(
  p_org_id uuid,
  p_name text,
  p_category text,
  p_inventory jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_component_id uuid;
  v_type public.component_type;
  v_hostname text;
begin
  if auth.uid() is null or not app.has_role(p_org_id, array['admin'::public.member_role, 'engineer'::public.member_role]) then
    raise exception 'Je hebt geen rechten om hardware toe te voegen.';
  end if;
  if p_name is null or char_length(trim(p_name)) not between 1 and 120 then
    raise exception 'Geef een naam van maximaal 120 tekens op.';
  end if;
  if p_category is null or p_category not in ('laptop', 'desktop', 'server', 'virtual_machine', 'network_switch',
                        'router', 'firewall', 'nas', 'access_point', 'printer', 'other') then
    raise exception 'De hardwarecategorie is ongeldig.';
  end if;
  if p_inventory is null or jsonb_typeof(p_inventory) <> 'object' or pg_column_size(p_inventory) > 750000 then
    raise exception 'De hardwaregegevens zijn ongeldig.';
  end if;

  v_type := case p_category
    when 'laptop' then 'workstation'::public.component_type
    when 'desktop' then 'workstation'::public.component_type
    when 'server' then 'server'::public.component_type
    when 'virtual_machine' then 'virtual_machine'::public.component_type
    when 'network_switch' then 'switch'::public.component_type
    when 'router' then 'router'::public.component_type
    when 'firewall' then 'firewall'::public.component_type
    when 'nas' then 'storage'::public.component_type
    when 'access_point' then 'access_point'::public.component_type
    else 'other'::public.component_type
  end;
  v_hostname := nullif(trim(p_inventory #>> '{system,hostname}'), '');

  insert into public.components (org_id, name, type, hostname, vendor, model, os_or_version, is_demo)
  values (
    p_org_id, trim(p_name), v_type, v_hostname,
    nullif(trim(p_inventory #>> '{system,manufacturer}'), ''),
    nullif(trim(p_inventory #>> '{system,model}'), ''),
    nullif(trim(p_inventory #>> '{system,operatingSystem}'), ''),
    false
  ) returning id into v_component_id;

  insert into public.hardware_inventory (org_id, component_id, category, source, inventory)
  values (p_org_id, v_component_id, p_category, 'manual', p_inventory);
  return v_component_id;
end $$;

create function public.save_agent_hardware(
  p_org_id uuid,
  p_agent_uid uuid,
  p_agent_version text,
  p_category text,
  p_inventory jsonb,
  p_software jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_agent_id uuid;
  v_component_id uuid;
  v_enabled boolean;
  v_name text;
  v_type public.component_type;
  v_hostname text;
  v_mac text;
  v_os text;
  v_software_count integer;
begin
  if auth.uid() is null or not app.has_role(p_org_id, array['admin'::public.member_role, 'engineer'::public.member_role]) then
    raise exception 'Je hebt geen rechten om hardware te synchroniseren.';
  end if;
  if p_agent_uid is null or p_agent_version is null or char_length(p_agent_version) > 40 then
    raise exception 'De agentidentificatie is ongeldig.';
  end if;
  if p_category is null or p_category not in ('laptop', 'desktop', 'server', 'virtual_machine', 'network_switch',
                        'router', 'firewall', 'nas', 'access_point', 'printer', 'other') then
    raise exception 'De hardwarecategorie is ongeldig.';
  end if;
  if p_inventory is null or jsonb_typeof(p_inventory) <> 'object'
     or p_software is null or jsonb_typeof(p_software) <> 'array'
     or jsonb_array_length(p_software) > 2000
     or pg_column_size(p_inventory) > 750000
     or pg_column_size(p_software) > 750000 then
    raise exception 'De inventarisgegevens zijn ongeldig of te groot.';
  end if;
  v_hostname := nullif(trim(p_inventory #>> '{system,hostname}'), '');
  if v_hostname is null or char_length(v_hostname) > 120 then
    raise exception 'De computernaam ontbreekt of is ongeldig.';
  end if;

  select id, component_id, enabled into v_agent_id, v_component_id, v_enabled
  from public.hardware_agents
  where org_id = p_org_id and agent_uid = p_agent_uid
  for update;
  if v_agent_id is not null and not v_enabled then
    raise exception 'Deze agent is uitgeschakeld. Registreer hem opnieuw via een beheerder.';
  end if;

  v_type := case p_category
    when 'laptop' then 'workstation'::public.component_type
    when 'desktop' then 'workstation'::public.component_type
    when 'server' then 'server'::public.component_type
    when 'virtual_machine' then 'virtual_machine'::public.component_type
    when 'network_switch' then 'switch'::public.component_type
    when 'router' then 'router'::public.component_type
    when 'firewall' then 'firewall'::public.component_type
    when 'nas' then 'storage'::public.component_type
    when 'access_point' then 'access_point'::public.component_type
    else 'other'::public.component_type
  end;
  v_mac := nullif(trim(p_inventory #>> '{network,0,macAddress}'), '');
  v_os := nullif(concat_ws(' ', nullif(trim(p_inventory #>> '{system,operatingSystem}'), ''),
                                  nullif(trim(p_inventory #>> '{system,osVersion}'), '')), '');

  if v_component_id is null then
    v_name := left(v_hostname, 80) || ' (NEXORA ' || left(p_agent_uid::text, 8) || ')';
    insert into public.components (org_id, name, type, hostname, mac_address, vendor, model, os_or_version, is_demo, monitoring_source)
    values (
      p_org_id, v_name, v_type, v_hostname, v_mac,
      nullif(trim(p_inventory #>> '{system,manufacturer}'), ''),
      nullif(trim(p_inventory #>> '{system,model}'), ''),
      v_os, false, 'integration'
    ) returning id into v_component_id;
  else
    update public.components set
      type = v_type,
      hostname = v_hostname,
      mac_address = v_mac,
      vendor = nullif(trim(p_inventory #>> '{system,manufacturer}'), ''),
      model = nullif(trim(p_inventory #>> '{system,model}'), ''),
      os_or_version = v_os,
      status = 'active',
      last_seen_at = now(),
      monitoring_source = 'integration'
    where id = v_component_id and org_id = p_org_id;
  end if;

  if v_agent_id is null then
    insert into public.hardware_agents (org_id, agent_uid, component_id, version)
    values (p_org_id, p_agent_uid, v_component_id, p_agent_version)
    returning id into v_agent_id;
  else
    update public.hardware_agents set version = p_agent_version, last_seen_at = now()
    where id = v_agent_id;
  end if;

  insert into public.hardware_inventory (org_id, component_id, agent_id, category, source, inventory, last_scanned_at)
  values (p_org_id, v_component_id, v_agent_id, p_category, 'agent', p_inventory, now())
  on conflict (component_id) do update set
    agent_id = excluded.agent_id, category = excluded.category, source = excluded.source,
    inventory = excluded.inventory, last_scanned_at = excluded.last_scanned_at;

  delete from public.software_inventory where org_id = p_org_id and component_id = v_component_id;
  insert into public.software_inventory (
    org_id, component_id, name, publisher, version, install_date, install_location, category
  )
  select p_org_id, v_component_id,
         left(trim(item->>'name'), 300),
         nullif(left(trim(item->>'publisher'), 300), ''),
         nullif(left(trim(item->>'version'), 120), ''),
         nullif(left(trim(item->>'installDate'), 40), ''),
         nullif(left(trim(item->>'installLocation'), 1000), ''),
         nullif(left(trim(item->>'category'), 120), '')
  from jsonb_array_elements(p_software) as item
  where nullif(trim(item->>'name'), '') is not null;

  v_software_count := (select count(*) from public.software_inventory where org_id = p_org_id and component_id = v_component_id);
  insert into public.inventory_scans (org_id, component_id, agent_id, source, software_count, warnings)
  values (p_org_id, v_component_id, v_agent_id, 'agent', v_software_count, coalesce(p_inventory->'warnings', '[]'::jsonb));
  return v_component_id;
end $$;

create function public.deactivate_hardware_agent(p_org_id uuid, p_agent_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_agent_id uuid;
begin
  if auth.uid() is null or not app.has_role(p_org_id, array['admin'::public.member_role, 'engineer'::public.member_role]) then
    raise exception 'Je hebt geen rechten om deze agent uit te schakelen.';
  end if;
  update public.hardware_agents set enabled = false
  where id = p_agent_id and org_id = p_org_id
  returning id into v_agent_id;
  if v_agent_id is null then raise exception 'Agent niet gevonden.'; end if;
  return v_agent_id;
end $$;

revoke all on function public.create_manual_hardware(uuid, text, text, jsonb) from public, anon;
revoke all on function public.save_agent_hardware(uuid, uuid, text, text, jsonb, jsonb) from public, anon;
revoke all on function public.deactivate_hardware_agent(uuid, uuid) from public, anon;
grant execute on function public.create_manual_hardware(uuid, text, text, jsonb) to authenticated;
grant execute on function public.save_agent_hardware(uuid, uuid, text, text, jsonb, jsonb) to authenticated;
grant execute on function public.deactivate_hardware_agent(uuid, uuid) to authenticated;
