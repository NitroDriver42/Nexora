-- NEXORA veilige, interne automatisering. Deze migratie wijzigt nooit externe systemen.

create type public.task_status as enum ('pending', 'applied', 'rejected');

alter table public.components add column if not exists discovered boolean not null default false;

create table public.automation_rules (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references public.organizations on delete cascade,
  name                text not null check (char_length(name) between 1 and 120),
  trigger_key         text not null check (trigger_key in ('no_owner', 'outdated', 'cert_expiry', 'spof', 'discovered')),
  action_key          text not null check (action_key in ('assign_owner', 'prepare_upgrade', 'renew_certificate', 'investigate_redundancy', 'accept_discovered')),
  params              jsonb not null default '{}'::jsonb,
  requires_approval   boolean not null default true,
  enabled             boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (org_id, trigger_key, action_key)
);
create index automation_rules_org_idx on public.automation_rules (org_id, enabled);

create table public.automation_tasks (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations on delete cascade,
  rule_id           uuid not null references public.automation_rules on delete cascade,
  component_id      uuid not null,
  action_key        text not null,
  title             text not null check (char_length(title) between 1 and 200),
  detail            text not null,
  payload           jsonb not null default '{}'::jsonb,
  status            public.task_status not null default 'pending',
  decided_by        uuid references public.profiles on delete set null,
  decided_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade,
  unique (org_id, rule_id, component_id)
);
create index automation_tasks_org_status_idx on public.automation_tasks (org_id, status, created_at desc);

alter table public.automation_rules enable row level security;
alter table public.automation_tasks enable row level security;

create policy automation_rules_select on public.automation_rules for select to authenticated
  using (app.is_member(org_id));
create policy automation_rules_insert on public.automation_rules for insert to authenticated
  with check (app.has_role(org_id, '{admin}'));
create policy automation_rules_update on public.automation_rules for update to authenticated
  using (app.has_role(org_id, '{admin}')) with check (app.has_role(org_id, '{admin}'));
create policy automation_rules_delete on public.automation_rules for delete to authenticated
  using (app.has_role(org_id, '{admin}'));
create policy automation_tasks_select on public.automation_tasks for select to authenticated
  using (app.is_member(org_id));

create trigger touch before update on public.automation_rules for each row execute function app.touch_updated_at();
create trigger touch before update on public.automation_tasks for each row execute function app.touch_updated_at();
create trigger audit after insert or update or delete on public.automation_rules for each row execute function app.audit_trigger();
create trigger audit after insert or update or delete on public.automation_tasks for each row execute function app.audit_trigger();

-- De regels worden ook aan reeds bestaande organisaties toegevoegd.
create function app.add_default_rules(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.automation_rules (org_id, name, trigger_key, action_key, params, requires_approval) values
    (p_org, 'Ontbrekende eigenaar laten beoordelen', 'no_owner', 'assign_owner', '{"owner":"IT-beheer"}'::jsonb, true),
    (p_org, 'Verouderde software laten plannen', 'outdated', 'prepare_upgrade', '{}'::jsonb, true),
    (p_org, 'Certificaatvernieuwing vastleggen', 'cert_expiry', 'renew_certificate', '{}'::jsonb, false),
    (p_org, 'Redundantieonderzoek vastleggen', 'spof', 'investigate_redundancy', '{}'::jsonb, false),
    (p_org, 'Nieuw ontdekt apparaat opnemen', 'discovered', 'accept_discovered', '{}'::jsonb, true)
  on conflict (org_id, trigger_key, action_key) do nothing;
end $$;

create function app.add_default_rules_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.add_default_rules(new.id);
  return new;
end $$;
create trigger automation_default_rules after insert on public.organizations
  for each row execute function app.add_default_rules_trigger();
select app.add_default_rules(id) from public.organizations;

create function app.enqueue_automation_tasks(p_org uuid, p_trigger text, p_component uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.automation_rules%rowtype;
  c public.components%rowtype;
  v_title text;
  v_detail text;
begin
  select * into c from public.components where id = p_component and org_id = p_org;
  if not found then return; end if;
  for r in select * from public.automation_rules where org_id = p_org and trigger_key = p_trigger and enabled loop
    v_title := case r.action_key
      when 'assign_owner' then 'Eigenaar toewijzen aan ' || c.name
      when 'prepare_upgrade' then 'Upgrade voorbereiden voor ' || c.name
      when 'renew_certificate' then 'Certificaatvernieuwing vastleggen voor ' || c.name
      when 'investigate_redundancy' then 'Redundantie onderzoeken voor ' || c.name
      when 'accept_discovered' then 'Nieuw ontdekt apparaat opnemen: ' || c.name
      else 'Automatiseringsvoorstel voor ' || c.name end;
    v_detail := case r.action_key
      when 'assign_owner' then 'Er is geen eigenaar geregistreerd. De voorgestelde eigenaar is ' || coalesce(r.params->>'owner', 'IT-beheer') || '.'
      when 'prepare_upgrade' then 'Het apparaat is als verouderd gemarkeerd. Het voorstel zet het in onderhoud en legt een upgraderisico vast.'
      when 'renew_certificate' then 'Het certificaat nadert de ingestelde waarschuwingsgrens. Er wordt alleen een opvolgrisico vastgelegd.'
      when 'investigate_redundancy' then 'De impactanalyse wijst op een mogelijk single point of failure. Er wordt alleen een opvolgrisico vastgelegd.'
      when 'accept_discovered' then 'Dit apparaat komt uit de gesimuleerde ontdekking en moet eerst worden beoordeeld.'
      else 'Veilig intern voorstel.' end;
    insert into public.automation_tasks (org_id, rule_id, component_id, action_key, title, detail, payload, status, decided_by, decided_at)
      values (p_org, r.id, c.id, r.action_key, v_title, v_detail, jsonb_build_object('component_name', c.name),
        case when r.requires_approval then 'pending'::public.task_status else 'applied'::public.task_status end,
        null,
        case when r.requires_approval then null else now() end)
    on conflict (org_id, rule_id, component_id) do nothing;
    if not r.requires_approval then
      perform app.apply_automation_task((select id from public.automation_tasks where org_id = p_org and rule_id = r.id and component_id = c.id), null);
    end if;
  end loop;
end $$;

create function app.apply_automation_task(p_task uuid, p_decider uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.automation_tasks%rowtype;
  r public.automation_rules%rowtype;
begin
  select * into t from public.automation_tasks where id = p_task for update;
  if not found or t.status <> 'pending' and t.status <> 'applied' then return; end if;
  select * into r from public.automation_rules where id = t.rule_id;
  if r.action_key = 'assign_owner' then
    update public.components set owner_name = coalesce(r.params->>'owner', 'IT-beheer') where id = t.component_id and org_id = t.org_id;
  elsif r.action_key = 'prepare_upgrade' then
    update public.components set status = 'maintenance' where id = t.component_id and org_id = t.org_id;
    insert into public.risks (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
      values (t.org_id, t.component_id, 'Upgrade voorbereiden', 'Automatisering heeft een onderhoudsvoorstel uitgevoerd voor verouderde software.', 'high', 'open', 'rule', 'Plan de upgrade in een onderhoudsvenster.', 'automation_upgrade')
      on conflict (org_id, component_id, rule_key) where source = 'rule' do nothing;
  elsif r.action_key = 'renew_certificate' then
    insert into public.risks (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
      values (t.org_id, t.component_id, 'Certificaatvernieuwing opvolgen', 'Automatisering heeft een intern opvolgpunt aangemaakt; er is geen extern certificaat gewijzigd.', 'high', 'open', 'rule', 'Vernieuw het certificaat en controleer de uitrol.', 'automation_cert_renewal')
      on conflict (org_id, component_id, rule_key) where source = 'rule' do nothing;
  elsif r.action_key = 'investigate_redundancy' then
    insert into public.risks (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
      values (t.org_id, t.component_id, 'Redundantie onderzoeken', 'Automatisering heeft een intern opvolgpunt aangemaakt; er is geen infrastructuur gewijzigd.', 'high', 'open', 'rule', 'Onderzoek redundantie of een failover-optie.', 'automation_redundancy')
      on conflict (org_id, component_id, rule_key) where source = 'rule' do nothing;
  elsif r.action_key = 'accept_discovered' then
    update public.components set discovered = false where id = t.component_id and org_id = t.org_id;
  end if;
  update public.automation_tasks set status = 'applied', decided_by = coalesce(p_decider, decided_by), decided_at = coalesce(decided_at, now()) where id = t.id;
end $$;

create function app.run_automations_internal(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.components%rowtype; v_threshold int; v_impact int;
begin
  select coalesce((settings->>'spof_threshold')::int, 4) into v_threshold from public.organizations where id = p_org;
  for c in select * from public.components where org_id = p_org and status <> 'retired' loop
    if c.owner_name is null and c.owner_user_id is null then perform app.enqueue_automation_tasks(p_org, 'no_owner', c.id); end if;
    if c.is_outdated then perform app.enqueue_automation_tasks(p_org, 'outdated', c.id); end if;
    if c.cert_expires_on is not null and c.cert_expires_on - current_date <= (select coalesce((settings->>'cert_warn_days')::int, 30) from public.organizations where id = p_org) then perform app.enqueue_automation_tasks(p_org, 'cert_expiry', c.id); end if;
    if c.discovered then perform app.enqueue_automation_tasks(p_org, 'discovered', c.id); end if;
    select count(*) into v_impact from public.impact_of(c.id);
    if v_impact >= v_threshold then perform app.enqueue_automation_tasks(p_org, 'spof', c.id); end if;
  end loop;
end $$;

create function app.automation_source_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_component uuid;
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_table_name = 'components' then
    v_org := new.org_id; v_component := new.id;
    if tg_op = 'INSERT' then
      if new.owner_name is null and new.owner_user_id is null then perform app.enqueue_automation_tasks(v_org, 'no_owner', v_component); end if;
      if new.is_outdated then perform app.enqueue_automation_tasks(v_org, 'outdated', v_component); end if;
      if new.discovered then perform app.enqueue_automation_tasks(v_org, 'discovered', v_component); end if;
    else
      if new.owner_name is null and new.owner_user_id is null and (old.owner_name is distinct from new.owner_name or old.owner_user_id is distinct from new.owner_user_id) then perform app.enqueue_automation_tasks(v_org, 'no_owner', v_component); end if;
      if new.is_outdated and old.is_outdated is distinct from new.is_outdated then perform app.enqueue_automation_tasks(v_org, 'outdated', v_component); end if;
      if new.discovered and old.discovered is distinct from new.discovered then perform app.enqueue_automation_tasks(v_org, 'discovered', v_component); end if;
      if new.cert_expires_on is not null and old.cert_expires_on is distinct from new.cert_expires_on then perform app.enqueue_automation_tasks(v_org, 'cert_expiry', v_component); end if;
    end if;
  elsif tg_table_name = 'dependencies' then
    v_org := coalesce(new.org_id, old.org_id); v_component := coalesce(new.depends_on_id, old.depends_on_id);
    perform app.run_automations_internal(v_org);
  elsif tg_table_name = 'organizations' then
    perform app.run_automations_internal(new.id);
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create trigger automation_components after insert or update of owner_name, owner_user_id, is_outdated, cert_expires_on, status, discovered on public.components
  for each row execute function app.automation_source_trigger();
create trigger automation_dependencies after insert or delete on public.dependencies
  for each row execute function app.automation_source_trigger();
create trigger automation_organizations after update of settings on public.organizations
  for each row execute function app.automation_source_trigger();

create function public.run_automations(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_role(p_org, '{admin}') then raise exception 'Alleen beheerders mogen automatiseringen uitvoeren'; end if;
  perform app.run_automations_internal(p_org);
end $$;

create function public.approve_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select org_id into v_org from public.automation_tasks where id = p_task and status = 'pending';
  if v_org is null then raise exception 'Voorstel bestaat niet of is al afgehandeld'; end if;
  if not app.has_role(v_org, '{admin}') then raise exception 'Alleen beheerders mogen voorstellen goedkeuren'; end if;
  perform app.apply_automation_task(p_task, auth.uid());
end $$;

create function public.reject_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select org_id into v_org from public.automation_tasks where id = p_task and status = 'pending';
  if v_org is null then raise exception 'Voorstel bestaat niet of is al afgehandeld'; end if;
  if not app.has_role(v_org, '{admin}') then raise exception 'Alleen beheerders mogen voorstellen afwijzen'; end if;
  update public.automation_tasks set status = 'rejected', decided_by = auth.uid(), decided_at = now() where id = p_task;
end $$;

create function public.simulate_discovery(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_type public.component_type; v_version text;
begin
  if not app.has_role(p_org, '{admin}') then raise exception 'Alleen beheerders mogen de simulatie starten'; end if;
  select case count(*) filter (where discovered)
    when 0 then 'SRV-APP-03' when 1 then 'SW-CORE-02' when 2 then 'VPN-Gateway' when 3 then 'Printserver-01' else 'Webshop' end,
    case count(*) filter (where discovered)
    when 0 then 'server'::public.component_type when 1 then 'switch'::public.component_type when 2 then 'firewall'::public.component_type when 3 then 'workstation'::public.component_type else 'application'::public.component_type end,
    case count(*) filter (where discovered)
    when 0 then 'Ubuntu 24.04' when 1 then 'Firmware onbekend' when 2 then 'Firmware onbekend' when 3 then 'Windows 11' else 'v 1.0' end
  into v_name, v_type, v_version from public.components where org_id = p_org;
  insert into public.components (org_id, name, type, os_or_version, discovered, criticality)
    values (p_org, v_name, v_type, v_version, true, 'normal')
  on conflict (org_id, name) do update set discovered = true;
end $$;

grant select, insert, update, delete on public.automation_rules to authenticated;
grant select on public.automation_tasks to authenticated;
revoke execute on function app.add_default_rules(uuid), app.add_default_rules_trigger(), app.enqueue_automation_tasks(uuid, text, uuid), app.apply_automation_task(uuid, uuid), app.run_automations_internal(uuid), app.automation_source_trigger() from public, anon;
revoke execute on function public.run_automations(uuid), public.approve_task(uuid), public.reject_task(uuid), public.simulate_discovery(uuid) from public, anon;
grant execute on function public.run_automations(uuid), public.approve_task(uuid), public.reject_task(uuid), public.simulate_discovery(uuid) to authenticated;
