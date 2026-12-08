-- Phase 1: atomische aanmaak, AI-quota, beveiligde meetdata en retentie.

create table if not exists public.ai_usage (
  org_id uuid not null references public.organizations on delete cascade,
  window_start timestamptz not null,
  requests integer not null default 0 check (requests >= 0),
  primary key (org_id, window_start)
);

alter table public.ai_usage enable row level security;
create policy ai_usage_select on public.ai_usage for select to authenticated
  using (app.is_member(org_id));
revoke all on public.ai_usage from public, anon;
grant select on public.ai_usage to authenticated;

create or replace function app.consume_ai_quota(p_org_id uuid, p_limit integer default 30, p_window_minutes integer default 60)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_requests integer;
begin
  if p_org_id is null or p_limit < 1 or p_window_minutes < 1 then
    raise exception 'Ongeldige quotaparameters';
  end if;
  if not app.is_member(p_org_id) then
    raise exception 'Geen toegang tot deze organisatie';
  end if;
  v_window := date_trunc('minute', now()) - (extract(minute from now())::integer % p_window_minutes) * interval '1 minute';
  insert into public.ai_usage(org_id, window_start, requests)
  values (p_org_id, v_window, 1)
  on conflict (org_id, window_start)
  do update set requests = public.ai_usage.requests + 1
  where public.ai_usage.requests < p_limit
  returning requests into v_requests;
  return v_requests is not null;
end;
$$;

revoke all on function app.consume_ai_quota(uuid, integer, integer) from public, anon;
grant execute on function app.consume_ai_quota(uuid, integer, integer) to authenticated;

create or replace function app.create_topology_component(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_component_id uuid;
  v_connection jsonb;
  v_workload jsonb;
  v_target_id uuid;
begin
  v_org_id := (select m.org_id
               from public.memberships m
               where m.user_id = auth.uid()
               order by m.created_at
               limit 1);
  if v_org_id is null or not app.has_role(v_org_id, array['admin'::public.member_role,'engineer'::public.member_role]) then
    raise exception 'Alleen beheerders en engineers mogen apparaten aanmaken';
  end if;
  if jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Ongeldige payload';
  end if;
  if char_length(coalesce(p_payload->>'name','')) not between 1 and 120 then
    raise exception 'Ongeldige apparaatnaam';
  end if;

  insert into public.components (
    org_id, name, type, ip_address, hostname, mac_address, location, description,
    status, criticality, vendor, model, os_or_version, owner_name, is_demo
  ) values (
    v_org_id,
    p_payload->>'name',
    (p_payload->>'type')::public.component_type,
    nullif(p_payload->>'ipAddress','')::inet,
    nullif(p_payload->>'hostname',''),
    nullif(p_payload->>'macAddress','')::macaddr,
    nullif(p_payload->>'location',''),
    nullif(p_payload->>'description',''),
    coalesce(p_payload->>'status','active')::public.component_status,
    coalesce(p_payload->>'criticality','normal')::public.criticality,
    nullif(p_payload->>'vendor',''),
    nullif(p_payload->>'model',''),
    nullif(p_payload->>'version',''),
    nullif(p_payload->>'owner',''),
    coalesce((p_payload->>'isDemo')::boolean, false)
  )
  returning id into v_component_id;

  for v_connection in select * from jsonb_array_elements(coalesce(p_payload->'connections','[]'::jsonb))
  loop
    v_target_id := nullif(v_connection->>'targetId','')::uuid;
    if v_target_id is not null and v_target_id <> v_component_id then
      if not exists (select 1 from public.components c where c.org_id = v_org_id and c.id = v_target_id) then
        raise exception 'Een geselecteerd verbonden apparaat bestaat niet';
      end if;
      insert into public.topology_connections (
        org_id, source_component_id, target_component_id, kind, connection_type,
        source_interface, target_interface, label, vlan, subnet
      ) values (
        v_org_id, v_component_id, v_target_id,
        (v_connection->>'kind')::text,
        (v_connection->>'connectionType')::text,
        nullif(v_connection->>'sourceInterface',''),
        nullif(v_connection->>'targetInterface',''),
        nullif(v_connection->>'label',''),
        nullif(v_connection->>'vlan',''),
        nullif(v_connection->>'subnet','')::cidr
      );
    end if;
  end loop;

  for v_workload in select * from jsonb_array_elements(coalesce(p_payload->'workloads','[]'::jsonb))
  loop
    if char_length(coalesce(v_workload->>'name','')) between 1 and 120 then
      insert into public.component_workloads (
        org_id, component_id, kind, name, version, status, description, source
      ) values (
        v_org_id, v_component_id,
        v_workload->>'kind',
        v_workload->>'name',
        nullif(v_workload->>'version',''),
        v_workload->>'status',
        nullif(v_workload->>'description',''),
        'manual'
      );
    end if;
  end loop;

  insert into public.infrastructure_events (
    org_id, component_id, event_type, severity, message, source
  ) values (
    v_org_id, v_component_id, 'component_added', 'info',
    coalesce(p_payload->>'name','Apparaat') || ' is aan de infrastructuur toegevoegd.', 'manual'
  );

  return v_component_id;
end;
$$;

revoke all on function app.create_topology_component(jsonb) from public, anon;
grant execute on function app.create_topology_component(jsonb) to authenticated;

create index if not exists metric_samples_org_component_metric_time_idx
  on public.metric_samples (org_id, component_id, metric, recorded_at desc);
create index if not exists infrastructure_events_org_component_time_idx
  on public.infrastructure_events (org_id, component_id, created_at desc);

create or replace function app.purge_old_metrics(p_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_deleted integer;
begin
  if p_days < 1 then raise exception 'Bewaartermijn moet positief zijn'; end if;
  v_org_id := (select m.org_id
               from public.memberships m
               where m.user_id = auth.uid()
               order by m.created_at
               limit 1);
  if v_org_id is null or not app.has_role(v_org_id, array['admin'::public.member_role,'engineer'::public.member_role]) then
    raise exception 'Alleen beheerders en engineers mogen meetdata verwijderen';
  end if;
  delete from public.metric_samples
  where org_id = v_org_id
    and recorded_at < now() - make_interval(days => p_days);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function app.purge_old_metrics(integer) from public, anon;
grant execute on function app.purge_old_metrics(integer) to authenticated;
