-- Fase 6b: alertregels en alerts, onderhoudsvensters, beschikbaarheid en de meldingen-outbox (ADR 0013).
-- Alleen toevoegingen. Eén bestaande functie wordt vervangen: app.evaluate_monitoring kijkt nu ook naar
-- onderhoudsvensters (en niet alleen naar de componentstatus 'In onderhoud').
--
-- Uitgangspunten:
--  * Regels zijn vaste typen met instelbare drempel, duur, ernst en scope (geen eigen querytaal).
--  * Geen data = geen besluit: zonder metingen of heartbeats gaat een alert niet open en ook niet dicht.
--  * Alerts krijgen geen audittrigger (dat zou elke evaluatie loggen); wie wat deed staat in alert_activity.
--  * Er wordt niets verzonden. De outbox vult zich; het verzenden komt in Fase 8.
--    Een demo-organisatie krijgt nooit een outboxrij (functie én trigger).

-- 1. Regels ---------------------------------------------------------------------------------------

create table public.alert_rules (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references public.organizations on delete cascade,
  rule_type            text not null check (rule_type in ('offline', 'heartbeat_missing', 'cpu_high', 'memory_high', 'disk_full', 'cert_expiring', 'os_outdated')),
  name                 text not null check (char_length(name) between 1 and 120),
  severity             text not null default 'warning' check (severity in ('warning', 'critical')),
  threshold            numeric,
  duration_minutes     integer not null default 0 check (duration_minutes between 0 and 1440),
  scope_type           text not null default 'all' check (scope_type in ('all', 'component_type', 'location')),
  scope_component_type public.component_type,
  scope_location_id    uuid,
  enabled              boolean not null default true,
  default_key          text check (char_length(default_key) <= 40),
  created_by           uuid references public.profiles on delete set null default auth.uid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, default_key),
  check ((scope_type = 'all' and scope_component_type is null and scope_location_id is null)
      or (scope_type = 'component_type' and scope_component_type is not null and scope_location_id is null)
      or (scope_type = 'location' and scope_location_id is not null and scope_component_type is null)),
  check ((rule_type in ('cpu_high', 'memory_high', 'disk_full') and threshold between 1 and 100)
      or (rule_type = 'cert_expiring' and threshold between 1 and 365 and threshold = trunc(threshold))
      or (rule_type in ('offline', 'heartbeat_missing', 'os_outdated') and threshold is null)),
  foreign key (scope_location_id, org_id) references public.locations (id, org_id) on delete cascade
);
create index alert_rules_org_idx on public.alert_rules (org_id, enabled);

-- 2. Alerts en hun geschiedenis ------------------------------------------------------------------

create table public.alerts (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations on delete cascade,
  rule_id           uuid,
  component_id      uuid not null,
  rule_type         text not null,
  severity          text not null check (severity in ('warning', 'critical')),
  title             text not null check (char_length(title) between 1 and 200),
  detail            text check (char_length(detail) <= 500),
  value             numeric,
  status            text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  suppressed_reason text check (suppressed_reason in ('maintenance', 'parent_down')),
  suppressed_by     uuid,
  snoozed_until     timestamptz,
  occurrences       integer not null default 1 check (occurrences >= 1),
  opened_at         timestamptz not null default now(),
  acknowledged_by   uuid references public.profiles on delete set null,
  acknowledged_at   timestamptz,
  resolved_by       uuid references public.profiles on delete set null,
  resolved_at       timestamptz,
  resolution        text check (resolution in ('auto', 'manual')),
  notified_at       timestamptz,
  updated_at        timestamptz not null default now(),
  unique (id, org_id),
  check ((status = 'resolved') = (resolved_at is not null)),
  check ((suppressed_reason = 'parent_down') = (suppressed_by is not null)),
  foreign key (rule_id, org_id) references public.alert_rules (id, org_id) on delete set null (rule_id),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
-- Ontdubbelen: per regel en apparaat hoogstens één alert die nog niet is opgelost.
create unique index alerts_one_active on public.alerts (rule_id, component_id) where status <> 'resolved';
create index alerts_org_status_idx on public.alerts (org_id, status, opened_at desc);
create index alerts_component_idx on public.alerts (component_id, status);

create table public.alert_activity (
  id         bigint generated always as identity primary key,
  org_id     uuid not null references public.organizations on delete cascade,
  alert_id   uuid not null,
  actor_id   uuid references public.profiles on delete set null,   -- leeg = NEXORA zelf
  action     text not null check (action in ('opened', 'reopened', 'acknowledged', 'snoozed', 'unsnoozed', 'resolved', 'auto_resolved', 'suppressed', 'unsuppressed')),
  note       text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  foreign key (alert_id, org_id) references public.alerts (id, org_id) on delete cascade
);
create index alert_activity_alert_idx on public.alert_activity (alert_id, created_at);

-- 3. Onderhoudsvensters --------------------------------------------------------------------------
-- Eenmalig: starts_at tot ends_at. Terugkerend: elke dag of op weekdagen (ISO 1 = maandag), vanaf
-- start_time lokale tijd, duration_minutes lang. starts_at/ends_at begrenzen dan de reeks.

create table public.maintenance_windows (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations on delete cascade,
  name             text not null check (char_length(name) between 1 and 120),
  scope_type       text not null check (scope_type in ('component', 'component_type', 'location')),
  component_id     uuid,
  component_type   public.component_type,
  location_id      uuid,
  recurrence       text not null check (recurrence in ('once', 'daily', 'weekly')),
  starts_at        timestamptz not null,
  ends_at          timestamptz,
  weekdays         smallint[],
  start_time       time,
  duration_minutes integer check (duration_minutes between 5 and 1440),
  timezone         text not null default 'Europe/Amsterdam' check (timezone = 'Europe/Amsterdam'),
  note             text check (char_length(note) <= 500),
  created_by       uuid references public.profiles on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((scope_type = 'component' and component_id is not null and component_type is null and location_id is null)
      or (scope_type = 'component_type' and component_type is not null and component_id is null and location_id is null)
      or (scope_type = 'location' and location_id is not null and component_id is null and component_type is null)),
  check ((recurrence = 'once' and ends_at is not null and ends_at > starts_at and ends_at <= starts_at + interval '31 days'
          and weekdays is null and start_time is null and duration_minutes is null)
      or (recurrence = 'daily' and start_time is not null and duration_minutes is not null and weekdays is null
          and (ends_at is null or ends_at > starts_at))
      or (recurrence = 'weekly' and start_time is not null and duration_minutes is not null
          and weekdays is not null and cardinality(weekdays) between 1 and 7 and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
          and (ends_at is null or ends_at > starts_at))),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade,
  foreign key (location_id, org_id) references public.locations (id, org_id) on delete cascade
);
create index maintenance_windows_org_idx on public.maintenance_windows (org_id);

-- 4. Statushistorie (voor beschikbaarheid) --------------------------------------------------------

create table public.monitoring_state_history (
  id           bigint generated always as identity primary key,
  org_id       uuid not null references public.organizations on delete cascade,
  component_id uuid not null,
  state        text not null check (state in ('online', 'unknown', 'offline')),
  started_at   timestamptz not null,
  ended_at     timestamptz,
  check (ended_at is null or ended_at >= started_at),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
create unique index monitoring_state_history_open on public.monitoring_state_history (component_id) where ended_at is null;
create index monitoring_state_history_org_idx on public.monitoring_state_history (org_id, started_at);

create function app.track_monitoring_state() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.state = old.state then return new; end if;
  update public.monitoring_state_history
     set ended_at = greatest(new.state_since, started_at)
   where component_id = new.component_id and ended_at is null;
  insert into public.monitoring_state_history (org_id, component_id, state, started_at)
  values (new.org_id, new.component_id, new.state, new.state_since);
  return new;
end $$;
create trigger track_state after insert or update of state on public.monitoring_states
  for each row execute function app.track_monitoring_state();

insert into public.monitoring_state_history (org_id, component_id, state, started_at)
select m.org_id, m.component_id, m.state, m.state_since from public.monitoring_states m;

-- 5. Meldingen: voorkeuren, beleid en outbox ------------------------------------------------------

create function app.is_production_org(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizations o where o.id = p_org and o.kind = 'production');
$$;

-- Per organisatie (beheerder): meldingen aan/uit en de minimale ernst.
create table public.notification_policies (
  org_id       uuid primary key references public.organizations on delete cascade,
  enabled      boolean not null default true,
  min_severity text not null default 'warning' check (min_severity in ('warning', 'critical')),
  updated_by   uuid references public.profiles on delete set null default auth.uid(),
  updated_at   timestamptz not null default now()
);

-- Per gebruiker: kanaal, minimale ernst en stille uren (lokale tijd Europe/Amsterdam).
-- Zonder rij gelden standaarden: beheerders en engineers krijgen kritieke alerts per e-mail, viewers niets.
create table public.notification_preferences (
  user_id      uuid not null references public.profiles on delete cascade default auth.uid(),
  org_id       uuid not null references public.organizations on delete cascade,
  channel      text not null default 'email' check (channel in ('email')),
  enabled      boolean not null default true,
  min_severity text not null default 'critical' check (min_severity in ('warning', 'critical')),
  quiet_start  time,
  quiet_end    time,
  updated_at   timestamptz not null default now(),
  primary key (user_id, org_id, channel),
  check ((quiet_start is null) = (quiet_end is null)),
  check (quiet_start is distinct from quiet_end or quiet_start is null)
);

create table public.notification_outbox (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations on delete cascade,
  alert_id        uuid not null,
  user_id         uuid not null references public.profiles on delete cascade,
  channel         text not null check (channel in ('email')),
  event           text not null check (event in ('opened', 'reopened', 'resolved')),
  idempotency_key text not null unique check (char_length(idempotency_key) <= 200),
  payload         jsonb not null,
  status          text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts        smallint not null default 0 check (attempts between 0 and 10),
  max_attempts    smallint not null default 5 check (max_attempts between 1 and 10),
  not_before      timestamptz not null default now(),
  locked_at       timestamptz,
  last_error      text check (char_length(last_error) <= 500),
  created_at      timestamptz not null default now(),
  sent_at         timestamptz,
  foreign key (alert_id, org_id) references public.alerts (id, org_id) on delete cascade
);
create index notification_outbox_due_idx on public.notification_outbox (not_before) where status in ('pending', 'sending');
create index notification_outbox_user_idx on public.notification_outbox (user_id, channel, created_at desc);
create index notification_outbox_org_idx on public.notification_outbox (org_id, created_at desc);

-- Tweede slot op de deur: ook een fout in een functie kan geen demorij in de outbox zetten.
create function app.outbox_production_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_production_org(new.org_id) then
    raise exception 'Een demo-omgeving verstuurt nooit meldingen.';
  end if;
  return new;
end $$;
create trigger outbox_production_only before insert or update of org_id on public.notification_outbox
  for each row execute function app.outbox_production_only();

-- 6. Hulpfuncties ---------------------------------------------------------------------------------

create function app.nl_number(p_value numeric) returns text
language sql immutable set search_path = '' as $$
  select replace(to_char(round(p_value, 1), 'FM9999999990.0'), '.', ',');
$$;

create function app.assert_editor(p_org uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_role(p_org, '{admin,engineer}') then
    raise exception 'Je hebt alleen leesrechten.';
  end if;
end $$;

create function app.window_applies(p_scope text, p_component uuid, p_type public.component_type, p_location uuid,
  c_id uuid, c_type public.component_type, c_location uuid) returns boolean
language sql immutable set search_path = '' as $$
  select case p_scope
    when 'component' then p_component = c_id
    when 'component_type' then p_type = c_type
    when 'location' then c_location is not null and p_location = c_location
    else false end;
$$;

-- Is een venster op p_at actief? Terugkerende vensters duren hoogstens 24 uur, dus vandaag en
-- gisteren (lokale datum) volstaan. Lokale tijd + tijdzone geeft het juiste moment, ook rond zomertijd.
create function app.occurrence_active(p_recurrence text, p_starts timestamptz, p_ends timestamptz, p_weekdays smallint[],
  p_start_time time, p_duration integer, p_tz text, p_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select case when p_recurrence = 'once' then p_at >= p_starts and p_at < p_ends
  else exists (
    select 1
      from generate_series(0, 1) k
     cross join lateral (select (p_at at time zone p_tz)::date - k as day) d
     cross join lateral (select (d.day + p_start_time) at time zone p_tz as s) o
     where o.s <= p_at and p_at < o.s + make_interval(mins => p_duration)
       and o.s >= p_starts and (p_ends is null or o.s < p_ends)
       and (p_recurrence = 'daily' or extract(isodow from d.day)::smallint = any (p_weekdays)))
  end;
$$;

-- In onderhoud: componentstatus 'In onderhoud' (zonder einde) of een actief venster.
create function app.in_maintenance(p_component uuid, p_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.components c where c.id = p_component and c.status = 'maintenance')
      or exists (select 1 from public.maintenance_windows w
                   join public.components c on c.id = p_component and c.org_id = w.org_id
                  where app.window_applies(w.scope_type, w.component_id, w.component_type, w.location_id, c.id, c.type, c.location_id)
                    and app.occurrence_active(w.recurrence, w.starts_at, w.ends_at, w.weekdays, w.start_time, w.duration_minutes, w.timezone, p_at));
$$;

-- Alle onderhoudsmomenten van een apparaat binnen een periode (voor beschikbaarheid).
create function app.maintenance_ranges(p_component uuid, p_from timestamptz, p_to timestamptz) returns tstzmultirange
language sql stable security definer set search_path = '' as $$
  select coalesce(range_agg(x.r), '{}'::tstzmultirange) from (
    select tstzrange(greatest(w.starts_at, p_from), least(w.ends_at, p_to)) as r
      from public.maintenance_windows w
      join public.components c on c.id = p_component and c.org_id = w.org_id
     where w.recurrence = 'once' and w.starts_at < p_to and w.ends_at > p_from
       and app.window_applies(w.scope_type, w.component_id, w.component_type, w.location_id, c.id, c.type, c.location_id)
    union all
    select tstzrange(greatest(o.s, p_from), least(o.s + make_interval(mins => w.duration_minutes), p_to))
      from public.maintenance_windows w
      join public.components c on c.id = p_component and c.org_id = w.org_id
     cross join lateral generate_series((p_from at time zone w.timezone)::date - 1, (p_to at time zone w.timezone)::date, interval '1 day') g(day)
     cross join lateral (select (g.day::date + w.start_time) at time zone w.timezone as s) o
     where w.recurrence <> 'once'
       and app.window_applies(w.scope_type, w.component_id, w.component_type, w.location_id, c.id, c.type, c.location_id)
       and (w.recurrence = 'daily' or extract(isodow from g.day::date)::smallint = any (w.weekdays))
       and o.s >= w.starts_at and (w.ends_at is null or o.s < w.ends_at)
       and o.s < p_to and o.s + make_interval(mins => w.duration_minutes) > p_from
  ) x;
$$;

create function app.range_seconds(p_ranges tstzmultirange) returns bigint
language sql immutable set search_path = '' as $$
  select coalesce(sum(extract(epoch from upper(r) - lower(r))), 0)::bigint from unnest(p_ranges) r;
$$;

-- Ligt een bovenliggend apparaat (volgens de afhankelijkheden, hoogstens 6 lagen) plat?
create function app.down_ancestor(p_component uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  with recursive up(id, depth) as (
    select d.depends_on_id, 1 from public.dependencies d where d.component_id = p_component
    union
    select d.depends_on_id, u.depth + 1 from public.dependencies d join up u on d.component_id = u.id where u.depth < 6
  )
  select u.id
    from up u
    join public.components c on c.id = u.id
    join public.organizations o on o.id = c.org_id
    left join public.monitoring_states m on m.component_id = u.id
   where u.id <> p_component
     and (m.state = 'offline' or (m.state is null and o.kind = 'demo' and c.status = 'offline'))
   order by u.depth, u.id
   limit 1;
$$;

-- Einde van de stille uren als p_at erbinnen valt, anders p_at.
create function app.quiet_until(p_start time, p_end time, p_at timestamptz) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare v_local timestamp := p_at at time zone 'Europe/Amsterdam'; v_time time := v_local::time;
begin
  if p_start is null or p_end is null then return p_at; end if;
  if (p_start < p_end and v_time >= p_start and v_time < p_end) or (p_start > p_end and (v_time >= p_start or v_time < p_end)) then
    return ((v_local::date + case when v_time < p_end then 0 else 1 end) + p_end) at time zone 'Europe/Amsterdam';
  end if;
  return p_at;
end $$;

create function app.log_alert(p_alert uuid, p_org uuid, p_action text, p_actor uuid, p_note text, p_at timestamptz)
returns void language sql security definer set search_path = '' as $$
  insert into public.alert_activity (org_id, alert_id, actor_id, action, note, created_at)
  values (p_org, p_alert, p_actor, p_action, nullif(left(trim(p_note), 500), ''), p_at);
$$;

-- 7. Meldingen in de outbox zetten ---------------------------------------------------------------
-- Idempotent per alert, gebeurtenis, keer dat de alert openging, ontvanger en kanaal.
-- Rate limit: hoogstens 20 meldingen per ontvanger per uur; daarboven een rij met status 'skipped'.

create function app.queue_alert_notification(p_alert uuid, p_event text, p_now timestamptz)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v public.alerts%rowtype; v_policy public.notification_policies%rowtype; v_component text;
  v_count integer := 0; v_status text; v_error text; v_not_before timestamptz; u record;
begin
  select * into v from public.alerts where id = p_alert;
  if not found or not app.is_production_org(v.org_id) then return 0; end if;   -- de demo verstuurt nooit iets
  select * into v_policy from public.notification_policies where org_id = v.org_id;
  if found and not v_policy.enabled then return 0; end if;
  if v.severity = 'warning' and coalesce(v_policy.min_severity, 'warning') = 'critical' then return 0; end if;
  select c.name into v_component from public.components c where c.id = v.component_id;

  for u in
    select m.user_id, p.quiet_start, p.quiet_end
      from public.memberships m
      left join public.notification_preferences p on p.user_id = m.user_id and p.org_id = m.org_id and p.channel = 'email'
     where m.org_id = v.org_id
       and coalesce(p.enabled, m.role in ('admin', 'engineer'))
       and (v.severity = 'critical' or coalesce(p.min_severity, 'critical') = 'warning')
     order by m.user_id
  loop
    v_status := 'pending'; v_error := null;
    -- Stille uren stellen waarschuwingen uit; kritieke meldingen gaan altijd door.
    v_not_before := case when v.severity = 'critical' then p_now else app.quiet_until(u.quiet_start, u.quiet_end, p_now) end;
    if (select count(*) from public.notification_outbox o
         where o.user_id = u.user_id and o.channel = 'email' and o.status <> 'skipped' and o.created_at > p_now - interval '1 hour') >= 20 then
      v_status := 'skipped'; v_error := 'Meldingslimiet bereikt: hoogstens 20 per uur per ontvanger.';
    end if;
    insert into public.notification_outbox (org_id, alert_id, user_id, channel, event, idempotency_key, payload, status, not_before, last_error, created_at)
    values (v.org_id, v.id, u.user_id, 'email', p_event,
            concat_ws(':', v.id, p_event, v.occurrences, u.user_id, 'email'),
            jsonb_build_object('alert_id', v.id, 'event', p_event, 'title', v.title, 'severity', v.severity,
                               'component', v_component, 'detail', v.detail, 'opened_at', v.opened_at),
            v_status, v_not_before, v_error, p_now)
    on conflict (idempotency_key) do nothing;
    if found then v_count := v_count + 1; end if;
  end loop;
  return v_count;
end $$;

-- Voor de verzender (Fase 8): rijen claimen en het resultaat vastleggen. Niet aan gebruikers gegeven.
create function app.claim_outbox(p_limit integer default 20, p_now timestamptz default now())
returns setof public.notification_outbox language sql security definer set search_path = '' as $$
  update public.notification_outbox o
     set status = 'sending', locked_at = p_now, attempts = o.attempts + 1
   where o.id in (
     select x.id from public.notification_outbox x
      where x.attempts < x.max_attempts
        and ((x.status = 'pending' and x.not_before <= p_now)
          or (x.status = 'sending' and x.locked_at < p_now - interval '10 minutes'))
      order by x.not_before
      limit least(greatest(p_limit, 1), 100)
      for update skip locked)
  returning o.*;
$$;

-- Mislukt: opnieuw na 2^pogingen minuten (hoogstens 60), tot max_attempts; daarna 'failed'.
create function app.complete_outbox(p_id uuid, p_ok boolean, p_error text default null, p_now timestamptz default now())
returns text language sql security definer set search_path = '' as $$
  update public.notification_outbox o
     set status = case when p_ok then 'sent' when o.attempts >= o.max_attempts then 'failed' else 'pending' end,
         sent_at = case when p_ok then p_now end,
         not_before = case when p_ok then o.not_before else p_now + make_interval(mins => least(60, power(2, o.attempts)::integer)) end,
         last_error = case when p_ok then null else left(coalesce(p_error, 'Onbekende fout'), 500) end,
         locked_at = null
   where o.id = p_id and o.status = 'sending'
  returning o.status;
$$;

-- 8. Signalen per regel en apparaat ---------------------------------------------------------------
-- firing: true = probleem, false = in orde, null = geen gegevens of nog niet lang genoeg (niets doen).

create function app.alert_signals(p_now timestamptz)
returns table (rule_id uuid, org_id uuid, component_id uuid, rule_type text, severity text, title text,
               firing boolean, value numeric, detail text)
language sql stable security definer set search_path = '' as $$
  with t as (
    select ru.id as rule_id, ru.org_id, ru.rule_type, ru.severity, ru.name, ru.threshold, ru.duration_minutes, o.kind,
           c.id as component_id, c.status::text as component_status, c.is_outdated, c.cert_expires_on, c.os_or_version,
           m.state, m.state_since, m.last_seen_at
      from public.alert_rules ru
      join public.organizations o on o.id = ru.org_id
      join public.components c on c.org_id = ru.org_id and c.status <> 'retired'
       and (ru.scope_type = 'all'
            or (ru.scope_type = 'component_type' and c.type = ru.scope_component_type)
            or (ru.scope_type = 'location' and c.location_id = ru.scope_location_id))
      left join public.monitoring_states m on m.component_id = c.id
     where ru.enabled
  ), today as (select (p_now at time zone 'Europe/Amsterdam')::date as d)
  -- Offline: gemeten toestand, minstens de ingestelde duur. De demo heeft geen agents; daar telt de status uit de demodata.
  select t.rule_id, t.org_id, t.component_id, t.rule_type, t.severity, t.name,
         case when t.state = 'offline' then case when t.state_since <= p_now - make_interval(mins => t.duration_minutes) then true end
              when t.state = 'online' then false
              when t.state is null and t.kind = 'demo' then t.component_status = 'offline' end,
         null::numeric,
         case when t.state is not null then 'Geen heartbeat sinds ' || to_char(t.last_seen_at at time zone 'Europe/Amsterdam', 'DD-MM-YYYY HH24:MI') || '.'
              else 'Status in de demodata: offline.' end
    from t where t.rule_type = 'offline'
  union all
  -- Heartbeat ontbreekt: toestand 'onbekend'. Wordt het offline, dan neemt de offline-regel het over.
  select t.rule_id, t.org_id, t.component_id, t.rule_type, t.severity, t.name,
         case when t.state = 'unknown' then case when t.state_since <= p_now - make_interval(mins => t.duration_minutes) then true end
              when t.state in ('online', 'offline') then false end,
         null::numeric,
         'Laatste heartbeat ' || to_char(t.last_seen_at at time zone 'Europe/Amsterdam', 'DD-MM-YYYY HH24:MI') || '.'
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

-- 9. Evaluatie (elke minuut via pg_cron) ----------------------------------------------------------

create function app.evaluate_alerts(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record; a public.alerts%rowtype; v_found boolean; v_reason text; v_parent uuid; v_changes integer := 0;
begin
  -- Eén evaluatie tegelijk (pg_cron start een job nooit dubbel; dit slot geldt voor handmatige aanroepen).
  perform pg_advisory_xact_lock(hashtext('nexora_evaluate_alerts'));

  -- a. Regel weg of uit, of apparaat uitgefaseerd: sluiten.
  for a in select al.* from public.alerts al
             join public.components c on c.id = al.component_id
             left join public.alert_rules ru on ru.id = al.rule_id
            where al.status <> 'resolved' and (ru.id is null or not ru.enabled or c.status = 'retired')
            for update of al loop
    update public.alerts set status = 'resolved', resolved_at = p_now, resolution = 'auto', updated_at = p_now where id = a.id;
    perform app.log_alert(a.id, a.org_id, 'auto_resolved', null, 'Regel uitgezet of verwijderd, of apparaat uitgefaseerd.', p_now);
    v_changes := v_changes + 1;
  end loop;

  -- b. Verlopen snoozes.
  for a in update public.alerts set snoozed_until = null, updated_at = p_now
            where status <> 'resolved' and snoozed_until <= p_now returning * loop
    perform app.log_alert(a.id, a.org_id, 'unsnoozed', null, 'Snooze verlopen.', p_now);
  end loop;

  -- c. Signalen verwerken.
  for r in select * from app.alert_signals(p_now) s where s.firing is not null loop
    select * into a from public.alerts al
     where al.rule_id = r.rule_id and al.component_id = r.component_id and al.status <> 'resolved' for update;
    v_found := found;

    if r.firing then
      v_reason := null; v_parent := null;
      if app.in_maintenance(r.component_id, p_now) then
        v_reason := 'maintenance';
      elsif r.rule_type in ('offline', 'heartbeat_missing') then
        v_parent := app.down_ancestor(r.component_id);
        if v_parent is not null then v_reason := 'parent_down'; end if;
      end if;

      if not v_found then
        -- Ontdubbelen: binnen een uur na het oplossen gaat dezelfde alert opnieuw open.
        select * into a from public.alerts al
         where al.rule_id = r.rule_id and al.component_id = r.component_id and al.status = 'resolved' and al.resolved_at > p_now - interval '1 hour'
         order by al.resolved_at desc limit 1 for update;
        if found then
          update public.alerts
             set status = 'open', severity = r.severity, title = r.title, detail = r.detail, value = r.value,
                 occurrences = occurrences + 1, acknowledged_by = null, acknowledged_at = null,
                 resolved_by = null, resolved_at = null, resolution = null, snoozed_until = null,
                 suppressed_reason = v_reason, suppressed_by = v_parent, notified_at = null, updated_at = p_now
           where id = a.id returning * into a;
          perform app.log_alert(a.id, a.org_id, 'reopened', null, r.detail, p_now);
        else
          insert into public.alerts (org_id, rule_id, component_id, rule_type, severity, title, detail, value,
                                     suppressed_reason, suppressed_by, opened_at, updated_at)
          values (r.org_id, r.rule_id, r.component_id, r.rule_type, r.severity, r.title, r.detail, r.value,
                  v_reason, v_parent, p_now, p_now)
          returning * into a;
          perform app.log_alert(a.id, a.org_id, 'opened', null, r.detail, p_now);
        end if;
        if v_reason is not null then
          perform app.log_alert(a.id, a.org_id, 'suppressed', null,
            case v_reason when 'maintenance' then 'In onderhoud.' else 'Bovenliggend apparaat is offline.' end, p_now);
        end if;
        v_changes := v_changes + 1;
      elsif (a.severity, a.title, a.detail, a.value, a.suppressed_reason, a.suppressed_by)
            is distinct from (r.severity, r.title, r.detail, r.value, v_reason, v_parent) then
        if a.suppressed_reason is distinct from v_reason then
          perform app.log_alert(a.id, a.org_id, case when v_reason is null then 'unsuppressed' else 'suppressed' end, null,
            case v_reason when 'maintenance' then 'In onderhoud.' when 'parent_down' then 'Bovenliggend apparaat is offline.'
                          else 'Niet langer onderdrukt.' end, p_now);
          v_changes := v_changes + 1;
        end if;
        update public.alerts
           set severity = r.severity, title = r.title, detail = r.detail, value = r.value,
               suppressed_reason = v_reason, suppressed_by = v_parent, updated_at = p_now
         where id = a.id returning * into a;
      end if;

      -- Melden zodra de alert zichtbaar is: open, niet onderdrukt, niet gesnoozed, nog niet gemeld.
      if a.status = 'open' and a.suppressed_reason is null and a.snoozed_until is null and a.notified_at is null then
        perform app.queue_alert_notification(a.id, case when a.occurrences > 1 then 'reopened' else 'opened' end, p_now);
        update public.alerts set notified_at = p_now where id = a.id;
      end if;

    elsif v_found then
      update public.alerts set status = 'resolved', resolved_at = p_now, resolution = 'auto', snoozed_until = null, updated_at = p_now
       where id = a.id;
      perform app.log_alert(a.id, a.org_id, 'auto_resolved', null, 'Probleem niet meer gemeten.', p_now);
      if a.notified_at is not null then
        perform app.queue_alert_notification(a.id, 'resolved', p_now);
      end if;
      v_changes := v_changes + 1;
    end if;
  end loop;

  return v_changes;
end $$;

-- Bewaartermijnen: opgeloste alerts en statushistorie 400 dagen, afgehandelde outboxrijen 30 dagen.
create function app.purge_alerting(p_now timestamptz default now())
returns void language sql security definer set search_path = '' as $$
  delete from public.alerts where status = 'resolved' and resolved_at < p_now - interval '400 days';
  delete from public.monitoring_state_history where ended_at < p_now - interval '400 days';
  update public.notification_outbox set status = 'failed', last_error = coalesce(last_error, 'Geen resultaat van de verzender.'), locked_at = null
   where status = 'sending' and attempts >= max_attempts and locked_at < p_now - interval '10 minutes';
  delete from public.notification_outbox where status in ('sent', 'failed', 'skipped') and created_at < p_now - interval '30 days';
$$;

-- Bestaande statusafleiding: onderhoud volgt nu ook de vensters.
create or replace function app.evaluate_monitoring(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_derived text; v_transitions integer := 0;
begin
  for r in select m.* from public.monitoring_states m for update loop
    v_derived := app.derive_monitoring_state(r.last_seen_at, r.interval_s, p_now);
    if v_derived = r.state then
      update public.monitoring_states set candidate_state = null, candidate_count = 0, evaluated_at = p_now where component_id = r.component_id;
    elsif r.candidate_state = v_derived and r.candidate_count + 1 >= 2 then
      update public.monitoring_states set state = v_derived, state_since = p_now, candidate_state = null, candidate_count = 0, evaluated_at = p_now
       where component_id = r.component_id;
      v_transitions := v_transitions + 1;
      if not app.in_maintenance(r.component_id, p_now) then
        insert into public.infrastructure_events (org_id, component_id, event_type, severity, message, source)
        values (r.org_id, r.component_id,
                case v_derived when 'online' then 'online' when 'offline' then 'offline' else 'warning' end,
                case v_derived when 'online' then 'info' when 'offline' then 'critical' else 'warning' end,
                case v_derived
                  when 'online' then 'Weer online: heartbeat ontvangen.'
                  when 'offline' then 'Offline: geen heartbeat sinds ' || to_char(r.last_seen_at at time zone 'Europe/Amsterdam', 'DD-MM HH24:MI') || '.'
                  else 'Heartbeat blijft uit sinds ' || to_char(r.last_seen_at at time zone 'Europe/Amsterdam', 'DD-MM HH24:MI') || '; status onbekend.' end,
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

-- 10. Acties van gebruikers (admin en engineer) --------------------------------------------------

create function public.acknowledge_alert(p_org uuid, p_alert uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.alerts%rowtype;
begin
  perform app.assert_editor(p_org);
  select * into v from public.alerts where id = p_alert and org_id = p_org for update;
  if not found then raise exception 'Deze alert bestaat niet (meer).'; end if;
  if v.status <> 'open' then raise exception 'Alleen een open alert kun je bevestigen.'; end if;
  update public.alerts set status = 'acknowledged', acknowledged_by = auth.uid(), acknowledged_at = now(), updated_at = now() where id = v.id;
  perform app.log_alert(v.id, v.org_id, 'acknowledged', auth.uid(), p_note, now());
end $$;

-- p_minutes 0 heft een snooze op.
create function public.snooze_alert(p_org uuid, p_alert uuid, p_minutes integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.alerts%rowtype;
begin
  perform app.assert_editor(p_org);
  if p_minutes is null or p_minutes not in (0, 60, 240, 1440, 10080) then raise exception 'Kies hoe lang de snooze duurt.'; end if;
  select * into v from public.alerts where id = p_alert and org_id = p_org for update;
  if not found then raise exception 'Deze alert bestaat niet (meer).'; end if;
  if v.status = 'resolved' then raise exception 'Een opgeloste alert kun je niet snoozen.'; end if;
  if p_minutes = 0 then
    if v.snoozed_until is null then return; end if;
    update public.alerts set snoozed_until = null, updated_at = now() where id = v.id;
    perform app.log_alert(v.id, v.org_id, 'unsnoozed', auth.uid(), 'Snooze opgeheven.', now());
  else
    update public.alerts set snoozed_until = now() + make_interval(mins => p_minutes), updated_at = now() where id = v.id;
    perform app.log_alert(v.id, v.org_id, 'snoozed', auth.uid(),
      'Tot ' || to_char((now() + make_interval(mins => p_minutes)) at time zone 'Europe/Amsterdam', 'DD-MM-YYYY HH24:MI') || '.', now());
  end if;
end $$;

create function public.resolve_alert(p_org uuid, p_alert uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.alerts%rowtype;
begin
  perform app.assert_editor(p_org);
  select * into v from public.alerts where id = p_alert and org_id = p_org for update;
  if not found then raise exception 'Deze alert bestaat niet (meer).'; end if;
  if v.status = 'resolved' then raise exception 'Deze alert is al opgelost.'; end if;
  update public.alerts set status = 'resolved', resolved_at = now(), resolved_by = auth.uid(), resolution = 'manual', snoozed_until = null, updated_at = now()
   where id = v.id;
  perform app.log_alert(v.id, v.org_id, 'resolved', auth.uid(), p_note, now());
end $$;

-- 11. Lezen voor de UI (security invoker: RLS bepaalt wat iemand ziet) -----------------------------

-- Per venster: actief tot, of de volgende start (binnen 8 dagen voor terugkerende vensters).
create function public.maintenance_schedule(p_org uuid)
returns table (id uuid, active_until timestamptz, next_start timestamptz)
language sql stable security invoker set search_path = '' as $$
  select w.id,
         case when w.recurrence = 'once' then case when now() >= w.starts_at and now() < w.ends_at then w.ends_at end else occ.active_until end,
         case when w.recurrence = 'once' then case when w.starts_at > now() then w.starts_at end else occ.next_start end
    from public.maintenance_windows w
    left join lateral (
      select max(o.e) filter (where o.s <= now() and now() < o.e) as active_until,
             min(o.s) filter (where o.s > now()) as next_start
        from generate_series((now() at time zone w.timezone)::date - 1, (now() at time zone w.timezone)::date + 8, interval '1 day') g(day)
       cross join lateral (select (g.day::date + w.start_time) at time zone w.timezone as s) s0
       cross join lateral (select s0.s, s0.s + make_interval(mins => w.duration_minutes) as e) o
       where w.recurrence <> 'once'
         and (w.recurrence = 'daily' or extract(isodow from g.day::date)::smallint = any (w.weekdays))
         and o.s >= w.starts_at and (w.ends_at is null or o.s < w.ends_at)
    ) occ on true
   where w.org_id = p_org;
$$;

-- Beschikbaarheid = online / (online + offline), gemeten, zonder onderhoud. 'Onbekend' telt niet mee
-- maar wordt apart teruggegeven. Zonder statushistorie geen rij: er is dan niets gemeten.
create function public.availability(p_org uuid, p_from timestamptz, p_to timestamptz)
returns table (component_id uuid, online_s bigint, offline_s bigint, unknown_s bigint, maintenance_s bigint,
               measured_from timestamptz, availability numeric)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '400 days' then
    raise exception 'Kies een periode van hoogstens 400 dagen.';
  end if;
  return query
  with h as (
    select s.component_id, s.state, s.started_at,
           tstzrange(greatest(s.started_at, p_from), least(coalesce(s.ended_at, now()), p_to)) as r
      from public.monitoring_state_history s
     where s.org_id = p_org and s.started_at < p_to and coalesce(s.ended_at, now()) > p_from
       and greatest(s.started_at, p_from) < least(coalesce(s.ended_at, now()), p_to)
  ), per as (
    select h.component_id,
           coalesce(range_agg(h.r) filter (where h.state = 'online'), '{}'::tstzmultirange) as on_r,
           coalesce(range_agg(h.r) filter (where h.state = 'offline'), '{}'::tstzmultirange) as off_r,
           coalesce(range_agg(h.r) filter (where h.state = 'unknown'), '{}'::tstzmultirange) as unk_r,
           range_agg(h.r) as all_r, min(h.started_at) as first_seen
      from h group by h.component_id
  ), m as (
    select per.*, app.maintenance_ranges(per.component_id, p_from, p_to) * per.all_r as maint from per
  ), secs as (
    select m.component_id, app.range_seconds(m.on_r - m.maint) as on_s, app.range_seconds(m.off_r - m.maint) as off_s,
           app.range_seconds(m.unk_r - m.maint) as unk_s, app.range_seconds(m.maint) as maint_s, greatest(m.first_seen, p_from) as measured
      from m
  )
  select secs.component_id, secs.on_s, secs.off_s, secs.unk_s, secs.maint_s, secs.measured,
         case when secs.on_s + secs.off_s > 0 then round(100.0 * secs.on_s / (secs.on_s + secs.off_s), 3) end
    from secs;
end $$;

-- 12. Standaardregels (§9.2), ook voor bestaande organisaties --------------------------------------

create function app.add_default_alert_rules(p_org uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.alert_rules (org_id, rule_type, name, severity, threshold, duration_minutes, default_key, created_by)
  values
    (p_org, 'offline', 'Apparaat offline', 'critical', null, 5, 'offline', null),
    (p_org, 'heartbeat_missing', 'Heartbeat ontbreekt', 'warning', null, 0, 'heartbeat_missing', null),
    (p_org, 'cpu_high', 'Hoge CPU-belasting', 'warning', 90, 15, 'cpu_high', null),
    (p_org, 'memory_high', 'Hoog geheugengebruik', 'warning', 90, 15, 'memory_high', null),
    (p_org, 'disk_full', 'Schijf bijna vol', 'critical', 90, 0, 'disk_full', null),
    (p_org, 'cert_expiring', 'Certificaat verloopt binnenkort', 'warning', 30, 0, 'cert_expiring', null),
    (p_org, 'os_outdated', 'Verouderd besturingssysteem', 'warning', null, 0, 'os_outdated', null)
  on conflict (org_id, default_key) do nothing;
$$;

create function app.add_default_alert_rules_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.add_default_alert_rules(new.id);
  return new;
end $$;
create trigger alert_default_rules after insert on public.organizations
  for each row execute function app.add_default_alert_rules_trigger();

select app.add_default_alert_rules(o.id) from public.organizations o;

-- Grenzen per organisatie: 50 regels, 200 onderhoudsvensters.
create function app.limit_alerting_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'alert_rules' and (select count(*) from public.alert_rules where org_id = new.org_id) >= 50 then
    raise exception 'Een organisatie kan hoogstens 50 alertregels hebben.';
  elsif tg_table_name = 'maintenance_windows' and (select count(*) from public.maintenance_windows where org_id = new.org_id) >= 200 then
    raise exception 'Een organisatie kan hoogstens 200 onderhoudsvensters hebben.';
  end if;
  return new;
end $$;
create trigger limit_rows before insert on public.alert_rules for each row execute function app.limit_alerting_rows();
create trigger limit_rows before insert on public.maintenance_windows for each row execute function app.limit_alerting_rows();

-- 13. RLS, triggers en rechten --------------------------------------------------------------------

alter table public.alert_rules enable row level security;
alter table public.alerts enable row level security;
alter table public.alert_activity enable row level security;
alter table public.maintenance_windows enable row level security;
alter table public.monitoring_state_history enable row level security;
alter table public.notification_policies enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notification_outbox enable row level security;

create policy alert_rules_select on public.alert_rules for select to authenticated using (app.is_member(org_id));
create policy alert_rules_insert on public.alert_rules for insert to authenticated with check (app.has_role(org_id, '{admin}'));
create policy alert_rules_update on public.alert_rules for update to authenticated
  using (app.has_role(org_id, '{admin}')) with check (app.has_role(org_id, '{admin}'));
create policy alert_rules_delete on public.alert_rules for delete to authenticated using (app.has_role(org_id, '{admin}'));

create policy alerts_select on public.alerts for select to authenticated using (app.is_member(org_id));
create policy alert_activity_select on public.alert_activity for select to authenticated using (app.is_member(org_id));
create policy monitoring_state_history_select on public.monitoring_state_history for select to authenticated using (app.is_member(org_id));

create policy maintenance_windows_select on public.maintenance_windows for select to authenticated using (app.is_member(org_id));
create policy maintenance_windows_insert on public.maintenance_windows for insert to authenticated with check (app.has_role(org_id, '{admin,engineer}'));
create policy maintenance_windows_update on public.maintenance_windows for update to authenticated
  using (app.has_role(org_id, '{admin,engineer}')) with check (app.has_role(org_id, '{admin,engineer}'));
create policy maintenance_windows_delete on public.maintenance_windows for delete to authenticated using (app.has_role(org_id, '{admin,engineer}'));

create policy notification_policies_select on public.notification_policies for select to authenticated using (app.is_member(org_id));
create policy notification_policies_insert on public.notification_policies for insert to authenticated
  with check (app.has_role(org_id, '{admin}') and app.is_production_org(org_id));
create policy notification_policies_update on public.notification_policies for update to authenticated
  using (app.has_role(org_id, '{admin}')) with check (app.has_role(org_id, '{admin}') and app.is_production_org(org_id));

create policy notification_preferences_own on public.notification_preferences for all to authenticated
  using (user_id = (select auth.uid()) and app.is_member(org_id))
  with check (user_id = (select auth.uid()) and app.is_member(org_id) and app.is_production_org(org_id));

-- Outbox: je eigen meldingen, of alle meldingen van de organisatie als beheerder. Schrijven alleen via functies.
create policy notification_outbox_select on public.notification_outbox for select to authenticated
  using (user_id = (select auth.uid()) or app.has_role(org_id, '{admin}'));

create trigger touch before update on public.alert_rules for each row execute function app.touch_updated_at();
create trigger touch before update on public.maintenance_windows for each row execute function app.touch_updated_at();
create trigger touch before update on public.notification_policies for each row execute function app.touch_updated_at();
create trigger touch before update on public.notification_preferences for each row execute function app.touch_updated_at();
create trigger audit after insert or update or delete on public.alert_rules for each row execute function app.audit_trigger();
create trigger audit after insert or update or delete on public.maintenance_windows for each row execute function app.audit_trigger();
create trigger audit after insert or update or delete on public.notification_policies for each row execute function app.audit_trigger();
do $$ declare t text; begin
  foreach t in array array['alert_rules', 'alerts', 'alert_activity', 'maintenance_windows', 'monitoring_state_history',
                           'notification_policies', 'notification_preferences', 'notification_outbox'] loop
    execute format('create trigger org_id_locked before update of org_id on public.%I for each row execute function app.prevent_org_change()', t);
  end loop;
end $$;

revoke all on public.alert_rules, public.alerts, public.alert_activity, public.maintenance_windows, public.monitoring_state_history,
  public.notification_policies, public.notification_preferences, public.notification_outbox from anon, authenticated;
grant select on public.alert_rules, public.alerts, public.alert_activity, public.maintenance_windows, public.monitoring_state_history,
  public.notification_policies, public.notification_preferences, public.notification_outbox to authenticated;
-- Regels: het type ligt vast na aanmaken; alleen de instellingen zijn te wijzigen.
grant insert (org_id, rule_type, name, severity, threshold, duration_minutes, scope_type, scope_component_type, scope_location_id, enabled)
  on public.alert_rules to authenticated;
grant update (name, severity, threshold, duration_minutes, scope_type, scope_component_type, scope_location_id, enabled)
  on public.alert_rules to authenticated;
grant delete on public.alert_rules to authenticated;
grant insert (org_id, name, scope_type, component_id, component_type, location_id, recurrence, starts_at, ends_at, weekdays, start_time, duration_minutes, note)
  on public.maintenance_windows to authenticated;
grant update (name, scope_type, component_id, component_type, location_id, recurrence, starts_at, ends_at, weekdays, start_time, duration_minutes, note)
  on public.maintenance_windows to authenticated;
grant delete on public.maintenance_windows to authenticated;
grant insert (org_id, enabled, min_severity) on public.notification_policies to authenticated;
grant update (enabled, min_severity) on public.notification_policies to authenticated;
grant insert (org_id, channel, enabled, min_severity, quiet_start, quiet_end) on public.notification_preferences to authenticated;
grant update (enabled, min_severity, quiet_start, quiet_end) on public.notification_preferences to authenticated;
grant delete on public.notification_preferences to authenticated;

revoke all on function app.track_monitoring_state(), app.is_production_org(uuid), app.outbox_production_only(), app.assert_editor(uuid),
  app.in_maintenance(uuid, timestamptz), app.maintenance_ranges(uuid, timestamptz, timestamptz), app.down_ancestor(uuid),
  app.log_alert(uuid, uuid, text, uuid, text, timestamptz), app.queue_alert_notification(uuid, text, timestamptz),
  app.claim_outbox(integer, timestamptz), app.complete_outbox(uuid, boolean, text, timestamptz), app.alert_signals(timestamptz),
  app.evaluate_alerts(timestamptz), app.purge_alerting(timestamptz), app.add_default_alert_rules(uuid),
  app.add_default_alert_rules_trigger(), app.limit_alerting_rows() from public, anon, authenticated;
-- Beleid en voorkeuren gebruiken deze controle in RLS; beschikbaarheid gebruikt de onderhoudsmomenten.
grant execute on function app.is_production_org(uuid), app.maintenance_ranges(uuid, timestamptz, timestamptz) to authenticated;
revoke all on function public.acknowledge_alert(uuid, uuid, text), public.snooze_alert(uuid, uuid, integer), public.resolve_alert(uuid, uuid, text),
  public.maintenance_schedule(uuid), public.availability(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.acknowledge_alert(uuid, uuid, text), public.snooze_alert(uuid, uuid, integer), public.resolve_alert(uuid, uuid, text),
  public.maintenance_schedule(uuid), public.availability(uuid, timestamptz, timestamptz) to authenticated;

-- 14. Planner -------------------------------------------------------------------------------------
select cron.schedule('nexora_evaluate_alerts', '* * * * *', 'select app.evaluate_alerts()');
select cron.schedule('nexora_purge_alerting', '17 3 * * *', 'select app.purge_alerting()');

-- Terugdraaien (handmatig, alleen als nodig):
--   select cron.unschedule('nexora_evaluate_alerts'); select cron.unschedule('nexora_purge_alerting');
--   drop trigger alert_default_rules on public.organizations; drop trigger track_state on public.monitoring_states;
--   herstel app.evaluate_monitoring uit 20261213000000 (alleen componentstatus 'maintenance').
--   drop function public.availability(uuid, timestamptz, timestamptz), public.maintenance_schedule(uuid),
--     public.resolve_alert(uuid, uuid, text), public.snooze_alert(uuid, uuid, integer), public.acknowledge_alert(uuid, uuid, text),
--     app.purge_alerting(timestamptz), app.evaluate_alerts(timestamptz), app.alert_signals(timestamptz),
--     app.complete_outbox(uuid, boolean, text, timestamptz), app.claim_outbox(integer, timestamptz),
--     app.queue_alert_notification(uuid, text, timestamptz), app.log_alert(uuid, uuid, text, uuid, text, timestamptz),
--     app.quiet_until(time, time, timestamptz), app.down_ancestor(uuid), app.range_seconds(tstzmultirange),
--     app.maintenance_ranges(uuid, timestamptz, timestamptz), app.in_maintenance(uuid, timestamptz),
--     app.occurrence_active(text, timestamptz, timestamptz, smallint[], time, integer, text, timestamptz),
--     app.window_applies(text, uuid, public.component_type, uuid, uuid, public.component_type, uuid),
--     app.assert_editor(uuid), app.nl_number(numeric), app.add_default_alert_rules_trigger(), app.add_default_alert_rules(uuid),
--     app.limit_alerting_rows(), app.track_monitoring_state() cascade;
--   drop table public.notification_outbox, public.notification_preferences, public.notification_policies,
--     public.monitoring_state_history, public.maintenance_windows, public.alert_activity, public.alerts, public.alert_rules;
--   drop function app.outbox_production_only(), app.is_production_org(uuid);
