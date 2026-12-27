-- Bediening van de simulatie wacht niet meer op het opbouwen van de demo (ADR 0027). Alleen functies, geen gegevens.
--
-- app.demo_backfill (pg_cron) houdt de rij in demo_simulations vast zolang het de historie van een nieuwe of
-- teruggezette demo aanvult. Een scenario starten of stoppen, pauzeren en het tempo wijzigen wachtten daarop tot de
-- statement-limiet van 8 s en gaven dan een algemene fout. Nu melden ze meteen dat de demo nog wordt opgebouwd,
-- zoals demo_reset al deed.
-- app.demo_lock weigert voortaan alleen zolang de historie niet compleet is. Is die compleet, dan is een slot van een
-- gewone simulatiestap of een andere bediening: kort wachten in plaats van onterecht weigeren.

create or replace function app.demo_lock(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.demo_simulations where org_id = p_org and not history_complete) then
    perform 1 from public.demo_simulations where org_id = p_org for update nowait;
  else
    perform 1 from public.demo_simulations where org_id = p_org for update;
  end if;
exception when lock_not_available then
  raise exception 'De demo wordt nog opgebouwd; probeer het over een minuut opnieuw.' using errcode = '55P03';
end $$;

-- Verder gelijk aan de definities in 20261225010000_demo_simulation.sql; alleen de aanroep van app.demo_lock is nieuw.
create or replace function public.demo_control(p_org uuid, p_action text, p_speed text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_label text;
begin
  perform app.assert_demo_operator(p_org);
  insert into public.demo_simulations (org_id) values (p_org) on conflict (org_id) do nothing;
  perform app.demo_lock(p_org);
  if p_action in ('start', 'resume') then
    -- Na een pauze gaat de tijd verder vanaf nu: de pauze wordt niet achteraf ingevuld.
    update public.demo_simulations set status = 'running', auto_paused = false, last_action_at = now(), updated_at = now(),
           last_tick_at = case when status = 'paused' then null else last_tick_at end where org_id = p_org;
    v_label := 'Simulatie gestart';
  elsif p_action = 'pause' then
    update public.demo_simulations set status = 'paused', auto_paused = false, last_action_at = now(), updated_at = now() where org_id = p_org;
    v_label := 'Simulatie gepauzeerd';
  elsif p_action = 'speed' and p_speed in ('slow', 'normal', 'fast') then
    update public.demo_simulations set speed = p_speed, last_action_at = now(), updated_at = now() where org_id = p_org;
    v_label := 'Simulatiesnelheid: ' || case p_speed when 'slow' then 'langzaam' when 'fast' then 'snel' else 'normaal' end;
  else
    raise exception 'Onbekende bediening van de simulatie.' using errcode = '22023';
  end if;
  perform app.demo_event(p_org, null, 'configuration_changed', 'info', v_label);
  return app.demo_tick_internal(p_org, now(), p_action in ('start', 'resume'));
end $$;

create or replace function public.demo_start_scenario(
  p_org uuid, p_kind text, p_component uuid, p_intensity integer, p_duration_minutes integer,
  p_start_in_minutes integer default 0, p_recovery text default 'gradual'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_start timestamptz; v_type text; v_name text; s public.demo_scenarios%rowtype;
begin
  perform app.assert_demo_operator(p_org);
  if p_kind not in ('cpu_load', 'memory_pressure', 'network_congestion', 'database_slowdown', 'service_degradation',
                    'device_offline', 'recovery', 'traffic_spike', 'storage_capacity', 'kubernetes_workload') then
    raise exception 'Kies een bekend scenario.' using errcode = '22023';
  end if;
  if p_intensity is null or p_intensity not between 1 and 3 then raise exception 'Kies een intensiteit: laag, middel of hoog.' using errcode = '22023'; end if;
  if p_duration_minutes is null or p_duration_minutes not between 1 and 240 then raise exception 'De duur ligt tussen 1 en 240 minuten.' using errcode = '22023'; end if;
  if coalesce(p_start_in_minutes, 0) not between 0 and 1440 then raise exception 'Een scenario start binnen 24 uur.' using errcode = '22023'; end if;
  if p_recovery not in ('gradual', 'instant') then raise exception 'Kies geleidelijk of direct herstel.' using errcode = '22023'; end if;
  if (select count(*) from public.demo_scenarios where org_id = p_org and status in ('scheduled', 'active')) >= 10 then
    raise exception 'Er lopen of wachten al 10 scenario''s; stop er eerst een.' using errcode = '22023';
  end if;
  select type::text, name into v_type, v_name from public.components where id = p_component and org_id = p_org and status <> 'retired';
  if p_component is null or v_type is null then raise exception 'Kies een apparaat uit deze demo.' using errcode = '22023'; end if;
  if p_kind = 'database_slowdown' and v_type <> 'database' then raise exception 'Dit scenario werkt alleen op een database.' using errcode = '22023'; end if;
  if p_kind = 'kubernetes_workload' and v_type <> 'kubernetes' then raise exception 'Dit scenario werkt alleen op een Kubernetes-cluster.' using errcode = '22023'; end if;
  if p_kind = 'storage_capacity' and app.demo_class(v_type, v_name) not in ('server', 'vm', 'database', 'storage', 'workstation') then
    raise exception 'Dit scenario werkt alleen op een systeem met opslag.' using errcode = '22023';
  end if;

  v_start := now() + make_interval(mins => coalesce(p_start_in_minutes, 0));
  perform app.demo_lock(p_org);
  update public.demo_simulations set last_action_at = now(), updated_at = now() where org_id = p_org;

  if p_kind = 'recovery' then
    -- Herstel: lopende scenario's op dit apparaat stoppen geleidelijk; een uitgevallen apparaat en wat er direct
    -- van afhangt, komen terug.
    for s in select * from public.demo_scenarios where org_id = p_org and component_id = p_component and status in ('scheduled', 'active') for update loop
      update public.demo_scenarios set status = case when s.status = 'scheduled' then 'stopped' else 'recovering' end,
             recovery = 'gradual', ends_at = greatest(now(), s.starts_at + interval '1 second'), stopped_at = now() where id = s.id;
    end loop;
    update public.components c set status = 'active'
     where c.org_id = p_org and c.status = 'offline'
       and (c.id = p_component or exists (select 1 from public.dependencies d where d.component_id = c.id and d.depends_on_id = p_component));
    insert into public.demo_scenarios (org_id, kind, component_id, intensity, duration_minutes, starts_at, ends_at, recovery, status, finished_at)
    values (p_org, 'recovery', p_component, p_intensity, p_duration_minutes, now(), now() + interval '1 second', 'gradual', 'finished', now())
    returning id into v_id;
    perform app.demo_event(p_org, p_component, 'online', 'info', 'Simulatie: herstel van ' || v_name || ' gestart; waarden en status herstellen');
    perform app.demo_tick_internal(p_org, now(), true);
    return v_id;
  end if;

  insert into public.demo_scenarios (org_id, kind, component_id, intensity, duration_minutes, starts_at, ends_at, recovery, status)
  values (p_org, p_kind, p_component, p_intensity, p_duration_minutes, v_start, v_start + make_interval(mins => p_duration_minutes), p_recovery, 'scheduled')
  returning id into v_id;
  if coalesce(p_start_in_minutes, 0) = 0 then perform app.demo_tick_internal(p_org, now(), true); end if;
  return v_id;
end $$;

create or replace function public.demo_stop_scenario(p_org uuid, p_scenario uuid, p_rollback boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.demo_scenarios%rowtype; v_name text;
begin
  perform app.assert_demo_operator(p_org);
  -- Eerst de simulatie, dan het scenario: dezelfde volgorde als de stap (app.demo_tick_internal).
  perform app.demo_lock(p_org);
  select * into s from public.demo_scenarios where id = p_scenario and org_id = p_org for update;
  if not found then raise exception 'Het scenario bestaat niet (meer).' using errcode = '22023'; end if;
  if s.status not in ('scheduled', 'active', 'recovering') then return; end if;
  select name into v_name from public.components where id = s.component_id;
  if s.kind = 'device_offline' and s.status = 'active' then
    update public.components set status = coalesce(nullif(s.previous_status, 'offline'), 'active') where id = s.component_id and org_id = p_org and status = 'offline';
    perform app.demo_event(p_org, s.component_id, 'online', 'info', 'Simulatie: ' || coalesce(v_name, 'apparaat') || ' is weer bereikbaar');
  end if;
  update public.demo_scenarios
     set status = case when p_rollback or s.status = 'scheduled' then 'stopped' else 'recovering' end,
         recovery = case when p_rollback then 'instant' else 'gradual' end,
         ends_at = greatest(least(s.ends_at, now()), s.starts_at + interval '1 second'),
         stopped_at = now(),
         finished_at = case when p_rollback or s.status = 'scheduled' then now() end
   where id = s.id;
  update public.demo_simulations set last_action_at = now(), updated_at = now() where org_id = p_org;
  perform app.demo_event(p_org, s.component_id, 'warning', 'info',
    case when p_rollback then 'Simulatie teruggedraaid: ' else 'Simulatie gestopt: ' end || app.demo_kind_label(s.kind) || coalesce(' op ' || v_name, ''));
  perform app.demo_tick_internal(p_org, now(), true);
end $$;
-- create or replace behoudt de rechten.

-- Terugdraaien (handmatig, alleen als nodig): de vier functies opnieuw aanmaken uit 20261225010000_demo_simulation.sql.
