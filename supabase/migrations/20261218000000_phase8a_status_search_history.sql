-- Fase 8a: één gemeten status, alertregel voor verbindingen, zoeken, geschiedenis en live bijwerken (ADR 0017).
--
-- Kernpunten:
--  * public.device_overview is de enige bron voor "hoe gaat het met dit apparaat". Online, offline en onbekend komen
--    alleen uit metingen; zonder meting is het 'unmeasured'. components.status zegt voortaan alleen of een apparaat in
--    gebruik, in onderhoud of buiten gebruik is. De demo heeft geen metingen en houdt haar fictieve status.
--  * Er verandert geen enkele bestaande rij in components.

-- 1. Eén status ------------------------------------------------------------------------------------

grant execute on function app.in_maintenance(uuid, timestamptz) to authenticated;

create view public.device_overview with (security_invoker = true) as
select c.*, m.last_seen_at as heartbeat_at, x.health,
       array_position(array['offline', 'unknown', 'maintenance', 'online', 'unmeasured', 'retired'], x.health)::smallint as health_rank
  from public.components c
  left join public.monitoring_states m on m.component_id = c.id and m.org_id = c.org_id
  left join public.organizations o on o.id = c.org_id
 cross join lateral (
   select case when c.status = 'retired' then 'retired'
               when app.in_maintenance(c.id, now()) then 'maintenance'
               when m.state is not null then m.state
               when o.kind = 'demo' then case when c.status = 'offline' then 'offline' else 'online' end
               else 'unmeasured' end as health
 ) x;
revoke all on public.device_overview from public, anon, authenticated;
grant select on public.device_overview to authenticated;

-- 2. Alertregel: bevestigde verbinding weggevallen -------------------------------------------------

do $$ declare r record; begin
  for r in select conname from pg_constraint where conrelid = 'public.alert_rules'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%heartbeat_missing%' loop
    execute format('alter table public.alert_rules drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.alert_rules
  add constraint alert_rules_rule_type_check check (rule_type in ('offline', 'heartbeat_missing', 'connection_down', 'cpu_high', 'memory_high', 'disk_full', 'cert_expiring', 'os_outdated')),
  add constraint alert_rules_threshold_check check (
         (rule_type in ('cpu_high', 'memory_high', 'disk_full') and threshold between 1 and 100)
      or (rule_type = 'cert_expiring' and threshold between 1 and 365 and threshold = trunc(threshold))
      or (rule_type in ('offline', 'heartbeat_missing', 'connection_down', 'os_outdated') and threshold is null));

create or replace function app.add_default_alert_rules(p_org uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.alert_rules (org_id, rule_type, name, severity, threshold, duration_minutes, default_key, created_by)
  values
    (p_org, 'offline', 'Apparaat offline', 'critical', null, 5, 'offline', null),
    (p_org, 'heartbeat_missing', 'Heartbeat ontbreekt', 'warning', null, 0, 'heartbeat_missing', null),
    (p_org, 'connection_down', 'Verbinding weggevallen', 'warning', null, 10, 'connection_down', null),
    (p_org, 'cpu_high', 'Hoge CPU-belasting', 'warning', 90, 15, 'cpu_high', null),
    (p_org, 'memory_high', 'Hoog geheugengebruik', 'warning', 90, 15, 'memory_high', null),
    (p_org, 'disk_full', 'Schijf bijna vol', 'critical', 90, 0, 'disk_full', null),
    (p_org, 'cert_expiring', 'Certificaat verloopt binnenkort', 'warning', 30, 0, 'cert_expiring', null),
    (p_org, 'os_outdated', 'Verouderd besturingssysteem', 'warning', null, 0, 'os_outdated', null)
  on conflict (org_id, default_key) do nothing;
$$;
-- Bestaande organisaties krijgen alleen de nieuwe regel; eerder verwijderde standaardregels komen niet terug.
insert into public.alert_rules (org_id, rule_type, name, severity, threshold, duration_minutes, default_key, created_by)
select o.id, 'connection_down', 'Verbinding weggevallen', 'warning', null, 10, 'connection_down', null from public.organizations o
on conflict (org_id, default_key) do nothing;

-- Gemeten, bevestigde verbindingen, één rij per kabel. Meten beide kanten, dan meldt de bronkant; weg is weg zodra één
-- kant dat zegt. 'undecided': geen verse meting, of de andere kant is zelf niet bereikbaar (dat meldt de offline-regel).
create function app.link_states(p_now timestamptz)
returns table (connection_id uuid, component_id uuid, local_port text, other_name text, lost_since timestamptz, undecided boolean)
language sql stable security definer set search_path = '' as $$
  with ends as (
    select n.connection_id, n.component_id, n.local_port, t.source_component_id = n.component_id as is_source, p.status, p.status_since,
           case when t.source_component_id = n.component_id then t.target_component_id else t.source_component_id end as other_id,
           p.measured_at > p_now - interval '3 minutes' as fresh
      from public.network_neighbours n
      join public.topology_connections t on t.id = n.connection_id and t.org_id = n.org_id
      join public.network_ports p on p.component_id = n.component_id and p.name = n.local_port
     where n.status = 'accepted'
  )
  select distinct on (e.connection_id) e.connection_id, e.component_id, e.local_port, c.name::text,
         min(e.status_since) filter (where e.fresh and e.status = 'down') over w,
         not e.fresh or coalesce(m.state in ('offline', 'unknown'), false)
    from ends e
    join public.components c on c.id = e.other_id
    left join public.monitoring_states m on m.component_id = e.other_id
  window w as (partition by e.connection_id)
   order by e.connection_id, e.fresh desc, e.is_source desc, e.component_id;
$$;

-- Gelijk aan Fase 7c, plus de regel 'connection_down' onderaan.
create or replace function app.alert_signals(p_now timestamptz)
returns table (rule_id uuid, org_id uuid, component_id uuid, rule_type text, severity text, title text,
               firing boolean, value numeric, detail text)
language sql stable security definer set search_path = '' as $$
  with silent as (
    select k.component_id, count(*) as devices, max(m.collector_checked_at) as last_check
      from app.collector_targets x
      join public.collectors k on k.id = x.collector_id
      join public.monitoring_states m on m.component_id = x.component_id and m.collector_checked_at is not null
     group by k.component_id
  ), t as (
    select ru.id as rule_id, ru.org_id, ru.rule_type, ru.severity, ru.name, ru.threshold, ru.duration_minutes, o.kind,
           c.id as component_id, c.status::text as component_status, c.is_outdated, c.cert_expires_on, c.os_or_version,
           m.state, m.state_since, m.last_seen_at, m.collector_checked_at,
           m.collector_checked_at is not null and m.collector_checked_at < p_now - make_interval(secs => 2 * m.interval_s) as unmeasured,
           app.derive_monitoring_state(m.last_seen_at, m.interval_s, p_now) as derived,
           case when s.last_check < p_now - make_interval(mins => greatest(ru.duration_minutes, 5)) then s.devices end as silent_devices
      from public.alert_rules ru
      join public.organizations o on o.id = ru.org_id
      join public.components c on c.org_id = ru.org_id and c.status <> 'retired'
       and (ru.scope_type = 'all'
            or (ru.scope_type = 'component_type' and c.type = ru.scope_component_type)
            or (ru.scope_type = 'location' and c.location_id = ru.scope_location_id))
      left join public.monitoring_states m on m.component_id = c.id
      left join silent s on s.component_id = c.id
     where ru.enabled
  ), today as (select (p_now at time zone 'Europe/Amsterdam')::date as d),
  links as materialized (select * from app.link_states(p_now))
  -- Offline: gemeten toestand, minstens de ingestelde duur. De demo heeft geen agents; daar telt de status uit de demodata.
  select t.rule_id, t.org_id, t.component_id, t.rule_type, t.severity, t.name,
         case when t.state = 'offline' then case when t.state_since <= p_now - make_interval(mins => t.duration_minutes) then true end
              when t.state = 'online' then false
              when t.state is null and t.kind = 'demo' then t.component_status = 'offline'
              when t.state is null then false end,
         null::numeric,
         case when t.collector_checked_at is not null then 'Geen antwoord aan de collector sinds ' || to_char(t.last_seen_at at time zone 'Europe/Amsterdam', 'DD-MM-YYYY HH24:MI') || '.'
              when t.state is not null then 'Geen heartbeat sinds ' || to_char(t.last_seen_at at time zone 'Europe/Amsterdam', 'DD-MM-YYYY HH24:MI') || '.'
              else 'Status in de demodata: offline.' end
    from t where t.rule_type = 'offline'
  union all
  -- Heartbeat ontbreekt: toestand 'onbekend'. Wordt het offline, dan neemt de offline-regel het over.
  -- Meet de collector niet, dan zegt dat niets over het apparaat: het signaal hoort bij de collector.
  select t.rule_id, t.org_id, t.component_id, t.rule_type, t.severity, t.name,
         case when t.silent_devices is not null and t.state = 'online' then true
              when t.unmeasured then null
              -- De collector is net terug: 'onbekend' stamt nog uit zijn stille periode. De volgende controle zet het recht.
              when t.collector_checked_at is not null and t.state = 'unknown' and t.derived <> 'unknown' then null
              when t.state = 'unknown' then case when t.state_since <= p_now - make_interval(mins => t.duration_minutes) then true end
              when t.state in ('online', 'offline') or (t.state is null and t.kind <> 'demo') then false end,
         null::numeric,
         case when t.silent_devices is not null and t.state = 'online'
              then 'De collector op dit apparaat meet niet meer. Apparaten zonder actuele status: ' || t.silent_devices || '.'
              when t.collector_checked_at is not null then 'Laatste antwoord aan de collector ' || to_char(t.last_seen_at at time zone 'Europe/Amsterdam', 'DD-MM-YYYY HH24:MI') || '.'
              else 'Laatste heartbeat ' || to_char(t.last_seen_at at time zone 'Europe/Amsterdam', 'DD-MM-YYYY HH24:MI') || '.' end
    from t where t.rule_type = 'heartbeat_missing'
  union all
  -- Drempel: alle metingen in het venster erboven = open; laatste meting eronder = dicht.
  select t.rule_id, t.org_id, t.component_id, t.rule_type, t.severity, t.name,
         case when s.n = 0 then null when s.min_v >= t.threshold then true when s.latest < t.threshold then false end,
         s.latest,
         'Laatste meting ' || app.nl_number(s.latest) || ' %; drempel ' || app.nl_number(t.threshold) || ' % gedurende '
           || greatest(t.duration_minutes, 5) || ' minuten.'
    from t
   cross join lateral (
     select count(*) as n, min(ms.value) as min_v, (array_agg(ms.value order by ms.recorded_at desc))[1] as latest
       from public.metric_samples ms
      where ms.component_id = t.component_id
        and ms.metric = case t.rule_type when 'cpu_high' then 'cpu_percent' when 'memory_high' then 'memory_percent' else 'storage_used_percent' end
        and ms.recorded_at > p_now - make_interval(mins => greatest(t.duration_minutes, 5))
        and ms.recorded_at <= p_now
   ) s
   where t.rule_type in ('cpu_high', 'memory_high', 'disk_full')
  union all
  select t.rule_id, t.org_id, t.component_id, t.rule_type, t.severity, t.name,
         t.cert_expires_on is not null and t.cert_expires_on <= today.d + t.threshold::integer,
         (t.cert_expires_on - today.d)::numeric,
         case when t.cert_expires_on < today.d then 'Verlopen op ' || to_char(t.cert_expires_on, 'DD-MM-YYYY') || '.'
              else 'Verloopt op ' || to_char(t.cert_expires_on, 'DD-MM-YYYY') || ' (over ' || (t.cert_expires_on - today.d) || ' dagen).' end
    from t cross join today where t.rule_type = 'cert_expiring'
  union all
  select t.rule_id, t.org_id, t.component_id, t.rule_type, t.severity, t.name,
         t.is_outdated, null::numeric,
         'Besturingssysteem of versie: ' || coalesce(nullif(trim(t.os_or_version), ''), 'onbekend') || '.'
    from t where t.rule_type = 'os_outdated'
  union all
  -- Verbinding weggevallen: hoort bij het apparaat dat de poort meldt. Eén alert per apparaat, met alle weggevallen poorten erin.
  select t.rule_id, t.org_id, t.component_id, t.rule_type, t.severity, t.name,
         case when l.lost > 0 then true when l.undecided > 0 then null else false end,
         null::numeric,
         case when l.lost > 0 then 'Geen verbinding meer: ' || l.lines || '.' else 'Alle bevestigde verbindingen werken.' end
    from t
   cross join lateral (
     select count(*) filter (where k.is_lost) as lost, count(*) filter (where k.undecided) as undecided,
            string_agg(left(k.local_port, 40) || ' met ' || left(k.other_name, 60), ', ' order by k.local_port) filter (where k.is_lost and k.nr <= 5)
              || case when count(*) filter (where k.is_lost) > 5 then ' en ' || (count(*) filter (where k.is_lost) - 5) || ' andere' else '' end as lines
       from (
         select s.*, not s.undecided and coalesce(s.lost_since <= p_now - make_interval(mins => t.duration_minutes), false) as is_lost,
                row_number() over (partition by not s.undecided and coalesce(s.lost_since <= p_now - make_interval(mins => t.duration_minutes), false) order by s.local_port) as nr
           from links s where s.component_id = t.component_id
       ) k
   ) l
   where t.rule_type = 'connection_down';
$$;

-- 3. Live bijwerken --------------------------------------------------------------------------------

-- Goedkope stand van zaken: het aantal actieve alerts en een stempel die verandert zodra er iets te tonen valt.
create index alert_activity_org_idx on public.alert_activity (org_id, id desc);
create function public.live_state(p_org uuid) returns table (alerts integer, critical integer, stamp text)
language sql stable security invoker set search_path = '' as $$
  select a.n::integer, a.critical::integer, md5(concat_ws('|',
           a.n, a.critical,
           (select max(x.id) from public.alert_activity x where x.org_id = p_org),
           (select max(e.created_at) from public.infrastructure_events e where e.org_id = p_org),
           (select concat(count(*), '/', max(m.state_since)) from public.monitoring_states m where m.org_id = p_org),
           (select concat(count(*), '/', max(k.updated_at)) from public.automation_tasks k where k.org_id = p_org)))
    from (select count(*) as n, count(*) filter (where severity = 'critical') as critical
            from public.alerts where org_id = p_org and status <> 'resolved' and suppressed_reason is null) a;
$$;

-- 4. Zoeken ----------------------------------------------------------------------------------------

-- Zoekt binnen één organisatie op naam, hostname, IP, MAC, serienummer en software. Security invoker: RLS beslist.
create function public.search_all(p_org uuid, p_q text)
returns table (kind text, id uuid, title text, subtitle text, hit text)
language sql stable security invoker set search_path = '' as $$
  with q as (
    select lower(trim(p_q)) as raw, '%' || replace(replace(replace(lower(trim(p_q)), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat,
           case when trim(p_q) ~ '^[0-9a-fA-F:.-]+$' then nullif(regexp_replace(lower(p_q), '[^0-9a-f]', '', 'g'), '') end as hex
  ), devices as (
    select c.id, c.name::text as name, c.type::text as type, c.hostname::text as hostname, host(c.ip_address) as ip, c.mac_address::text as mac,
           h.inventory #>> '{system,serialNumber}' as serial, h.inventory -> 'network' as nics
      from public.components c left join public.hardware_inventory h on h.component_id = c.id and h.org_id = c.org_id
     where c.org_id = p_org
  ), found as (
    select d.*, case
        when lower(d.name) like q.pat then 'naam'
        when lower(d.hostname) like q.pat then 'hostname ' || d.hostname
        when d.ip like q.pat then 'IP ' || d.ip
        when length(q.hex) >= 4 and regexp_replace(lower(d.mac), '[^0-9a-f]', '', 'g') like '%' || q.hex || '%' then 'MAC ' || d.mac
        when lower(d.serial) like q.pat then 'serienummer ' || d.serial
        else (select case when length(q.hex) >= 4 and regexp_replace(lower(n ->> 'macAddress'), '[^0-9a-f]', '', 'g') like '%' || q.hex || '%'
                          then 'MAC ' || (n ->> 'macAddress') else 'IP ' || ip.value end
                from jsonb_array_elements(case when jsonb_typeof(d.nics) = 'array' then d.nics else '[]'::jsonb end) n
                left join lateral jsonb_array_elements_text(case when jsonb_typeof(n -> 'ipAddresses') = 'array' then n -> 'ipAddresses' else '[]'::jsonb end) ip on lower(ip.value) like q.pat
               where ip.value is not null or (length(q.hex) >= 4 and regexp_replace(lower(n ->> 'macAddress'), '[^0-9a-f]', '', 'g') like '%' || q.hex || '%')
               limit 1) end as hit,
        case when lower(d.name) = q.raw or d.ip = q.raw then 0 when lower(d.name) like substr(q.pat, 2) then 1 else 2 end as rank
      from devices d cross join q
  )
  (select 'device', f.id, f.name, f.type, f.hit from found f, q where length(q.raw) between 2 and 100 and f.hit is not null order by f.rank, f.name, f.id limit 10)
  union all
  (select 'software', null::uuid, s.name, max(s.publisher), count(distinct s.component_id)::text
     from public.software_inventory s, q where s.org_id = p_org and length(q.raw) between 2 and 100 and lower(s.name) like q.pat
    group by s.name order by count(distinct s.component_id) desc, s.name limit 5);
$$;

-- 5. Geschiedenis ----------------------------------------------------------------------------------

create function app.history_changes(p_old jsonb, p_new jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('field', n.key, 'old', p_old -> n.key, 'new', n.value) order by n.key), '[]'::jsonb)
    from jsonb_each(p_new) n
   where p_old is not null and p_old -> n.key is distinct from n.value
     and n.key <> all (array['updated_at', 'pos_x', 'pos_y', 'is_demo', 'decided_at', 'last_seen_at', 'last_contact_at']);
$$;
grant execute on function app.history_changes(jsonb, jsonb) to authenticated;

-- Eén tijdlijn uit gebeurtenissen, inventarisaties en (voor beheerders en engineers, via RLS) wijzigingen.
-- Bladeren gaat met (p_before, p_before_key) van de laatste rij. Security invoker.
create function public.infrastructure_history(p_org uuid, p_kind text default null, p_component uuid default null, p_q text default null,
  p_from timestamptz default null, p_to timestamptz default null, p_before timestamptz default null, p_before_key text default null, p_limit integer default 50)
returns table (key text, at timestamptz, kind text, component_id uuid, component_name text, severity text, title text, action text, subject text, source text, actor_id uuid, actor text, changes jsonb)
language sql stable security invoker set search_path = '' as $$
  with f as (
    select least(greatest(coalesce(p_limit, 50), 1), 200) as n,
           case when nullif(trim(p_q), '') is not null then '%' || replace(replace(replace(lower(trim(p_q)), '\', '\\'), '%', '\%'), '_', '\_') || '%' end as pat
  ), events as (
    select 'event:' || e.id as key, e.created_at as at, 'event' as kind, e.component_id, c.name::text as component_name, e.severity, e.message as title,
           null::text as action, null::text as subject, e.source, null::uuid as actor_id, null::jsonb as changes
      from public.infrastructure_events e left join public.components c on c.id = e.component_id and c.org_id = e.org_id cross join f
     where (p_kind is null or p_kind = 'event') and e.org_id = p_org and (p_component is null or e.component_id = p_component)
       and (p_from is null or e.created_at >= p_from) and (p_to is null or e.created_at < p_to)
       and (f.pat is null or lower(e.message) like f.pat or lower(c.name) like f.pat)
       and (p_before is null or (e.created_at, 'event:' || e.id) < (p_before, p_before_key))
     order by e.created_at desc, e.id desc limit (select n from f)
  ), scans as (
    select 'scan:' || s.id, s.scanned_at, 'scan', s.component_id, c.name::text, 'info', s.software_count::text, null, null, s.source, null::uuid, null::jsonb
      from public.inventory_scans s join public.components c on c.id = s.component_id and c.org_id = s.org_id cross join f
     where (p_kind is null or p_kind = 'scan') and s.org_id = p_org and (p_component is null or s.component_id = p_component)
       and (p_from is null or s.scanned_at >= p_from) and (p_to is null or s.scanned_at < p_to)
       and (f.pat is null or lower(c.name) like f.pat)
       and (p_before is null or (s.scanned_at, 'scan:' || s.id) < (p_before, p_before_key))
     order by s.scanned_at desc, s.id desc limit (select n from f)
  ), audit as (
    select 'audit:' || lpad(a.id::text, 20, '0'), a.created_at, 'change', r.component_id, c.name::text, 'info',
           coalesce(a.new_data ->> 'name', a.old_data ->> 'name', a.new_data ->> 'title', a.old_data ->> 'title', c.name::text), a.action, a.table_name, null, a.user_id, r.changes
      from public.audit_log a
     cross join lateral (
       select app.history_changes(a.old_data, a.new_data) as changes,
              case when a.table_name = 'components' then a.record_id
                   else coalesce(a.new_data ->> 'component_id', a.old_data ->> 'component_id', a.new_data ->> 'source_component_id', a.old_data ->> 'source_component_id')::uuid end as component_id
     ) r
      -- Per regel opzoeken op id. Als join las het algemene plan per auditregel alle apparaten (3 s bij 500 apparaten).
      cross join lateral (select (select x.name from public.components x where x.id = r.component_id and x.org_id = a.org_id) as name) c
      cross join f
     where (p_kind is null or p_kind = 'change') and a.org_id = p_org
       and a.table_name in ('components', 'dependencies', 'topology_connections', 'component_workloads', 'locations', 'networks', 'collectors',
                            'discovery_scopes', 'discovery_candidates', 'network_neighbours', 'maintenance_windows')
       -- Verslepen op de kaart is geen wijziging van de infrastructuur.
       and (a.action <> 'UPDATE' or r.changes <> '[]'::jsonb)
       and (p_component is null or r.component_id = p_component or coalesce(a.new_data, a.old_data) ->> 'target_component_id' = p_component::text)
       and (p_from is null or a.created_at >= p_from) and (p_to is null or a.created_at < p_to)
       and (f.pat is null or lower(coalesce(a.new_data ->> 'name', a.old_data ->> 'name', c.name::text)) like f.pat)
       and (p_before is null or (a.created_at, 'audit:' || lpad(a.id::text, 20, '0')) < (p_before, p_before_key))
     order by a.created_at desc, a.id desc limit (select n from f)
  )
  select x.key, x.at, x.kind, x.component_id, x.component_name, x.severity, x.title, x.action, x.subject, x.source, x.actor_id, p.full_name::text, x.changes
    from (select * from events union all select * from scans union all select * from audit) x
    left join public.profiles p on p.id = x.actor_id
   order by x.at desc, x.key desc limit (select n from f);
$$;

-- 6. Rechten ---------------------------------------------------------------------------------------

revoke all on function app.link_states(timestamptz), app.history_changes(jsonb, jsonb) from public, anon;
revoke all on function app.link_states(timestamptz) from authenticated;
revoke all on function public.live_state(uuid), public.search_all(uuid, text),
  public.infrastructure_history(uuid, text, uuid, text, timestamptz, timestamptz, timestamptz, text, integer) from public, anon;
grant execute on function public.live_state(uuid), public.search_all(uuid, text),
  public.infrastructure_history(uuid, text, uuid, text, timestamptz, timestamptz, timestamptz, text, integer) to authenticated;

-- Terugdraaien (handmatig, alleen als nodig):
--   drop function public.infrastructure_history(uuid, text, uuid, text, timestamptz, timestamptz, timestamptz, text, integer), app.history_changes(jsonb, jsonb),
--     public.search_all(uuid, text), public.live_state(uuid);
--   drop index public.alert_activity_org_idx;
--   app.alert_signals opnieuw aanmaken uit 20261217000000_phase7c_collector_monitoring.sql; drop function app.link_states(timestamptz);
--   delete from public.alert_rules where rule_type = 'connection_down';   -- open alerts sluiten vanzelf
--   app.add_default_alert_rules opnieuw aanmaken uit 20261214000000_phase6b_alerts_maintenance_outbox.sql, en de twee checks op alert_rules herstellen;
--   drop view public.device_overview; revoke execute on function app.in_maintenance(uuid, timestamptz) from authenticated;
