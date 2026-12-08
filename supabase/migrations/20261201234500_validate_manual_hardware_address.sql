create or replace function public.update_manual_hardware(
  p_org_id uuid,
  p_component_id uuid,
  p_name text,
  p_category text,
  p_inventory jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_type public.component_type;
  v_hostname text;
  v_ip text;
  v_mac text;
  v_os text;
begin
  if auth.uid() is null or not app.has_role(p_org_id, array['admin'::public.member_role, 'engineer'::public.member_role]) then
    raise exception 'Je hebt geen rechten om hardware te wijzigen.';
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
  v_ip := nullif(trim(p_inventory #>> '{system,managementIpAddress}'), '');
  v_mac := nullif(trim(p_inventory #>> '{network,0,macAddress}'), '');
  v_os := nullif(concat_ws(' ', nullif(trim(p_inventory #>> '{system,operatingSystem}'), ''),
                                  nullif(trim(p_inventory #>> '{system,osVersion}'), '')), '');

  if v_ip is not null then
    begin
      perform v_ip::inet;
    exception when others then
      raise exception 'Het beheer-IP-adres is ongeldig.';
    end;
  end if;
  if v_mac is not null and v_mac !~* '^(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}$' then
    raise exception 'Het MAC-adres is ongeldig.';
  end if;
  if not exists (
    select 1 from public.hardware_inventory
    where org_id = p_org_id and component_id = p_component_id and source = 'manual'
  ) then
    raise exception 'Handmatig geregistreerde hardware niet gevonden.';
  end if;

  update public.components set
    name = trim(p_name),
    type = v_type,
    hostname = v_hostname,
    ip_address = v_ip::inet,
    mac_address = v_mac,
    vendor = nullif(trim(p_inventory #>> '{system,manufacturer}'), ''),
    model = nullif(trim(p_inventory #>> '{system,model}'), ''),
    os_or_version = v_os
  where id = p_component_id and org_id = p_org_id;

  update public.hardware_inventory set category = p_category, inventory = p_inventory
  where org_id = p_org_id and component_id = p_component_id and source = 'manual';
  return p_component_id;
end $$;
