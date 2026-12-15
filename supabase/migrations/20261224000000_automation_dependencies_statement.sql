-- Automatisering bij afhankelijkheden: één keer per statement en alleen waar het kan veranderen (ADR 0026).
--
-- Voorheen draaide de rijtrigger automation_dependencies bij elke nieuwe of verwijderde afhankelijkheid
-- app.run_automations_internal voor de hele organisatie. Die telt per apparaat de volledige impact (impact_of,
-- alle eenvoudige paden). Bij 1200 apparaten kostte dat ~230 ms per rij in een lege graaf en ruim 40 s per rij in een
-- verbonden graaf: een import liep tegen de statement-limiet van 8 s, en in een grote organisatie zelfs één lijn.
--
-- Wat een afhankelijkheid kan veranderen, is alleen de SPOF-regel (impact >= drempel). De andere regels
-- (eigenaar, verouderd, certificaat, ontdekt) hangen aan het apparaat zelf en hebben hun eigen trigger op
-- components; "Automatiseringen uitvoeren" (public.run_automations) loopt nog steeds alles na.
-- - Een nieuwe lijn A -> B (A hangt af van B) vergroot de impact van B en van alles waar B van afhangt. Alleen
--   die apparaten worden nagekeken, één keer per statement en per organisatie.
-- - Een verwijderde lijn verkleint de impact; daar kan geen nieuw voorstel uit volgen. Bestaande voorstellen bleven
--   ook vroeger staan. Er is daarom geen trigger meer bij verwijderen.
-- - "Haalt de impact de drempel" telt bereikbare apparaten met UNION (geen paden) en stopt bij de drempel. Dezelfde
--   verzameling als impact_of (getoetst in supabase/tests/automation_spof_smoke.sql), zonder alles te tellen.

-- 1. Haalt de impact van een apparaat minstens p_min apparaten?
create function app.impact_reaches(p_component uuid, p_min integer) returns boolean
language sql stable set search_path = '' as $$
  select count(*) >= greatest(coalesce(p_min, 0), 0)
    from (
      with recursive r(component_id) as (
        select d.component_id from public.dependencies d where d.depends_on_id = p_component
        union
        select d.component_id from public.dependencies d join r on d.depends_on_id = r.component_id
      )
      select 1 from r where r.component_id <> p_component
      limit greatest(coalesce(p_min, 0), 0)
    ) found;
$$;

-- 2. De SPOF-regel voor een gekozen set apparaten van één organisatie.
create function app.check_spof(p_org uuid, p_components uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_threshold integer; v_component uuid;
begin
  if not exists (select 1 from public.automation_rules where org_id = p_org and trigger_key = 'spof' and enabled) then return; end if;
  select coalesce((settings->>'spof_threshold')::int, 4) into v_threshold from public.organizations where id = p_org;
  for v_component in
    select c.id from public.components c
     where c.org_id = p_org and c.id = any (p_components) and c.status <> 'retired'
       -- Een voorstel bestaat al voor elke actieve SPOF-regel: niets te doen (enqueue zou het overslaan).
       and exists (select 1 from public.automation_rules r where r.org_id = p_org and r.trigger_key = 'spof' and r.enabled
                     and not exists (select 1 from public.automation_tasks t where t.org_id = p_org and t.rule_id = r.id and t.component_id = c.id))
     order by c.id
  loop
    if app.impact_reaches(v_component, v_threshold) then perform app.enqueue_automation_tasks(p_org, 'spof', v_component); end if;
  end loop;
end $$;

-- 3. Volledige run: zelfde regels en uitkomst, maar de SPOF-telling stopt bij de drempel.
create or replace function app.run_automations_internal(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.components%rowtype; v_threshold int; v_cert_days int;
begin
  select coalesce((settings->>'spof_threshold')::int, 4), coalesce((settings->>'cert_warn_days')::int, 30)
    into v_threshold, v_cert_days from public.organizations where id = p_org;
  for c in select * from public.components where org_id = p_org and status <> 'retired' loop
    if c.owner_name is null and c.owner_user_id is null then perform app.enqueue_automation_tasks(p_org, 'no_owner', c.id); end if;
    if c.is_outdated then perform app.enqueue_automation_tasks(p_org, 'outdated', c.id); end if;
    if c.cert_expires_on is not null and c.cert_expires_on - current_date <= v_cert_days then perform app.enqueue_automation_tasks(p_org, 'cert_expiry', c.id); end if;
    if c.discovered then perform app.enqueue_automation_tasks(p_org, 'discovered', c.id); end if;
    if app.impact_reaches(c.id, v_threshold) then perform app.enqueue_automation_tasks(p_org, 'spof', c.id); end if;
  end loop;
end $$;

-- 4. Nieuwe afhankelijkheden: één keer per statement, alleen de apparaten waarvan de impact kan groeien.
create function app.automation_dependencies_inserted() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_affected uuid[];
begin
  -- Zelfde grens als de andere automatiseringstriggers: schrijfacties van een trigger starten geen nieuwe ronde.
  if pg_trigger_depth() > 1 then return null; end if;
  for v_org in select distinct n.org_id from new_rows n order by 1 loop
    with recursive up(component_id) as (
      select n.depends_on_id from new_rows n where n.org_id = v_org
      union
      select d.depends_on_id from public.dependencies d join up on d.component_id = up.component_id where d.org_id = v_org
    )
    select array_agg(component_id) into v_affected from up;
    perform app.check_spof(v_org, v_affected);
  end loop;
  return null;
end $$;

drop trigger automation_dependencies on public.dependencies;
create trigger automation_dependencies after insert on public.dependencies
  referencing new table as new_rows
  for each statement execute function app.automation_dependencies_inserted();

-- automation_source_trigger behandelt dependencies niet meer; de tak blijft onschadelijk staan voor oudere aanroepen.

revoke all on function app.impact_reaches(uuid, integer), app.check_spof(uuid, uuid[]), app.automation_dependencies_inserted() from public, anon;

-- Terugdraaien (handmatig, alleen als nodig):
--   drop trigger automation_dependencies on public.dependencies;
--   create trigger automation_dependencies after insert or delete on public.dependencies
--     for each row execute function app.automation_source_trigger();
--   en app.run_automations_internal terugzetten uit 20261118010000_automation.sql;
--   drop function app.automation_dependencies_inserted(), app.check_spof(uuid, uuid[]), app.impact_reaches(uuid, integer);
