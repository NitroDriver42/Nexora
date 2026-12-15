-- Drempelalerts zoeken metingen via de index (ADR 0026, gevonden bij de proef van Topologie 2.0).
--
-- app.alert_signals zocht per regel en apparaat de metingen met `component_id = …` zonder `org_id`. De enige passende
-- index op metric_samples begint met org_id (de index op component_id is in fase 3b als overbodig verwijderd). Elke
-- opzoeking werd daardoor een scan: lokaal 15 ms in plaats van 0,4 ms, en evaluate_alerts (elke minuut) liep op tot
-- 164 s gemiddeld. Een meting hoort altijd bij de organisatie van haar apparaat, dus `ms.org_id = t.org_id` verandert
-- de uitkomst niet. Dit is de definitie uit 20261218000000_phase8a_status_search_history.sql met alleen die regel erbij.

create or replace function app.alert_signals(p_now timestamp with time zone)
 RETURNS TABLE(rule_id uuid, org_id uuid, component_id uuid, rule_type text, severity text, title text, firing boolean, value numeric, detail text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      where ms.org_id = t.org_id and ms.component_id = t.component_id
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
$function$

;
