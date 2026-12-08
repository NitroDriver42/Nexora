-- =====================================================================
-- NEXORA Core 1.0 - Supabase / PostgreSQL schema
-- Plak dit bestand in de Supabase SQL Editor (of draai het als migratie).
-- Bevat: tabellen, multi-tenant RLS, rollen, auditlog, impactanalyse,
-- regelgebaseerde risico's en een demo-seed.
-- Rollen: admin (alles), engineer (data bewerken), viewer (alleen lezen).
-- =====================================================================

create schema if not exists app;                 -- niet via de API ontsloten
grant usage on schema app to authenticated;

-- ---------- Enums ----------------------------------------------------
create type public.member_role      as enum ('admin','engineer','viewer');
create type public.component_type   as enum ('application','server','database','cloud_service','firewall','network','workstation','other');
create type public.criticality      as enum ('normal','high','critical');
create type public.component_status as enum ('active','maintenance','retired');
create type public.risk_priority    as enum ('normal','high','critical');
create type public.risk_status      as enum ('open','in_progress','resolved','accepted');
create type public.risk_source      as enum ('manual','rule','ai');

-- ---------- Tabellen -------------------------------------------------
create table public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 2 and 100),
  settings   jsonb not null default '{"spof_threshold":4,"cert_warn_days":30,"rule_outdated":true,"rule_no_owner":true,"rule_spof":true}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id         uuid primary key references auth.users on delete cascade,
  full_name  text,
  created_at timestamptz not null default now()
);

create table public.memberships (
  org_id     uuid not null references public.organizations on delete cascade,
  user_id    uuid not null references public.profiles on delete cascade,
  role       public.member_role not null default 'viewer',
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index on public.memberships (user_id);

create table public.components (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations on delete cascade,
  name             text not null check (char_length(name) between 1 and 120),
  type             public.component_type not null,
  hostname         text,
  ip_address       inet,
  os_or_version    text,
  location         text,
  description      text,
  criticality      public.criticality not null default 'normal',
  owner_name       text,
  owner_user_id    uuid references public.profiles on delete set null,
  status           public.component_status not null default 'active',
  is_outdated      boolean not null default false,
  cert_expires_on  date,
  documentation_url text,
  pos_x            numeric,                     -- positie op de topologiekaart
  pos_y            numeric,
  is_demo          boolean not null default false,
  created_by       uuid references public.profiles on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (org_id, name),
  unique (id, org_id)                           -- nodig voor tenant-veilige foreign keys
);
create index on public.components (org_id, type);

-- "component_id hangt af van depends_on_id"
create table public.dependencies (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations on delete cascade,
  component_id  uuid not null,
  depends_on_id uuid not null,
  note          text,
  created_at    timestamptz not null default now(),
  foreign key (component_id,  org_id) references public.components (id, org_id) on delete cascade,
  foreign key (depends_on_id, org_id) references public.components (id, org_id) on delete cascade,
  check (component_id <> depends_on_id),
  unique (component_id, depends_on_id)
);
create index on public.dependencies (org_id);
create index on public.dependencies (depends_on_id);

create table public.risks (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations on delete cascade,
  component_id   uuid,
  title          text not null check (char_length(title) between 1 and 200),
  description    text,
  priority       public.risk_priority not null default 'normal',
  status         public.risk_status not null default 'open',
  source         public.risk_source not null default 'manual',
  recommendation text,
  rule_key       text,
  created_by     uuid references public.profiles on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
create index on public.risks (org_id, status);
create unique index on public.risks (org_id, component_id, rule_key) where source = 'rule';

-- Auditlog: bewust zonder foreign key, zodat historie blijft bestaan.
create table public.audit_log (
  id         bigint generated always as identity primary key,
  org_id     uuid not null,
  user_id    uuid,
  action     text not null,                     -- INSERT / UPDATE / DELETE
  table_name text not null,
  record_id  uuid,
  old_data   jsonb,
  new_data   jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_log (org_id, created_at desc);

-- Feedback op AI-antwoorden (AI-niveau 3: leren van feedback)
create table public.ai_feedback (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles on delete cascade,
  question   text not null,
  answer     text not null,
  rating     smallint not null check (rating in (-1, 1)),
  created_at timestamptz not null default now()
);

-- ---------- Hulpfuncties (schema app) --------------------------------
create function app.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
                 where m.org_id = p_org and m.user_id = (select auth.uid()));
$$;

create function app.has_role(p_org uuid, p_roles public.member_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
                 where m.org_id = p_org and m.user_id = (select auth.uid())
                   and m.role = any (p_roles));
$$;

create function app.shares_org(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships a
                 join public.memberships b on a.org_id = b.org_id
                 where a.user_id = (select auth.uid()) and b.user_id = p_user);
$$;

create function app.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

create function app.audit_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into public.audit_log (org_id, user_id, action, table_name, record_id, old_data, new_data)
  values (
    coalesce((r->>'org_id')::uuid, (r->>'id')::uuid),   -- organizations heeft alleen id
    auth.uid(), tg_op, tg_table_name, nullif(r->>'id','')::uuid,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Voorkom dat een organisatie zonder beheerder achterblijft.
create function app.keep_one_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin')
     and exists (select 1 from public.organizations where id = old.org_id)
     and not exists (select 1 from public.memberships
                     where org_id = old.org_id and role = 'admin' and user_id <> old.user_id) then
    raise exception 'Een organisatie moet minstens een beheerder houden.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Profiel automatisch aanmaken bij registratie
create function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- ---------- Triggers -------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['organizations','components','risks'] loop
    execute format('create trigger touch before update on public.%I for each row execute function app.touch_updated_at()', t);
  end loop;
  foreach t in array array['organizations','memberships','components','dependencies','risks'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit_trigger()', t);
  end loop;
end $$;

create trigger keep_one_admin before update or delete on public.memberships
  for each row execute function app.keep_one_admin();

-- ---------- Row Level Security ---------------------------------------
alter table public.organizations enable row level security;
alter table public.profiles      enable row level security;
alter table public.memberships   enable row level security;
alter table public.components    enable row level security;
alter table public.dependencies  enable row level security;
alter table public.risks         enable row level security;
alter table public.audit_log     enable row level security;
alter table public.ai_feedback   enable row level security;

create policy org_select on public.organizations for select to authenticated
  using (app.is_member(id));
create policy org_update on public.organizations for update to authenticated
  using (app.has_role(id, '{admin}')) with check (app.has_role(id, '{admin}'));

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or app.shares_org(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy members_select on public.memberships for select to authenticated
  using (app.is_member(org_id));
create policy members_insert on public.memberships for insert to authenticated
  with check (app.has_role(org_id, '{admin}'));
create policy members_update on public.memberships for update to authenticated
  using (app.has_role(org_id, '{admin}')) with check (app.has_role(org_id, '{admin}'));
create policy members_delete on public.memberships for delete to authenticated
  using (app.has_role(org_id, '{admin}'));

do $$ declare t text; begin
  foreach t in array array['components','dependencies','risks'] loop
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using (app.is_member(org_id))', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check (app.has_role(org_id, ''{admin,engineer}''))', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using (app.has_role(org_id, ''{admin,engineer}'')) with check (app.has_role(org_id, ''{admin,engineer}''))', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated using (app.has_role(org_id, ''{admin,engineer}''))', t);
  end loop;
end $$;

create policy audit_select on public.audit_log for select to authenticated
  using (app.has_role(org_id, '{admin,engineer}'));            -- schrijven kan alleen via triggers

create policy feedback_select on public.ai_feedback for select to authenticated
  using (user_id = (select auth.uid()) and app.is_member(org_id));
create policy feedback_insert on public.ai_feedback for insert to authenticated
  with check (user_id = (select auth.uid()) and app.is_member(org_id));

-- Geen toegang voor anonieme gebruikers
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- ---------- Impactanalyse --------------------------------------------
-- Alle componenten die direct of indirect afhankelijk zijn van p_component.
-- security invoker: RLS blijft gelden, je ziet alleen je eigen organisatie.
create function public.impact_of(p_component uuid)
returns table (component_id uuid, depth int)
language sql stable security invoker set search_path = '' as $$
  with recursive r as (
    select d.component_id, 1 as depth, array[d.component_id] as path
    from public.dependencies d where d.depends_on_id = p_component
    union all
    select d.component_id, r.depth + 1, r.path || d.component_id
    from public.dependencies d join r on d.depends_on_id = r.component_id
    where d.component_id <> all (r.path)                       -- beveiliging tegen cycli
  )
  select r.component_id, min(r.depth)::int from r
  where r.component_id <> p_component group by r.component_id;
$$;

-- ---------- Regelgebaseerde risico's (zelfde regels als het prototype) --
create view public.risk_findings with (security_invoker = on) as
  select c.org_id, c.id as component_id, 'outdated'::text as rule_key,
         'high'::public.risk_priority as priority,
         'Verouderde software'::text as title,
         c.name || ' draait op verouderde of niet-ondersteunde software.' as description,
         'Plan een upgrade in het eerstvolgende onderhoudsvenster.'::text as recommendation
  from public.components c join public.organizations o on o.id = c.org_id
  where c.is_outdated and c.status <> 'retired'
    and coalesce((o.settings->>'rule_outdated')::boolean, true)
  union all
  select c.org_id, c.id, 'no_owner', 'high'::public.risk_priority, 'Geen eigenaar',
         c.name || ' heeft geen verantwoordelijke.', 'Wijs een eigenaar toe.'
  from public.components c join public.organizations o on o.id = c.org_id
  where c.owner_name is null and c.owner_user_id is null and c.status <> 'retired'
    and coalesce((o.settings->>'rule_no_owner')::boolean, true)
  union all
  select c.org_id, c.id, 'cert_expiry',
         (case when c.cert_expires_on - current_date <= 14 then 'critical' else 'high' end)::public.risk_priority,
         'Certificaat verloopt over ' || (c.cert_expires_on - current_date) || ' dagen',
         'Het certificaat van ' || c.name || ' verloopt op ' || c.cert_expires_on || '.',
         'Vernieuw het certificaat op tijd.'
  from public.components c join public.organizations o on o.id = c.org_id
  where c.cert_expires_on is not null
    and c.cert_expires_on - current_date <= coalesce((o.settings->>'cert_warn_days')::int, 30)
  union all
  select c.org_id, c.id, 'spof',
         (case when i.n >= 7 then 'critical' else 'high' end)::public.risk_priority,
         'Mogelijk single point of failure',
         i.n || ' componenten zijn direct of indirect afhankelijk van ' || c.name || '.',
         'Onderzoek redundantie of een failover-optie.'
  from public.components c join public.organizations o on o.id = c.org_id
  cross join lateral (select count(*) as n from public.impact_of(c.id)) i
  where coalesce((o.settings->>'rule_spof')::boolean, true)
    and i.n >= coalesce((o.settings->>'spof_threshold')::int, 4);

-- ---------- RPC's -----------------------------------------------------
create function public.create_organization(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Niet ingelogd'; end if;
  insert into public.organizations (name) values (p_name) returning id into v;
  insert into public.memberships (org_id, user_id, role) values (v, auth.uid(), 'admin');
  return v;
end $$;

create function public.add_member_by_email(p_org uuid, p_email text, p_role public.member_role)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not app.has_role(p_org, '{admin}') then raise exception 'Alleen beheerders mogen leden toevoegen'; end if;
  select id into v from auth.users where lower(email) = lower(p_email);
  if v is null then raise exception 'Geen gebruiker met dit e-mailadres. Laat de persoon zich eerst registreren.'; end if;
  insert into public.memberships (org_id, user_id, role) values (p_org, v, p_role)
  on conflict (org_id, user_id) do update set role = excluded.role;
end $$;

-- Fictieve demo-omgeving (zelfde data als de testversie). Alleen beheerders.
create function public.seed_demo_environment(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_role(p_org, '{admin}') then raise exception 'Alleen beheerders mogen demodata laden'; end if;

  insert into public.components (org_id, name, type, os_or_version, criticality, owner_name, is_outdated, cert_expires_on, pos_x, pos_y, is_demo)
  select p_org, v.n, v.t::public.component_type, v.ver, v.k::public.criticality, v.o, v.old, current_date + v.cert, v.x, v.y, true
  from (values
    ('ERP-applicatie','application','v 8.2','critical','Finance IT',false,null::int,95,70),
    ('Webportaal','application','v 3.1','high','Webteam',false,14,95,150),
    ('Intranet','application','v 5.0','normal','Communicatie',false,null,95,230),
    ('Mailrelay','application','v 2.4','high','IT-beheer',false,null,95,310),
    ('SRV-APP-01','server','Ubuntu 22.04','critical','IT-beheer',false,null,285,70),
    ('SRV-APP-02','server','Windows Server 2016','high',null::text,true,null,285,190),
    ('ERP-database','database','PostgreSQL 13','critical','Finance IT',false,null,475,100),
    ('SRV-DB-01','server','Debian 11','critical','IT-beheer',false,null,475,210),
    ('Azure Backup','cloud_service','Standard','high','IT-beheer',false,null,475,320),
    ('FW-01 (Cisco)','firewall','Firmware 9.14','critical','Netwerkteam',true,null,665,210),
    ('WS-ADM-01','workstation','Windows 11','normal','IT-beheer',false,null,665,320)
  ) as v(n, t, ver, k, o, old, cert, x, y)
  on conflict (org_id, name) do nothing;

  insert into public.dependencies (org_id, component_id, depends_on_id)
  select p_org, a.id, b.id
  from (values
    ('ERP-applicatie','SRV-APP-01'),('Webportaal','SRV-APP-02'),('Intranet','SRV-APP-02'),
    ('Mailrelay','SRV-APP-02'),('SRV-APP-01','ERP-database'),('SRV-APP-02','ERP-database'),
    ('ERP-database','SRV-DB-01'),('SRV-DB-01','FW-01 (Cisco)'),('Azure Backup','SRV-DB-01'),
    ('WS-ADM-01','FW-01 (Cisco)')
  ) as v(a_name, b_name)
  join public.components a on a.org_id = p_org and a.name = v.a_name
  join public.components b on b.org_id = p_org and b.name = v.b_name
  on conflict (component_id, depends_on_id) do nothing;
end $$;

-- ---------- Rechten op functies en views -----------------------------
grant select, insert, update, delete on public.components, public.dependencies, public.risks to authenticated;
grant select, update on public.organizations to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.memberships to authenticated;
grant select on public.audit_log, public.risk_findings to authenticated;
grant select, insert on public.ai_feedback to authenticated;

revoke execute on function public.impact_of(uuid), public.create_organization(text),
  public.add_member_by_email(uuid, text, public.member_role), public.seed_demo_environment(uuid) from public, anon;
grant execute on function public.impact_of(uuid), public.create_organization(text),
  public.add_member_by_email(uuid, text, public.member_role), public.seed_demo_environment(uuid) to authenticated;

-- ---------- Voorbeeldgebruik vanuit Next.js (supabase-js) -------------
-- const { data: orgId } = await supabase.rpc('create_organization', { p_name: 'Mijn bedrijf' })
-- await supabase.rpc('seed_demo_environment', { p_org: orgId })
-- const { data } = await supabase.from('components').select('*').eq('org_id', orgId)
-- const { data: impact } = await supabase.rpc('impact_of', { p_component: componentId })
-- const { data: risks } = await supabase.from('risk_findings').select('*').eq('org_id', orgId)
