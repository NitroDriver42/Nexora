create function public.activate_hardware_agent(p_org_id uuid, p_agent_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_agent_id uuid;
begin
  if auth.uid() is null or not app.has_role(p_org_id, array['admin'::public.member_role, 'engineer'::public.member_role]) then
    raise exception 'Je hebt geen rechten om deze agent in te schakelen.';
  end if;
  update public.hardware_agents set enabled = true
  where id = p_agent_id and org_id = p_org_id
  returning id into v_agent_id;
  if v_agent_id is null then raise exception 'Agent niet gevonden.'; end if;
  insert into public.infrastructure_events (org_id, component_id, event_type, severity, source, message)
  select p_org_id, component_id, 'configuration_changed', 'info', 'manual', 'Lokale NEXORA-agent is ingeschakeld.'
  from public.hardware_agents where id = v_agent_id and org_id = p_org_id;
  return v_agent_id;
end $$;

create or replace function public.deactivate_hardware_agent(p_org_id uuid, p_agent_id uuid) returns uuid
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
  insert into public.infrastructure_events (org_id, component_id, event_type, severity, source, message)
  select p_org_id, component_id, 'configuration_changed', 'warning', 'manual', 'Lokale NEXORA-agent is uitgeschakeld.'
  from public.hardware_agents where id = v_agent_id and org_id = p_org_id;
  return v_agent_id;
end $$;

revoke all on function public.activate_hardware_agent(uuid, uuid) from public, anon;
revoke all on function public.deactivate_hardware_agent(uuid, uuid) from public, anon;
grant execute on function public.activate_hardware_agent(uuid, uuid) to authenticated;
grant execute on function public.deactivate_hardware_agent(uuid, uuid) to authenticated;
