-- Fase 7b: collector en netwerkdetectie (ADR 0015).
-- Een apparaat met de agent kan de rol van collector krijgen. Beheerders bepalen per collector welke subnetten
-- gescand mogen worden; op de pc zelf moet dezelfde reeks ook zijn toegestaan. Gevonden apparaten komen in een
-- aparte lijst en worden pas een apparaat in de inventaris als iemand ze bevestigt.

alter table public.hardware_inventory drop constraint hardware_inventory_source_check;
alter table public.hardware_inventory add constraint hardware_inventory_source_check
  check (source in ('manual', 'agent', 'demo', 'integration', 'collector'));

-- 1. Tabellen ------------------------------------------------------------------------------------

create table public.collectors (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  component_id   uuid not null,
  enabled        boolean not null default true,
  -- Gemeld door de collector zelf: wat lokaal is toegestaan. Ontbreekt dit, dan heeft hij zich nog niet gemeld.
  local_subnets  cidr[],
  snmp_subnets   cidr[],
  last_contact_at timestamptz,
  created_at     timestamptz not null default now(),
  unique (component_id),
  unique (id, org_id),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
create index collectors_org_idx on public.collectors (org_id);

create table public.discovery_scopes (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations (id) on delete cascade,
  collector_id      uuid not null,
  name              text not null check (char_length(trim(name)) between 1 and 80),
  cidr              cidr not null,
  enabled           boolean not null default true,
  interval_minutes  integer not null default 1440 check (interval_minutes between 15 and 10080),
  rate_per_second   integer not null default 20 check (rate_per_second between 1 and 100),
  window_start      time,
  window_end        time,
  use_snmp          boolean not null default true,
  scan_requested_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (collector_id, cidr),
  unique (id, org_id),
  foreign key (collector_id, org_id) references public.collectors (id, org_id) on delete cascade,
  -- Alleen privéadressen en hoogstens 4096 adressen per reeks: nooit het internet scannen.
  constraint discovery_scopes_private check (family(cidr) = 4 and masklen(cidr) between 20 and 32
    and (cidr <<= '10.0.0.0/8'::cidr or cidr <<= '172.16.0.0/12'::cidr or cidr <<= '192.168.0.0/16'::cidr)),
  constraint discovery_scopes_window check ((window_start is null) = (window_end is null) and window_start is distinct from window_end
    or (window_start is null and window_end is null))
);
create index discovery_scopes_org_idx on public.discovery_scopes (org_id);

-- Zichtbaar scanlogboek (§8.4). Naam en reeks staan erin, zodat het logboek klopt als de reeks later wijzigt.
create table public.discovery_scans (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  collector_id   uuid not null,
  scope_id       uuid,
  client_id      uuid not null,
  scope_name     text not null,
  cidr           cidr not null,
  trigger        text not null check (trigger in ('schedule', 'manual')),
  status         text not null default 'running' check (status in ('running', 'completed', 'failed', 'aborted')),
  hosts_total    integer not null default 0,
  hosts_probed   integer not null default 0,
  responders     integer not null default 0,
  new_candidates integer not null default 0,
  error          text check (char_length(error) <= 300),
  started_at     timestamptz not null default now(),
  last_report_at timestamptz not null default now(),
  finished_at    timestamptz,
  unique (collector_id, client_id),
  foreign key (collector_id, org_id) references public.collectors (id, org_id) on delete cascade,
  foreign key (scope_id, org_id) references public.discovery_scopes (id, org_id) on delete set null (scope_id)
);
create index discovery_scans_org_idx on public.discovery_scans (org_id, started_at desc);
create index discovery_scans_scope_idx on public.discovery_scans (scope_id, started_at desc);
create index discovery_scans_started_idx on public.discovery_scans (started_at);

create table public.discovery_candidates (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  collector_id   uuid,
  scope_id       uuid,
  ip_address     inet not null,
  mac_address    text check (mac_address ~ '^[0-9A-F]{2}(:[0-9A-F]{2}){5}$'),
  hostname       text check (char_length(hostname) <= 255),
  vendor         text check (char_length(vendor) <= 120),
  model          text check (char_length(model) <= 120),
  serial         text check (char_length(serial) <= 120),
  sys_name       text check (char_length(sys_name) <= 255),
  sys_descr      text check (char_length(sys_descr) <= 500),
  category       text check (category in ('laptop', 'desktop', 'server', 'virtual_machine', 'network_switch', 'router',
                                          'firewall', 'nas', 'access_point', 'printer', 'other')),
  methods        text[] not null default '{}',
  status         text not null default 'new' check (status in ('new', 'accepted', 'ignored')),
  component_id   uuid,
  decided_by     uuid references auth.users (id) on delete set null,
  decided_at     timestamptz,
  first_seen_at  timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  foreign key (collector_id, org_id) references public.collectors (id, org_id) on delete set null (collector_id),
  foreign key (scope_id, org_id) references public.discovery_scopes (id, org_id) on delete set null (scope_id),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete set null (component_id)
);
create unique index discovery_candidates_mac_idx on public.discovery_candidates (org_id, mac_address) where mac_address is not null;
create index discovery_candidates_ip_idx on public.discovery_candidates (org_id, ip_address);
create index discovery_candidates_status_idx on public.discovery_candidates (org_id, status, last_seen_at desc);
create index discovery_candidates_component_idx on public.discovery_candidates (component_id) where component_id is not null;
create index discovery_candidates_collector_idx on public.discovery_candidates (collector_id) where collector_id is not null;
create index discovery_candidates_scope_idx on public.discovery_candidates (scope_id) where scope_id is not null;

-- 2. Hulpfuncties --------------------------------------------------------------------------------

create function app.discovery_production_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_production_org(new.org_id) then
    raise exception 'Netwerkdetectie werkt alleen in een productieomgeving.';
  end if;
  if tg_table_name = 'collectors' and tg_op = 'INSERT' and (select count(*) from public.collectors where org_id = new.org_id) >= 20 then
    raise exception 'Een organisatie kan hoogstens 20 collectors hebben.';
  elsif tg_table_name = 'discovery_scopes' and tg_op = 'INSERT' and (select count(*) from public.discovery_scopes where org_id = new.org_id) >= 100 then
    raise exception 'Een organisatie kan hoogstens 100 subnetten laten scannen.';
  end if;
  return new;
end $$;

-- "Nu scannen" krijgt altijd de servertijd; een tijdstip in de toekomst zou eindeloos scannen betekenen.
create function app.stamp_scan_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.scan_requested_at := now();
  return new;
end $$;

-- Verdwijnt het gekoppelde apparaat, dan is de vondst weer onbevestigd.
create function app.candidate_component_gone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.component_id is null and new.status = 'accepted' then
    new.status := 'new'; new.decided_by := null; new.decided_at := null;
  end if;
  return new;
end $$;

-- Einde van het lopende tijdvenster, 'infinity' zonder venster, of null als er nu niet gescand mag worden. Nederlandse tijd.
create function app.scan_window_end(p_start time, p_end time, p_now timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select case
    when p_start is null then 'infinity'::timestamptz
    when p_start < p_end and t.local::time >= p_start and t.local::time < p_end then (t.local::date + p_end) at time zone 'Europe/Amsterdam'
    when p_start > p_end and t.local::time >= p_start then (t.local::date + 1 + p_end) at time zone 'Europe/Amsterdam'
    when p_start > p_end and t.local::time < p_end then (t.local::date + p_end) at time zone 'Europe/Amsterdam'
  end
  from (select p_now at time zone 'Europe/Amsterdam' as local) t;
$$;

-- Serienummer dat echt iets zegt; opvulwaarden van fabrikanten tellen niet (gelijk aan device_identity_signals).
create function app.usable_serial(p text) returns text language sql immutable set search_path = '' as $$
  select upper(trim(p)) where char_length(trim(p)) between 4 and 120
    and lower(trim(p)) !~ '^(to be filled.*|default string|system serial number|not (specified|applicable|available)|none|unknown|invalid|serial|[0 .-]+|1234567.*|x+)$';
$$;

-- Tekst van het netwerk is onbetrouwbaar: stuurtekens eruit, inkorten, leeg wordt null.
create function app.clean_text(p text, p_max integer) returns text language sql immutable set search_path = '' as $$
  select nullif(left(trim(regexp_replace(p, '[[:cntrl:][:space:]]+', ' ', 'g')), p_max), '');
$$;

-- Controleert limieten en sleutel voor beide collectorfuncties. Geeft {status:200, org_id, component_id} of een fout.
create function app.collector_auth(p_token text, p_ip_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_retry integer; d record;
begin
  v_retry := app.hit_rate_limit('collector_ip', left(coalesce(p_ip_key, 'onbekend'), 200), 600, 60);
  if v_retry > 0 then return jsonb_build_object('status', 429, 'error', 'Te veel verzoeken.', 'retry_after', v_retry); end if;
  if coalesce(p_token, '') !~ '^nxd_[0-9a-f]{64}$' then
    return jsonb_build_object('status', 401, 'error', 'Ontbrekende of ongeldige sleutel.');
  end if;
  select c.id, c.org_id, c.component_id into d from public.device_credentials c
   where c.secret_hash = app.secret_hash(p_token) and c.revoked_at is null;
  if d.id is null then return jsonb_build_object('status', 401, 'error', 'Sleutel is onbekend of ingetrokken.'); end if;
  if not app.is_production_org(d.org_id) then
    return jsonb_build_object('status', 403, 'error', 'De demo-omgeving neemt geen gegevens aan.');
  end if;
  v_retry := app.hit_rate_limit('collector_credential', d.id::text, 240, 60);
  if v_retry > 0 then return jsonb_build_object('status', 429, 'error', 'Te veel verzoeken voor deze sleutel.', 'retry_after', v_retry); end if;
  return jsonb_build_object('status', 200, 'org_id', d.org_id, 'component_id', d.component_id);
end $$;

create function app.valid_cidrs(p jsonb) returns cidr[] language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 64 then return '{}'; end if;
  return coalesce((select array_agg(v::cidr order by v::cidr) from jsonb_array_elements_text(p) v), '{}');
exception when others then return '{}';
end $$;

-- 3. Functies voor de collector (aangeroepen door de API-route, zonder sessie) --------------------

-- Wat mag en moet er nu gescand worden? De server rekent de planning uit; de collector past zijn lokale lijst toe.
create function public.collector_config(p_token text, p_info jsonb, p_ip_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a jsonb; c record; v_now timestamptz := now(); v_scopes jsonb;
begin
  a := app.collector_auth(p_token, p_ip_key);
  if (a ->> 'status')::integer <> 200 then return a; end if;
  update public.collectors set last_contact_at = v_now,
         local_subnets = app.valid_cidrs(p_info -> 'subnets'), snmp_subnets = app.valid_cidrs(p_info -> 'snmp_subnets')
   where component_id = (a ->> 'component_id')::uuid and org_id = (a ->> 'org_id')::uuid returning * into c;
  if c.id is null then return jsonb_build_object('status', 200, 'collector', false, 'scopes', '[]'::jsonb); end if;

  -- Een scan zonder bericht in 15 minuten is afgebroken (pc uit, netwerk weg).
  update public.discovery_scans set status = 'aborted', finished_at = v_now, error = 'De collector meldde zich niet meer.'
   where collector_id = c.id and status = 'running' and last_report_at < v_now - interval '15 minutes';

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'cidr', s.cidr::text, 'rate_per_second', s.rate_per_second, 'use_snmp', s.use_snmp,
           'trigger', case when s.manual then 'manual' else 'schedule' end,
           'due', s.window_until is not null and not s.running and (s.manual or s.last_started is null or s.last_started + make_interval(mins => s.interval_minutes) <= v_now),
           -- Relatief: de klok van de collector kan afwijken.
           'run_for_s', case when s.window_until <> 'infinity' then extract(epoch from s.window_until - v_now)::integer end
         ) order by s.manual desc, s.last_started nulls first, s.cidr), '[]'::jsonb) into v_scopes
    from (
      select d.*, l.last_started, l.running, app.scan_window_end(d.window_start, d.window_end, v_now) as window_until,
             coalesce(d.scan_requested_at > coalesce(l.last_started, '-infinity'), false) as manual
        from public.discovery_scopes d
        cross join lateral (select max(x.started_at) as last_started, coalesce(bool_or(x.status = 'running'), false) as running
                              from public.discovery_scans x where x.scope_id = d.id) l
       where d.collector_id = c.id and d.enabled and c.enabled) s;
  return jsonb_build_object('status', 200, 'collector', c.enabled, 'scopes', v_scopes);
end $$;

-- Voortgang en gevonden apparaten. Het antwoord zegt of de collector door mag gaan.
create function public.collector_report(p_token text, p_payload jsonb, p_ip_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a jsonb; v_org uuid; c record; s record; v_scan public.discovery_scans%rowtype; h jsonb; v_now timestamptz := now();
  v_client uuid; v_state text; v_ip inet; v_mac text; v_serial text; v_found uuid; v_methods text[];
  v_new integer := 0; v_seen integer := 0; v_rejected integer := 0; v_count integer; v_manual boolean; v_category text;
begin
  a := app.collector_auth(p_token, p_ip_key);
  if (a ->> 'status')::integer <> 200 then return a; end if;
  v_org := (a ->> 'org_id')::uuid;
  select * into c from public.collectors where component_id = (a ->> 'component_id')::uuid and org_id = v_org;
  if c.id is null then return jsonb_build_object('status', 403, 'error', 'Dit apparaat is geen collector.'); end if;

  v_state := p_payload ->> 'state';
  if jsonb_typeof(p_payload) is distinct from 'object' or v_state is null or v_state not in ('running', 'completed', 'failed', 'aborted')
     or coalesce(p_payload ->> 'scan_id', '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
     or coalesce(p_payload ->> 'scope_id', '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
     or coalesce(p_payload ->> 'hosts_probed', '0') !~ '^[0-9]{1,4}$' then
    return jsonb_build_object('status', 400, 'error', 'Ongeldig scanbericht.');
  end if;
  if jsonb_typeof(coalesce(p_payload -> 'hosts', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_payload -> 'hosts', '[]'::jsonb)) > 256 then
    return jsonb_build_object('status', 413, 'error', 'Maximaal 256 apparaten per bericht.');
  end if;
  v_client := (p_payload ->> 'scan_id')::uuid;
  update public.collectors set last_contact_at = v_now where id = c.id; -- een scan kan langer duren dan een uur

  -- Meldingen van één organisatie na elkaar, anders ontstaan dubbele vondsten.
  perform pg_advisory_xact_lock(hashtextextended('discovery:' || v_org, 0));
  select * into v_scan from public.discovery_scans where collector_id = c.id and client_id = v_client;
  select * into s from public.discovery_scopes where id = (p_payload ->> 'scope_id')::uuid and collector_id = c.id;
  if v_scan.id is not null and v_scan.status <> 'running' then
    return jsonb_build_object('status', 200, 'continue', false);
  end if;
  -- Uitgezet, verwijderd of buiten het venster: niets meer aannemen en stoppen.
  if s.id is null or not s.enabled or not c.enabled or (v_scan.id is null and app.scan_window_end(s.window_start, s.window_end, v_now) is null)
     or (v_scan.id is not null and (v_scan.scope_id is distinct from s.id or v_scan.cidr <> s.cidr)) then
    update public.discovery_scans set status = 'aborted', finished_at = v_now, error = 'Gestopt: het subnet is gewijzigd of uitgezet.' where id = v_scan.id;
    return jsonb_build_object('status', 200, 'continue', false);
  end if;

  if v_scan.id is null then
    update public.discovery_scans set status = 'aborted', finished_at = v_now, error = 'Vervangen door een nieuwe scan.'
     where collector_id = c.id and status = 'running';
    select coalesce(s.scan_requested_at > coalesce(max(x.started_at), '-infinity'), false) into v_manual from public.discovery_scans x where x.scope_id = s.id;
    insert into public.discovery_scans (org_id, collector_id, scope_id, client_id, scope_name, cidr, trigger, hosts_total)
    values (v_org, c.id, s.id, v_client, s.name, s.cidr, case when v_manual then 'manual' else 'schedule' end,
            case when masklen(s.cidr) >= 31 then 2 ^ (32 - masklen(s.cidr)) else 2 ^ (32 - masklen(s.cidr)) - 2 end)
    returning * into v_scan;
  end if;

  select count(*) into v_count from public.discovery_candidates where org_id = v_org;
  for h in select * from jsonb_array_elements(coalesce(p_payload -> 'hosts', '[]'::jsonb)) loop
    begin
      v_ip := (h ->> 'ip')::inet;
      if v_ip is null or masklen(v_ip) <> 32 or not v_ip <<= s.cidr then raise exception 'buiten het subnet'; end if;
    exception when others then v_rejected := v_rejected + 1; continue;
    end;
    v_mac := upper(replace(h ->> 'mac', '-', ':'));
    if v_mac !~ '^[0-9A-F]{2}(:[0-9A-F]{2}){5}$' or v_mac in ('00:00:00:00:00:00', 'FF:FF:FF:FF:FF:FF') then v_mac := null; end if;
    v_serial := app.usable_serial(app.clean_text(h ->> 'serial', 120));
    v_category := case when h ->> 'category' in ('laptop', 'desktop', 'server', 'virtual_machine', 'network_switch', 'router', 'firewall',
                                                 'nas', 'access_point', 'printer', 'other') then h ->> 'category' end;
    v_methods := array(select m from unnest(array['ping', 'arp', 'snmp', 'dns']) m
                        where jsonb_typeof(h -> 'methods') = 'array' and (h -> 'methods') ? m);
    v_seen := v_seen + 1;

    -- Herkennen in de volgorde van §8.5: MAC-adres, serienummer, en pas dan het IP-adres als niets sterkers tegenspreekt.
    v_found := null;
    select id into v_found from public.discovery_candidates where org_id = v_org and mac_address = v_mac;
    if v_found is null and v_serial is not null then
      select id into v_found from public.discovery_candidates where org_id = v_org and serial = v_serial order by last_seen_at desc limit 1;
    end if;
    if v_found is null then
      select id into v_found from public.discovery_candidates
       where org_id = v_org and ip_address = v_ip and (v_mac is null or mac_address is null) and (v_serial is null or serial is null)
       order by last_seen_at desc limit 1;
    end if;

    if v_found is null then
      if v_count >= 10000 then v_rejected := v_rejected + 1; continue; end if;
      v_count := v_count + 1; v_new := v_new + 1;
      insert into public.discovery_candidates (org_id, collector_id, scope_id, ip_address, mac_address, hostname, vendor, model, serial, sys_name, sys_descr, category, methods)
      values (v_org, c.id, s.id, v_ip, v_mac, app.clean_text(h ->> 'hostname', 255), app.clean_text(h ->> 'vendor', 120), app.clean_text(h ->> 'model', 120),
              v_serial, app.clean_text(h ->> 'sys_name', 255), app.clean_text(h ->> 'sys_descr', 500), v_category, v_methods);
    else
      -- Wat nu niet gemeld is, blijft staan: een apparaat kan SNMP of DNS even niet beantwoorden.
      update public.discovery_candidates k set
        collector_id = c.id, scope_id = s.id, ip_address = v_ip, last_seen_at = v_now, mac_address = coalesce(k.mac_address, v_mac),
        hostname = coalesce(app.clean_text(h ->> 'hostname', 255), k.hostname), vendor = coalesce(app.clean_text(h ->> 'vendor', 120), k.vendor),
        model = coalesce(app.clean_text(h ->> 'model', 120), k.model), serial = coalesce(v_serial, k.serial),
        sys_name = coalesce(app.clean_text(h ->> 'sys_name', 255), k.sys_name), sys_descr = coalesce(app.clean_text(h ->> 'sys_descr', 500), k.sys_descr),
        category = coalesce(v_category, k.category), methods = v_methods
      where k.id = v_found;
    end if;
  end loop;

  update public.discovery_scans set
    status = v_state, last_report_at = v_now, finished_at = case when v_state <> 'running' then v_now end,
    hosts_probed = greatest(hosts_probed, least(coalesce((p_payload ->> 'hosts_probed')::integer, 0), hosts_total)),
    responders = responders + v_seen, new_candidates = new_candidates + v_new,
    error = case when v_state in ('failed', 'aborted') then app.clean_text(p_payload ->> 'error', 300) end
  where id = v_scan.id;
  return jsonb_build_object('status', 200, 'continue', v_state = 'running', 'accepted', v_seen, 'rejected', v_rejected);
end $$;

-- 4. Functies voor gebruikers --------------------------------------------------------------------

-- Waarschijnlijk al bekend: alleen een voorstel, een mens koppelt. Security invoker: RLS bepaalt wat je ziet.
create function public.candidate_matches(p_org uuid)
returns table (candidate_id uuid, component_id uuid, component_name text, kind text)
language sql stable security invoker set search_path = '' as $$
  with known as (
    select c.id, c.name::text as name, c.ip_address, lower(split_part(nullif(trim(c.hostname), ''), '.', 1)) as hostname,
           app.usable_serial(h.inventory #>> '{system,serialNumber}') as serial,
           array(select upper(replace(m, '-', ':')) from (
                   select c.mac_address::text as m
                   union select n ->> 'macAddress' from jsonb_array_elements(case when jsonb_typeof(h.inventory -> 'network') = 'array' then h.inventory -> 'network' else '[]'::jsonb end) n) x
                  where m is not null) as macs
      from public.components c left join public.hardware_inventory h on h.component_id = c.id and h.org_id = c.org_id
     where c.org_id = p_org and c.status <> 'retired'
  ), hits as (
    select d.id as candidate_id, k.id as component_id, k.name, 1 as strength
      from known k cross join lateral unnest(k.macs) m join public.discovery_candidates d on d.org_id = p_org and d.status = 'new' and d.mac_address = m
    union all
    select d.id, k.id, k.name, 2 from known k join public.discovery_candidates d on d.org_id = p_org and d.status = 'new' and d.serial = k.serial
    union all
    select d.id, k.id, k.name, 3 from known k
      join public.discovery_candidates d on d.org_id = p_org and d.status = 'new' and lower(split_part(coalesce(d.sys_name, d.hostname), '.', 1)) = k.hostname
    union all
    select d.id, k.id, k.name, 4 from known k join public.discovery_candidates d on d.org_id = p_org and d.status = 'new' and d.ip_address = k.ip_address
  )
  select distinct on (h.candidate_id) h.candidate_id, h.component_id, h.name, (array['mac', 'serial', 'hostname', 'ip'])[h.strength]
    from hits h order by h.candidate_id, h.strength, h.name, h.component_id;
$$;

-- De lijst zoals de pagina hem toont, ingedeeld in nieuw, bekend, toegevoegd en genegeerd. Met p_candidate één regel.
create function public.candidate_list(p_org uuid, p_filter text, p_limit integer, p_offset integer, p_candidate uuid default null)
returns table (id uuid, bucket text, ip text, mac_address text, hostname text, vendor text, model text, serial text, sys_name text, sys_descr text,
               category text, methods text[], first_seen_at timestamptz, last_seen_at timestamptz, collector_name text, scope_name text,
               component_id uuid, component_name text, match_kind text, total bigint)
language sql stable security invoker set search_path = '' as $$
  with rows as (
    select d.*, m.component_id as match_id, m.component_name as match_name, m.kind,
           case d.status when 'accepted' then 'toegevoegd' when 'ignored' then 'genegeerd' else case when m.candidate_id is null then 'nieuw' else 'bekend' end end as bucket
      from public.discovery_candidates d left join public.candidate_matches(p_org) m on m.candidate_id = d.id
     where d.org_id = p_org and (p_candidate is null or d.id = p_candidate)
  )
  select r.id, r.bucket, host(r.ip_address), r.mac_address, r.hostname, r.vendor, r.model, r.serial, r.sys_name, r.sys_descr,
         r.category, r.methods, r.first_seen_at, r.last_seen_at, cc.name::text, s.name,
         coalesce(r.component_id, r.match_id), coalesce(c.name::text, r.match_name), r.kind, count(*) over ()
    from rows r
    left join public.components c on c.id = r.component_id and c.org_id = p_org
    left join public.collectors k on k.id = r.collector_id and k.org_id = p_org
    left join public.components cc on cc.id = k.component_id and cc.org_id = p_org
    left join public.discovery_scopes s on s.id = r.scope_id and s.org_id = p_org
   where p_candidate is not null or r.bucket = p_filter
   order by r.ip_address, r.id limit least(greatest(p_limit, 0), 200) offset greatest(p_offset, 0);
$$;

create function public.candidate_counts(p_org uuid) returns table (bucket text, total bigint)
language sql stable security invoker set search_path = '' as $$
  select case d.status when 'accepted' then 'toegevoegd' when 'ignored' then 'genegeerd' else case when m.candidate_id is null then 'nieuw' else 'bekend' end end, count(*)
    from public.discovery_candidates d left join public.candidate_matches(p_org) m on m.candidate_id = d.id
   where d.org_id = p_org group by 1;
$$;

-- Vult alleen lege velden van het apparaat; wat iemand invulde of een agent meldde, blijft staan.
create function app.fill_from_candidate(p_org uuid, p_component uuid, d public.discovery_candidates) returns void
language sql security definer set search_path = '' as $$
  update public.components c set
    ip_address  = case when c.ip_address is not null or exists (select 1 from public.networks n where n.id = c.network_id and not d.ip_address <<= n.cidr)
                       then c.ip_address else d.ip_address end,
    mac_address = coalesce(c.mac_address, d.mac_address), hostname = coalesce(c.hostname, left(coalesce(d.sys_name, d.hostname), 120)),
    vendor = coalesce(c.vendor, d.vendor), model = coalesce(c.model, d.model)
  where c.id = p_component and c.org_id = p_org;
$$;

create function public.accept_candidate(p_org uuid, p_candidate uuid, p_name text, p_category text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare d public.discovery_candidates%rowtype; v_component uuid;
begin
  perform app.assert_editor(p_org);
  select * into d from public.discovery_candidates where id = p_candidate and org_id = p_org for update;
  if d.id is null then raise exception 'Dit gevonden apparaat bestaat niet meer.'; end if;
  if d.status = 'accepted' then raise exception 'Dit apparaat is al toegevoegd.'; end if;
  v_component := public.create_manual_hardware(p_org, p_name, p_category, jsonb_build_object(
    'system', jsonb_strip_nulls(jsonb_build_object('hostname', left(coalesce(d.sys_name, d.hostname), 120), 'manufacturer', d.vendor,
                                                   'model', d.model, 'serialNumber', d.serial, 'managementIpAddress', host(d.ip_address))),
    'network', case when d.mac_address is null then '[]'::jsonb
                    else jsonb_build_array(jsonb_build_object('name', 'Gevonden adres', 'macAddress', d.mac_address, 'ipAddresses', jsonb_build_array(host(d.ip_address)))) end));
  update public.hardware_inventory set source = 'collector', last_scanned_at = d.last_seen_at where component_id = v_component and org_id = p_org;
  perform app.fill_from_candidate(p_org, v_component, d);
  update public.discovery_candidates set status = 'accepted', component_id = v_component, decided_by = auth.uid(), decided_at = now() where id = d.id;
  return v_component;
end $$;

create function public.link_candidate(p_org uuid, p_candidate uuid, p_component uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.discovery_candidates%rowtype;
begin
  perform app.assert_editor(p_org);
  select * into d from public.discovery_candidates where id = p_candidate and org_id = p_org for update;
  if d.id is null then raise exception 'Dit gevonden apparaat bestaat niet meer.'; end if;
  if d.status = 'accepted' then raise exception 'Dit apparaat is al toegevoegd.'; end if;
  if not exists (select 1 from public.components where id = p_component and org_id = p_org and status <> 'retired') then
    raise exception 'Het gekozen apparaat bestaat niet (meer).';
  end if;
  perform app.fill_from_candidate(p_org, p_component, d);
  update public.discovery_candidates set status = 'accepted', component_id = p_component, decided_by = auth.uid(), decided_at = now() where id = d.id;
end $$;

-- Negeren of terugzetten. Terugzetten van een gekoppelde vondst verbreekt alleen de koppeling; het apparaat blijft bestaan.
create function public.set_candidate_status(p_org uuid, p_candidate uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_editor(p_org);
  if p_status is null or p_status not in ('new', 'ignored') then raise exception 'Onbekende status.'; end if;
  update public.discovery_candidates set status = p_status, component_id = null,
         decided_by = case when p_status = 'ignored' then auth.uid() end, decided_at = case when p_status = 'ignored' then now() end
   where id = p_candidate and org_id = p_org;
  if not found then raise exception 'Dit gevonden apparaat bestaat niet meer.'; end if;
end $$;

-- 5. Opruimen: logboek en onbevestigde vondsten na 90 dagen --------------------------------------
create function app.purge_discovery(p_now timestamptz default now()) returns void
language sql security definer set search_path = '' as $$
  update public.discovery_scans set status = 'aborted', finished_at = p_now, error = 'De collector meldde zich niet meer.'
   where status = 'running' and last_report_at < p_now - interval '15 minutes';
  delete from public.discovery_scans where started_at < p_now - interval '90 days';
  delete from public.discovery_candidates where status <> 'accepted' and last_seen_at < p_now - interval '90 days';
$$;

-- 6. RLS, triggers en rechten ---------------------------------------------------------------------
alter table public.collectors enable row level security;
alter table public.discovery_scopes enable row level security;
alter table public.discovery_scans enable row level security;
alter table public.discovery_candidates enable row level security;

create policy collectors_select on public.collectors for select to authenticated using (app.is_member(org_id));
create policy collectors_insert on public.collectors for insert to authenticated with check (app.has_role(org_id, '{admin}'));
create policy collectors_update on public.collectors for update to authenticated using (app.has_role(org_id, '{admin}')) with check (app.has_role(org_id, '{admin}'));
create policy collectors_delete on public.collectors for delete to authenticated using (app.has_role(org_id, '{admin}'));
create policy discovery_scopes_select on public.discovery_scopes for select to authenticated using (app.is_member(org_id));
create policy discovery_scopes_insert on public.discovery_scopes for insert to authenticated with check (app.has_role(org_id, '{admin}'));
create policy discovery_scopes_update on public.discovery_scopes for update to authenticated using (app.has_role(org_id, '{admin}')) with check (app.has_role(org_id, '{admin}'));
create policy discovery_scopes_delete on public.discovery_scopes for delete to authenticated using (app.has_role(org_id, '{admin}'));
create policy discovery_scans_select on public.discovery_scans for select to authenticated using (app.is_member(org_id));
create policy discovery_candidates_select on public.discovery_candidates for select to authenticated using (app.is_member(org_id));

create trigger production_only before insert or update of org_id on public.collectors for each row execute function app.discovery_production_only();
create trigger production_only before insert or update of org_id on public.discovery_scopes for each row execute function app.discovery_production_only();
create trigger component_gone before update of component_id on public.discovery_candidates for each row execute function app.candidate_component_gone();
create trigger scan_request before update of scan_requested_at on public.discovery_scopes for each row execute function app.stamp_scan_request();
create trigger touch before update on public.discovery_scopes for each row execute function app.touch_updated_at();
-- Alleen beslissingen van mensen in het auditlog, niet elke melding van de collector.
create trigger audit after insert or delete or update of enabled on public.collectors for each row execute function app.audit_trigger();
create trigger audit after insert or delete or update on public.discovery_scopes for each row execute function app.audit_trigger();
create trigger audit after update of status on public.discovery_candidates for each row execute function app.audit_trigger();
do $$ declare t text; begin
  foreach t in array array['collectors', 'discovery_scopes', 'discovery_scans', 'discovery_candidates'] loop
    execute format('create trigger org_id_locked before update of org_id on public.%I for each row execute function app.prevent_org_change()', t);
  end loop;
end $$;

revoke all on public.collectors, public.discovery_scopes, public.discovery_scans, public.discovery_candidates from anon, authenticated;
grant select on public.collectors, public.discovery_scopes, public.discovery_scans, public.discovery_candidates to authenticated;
grant insert (org_id, component_id), update (enabled), delete on public.collectors to authenticated;
grant insert (org_id, collector_id, name, cidr, interval_minutes, rate_per_second, window_start, window_end, use_snmp),
      update (name, enabled, interval_minutes, rate_per_second, window_start, window_end, use_snmp, scan_requested_at), delete
  on public.discovery_scopes to authenticated;

revoke all on function app.discovery_production_only(), app.stamp_scan_request(), app.candidate_component_gone(), app.scan_window_end(time, time, timestamptz), app.usable_serial(text),
  app.clean_text(text, integer), app.collector_auth(text, text), app.valid_cidrs(jsonb), app.purge_discovery(timestamptz),
  app.fill_from_candidate(uuid, uuid, public.discovery_candidates) from public, anon, authenticated;
grant execute on function app.usable_serial(text) to authenticated; -- gebruikt door candidate_matches (security invoker)
revoke all on function public.collector_config(text, jsonb, text), public.collector_report(text, jsonb, text), public.candidate_matches(uuid),
  public.candidate_list(uuid, text, integer, integer, uuid), public.candidate_counts(uuid), public.accept_candidate(uuid, uuid, text, text), public.link_candidate(uuid, uuid, uuid), public.set_candidate_status(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.collector_config(text, jsonb, text), public.collector_report(text, jsonb, text) to anon, authenticated;
grant execute on function public.candidate_matches(uuid), public.candidate_list(uuid, text, integer, integer, uuid), public.candidate_counts(uuid), public.accept_candidate(uuid, uuid, text, text), public.link_candidate(uuid, uuid, uuid),
  public.set_candidate_status(uuid, uuid, text) to authenticated;

select cron.schedule('nexora_purge_discovery', '23 * * * *', 'select app.purge_discovery()');

-- Terugdraaien (handmatig, alleen als nodig):
--   select cron.unschedule('nexora_purge_discovery');
--   drop function public.candidate_list(uuid, text, integer, integer, uuid), public.candidate_counts(uuid),
--     public.collector_config(text, jsonb, text), public.collector_report(text, jsonb, text), public.candidate_matches(uuid),
--     public.accept_candidate(uuid, uuid, text, text), public.link_candidate(uuid, uuid, uuid), public.set_candidate_status(uuid, uuid, text),
--     app.fill_from_candidate(uuid, uuid, public.discovery_candidates);
--   drop table public.discovery_candidates, public.discovery_scans, public.discovery_scopes, public.collectors;
--   drop function app.discovery_production_only(), app.stamp_scan_request(), app.candidate_component_gone(), app.scan_window_end(time, time, timestamptz), app.usable_serial(text),
--     app.clean_text(text, integer), app.collector_auth(text, text), app.valid_cidrs(jsonb), app.purge_discovery(timestamptz);
--   update public.hardware_inventory set source = 'manual' where source = 'collector'; daarna
--   hardware_inventory_source_check terugzetten op ('manual', 'agent', 'demo', 'integration').
