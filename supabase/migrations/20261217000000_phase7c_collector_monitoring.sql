-- Fase 7c: bevestigde netwerkapparaten blijvend meten en verbindingen voorstellen (ADR 0016).
-- De collector meet alleen apparaten die iemand toevoegde of koppelde, binnen subnetten die nog zijn toegestaan.
-- Verbindingen uit LLDP en CDP zijn voorstellen; pas na bevestigen staan ze in de topologie.

-- 1. Kolommen en tabellen ------------------------------------------------------------------------

alter table public.components add column collector_monitoring boolean not null default true;
comment on column public.components.collector_monitoring is 'Mag een collector dit apparaat blijvend meten? Alleen van belang voor bevestigde vondsten.';

-- Gevuld zolang de collector de bron van de toestand is. De agent en de ingest-API gaan altijd voor.
alter table public.monitoring_states
  add column collector_checked_at timestamptz,
  add column collector_problem text check (collector_problem in ('no_reply', 'other_device'));

alter table public.topology_connections add constraint topology_connections_id_org_key unique (id, org_id);

-- Alleen poorten waarop een ander netwerkapparaat zit; niet die van werkplekken (docs/PRIVACY.md).
create table public.network_ports (
  component_id uuid not null,
  org_id       uuid not null references public.organizations (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 120),
  alias        text check (char_length(alias) <= 120),
  status       text not null check (status in ('up', 'down', 'disabled')),
  status_since timestamptz not null default now(),
  speed_mbps   integer check (speed_mbps >= 0),
  in_mbps      numeric check (in_mbps >= 0),
  out_mbps     numeric check (out_mbps >= 0),
  measured_at  timestamptz not null default now(),
  primary key (component_id, name),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
create index network_ports_org_idx on public.network_ports (org_id);
create index network_ports_measured_idx on public.network_ports (measured_at);

-- Wat een apparaat via LLDP of CDP over zijn buur vertelt.
create table public.network_neighbours (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  component_id  uuid not null,
  local_port    text not null check (char_length(local_port) between 1 and 120),
  protocol      text not null check (protocol in ('lldp', 'cdp')),
  remote_key    text not null check (char_length(remote_key) between 1 and 255),
  remote_mac    text check (remote_mac ~ '^[0-9A-F]{2}(:[0-9A-F]{2}){5}$'),
  remote_name   text check (char_length(remote_name) <= 255),
  remote_port   text check (char_length(remote_port) <= 120),
  status        text not null default 'new' check (status in ('new', 'accepted', 'ignored')),
  connection_id uuid,
  decided_by    uuid references auth.users (id) on delete set null,
  decided_at    timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  unique (component_id, local_port, remote_key),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade,
  foreign key (connection_id, org_id) references public.topology_connections (id, org_id) on delete set null (connection_id)
);
create index network_neighbours_org_idx on public.network_neighbours (org_id, status);
create index network_neighbours_connection_idx on public.network_neighbours (connection_id) where connection_id is not null;

-- 2. Wat mag er gemeten worden? ------------------------------------------------------------------

-- Eén regel per te meten apparaat. Uitzetten, verwijderen of loskoppelen werkt daardoor overal meteen door.
-- Een apparaat met een eigen agent of een actieve API-bron valt erbuiten: anders telt het dubbel.
create view app.collector_targets as
select distinct on (d.component_id) d.component_id, d.org_id, k.id as collector_id, d.ip_address, d.mac_address,
       s.use_snmp, d.last_seen_at as found_at
  from public.discovery_candidates d
  join public.collectors k on k.id = d.collector_id and k.enabled
  join public.discovery_scopes s on s.id = d.scope_id and s.collector_id = k.id and s.enabled and d.ip_address <<= s.cidr
  join public.components c on c.id = d.component_id and c.status <> 'retired' and c.collector_monitoring
 where d.status = 'accepted'
   and not exists (select 1 from public.device_credentials e where e.component_id = d.component_id and e.revoked_at is null)
   and not exists (select 1 from public.monitoring_states m where m.component_id = d.component_id and m.collector_checked_at is null
                                                              and m.last_seen_at > now() - make_interval(secs => 5 * m.interval_s))
 order by d.component_id, d.last_seen_at desc, d.id;
revoke all on app.collector_targets from public, anon, authenticated;

-- Schrijft een andere bron (agent of API) een heartbeat, dan is de collector niet langer de bron.
create function app.collector_source_lost() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.last_seen_at is distinct from old.last_seen_at and new.collector_checked_at is not distinct from old.collector_checked_at then
    new.collector_checked_at := null; new.collector_problem := null;
  end if;
  return new;
end $$;
create trigger collector_source_lost before update of last_seen_at on public.monitoring_states
  for each row when (old.collector_checked_at is not null) execute function app.collector_source_lost();

-- Verwijdert iemand de verbinding uit de topologie, dan is het weer een voorstel.
create function app.neighbour_connection_gone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.connection_id is null and new.status = 'accepted' then
    new.status := 'new'; new.decided_by := null; new.decided_at := null;
  end if;
  return new;
end $$;
create trigger connection_gone before update of connection_id on public.network_neighbours
  for each row execute function app.neighbour_connection_gone();

-- 3. Meten (aangeroepen door de API-route, zonder sessie) ----------------------------------------

-- Een bevestigde verbinding volgt de poort, maar alleen als die verandert: een met de hand gezette stand blijft dus staan.
create function app.apply_port_status(p_org uuid, p_component uuid, p_port text, p_up boolean, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    update public.topology_connections t set status = case when p_up then 'active' else 'offline' end
      from public.network_neighbours n
     where n.component_id = p_component and n.org_id = p_org and n.local_port = p_port and n.status = 'accepted'
       and t.id = n.connection_id and t.org_id = p_org and t.status <> case when p_up then 'active' else 'offline' end
    returning case when t.source_component_id = p_component then t.target_component_id else t.source_component_id end as other_id
  loop
    if app.in_maintenance(p_component, p_now) or app.in_maintenance(r.other_id, p_now) then continue; end if;
    insert into public.infrastructure_events (org_id, component_id, event_type, severity, message, source)
    select p_org, p_component, case when p_up then 'online' else 'warning' end, case when p_up then 'info' else 'warning' end,
           left('Verbinding via ' || p_port || ' met ' || c.name || case when p_up then ' is hersteld.' else ' is weggevallen.' end, 500), 'integration'
      from public.components c where c.id = r.other_id;
  end loop;
end $$;

create function app.save_port(p_org uuid, p_component uuid, p jsonb, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text := app.clean_text(p ->> 'name', 120); v_old text; v_status text := p ->> 'status';
begin
  if v_name is null or v_status is null or v_status not in ('up', 'down', 'disabled') then return; end if;
  select status into v_old from public.network_ports where component_id = p_component and name = v_name for update;
  insert into public.network_ports (component_id, org_id, name, alias, status, status_since, speed_mbps, in_mbps, out_mbps, measured_at)
  values (p_component, p_org, v_name, app.clean_text(p ->> 'alias', 120), v_status, p_now,
          (p ->> 'speed_mbps')::integer, round((p ->> 'in_mbps')::numeric, 3), round((p ->> 'out_mbps')::numeric, 3), p_now)
  on conflict (component_id, name) do update set
    alias = excluded.alias, status = excluded.status, speed_mbps = excluded.speed_mbps, in_mbps = excluded.in_mbps, out_mbps = excluded.out_mbps,
    status_since = case when public.network_ports.status = excluded.status then public.network_ports.status_since else p_now end,
    measured_at = p_now;
  if v_old is distinct from v_status then perform app.apply_port_status(p_org, p_component, v_name, v_status = 'up', p_now); end if;
end $$;

create function app.save_neighbour(p_org uuid, p_component uuid, p jsonb, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare v_port text := app.clean_text(p ->> 'port', 120); v_name text := app.clean_text(p ->> 'name', 255);
        v_mac text := upper(replace(p ->> 'mac', '-', ':')); v_key text;
begin
  if v_mac !~ '^[0-9A-F]{2}(:[0-9A-F]{2}){5}$' or v_mac in ('00:00:00:00:00:00', 'FF:FF:FF:FF:FF:FF') then v_mac := null; end if;
  v_key := coalesce(v_mac, lower(v_name));
  if v_port is null or v_key is null or coalesce(p ->> 'protocol', '') not in ('lldp', 'cdp') then return; end if;
  if not exists (select 1 from public.network_neighbours where component_id = p_component and local_port = v_port and remote_key = v_key)
     and (select count(*) from public.network_neighbours where component_id = p_component) >= 500 then return; end if;
  insert into public.network_neighbours (org_id, component_id, local_port, protocol, remote_key, remote_mac, remote_name, remote_port)
  values (p_org, p_component, v_port, p ->> 'protocol', v_key, v_mac, v_name, app.clean_text(p ->> 'remote_port', 120))
  on conflict (component_id, local_port, remote_key) do update set
    protocol = excluded.protocol, remote_name = coalesce(excluded.remote_name, public.network_neighbours.remote_name),
    remote_port = coalesce(excluded.remote_port, public.network_neighbours.remote_port), last_seen_at = p_now;
end $$;

-- Neemt metingen aan en geeft op verzoek de lijst voor de volgende ronde. Alles buiten die lijst wordt geweigerd.
create function public.collector_measure(p_token text, p_payload jsonb, p_ip_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a jsonb; v_org uuid; c record; d jsonb; m jsonb; t record; v_id uuid; v_at timestamptz; v_new boolean;
  -- Niet now(): twee berichten moeten altijd een ander tijdstip geven (zie collector_source_lost).
  v_now timestamptz := clock_timestamp(); v_accepted integer := 0; v_rejected integer := 0; v_targets jsonb := '[]'::jsonb;
  v_devices jsonb := coalesce(p_payload -> 'devices', '[]'::jsonb); v_metrics jsonb := coalesce(p_payload -> 'metrics', '[]'::jsonb);
begin
  a := app.collector_auth(p_token, p_ip_key);
  if (a ->> 'status')::integer <> 200 then return a; end if;
  v_org := (a ->> 'org_id')::uuid;
  if jsonb_typeof(p_payload) is distinct from 'object' or jsonb_typeof(v_devices) <> 'array' or jsonb_typeof(v_metrics) <> 'array' then
    return jsonb_build_object('status', 400, 'error', 'Ongeldig meetbericht.');
  end if;
  if jsonb_array_length(v_devices) > 100 or jsonb_array_length(v_metrics) > 1000 then
    return jsonb_build_object('status', 413, 'error', 'Maximaal 100 apparaten en 1000 metingen per bericht.');
  end if;
  update public.collectors set last_contact_at = v_now where component_id = (a ->> 'component_id')::uuid and org_id = v_org and enabled returning * into c;
  if c.id is null then return jsonb_build_object('status', 200, 'collector', false, 'targets', v_targets); end if;

  for d in select * from jsonb_array_elements(v_devices) loop
    begin
      v_id := (d ->> 'id')::uuid;
      select * into t from app.collector_targets x where x.component_id = v_id and x.collector_id = c.id;
      if t.component_id is null then v_rejected := v_rejected + 1; continue; end if;
      if (d -> 'reachable') = 'true'::jsonb then
        insert into public.monitoring_states (component_id, org_id, interval_s, last_seen_at, uptime_s, state, state_since, collector_checked_at)
        values (v_id, v_org, 60, v_now, (d ->> 'uptime_s')::bigint, 'online', v_now, v_now)
        on conflict (component_id) do update set last_seen_at = v_now, interval_s = 60, uptime_s = excluded.uptime_s,
          collector_checked_at = v_now, collector_problem = null
        returning (xmax = 0) into v_new;
      else
        -- Nog nooit gemeten: dan is de scan die het apparaat vond het laatste dat we zeker weten.
        insert into public.monitoring_states (component_id, org_id, interval_s, last_seen_at, state, state_since, collector_checked_at, collector_problem)
        values (v_id, v_org, 60, t.found_at, app.derive_monitoring_state(t.found_at, 60, v_now), v_now, v_now,
                case when d ->> 'problem' = 'other_device' then 'other_device' else 'no_reply' end)
        on conflict (component_id) do update set interval_s = 60, collector_checked_at = v_now, collector_problem = excluded.collector_problem
        returning (xmax = 0) into v_new;
      end if;
      if v_new then
        insert into public.infrastructure_events (org_id, component_id, event_type, severity, message, source)
        select v_org, v_id, 'component_added', 'info', left('Monitoring gestart via collector ' || k.name || '.', 500), 'integration'
          from public.components k where k.id = c.component_id;
      end if;
      perform app.save_port(v_org, v_id, p, v_now)
         from jsonb_array_elements(case when jsonb_typeof(d -> 'ports') = 'array' then d -> 'ports' else '[]'::jsonb end) with ordinality as e(p, n) where n <= 128;
      perform app.save_neighbour(v_org, v_id, p, v_now)
         from jsonb_array_elements(case when jsonb_typeof(d -> 'neighbours') = 'array' then d -> 'neighbours' else '[]'::jsonb end) with ordinality as e(p, n) where n <= 128;
      v_accepted := v_accepted + 1;
    exception when data_exception or check_violation then v_rejected := v_rejected + 1;
    end;
  end loop;

  for m in select * from jsonb_array_elements(v_metrics) loop
    begin
      v_id := (m ->> 'id')::uuid; v_at := (m ->> 'at')::timestamptz;
      if m ->> 'name' is null or m ->> 'name' not in ('latency_ms', 'packet_loss_percent', 'cpu_percent', 'temperature_c')
         or jsonb_typeof(m -> 'value') is distinct from 'number' or abs((m ->> 'value')::numeric) > 1e6
         or v_at is null or v_at < v_now - interval '24 hours' or v_at > v_now + interval '5 minutes'
         or not exists (select 1 from app.collector_targets x where x.component_id = v_id and x.collector_id = c.id) then
        v_rejected := v_rejected + 1; continue;
      end if;
      -- Opnieuw verstuurd na een verbroken verbinding: telt één keer.
      insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
      select v_org, v_id, m ->> 'name', (m ->> 'value')::numeric,
             case m ->> 'name' when 'latency_ms' then 'ms' when 'temperature_c' then '°C' else '%' end, 'integration', v_at
       where not exists (select 1 from public.metric_samples o where o.component_id = v_id and o.metric = m ->> 'name' and o.recorded_at = v_at);
    exception when data_exception then v_rejected := v_rejected + 1;
    end;
  end loop;

  if (p_payload -> 'targets') = 'true'::jsonb then
    select coalesce(jsonb_agg(jsonb_build_object('id', x.component_id, 'ip', host(x.ip_address), 'mac', x.mac_address, 'snmp', x.use_snmp,
             'ports', coalesce((select jsonb_agg(distinct n.local_port) from public.network_neighbours n
                                 where n.component_id = x.component_id and n.status = 'accepted'), '[]'::jsonb))), '[]'::jsonb) into v_targets
      from (select * from app.collector_targets y where y.collector_id = c.id order by y.ip_address, y.component_id limit 500) x;
  end if;
  return jsonb_build_object('status', 200, 'collector', true, 'targets', v_targets, 'accepted', v_accepted, 'rejected', v_rejected);
end $$;

-- 4. Toestand en alerts --------------------------------------------------------------------------

-- Gelijk aan Fase 6b, plus: apparaten die een collector meet. Zwijgt de collector, dan weten we niets over het
-- apparaat: dat is 'onbekend' en nooit 'offline'.
create or replace function app.evaluate_monitoring(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_derived text; v_transitions integer := 0; v_seen text; v_last text; v_log boolean;
begin
  -- Wordt een apparaat niet meer gemeten, dan vervalt zijn toestand ('geregistreerd, geen monitoring').
  for r in select m.component_id, m.collector_checked_at from public.monitoring_states m
            where m.collector_checked_at is not null and not exists (select 1 from app.collector_targets x where x.component_id = m.component_id) for update loop
    update public.monitoring_state_history set ended_at = greatest(started_at, r.collector_checked_at) where component_id = r.component_id and ended_at is null;
    delete from public.monitoring_states where component_id = r.component_id;
  end loop;

  for r in select m.* from public.monitoring_states m for update loop
    v_derived := app.derive_monitoring_state(r.last_seen_at, r.interval_s, p_now);
    if v_derived = 'offline' and r.collector_checked_at < p_now - make_interval(secs => 2 * r.interval_s) then v_derived := 'unknown'; end if;
    if v_derived = r.state then
      update public.monitoring_states set candidate_state = null, candidate_count = 0, evaluated_at = p_now where component_id = r.component_id;
    elsif r.candidate_state = v_derived and r.candidate_count + 1 >= 2 then
      update public.monitoring_states set state = v_derived, state_since = p_now, candidate_state = null, candidate_count = 0, evaluated_at = p_now
       where component_id = r.component_id;
      v_transitions := v_transitions + 1;
      -- Valt een collector stil, dan worden al zijn apparaten onbekend. Dat is één gebeurtenis (bij de collector), geen honderd.
      -- Komt hij terug, dan telt alleen een echte verandering: 'offline' niet nog eens, 'online' alleen na 'offline'.
      select e.event_type into v_last from public.infrastructure_events e
       where e.component_id = r.component_id and e.org_id = r.org_id and e.event_type in ('online', 'offline') order by e.created_at desc limit 1;
      v_log := r.collector_checked_at is null or (v_derived = 'offline' and v_last is distinct from 'offline')
               or (v_derived = 'online' and v_last is not distinct from 'offline');
      if v_log and not app.in_maintenance(r.component_id, p_now) then
        v_seen := to_char(r.last_seen_at at time zone 'Europe/Amsterdam', 'DD-MM HH24:MI');
        insert into public.infrastructure_events (org_id, component_id, event_type, severity, message, source)
        values (r.org_id, r.component_id,
                case v_derived when 'online' then 'online' when 'offline' then 'offline' else 'warning' end,
                case v_derived when 'online' then 'info' when 'offline' then 'critical' else 'warning' end,
                case when r.collector_checked_at is not null then
                       case v_derived when 'online' then 'Weer online: het apparaat antwoordt de collector.' else 'Offline: geen antwoord aan de collector sinds ' || v_seen || '.' end
                     when v_derived = 'online' then 'Weer online: heartbeat ontvangen.'
                     when v_derived = 'offline' then 'Offline: geen heartbeat sinds ' || v_seen || '.'
                     else 'Heartbeat blijft uit sinds ' || v_seen || '; status onbekend.' end,
                'integration');
      end if;
    else
      update public.monitoring_states
         set candidate_state = v_derived,
             candidate_count = case when r.candidate_state = v_derived then r.candidate_count + 1 else 1 end,
             evaluated_at = p_now
       where component_id = r.component_id;
    end if;
  end loop;
  delete from app.ingest_receipts where received_at < p_now - interval '7 days';
  return v_transitions;
end $$;

-- Gelijk aan Fase 6b, plus: een zwijgende collector geeft één signaal bij de collector zelf, en een apparaat
-- dat niet meer gemeten wordt houdt geen open alert over.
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
  ), today as (select (p_now at time zone 'Europe/Amsterdam')::date as d)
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
    from t where t.rule_type = 'os_outdated';
$$;

-- 5. Functies voor gebruikers --------------------------------------------------------------------

-- Welke apparaten meet welke collector? Voor leden van de organisatie.
create function public.monitored_devices(p_org uuid) returns table (component_id uuid, collector_id uuid, collector_name text)
language sql stable security definer set search_path = '' as $$
  select x.component_id, x.collector_id, c.name::text
    from app.collector_targets x
    join public.collectors k on k.id = x.collector_id
    join public.components c on c.id = k.component_id
   where x.org_id = p_org and app.is_member(p_org);
$$;

-- Welk apparaat uit de inventaris is de buur? Alleen bij precies één treffer; MAC-adres gaat voor naam. Security invoker.
create function public.neighbour_matches(p_org uuid) returns table (neighbour_id uuid, component_id uuid, kind text)
language sql stable security invoker set search_path = '' as $$
  with known as (
    select c.id, 'mac' as kind, upper(replace(c.mac_address::text, '-', ':')) as value from public.components c where c.org_id = p_org and c.status <> 'retired' and c.mac_address is not null
    union
    select c.id, 'mac', upper(replace(n ->> 'macAddress', '-', ':'))
      from public.components c join public.hardware_inventory h on h.component_id = c.id and h.org_id = c.org_id
      cross join lateral jsonb_array_elements(case when jsonb_typeof(h.inventory -> 'network') = 'array' then h.inventory -> 'network' else '[]'::jsonb end) n
     where c.org_id = p_org and c.status <> 'retired' and n ->> 'macAddress' is not null
    union
    select d.component_id, 'mac', d.mac_address from public.discovery_candidates d where d.org_id = p_org and d.status = 'accepted' and d.component_id is not null and d.mac_address is not null
    union
    select c.id, 'hostname', lower(split_part(trim(c.hostname), '.', 1)) from public.components c where c.org_id = p_org and c.status <> 'retired' and nullif(trim(c.hostname), '') is not null
    union
    select d.component_id, 'hostname', lower(split_part(d.sys_name, '.', 1)) from public.discovery_candidates d where d.org_id = p_org and d.status = 'accepted' and d.component_id is not null and d.sys_name is not null
  ), keys as (
    select n.id, n.component_id, 'mac' as kind, n.remote_mac as value from public.network_neighbours n where n.org_id = p_org
    union all
    select n.id, n.component_id, 'hostname', lower(split_part(n.remote_name, '.', 1)) from public.network_neighbours n where n.org_id = p_org
  ), hits as (
    select n.id as neighbour_id, k.kind, min(k.id::text)::uuid as component_id, count(distinct k.id) as devices
      from keys n join known k on k.kind = n.kind and k.value = n.value and k.id <> n.component_id
     group by n.id, k.kind
  )
  select distinct on (h.neighbour_id) h.neighbour_id, h.component_id, h.kind from hits h where h.devices = 1
   order by h.neighbour_id, case h.kind when 'mac' then 1 else 2 end;
$$;

-- Beide kanten melden dezelfde kabel. Geeft per melding de tegenhanger, herkend aan de poorten; is er in elke richting
-- maar één melding, dan is dat genoeg (niet elk merk schrijft poortnamen hetzelfde).
create function public.neighbour_mirrors(p_org uuid) returns table (neighbour_id uuid, mirror_id uuid)
language sql stable security invoker set search_path = '' as $$
  with n as (
    select x.id, x.component_id, x.local_port, x.remote_port, m.component_id as other_id,
           count(*) over (partition by x.component_id, m.component_id) as between_devices
      from public.network_neighbours x join public.neighbour_matches(p_org) m on m.neighbour_id = x.id
     where x.org_id = p_org
  )
  select distinct on (a.id) a.id, b.id
    from n a join n b on b.component_id = a.other_id and b.other_id = a.component_id
   where a.local_port = b.remote_port or b.local_port = a.remote_port or (a.between_devices = 1 and b.between_devices = 1)
   order by a.id, (a.local_port is not distinct from b.remote_port and b.local_port is not distinct from a.remote_port) desc, b.id;
$$;

-- Bestaat deze kabel al in de topologie? Lege poortvelden tellen als passend.
create function public.matching_connection(p_org uuid, p_a uuid, p_port_a text, p_b uuid, p_port_b text) returns uuid
language sql stable security invoker set search_path = '' as $$
  select t.id from public.topology_connections t
   where t.org_id = p_org and t.kind = 'physical'
     and ((t.source_component_id = p_a and t.target_component_id = p_b
           and (t.source_interface is null or t.source_interface = p_port_a) and (t.target_interface is null or p_port_b is null or t.target_interface = p_port_b))
       or (t.source_component_id = p_b and t.target_component_id = p_a
           and (t.target_interface is null or t.target_interface = p_port_a) and (t.source_interface is null or p_port_b is null or t.source_interface = p_port_b)))
   order by (t.source_interface is null)::int + (t.target_interface is null)::int, t.created_at, t.id limit 1;
$$;

create function public.neighbour_list(p_org uuid, p_status text)
returns table (id uuid, component_id uuid, component_name text, local_port text, protocol text, remote_name text, remote_mac text, remote_port text,
               remote_id uuid, remote_component_name text, match_kind text, existing boolean, port_status text, last_seen_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  -- Dezelfde kabel één keer tonen; is de andere kant al beoordeeld, dan is dit geen nieuw voorstel.
  with hidden as materialized (
    select x.neighbour_id from public.neighbour_mirrors(p_org) x
      join public.network_neighbours o on o.id = x.mirror_id join public.network_neighbours n on n.id = x.neighbour_id
     where (n.status = 'new' and o.status <> 'new') or (o.status = n.status and o.id < n.id)
  )
  select n.id, n.component_id, c.name::text, n.local_port, n.protocol, n.remote_name, n.remote_mac, n.remote_port,
         r.id, r.name::text, m.kind, public.matching_connection(p_org, n.component_id, n.local_port, r.id, n.remote_port) is not null,
         p.status, n.last_seen_at
    from public.network_neighbours n
    join public.components c on c.id = n.component_id and c.org_id = p_org
    left join public.neighbour_matches(p_org) m on m.neighbour_id = n.id
    left join public.topology_connections t on t.id = n.connection_id and t.org_id = p_org
    left join public.components r on r.org_id = p_org
      and r.id = case when t.id is null then m.component_id when t.source_component_id = n.component_id then t.target_component_id else t.source_component_id end
    left join public.network_ports p on p.component_id = n.component_id and p.org_id = p_org and p.name = n.local_port
   where n.org_id = p_org and n.status = p_status and not exists (select 1 from hidden h where h.neighbour_id = n.id)
   order by c.name, n.local_port, n.id limit 500;
$$;

-- Bevestigen: koppelt aan een bestaande verbinding of maakt er een. Bestaande gegevens worden alleen aangevuld.
create function public.accept_neighbour(p_org uuid, p_neighbour uuid, p_component uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare n public.network_neighbours%rowtype; v_connection uuid; v_port text;
begin
  perform app.assert_editor(p_org);
  perform pg_advisory_xact_lock(hashtextextended('neighbours:' || p_org, 0));
  select * into n from public.network_neighbours where id = p_neighbour and org_id = p_org for update;
  if n.id is null then raise exception 'Dit voorstel bestaat niet meer.'; end if;
  if n.status = 'accepted' then raise exception 'Deze verbinding is al bevestigd.'; end if;
  if p_component = n.component_id or not exists (select 1 from public.components where id = p_component and org_id = p_org and status <> 'retired') then
    raise exception 'Kies een ander apparaat uit de inventaris.';
  end if;
  v_connection := public.matching_connection(p_org, n.component_id, n.local_port, p_component, n.remote_port);
  if v_connection is null then
    insert into public.topology_connections (org_id, source_component_id, target_component_id, kind, connection_type, source_interface, target_interface)
    values (p_org, n.component_id, p_component, 'physical', 'ethernet', n.local_port, n.remote_port) returning id into v_connection;
  else
    update public.topology_connections t set
      source_interface = coalesce(t.source_interface, case when t.source_component_id = n.component_id then n.local_port else n.remote_port end),
      target_interface = coalesce(t.target_interface, case when t.source_component_id = n.component_id then n.remote_port else n.local_port end)
    where t.id = v_connection and (t.source_interface is null or t.target_interface is null);
  end if;
  update public.network_neighbours set status = 'accepted', connection_id = v_connection, decided_by = auth.uid(), decided_at = now()
   where org_id = p_org and status <> 'accepted'
     and (id = n.id or id in (select x.mirror_id from public.neighbour_mirrors(p_org) x where x.neighbour_id = n.id) and component_id = p_component);
  -- Is de poort al gemeten, neem die stand dan meteen over.
  select p.status into v_port from public.network_ports p where p.component_id = n.component_id and p.name = n.local_port;
  if v_port is not null then perform app.apply_port_status(p_org, n.component_id, n.local_port, v_port = 'up', now()); end if;
  return v_connection;
end $$;

-- Negeren of terugzetten. De verbinding in de topologie blijft staan; alleen de koppeling met de meting vervalt.
create function public.set_neighbour_status(p_org uuid, p_neighbour uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_mirror uuid;
begin
  perform app.assert_editor(p_org);
  if p_status is null or p_status not in ('new', 'ignored') then raise exception 'Onbekende status.'; end if;
  select x.mirror_id into v_mirror from public.neighbour_mirrors(p_org) x where x.neighbour_id = p_neighbour;
  update public.network_neighbours set status = p_status, connection_id = null,
         decided_by = case when p_status = 'ignored' then auth.uid() end, decided_at = case when p_status = 'ignored' then now() end
   where org_id = p_org and id in (p_neighbour, v_mirror);
  if not found then raise exception 'Dit voorstel bestaat niet meer.'; end if;
end $$;

-- 6. Opruimen ------------------------------------------------------------------------------------

create or replace function app.purge_discovery(p_now timestamptz default now()) returns void
language sql security definer set search_path = '' as $$
  update public.discovery_scans set status = 'aborted', finished_at = p_now, error = 'De collector meldde zich niet meer.'
   where status = 'running' and last_report_at < p_now - interval '15 minutes';
  delete from public.discovery_scans where started_at < p_now - interval '90 days';
  delete from public.discovery_candidates where status <> 'accepted' and last_seen_at < p_now - interval '90 days';
  delete from public.network_neighbours where status <> 'accepted' and last_seen_at < p_now - interval '90 days';
  delete from public.network_ports where measured_at < p_now - interval '7 days';
$$;

-- Losse metingen in productie 30 dagen bewaren, net zo lang als de grafieken terugkijken (keuze van de gebruiker,
-- 2026-12-11). De demo heeft zijn eigen verversing.
create function app.purge_metric_samples(p_now timestamptz default now()) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_deleted bigint;
begin
  delete from public.metric_samples m using public.organizations o
   where o.id = m.org_id and o.kind = 'production' and m.recorded_at < p_now - interval '30 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;

-- 7. RLS, triggers en rechten --------------------------------------------------------------------
alter table public.network_ports enable row level security;
alter table public.network_neighbours enable row level security;
create policy network_ports_select on public.network_ports for select to authenticated using (app.is_member(org_id));
create policy network_neighbours_select on public.network_neighbours for select to authenticated using (app.is_member(org_id));
create trigger org_id_locked before update of org_id on public.network_ports for each row execute function app.prevent_org_change();
create trigger org_id_locked before update of org_id on public.network_neighbours for each row execute function app.prevent_org_change();
-- Alleen beslissingen van mensen in het auditlog.
create trigger audit after update of status on public.network_neighbours for each row execute function app.audit_trigger();

revoke all on public.network_ports, public.network_neighbours from anon, authenticated;
grant select on public.network_ports, public.network_neighbours to authenticated;

revoke all on function app.collector_source_lost(), app.neighbour_connection_gone(), app.apply_port_status(uuid, uuid, text, boolean, timestamptz),
  app.save_port(uuid, uuid, jsonb, timestamptz), app.save_neighbour(uuid, uuid, jsonb, timestamptz), app.purge_metric_samples(timestamptz)
  from public, anon, authenticated;
revoke all on function public.collector_measure(text, jsonb, text), public.monitored_devices(uuid), public.neighbour_matches(uuid), public.neighbour_mirrors(uuid),
  public.matching_connection(uuid, uuid, text, uuid, text), public.neighbour_list(uuid, text), public.accept_neighbour(uuid, uuid, uuid), public.set_neighbour_status(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.collector_measure(text, jsonb, text) to anon, authenticated;
grant execute on function public.monitored_devices(uuid), public.neighbour_matches(uuid), public.neighbour_mirrors(uuid),
  public.matching_connection(uuid, uuid, text, uuid, text), public.neighbour_list(uuid, text), public.accept_neighbour(uuid, uuid, uuid), public.set_neighbour_status(uuid, uuid, text) to authenticated;

select cron.schedule('nexora_purge_metric_samples', '41 3 * * *', 'select app.purge_metric_samples()');

-- Terugdraaien (handmatig, alleen als nodig). Verwijderde metingen komen niet terug.
--   select cron.unschedule('nexora_purge_metric_samples');
--   app.evaluate_monitoring en app.alert_signals opnieuw aanmaken uit 20261214000000_phase6b_alerts_maintenance_outbox.sql;
--   app.purge_discovery opnieuw aanmaken uit 20261216000000_phase7b_discovery.sql;
--   drop function public.collector_measure(text, jsonb, text), public.monitored_devices(uuid), public.accept_neighbour(uuid, uuid, uuid), public.set_neighbour_status(uuid, uuid, text),
--     public.neighbour_list(uuid, text), public.matching_connection(uuid, uuid, text, uuid, text), public.neighbour_mirrors(uuid), public.neighbour_matches(uuid), app.purge_metric_samples(timestamptz);
--   drop function app.save_port(uuid, uuid, jsonb, timestamptz), app.save_neighbour(uuid, uuid, jsonb, timestamptz), app.apply_port_status(uuid, uuid, text, boolean, timestamptz);
--   drop view app.collector_targets; drop table public.network_neighbours, public.network_ports;
--   delete from public.monitoring_states where collector_checked_at is not null;
--   drop trigger collector_source_lost on public.monitoring_states; drop function app.collector_source_lost(), app.neighbour_connection_gone();
--   alter table public.monitoring_states drop column collector_checked_at, drop column collector_problem;
--   alter table public.topology_connections drop constraint topology_connections_id_org_key;
--   alter table public.components drop column collector_monitoring;
