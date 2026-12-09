-- Fase 3: demo als sandbox-organisatie (ADR 0001).
-- Een demo-omgeving is een eigen organisatie (kind = 'demo') die hoort bij één productie-organisatie.
-- De organisatiegrens (RLS + samengestelde FK's op org_id) scheidt demo en productie dan per constructie.
--
-- Expand/contract: components.is_demo blijft voorlopig bestaan, maar wordt afgeleid van de organisatie.
-- Een latere migratie verwijdert de kolom en de tussentijdse triggers uit fase 2a.

-- ---------------------------------------------------------------------------
-- 1. Soort organisatie en koppeling naar de productie-organisatie
-- ---------------------------------------------------------------------------
alter table public.organizations
  add column kind text not null default 'production' check (kind in ('production', 'demo')),
  add column parent_id uuid references public.organizations(id) on delete cascade;
alter table public.organizations
  add constraint organizations_demo_has_parent check ((kind = 'demo') = (parent_id is not null));
create unique index organizations_one_demo_per_parent on public.organizations (parent_id) where parent_id is not null;

create function app.check_organization_parent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.organizations p where p.id = new.parent_id and p.kind = 'production'
  ) then
    raise exception 'Een demo-omgeving hoort bij een productie-organisatie.';
  end if;
  return new;
end $$;
create trigger organizations_parent_check before insert on public.organizations
  for each row execute function app.check_organization_parent();

create function app.prevent_organization_kind_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind is distinct from old.kind or new.parent_id is distinct from old.parent_id then
    raise exception 'Het soort organisatie (demo of productie) ligt vast.';
  end if;
  return new;
end $$;
create trigger organizations_kind_locked before update of kind, parent_id on public.organizations
  for each row execute function app.prevent_organization_kind_change();

-- ---------------------------------------------------------------------------
-- 2. Rechten: een demo-omgeving volgt het lidmaatschap (en de rol) van de productie-organisatie
-- ---------------------------------------------------------------------------
create function app.membership_org(p_org uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce((select o.parent_id from public.organizations o where o.id = p_org), p_org);
$$;

create or replace function app.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
                 where m.org_id = app.membership_org(p_org) and m.user_id = (select auth.uid()));
$$;

create or replace function app.has_role(p_org uuid, p_roles public.member_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
                 where m.org_id = app.membership_org(p_org) and m.user_id = (select auth.uid())
                   and m.role = any (p_roles));
$$;

create function app.memberships_production_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.organizations o where o.id = new.org_id and o.kind = 'demo') then
    raise exception 'Leden van de demo-omgeving volgen de productie-organisatie. Voeg leden daar toe.';
  end if;
  return new;
end $$;
create trigger memberships_production_only before insert or update of org_id on public.memberships
  for each row execute function app.memberships_production_only();

-- ---------------------------------------------------------------------------
-- 3. is_demo wordt afgeleid van de organisatie (contract volgt later)
-- ---------------------------------------------------------------------------
create function app.derive_is_demo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.is_demo := exists (select 1 from public.organizations o where o.id = new.org_id and o.kind = 'demo');
  return new;
end $$;
create trigger components_derive_is_demo before insert on public.components
  for each row execute function app.derive_is_demo();

-- ---------------------------------------------------------------------------
-- 4. Bestaande demodata verhuizen naar een sandbox-organisatie per productie-organisatie
--    Verwijdert niets. Stopt bij gemengde koppelingen (die zijn sinds 2a niet meer te maken).
-- ---------------------------------------------------------------------------
do $$
declare
  v_mixed integer;
  v_org record;
  v_sandbox uuid;
  v_fk record;
begin
  select count(*) into v_mixed from (
    select 1 from public.dependencies d
      join public.components a on a.id = d.component_id
      join public.components b on b.id = d.depends_on_id
     where a.is_demo <> b.is_demo
    union all
    select 1 from public.topology_connections t
      join public.components a on a.id = t.source_component_id
      join public.components b on b.id = t.target_component_id
     where a.is_demo <> b.is_demo
  ) mixed;
  if v_mixed > 0 then
    raise exception 'Fase 3-migratie gestopt: % koppeling(en) tussen demo- en productieapparaten. Ruim die eerst op (controlequery: docs/audit/2026-12-08-fase-0-1-audit.md, paragraaf 11). Er is niets gewijzigd.', v_mixed;
  end if;

  if not exists (select 1 from public.components where is_demo) then
    return;
  end if;

  -- Samengestelde FK's (kolom, org_id) tijdelijk los, zodat org_id per rij kan verhuizen.
  -- Ze komen ongewijzigd terug en worden dan opnieuw gevalideerd: mist er iets, dan faalt de migratie.
  create temp table phase3_fks on commit drop as
    select conrelid::regclass::text as tbl, conname, pg_get_constraintdef(oid) as def
      from pg_constraint
     where contype = 'f' and connamespace = 'public'::regnamespace
       and confrelid in ('public.components'::regclass, 'public.hardware_agents'::regclass);
  for v_fk in select * from phase3_fks loop
    execute format('alter table %s drop constraint %I', v_fk.tbl, v_fk.conname);
  end loop;

  create temp table phase3_moved (component_id uuid primary key, sandbox uuid not null) on commit drop;
  for v_org in
    select o.id, o.name, o.settings from public.organizations o
     where exists (select 1 from public.components c where c.org_id = o.id and c.is_demo)
  loop
    insert into public.organizations (name, kind, parent_id, settings)
    values (left(v_org.name, 93) || ' (demo)', 'demo', v_org.id, v_org.settings)
    returning id into v_sandbox;
    insert into phase3_moved select c.id, v_sandbox from public.components c where c.org_id = v_org.id and c.is_demo;
  end loop;

  update public.components t set org_id = m.sandbox from phase3_moved m where t.id = m.component_id;
  update public.dependencies t set org_id = m.sandbox from phase3_moved m where t.component_id = m.component_id;
  update public.topology_connections t set org_id = m.sandbox from phase3_moved m where t.source_component_id = m.component_id;
  update public.component_workloads t set org_id = m.sandbox from phase3_moved m where t.component_id = m.component_id;
  update public.metric_samples t set org_id = m.sandbox from phase3_moved m where t.component_id = m.component_id;
  update public.infrastructure_events t set org_id = m.sandbox from phase3_moved m where t.component_id = m.component_id;
  update public.risks t set org_id = m.sandbox from phase3_moved m where t.component_id = m.component_id;
  update public.hardware_agents t set org_id = m.sandbox from phase3_moved m where t.component_id = m.component_id;
  update public.hardware_inventory t set org_id = m.sandbox from phase3_moved m where t.component_id = m.component_id;
  update public.software_inventory t set org_id = m.sandbox from phase3_moved m where t.component_id = m.component_id;
  update public.inventory_scans t set org_id = m.sandbox from phase3_moved m where t.component_id = m.component_id;
  update public.automation_tasks t set org_id = m.sandbox from phase3_moved m where t.component_id = m.component_id;
  -- Demosignalen zonder apparaat horen ook in de sandbox.
  update public.infrastructure_events e set org_id = s.id
    from public.organizations s
   where s.parent_id = e.org_id and e.component_id is null and e.source = 'demo';

  -- Verhuisde taken wijzen nog naar regels van de productie-organisatie: koppel ze aan de regels van de sandbox.
  insert into public.automation_rules (org_id, name, trigger_key, action_key, params, requires_approval, enabled)
  select distinct t.org_id, r.name, r.trigger_key, r.action_key, r.params, r.requires_approval, r.enabled
    from public.automation_tasks t join public.automation_rules r on r.id = t.rule_id
   where r.org_id <> t.org_id
  on conflict (org_id, trigger_key, action_key) do nothing;
  update public.automation_tasks t set rule_id = s.id
    from public.automation_rules r, public.automation_rules s
   where r.id = t.rule_id and r.org_id <> t.org_id
     and s.org_id = t.org_id and s.trigger_key = r.trigger_key and s.action_key = r.action_key;

  for v_fk in select * from phase3_fks loop
    execute format('alter table %s add constraint %I %s', v_fk.tbl, v_fk.conname, v_fk.def);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Taken en regels in dezelfde organisatie afdwingen; org_id ligt vast na aanmaak
-- ---------------------------------------------------------------------------
alter table public.automation_rules add constraint automation_rules_id_org_id_key unique (id, org_id);
alter table public.automation_tasks drop constraint automation_tasks_rule_id_fkey;
alter table public.automation_tasks
  add constraint automation_tasks_rule_id_org_id_fkey foreign key (rule_id, org_id)
  references public.automation_rules (id, org_id) on delete cascade;

create function app.prevent_org_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.org_id is distinct from old.org_id then
    raise exception 'Een record kan niet naar een andere organisatie of omgeving worden verplaatst.';
  end if;
  return new;
end $$;

do $$
declare v_table text;
begin
  for v_table in
    select c.table_name from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'public' and c.column_name = 'org_id' and t.table_type = 'BASE TABLE'
  loop
    execute format('create trigger org_id_locked before update of org_id on public.%I for each row execute function app.prevent_org_change()', v_table);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Demo-functies alleen in een demo-omgeving; agentgegevens (echte apparaten) alleen in productie
-- ---------------------------------------------------------------------------
create function app.assert_demo_org(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.organizations o where o.id = p_org and o.kind = 'demo') then
    raise exception 'Dit kan alleen in de demo-omgeving.';
  end if;
end $$;

create function app.assert_production_org(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.organizations o where o.id = p_org and o.kind = 'production') then
    raise exception 'Echte apparaten worden alleen in de productieomgeving geregistreerd. Schakel naar Productie.';
  end if;
end $$;

alter function public.seed_demo_environment(uuid) set schema app;
alter function app.seed_demo_environment(uuid) rename to seed_demo_environment_impl;
create function public.seed_demo_environment(p_org uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform app.assert_demo_org(p_org);
  perform app.enforce_rate_limit('seed_demo_environment', coalesce(auth.uid()::text, 'anoniem') || ':' || p_org, 6, 3600);
  perform app.seed_demo_environment_impl(p_org);
end $$;

create or replace function public.seed_demo_telemetry(p_org uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform app.assert_demo_org(p_org);
  perform app.enforce_rate_limit('seed_demo_telemetry', coalesce(auth.uid()::text, 'anoniem') || ':' || p_org, 6, 3600);
  perform app.seed_demo_telemetry_impl(p_org);
end $$;

create or replace function public.simulate_discovery(p_org uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform app.assert_demo_org(p_org);
  perform app.enforce_rate_limit('simulate_discovery', coalesce(auth.uid()::text, 'anoniem') || ':' || p_org, 30, 3600);
  perform app.simulate_discovery_impl(p_org);
end $$;

alter function public.save_agent_hardware(uuid, uuid, text, text, jsonb, jsonb) set schema app;
alter function app.save_agent_hardware(uuid, uuid, text, text, jsonb, jsonb) rename to save_agent_hardware_impl;
create function public.save_agent_hardware(p_org_id uuid, p_agent_uid uuid, p_agent_version text, p_category text, p_inventory jsonb, p_software jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
begin
  perform app.assert_production_org(p_org_id);
  return app.save_agent_hardware_impl(p_org_id, p_agent_uid, p_agent_version, p_category, p_inventory, p_software);
end $$;

-- Maakt (of geeft) de demo-omgeving van een productie-organisatie, met demodata en telemetrie.
create function public.create_demo_organization(p_org uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_name text;
begin
  if auth.uid() is null or not app.has_role(p_org, array['admin'::public.member_role]) then
    raise exception 'Alleen beheerders mogen een demo-omgeving aanmaken.';
  end if;
  select o.id into v from public.organizations o where o.parent_id = p_org;
  if v is not null then return v; end if;
  select o.name into v_name from public.organizations o where o.id = p_org and o.kind = 'production';
  if v_name is null then raise exception 'Een demo-omgeving hoort bij een productie-organisatie.'; end if;
  perform app.enforce_rate_limit('create_demo_organization', auth.uid()::text || ':' || p_org, 6, 3600);
  insert into public.organizations (name, kind, parent_id) values (left(v_name, 93) || ' (demo)', 'demo', p_org)
  returning id into v;
  perform app.seed_demo_environment_impl(v);
  perform app.seed_demo_telemetry_impl(v);
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Topologie: het apparaat komt in de organisatie die de app meegeeft (productie of demo),
--    niet meer stilzwijgend in de eerste organisatie van de gebruiker. is_demo volgt de organisatie.
-- ---------------------------------------------------------------------------
create or replace function app.create_topology_component(p_payload jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
as $$
declare
  v_org_id uuid;
  v_component_id uuid;
  v_connection jsonb;
  v_workload jsonb;
  v_target_id uuid;
begin
  -- orgId uit de app; zonder orgId (oude aanroep) de eerste organisatie, zoals voorheen.
  v_org_id := coalesce(
    nullif(p_payload->>'orgId','')::uuid,
    (select m.org_id from public.memberships m where m.user_id = auth.uid() order by m.created_at limit 1));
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
    status, criticality, vendor, model, os_or_version, owner_name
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
    nullif(p_payload->>'owner','')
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


-- Eén AI-quotum per productie-organisatie: de demo-schakelaar verdubbelt het niet.
create or replace function app.consume_ai_quota(p_org_id uuid, p_limit integer default 30, p_window_minutes integer default 60)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_window timestamptz;
  v_requests integer;
begin
  if p_org_id is null or p_limit < 1 or p_window_minutes < 1 then
    raise exception 'Ongeldige quotaparameters';
  end if;
  if not app.is_member(p_org_id) then
    raise exception 'Geen toegang tot deze organisatie';
  end if;
  v_org := app.membership_org(p_org_id);
  v_window := date_trunc('minute', now()) - (extract(minute from now())::integer % p_window_minutes) * interval '1 minute';
  insert into public.ai_usage(org_id, window_start, requests)
  values (v_org, v_window, 1)
  on conflict (org_id, window_start)
  do update set requests = public.ai_usage.requests + 1
  where public.ai_usage.requests < p_limit
  returning requests into v_requests;
  return v_requests is not null;
end $$;

-- Rechten: wrappers en nieuwe functies alleen voor ingelogde gebruikers.
revoke all on function public.seed_demo_environment(uuid), public.save_agent_hardware(uuid, uuid, text, text, jsonb, jsonb),
  public.create_demo_organization(uuid) from public, anon;
grant execute on function public.seed_demo_environment(uuid), public.save_agent_hardware(uuid, uuid, text, text, jsonb, jsonb),
  public.create_demo_organization(uuid) to authenticated;
revoke all on function app.assert_demo_org(uuid), app.assert_production_org(uuid), app.membership_org(uuid) from public, anon;
grant execute on function app.assert_demo_org(uuid), app.assert_production_org(uuid), app.membership_org(uuid) to authenticated;

-- Terugdraaien (in een nieuwe migratie; verhuisde demodata blijft dan in de sandbox staan):
--   drop function public.create_demo_organization(uuid);
--   drop function public.save_agent_hardware(...); alter function app.save_agent_hardware_impl(...) rename/set schema public (idem seed_demo_environment_impl);
--   herstel de 2b-wrappers van seed_demo_telemetry en simulate_discovery;
--   drop trigger org_id_locked op alle tenanttabellen; drop function app.prevent_org_change();
--   herstel automation_tasks_rule_id_fkey (rule_id) en drop automation_rules_id_org_id_key;
--   drop trigger components_derive_is_demo, memberships_production_only, organizations_kind_locked, organizations_parent_check;
--   herstel app.is_member/app.has_role zonder app.membership_org; drop function app.membership_org(uuid);
--   alter table public.organizations drop column parent_id, drop column kind (pas nadat sandboxdata is teruggezet).
