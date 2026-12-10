-- Fase 7a: Windows-agent (ADR 0014).
-- 1. Hardwaregegevens via de ingest-API, 2. een apparaat kan zichzelf afmelden,
-- 3. agentoverzicht voor alle leden, 4. signaleren van dubbele apparaten (nooit automatisch samenvoegen).

alter table public.hardware_inventory drop constraint hardware_inventory_source_check;
alter table public.hardware_inventory add constraint hardware_inventory_source_check
  check (source in ('manual', 'agent', 'demo', 'integration'));

-- 1. Hardware ------------------------------------------------------------------------------------

-- De ingest-functie is zonder sessie aanroepbaar, dus de vorm wordt hier opnieuw begrensd (de route doet dat met Zod).
create function app.valid_hardware(p jsonb) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(p) = 'object' and octet_length(p::text) <= 300000
    and not exists (select 1 from jsonb_object_keys(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) k
                     where k not in ('category', 'system', 'processor', 'memory', 'storage', 'volumes', 'network', 'gpu', 'warnings'))
    and (select bool_and(coalesce(jsonb_typeof(p -> o), 'object') = 'object') from unnest(array['system', 'processor', 'memory']) o)
    and (select bool_and(coalesce(jsonb_typeof(p -> l), 'array') = 'array') from unnest(array['storage', 'volumes', 'network', 'gpu', 'warnings']) l)
    and coalesce(p ->> 'category', 'other') in ('laptop', 'desktop', 'server', 'virtual_machine', 'network_switch',
          'router', 'firewall', 'nas', 'access_point', 'printer', 'other'), false);
$$;

-- Bewaart wat het apparaat meldt. Lege velden van het apparaat worden aangevuld; wat een mens invulde blijft staan.
-- Wijkt de melding af van de inventaris, dan toont device_identity_signals dat; er wordt niets stil overschreven.
create function app.save_reported_hardware(p_org uuid, p_component uuid, p_source text, p_hardware jsonb, p_now timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare v_system jsonb := coalesce(p_hardware -> 'system', '{}'::jsonb); v_keep jsonb; v_category text; v_mac text;
begin
  -- Handmatige velden die geen agent kent, gaan niet verloren.
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_keep
    from public.hardware_inventory h, jsonb_each(coalesce(h.inventory -> 'system', '{}'::jsonb)) e
   where h.org_id = p_org and h.component_id = p_component and e.key in ('notes', 'firmwareVersion', 'managementIpAddress') and e.value <> 'null'::jsonb;
  select coalesce(p_hardware ->> 'category', case c.type::text when 'server' then 'server' when 'virtual_machine' then 'virtual_machine'
           when 'switch' then 'network_switch' when 'router' then 'router' when 'firewall' then 'firewall'
           when 'storage' then 'nas' when 'access_point' then 'access_point' else 'other' end)
    into v_category from public.components c where c.id = p_component and c.org_id = p_org;

  insert into public.hardware_inventory (org_id, component_id, category, source, inventory, last_scanned_at)
  values (p_org, p_component, v_category, p_source, (p_hardware - 'category') || jsonb_build_object('system', v_keep || v_system), p_now)
  on conflict (component_id) do update set
    source = excluded.source, inventory = excluded.inventory, last_scanned_at = excluded.last_scanned_at, agent_id = null;

  select upper(replace(n ->> 'macAddress', '-', ':')) into v_mac
    from jsonb_array_elements(coalesce(p_hardware -> 'network', '[]'::jsonb)) n
   where n ->> 'macAddress' ~* '^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$' limit 1;
  update public.components c set
    hostname    = coalesce(c.hostname, left(nullif(trim(v_system ->> 'hostname'), ''), 120)),
    mac_address = coalesce(c.mac_address, v_mac),
    vendor      = coalesce(c.vendor, left(nullif(trim(v_system ->> 'manufacturer'), ''), 120)),
    model       = coalesce(c.model, left(nullif(trim(v_system ->> 'model'), ''), 120))
  where c.id = p_component and c.org_id = p_org
    and ((c.hostname is null and nullif(trim(v_system ->> 'hostname'), '') is not null)
      or (c.mac_address is null and v_mac is not null)
      or (c.vendor is null and nullif(trim(v_system ->> 'manufacturer'), '') is not null)
      or (c.model is null and nullif(trim(v_system ->> 'model'), '') is not null));
end $$;

-- Gelijk aan Fase 6a, plus: inventory.hardware, agent.version en de bron 'agent' bij een apparaatsleutel.
create or replace function public.ingest(p_token text, p_payload jsonb, p_ip_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_kind text; v_hash bytea; v_cred uuid; v_org uuid; v_component uuid; v_seq bigint; v_retry integer;
  v_prev jsonb; v_resolved jsonb; v_matched text; v_result jsonb; v_metric jsonb; v_at timestamptz; v_value numeric;
  v_accepted integer := 0; v_rejections jsonb := '[]'::jsonb; v_rejected integer := 0; v_interval integer;
  v_os text; v_software jsonb; v_count integer; v_now timestamptz := now(); v_new boolean;
  v_hardware jsonb; v_agent_version text; v_source text;
  c_metrics constant text[] := array['cpu_percent', 'memory_percent', 'storage_used_percent', 'storage_total_gb',
    'network_in_mbps', 'network_out_mbps', 'latency_ms', 'packet_loss_percent', 'uptime_percent', 'temperature_c', 'active_connections'];
begin
  -- Ongeldige tokens kosten ook een poging per IP, zodat raden wordt afgeremd.
  v_retry := app.hit_rate_limit('ingest_ip', left(coalesce(p_ip_key, 'onbekend'), 200), 600, 60);
  if v_retry > 0 then return jsonb_build_object('status', 429, 'error', 'Te veel verzoeken.', 'retry_after', v_retry); end if;

  v_kind := left(coalesce(p_token, ''), 4);
  if char_length(coalesce(p_token, '')) <> 68 or v_kind not in ('nxk_', 'nxd_') then
    return jsonb_build_object('status', 401, 'error', 'Ontbrekende of ongeldige sleutel.');
  end if;
  v_hash := app.secret_hash(p_token);
  if v_kind = 'nxd_' then
    select d.id, d.org_id, d.component_id into v_cred, v_org, v_component
      from public.device_credentials d where d.secret_hash = v_hash and d.revoked_at is null;
  else
    select k.id, k.org_id into v_cred, v_org
      from public.integration_keys k
     where k.secret_hash = v_hash and k.revoked_at is null and (k.expires_at is null or k.expires_at > v_now) and 'ingest' = any (k.scopes);
  end if;
  if v_cred is null then return jsonb_build_object('status', 401, 'error', 'Sleutel is onbekend, verlopen of ingetrokken.'); end if;
  if not exists (select 1 from public.organizations o where o.id = v_org and o.kind = 'production') then
    return jsonb_build_object('status', 403, 'error', 'De demo-omgeving neemt geen gegevens aan.');
  end if;

  v_retry := greatest(app.hit_rate_limit('ingest_credential', v_cred::text, 120, 60), app.hit_rate_limit('ingest_org', v_org::text, 3000, 60));
  if v_retry > 0 then return jsonb_build_object('status', 429, 'error', 'Te veel verzoeken voor deze sleutel.', 'retry_after', v_retry); end if;

  if jsonb_typeof(p_payload) is distinct from 'object' or p_payload ->> 'schema' is distinct from '1' then
    return jsonb_build_object('status', 400, 'error', 'Alleen schema "1" wordt ondersteund.');
  end if;
  if jsonb_typeof(p_payload -> 'sequence') is distinct from 'number' or (p_payload ->> 'sequence') !~ '^[0-9]{1,18}$' then
    return jsonb_build_object('status', 400, 'error', 'sequence moet een geheel getal ≥ 0 zijn.');
  end if;
  v_seq := (p_payload ->> 'sequence')::bigint;
  if coalesce(jsonb_array_length(case jsonb_typeof(p_payload -> 'metrics') when 'array' then p_payload -> 'metrics' end), 0) > 500 then
    return jsonb_build_object('status', 413, 'error', 'Maximaal 500 metingen per verzoek.');
  end if;
  v_software := p_payload -> 'inventory' -> 'software';
  if jsonb_typeof(v_software) = 'array' and jsonb_array_length(v_software) > 5000 then
    return jsonb_build_object('status', 413, 'error', 'Maximaal 5000 softwareregels per verzoek.');
  end if;

  v_hardware := p_payload -> 'inventory' -> 'hardware';
  if v_hardware is not null and not app.valid_hardware(v_hardware) then
    return jsonb_build_object('status', 400, 'error', 'inventory.hardware is ongeldig of te groot.');
  end if;
  v_source := case v_kind when 'nxd_' then 'agent' else 'integration' end;

  select r.result into v_prev from app.ingest_receipts r where r.credential_id = v_cred and r.sequence = v_seq;
  if v_prev is not null then return v_prev || jsonb_build_object('duplicate', true); end if;

  if v_component is null then
    v_resolved := app.resolve_ingest_device(v_org, coalesce(p_payload -> 'device', '{}'::jsonb));
    if (v_resolved ->> 'status')::integer <> 200 then return v_resolved; end if;
    v_component := (v_resolved ->> 'component_id')::uuid;
    v_matched := v_resolved ->> 'matched_on';
  else
    v_matched := 'device_credential';
  end if;

  -- Metingen: alleen bekende namen, eindige waarden en tijdstippen tussen 24 uur terug en 5 minuten vooruit (klokafwijking).
  for v_metric in select * from jsonb_array_elements(case jsonb_typeof(p_payload -> 'metrics') when 'array' then p_payload -> 'metrics' else '[]'::jsonb end) loop
    begin
      if not (v_metric ->> 'name' = any (c_metrics)) then raise exception 'onbekende meting'; end if;
      if jsonb_typeof(v_metric -> 'value') <> 'number' then raise exception 'waarde is geen getal'; end if;
      v_value := (v_metric ->> 'value')::numeric;
      if abs(v_value) > 1e12 then raise exception 'waarde buiten bereik'; end if;
      v_at := coalesce((v_metric ->> 'at')::timestamptz, v_now);
      if v_at < v_now - interval '24 hours' or v_at > v_now + interval '5 minutes' then raise exception 'tijdstip buiten venster'; end if;
      insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
      values (v_org, v_component, v_metric ->> 'name', v_value, left(v_metric ->> 'unit', 20), 'integration', v_at);
      v_accepted := v_accepted + 1;
    exception when others then
      v_rejected := v_rejected + 1;
      if jsonb_array_length(v_rejections) < 20 then
        v_rejections := v_rejections || jsonb_build_object('name', left(v_metric ->> 'name', 60), 'reason', case when sqlstate = 'P0001' then sqlerrm else 'ongeldige waarde' end);
      end if;
    end;
  end loop;

  -- Elk geldig verzoek telt als "gezien"; het interval komt uit de heartbeat (10-3600 s).
  v_interval := case when (p_payload -> 'heartbeat' ->> 'interval_s') ~ '^[0-9]{1,5}$'
                     then least(greatest((p_payload -> 'heartbeat' ->> 'interval_s')::integer, 10), 3600) end;
  insert into public.monitoring_states (component_id, org_id, interval_s, last_seen_at, uptime_s, state, state_since)
  values (v_component, v_org, coalesce(v_interval, 60), v_now,
          case when (p_payload -> 'heartbeat' ->> 'uptime_s') ~ '^[0-9]{1,12}$' then (p_payload -> 'heartbeat' ->> 'uptime_s')::bigint end,
          'online', v_now)
  on conflict (component_id) do update set
    last_seen_at = excluded.last_seen_at,
    interval_s = coalesce(v_interval, public.monitoring_states.interval_s),
    uptime_s = coalesce(excluded.uptime_s, public.monitoring_states.uptime_s)
  returning (xmax = 0) into v_new;
  if v_new then
    insert into public.infrastructure_events (org_id, component_id, event_type, severity, message, source)
    values (v_org, v_component, 'online', 'info', 'Monitoring gestart: eerste gegevens ontvangen via de ingest-API.', 'integration');
  end if;

  -- Inventaris: besturingssysteem bijwerken als het verandert; software in één keer vervangen.
  v_os := nullif(trim(concat_ws(' ', left(p_payload -> 'inventory' -> 'os' ->> 'name', 100), left(p_payload -> 'inventory' -> 'os' ->> 'version', 60))), '');
  if v_os is not null then
    update public.components set os_or_version = v_os where id = v_component and org_id = v_org and os_or_version is distinct from v_os;
  end if;
  if jsonb_typeof(v_software) = 'array' then
    delete from public.software_inventory where component_id = v_component and org_id = v_org;
    insert into public.software_inventory (org_id, component_id, name, publisher, version)
    select v_org, v_component, left(s ->> 'name', 300), left(s ->> 'vendor', 200), left(s ->> 'version', 100)
      from jsonb_array_elements(v_software) s
     where char_length(coalesce(s ->> 'name', '')) between 1 and 300;
    get diagnostics v_count = row_count;
  end if;
  if v_hardware is not null then perform app.save_reported_hardware(v_org, v_component, v_source, v_hardware, v_now); end if;
  if v_hardware is not null or jsonb_typeof(v_software) = 'array' then
    insert into public.inventory_scans (org_id, component_id, source, software_count, warnings)
    values (v_org, v_component, v_source, coalesce(v_count, 0), coalesce(v_hardware -> 'warnings', '[]'::jsonb));
  end if;

  v_agent_version := left(nullif(trim(coalesce(p_payload -> 'agent' ->> 'version', '')), ''), 40);
  if v_kind = 'nxd_' then
    update public.device_credentials set last_used_at = v_now, agent_version = coalesce(v_agent_version, agent_version) where id = v_cred;
  else
    update public.integration_keys set last_used_at = v_now where id = v_cred; end if;

  v_result := jsonb_build_object('status', 202, 'component_id', v_component, 'matched_on', v_matched,
    'accepted_metrics', v_accepted, 'rejected_metrics', v_rejected, 'rejections', v_rejections, 'duplicate', false);
  insert into app.ingest_receipts (credential_id, sequence, result) values (v_cred, v_seq, v_result);
  return v_result;
end $$;

-- 2. Afmelden door het apparaat zelf (§8.2 punt 6) -----------------------------------------------
create function public.unenroll_device(p_token text, p_ip_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_retry integer; c record;
begin
  v_retry := app.hit_rate_limit('enroll_ip', left(coalesce(p_ip_key, 'onbekend'), 200), 20, 900);
  if v_retry > 0 then return jsonb_build_object('status', 429, 'error', 'Te veel pogingen.', 'retry_after', v_retry); end if;
  if coalesce(p_token, '') !~ '^nxd_[0-9a-f]{64}$' then return jsonb_build_object('status', 401, 'error', 'Ontbrekende of ongeldige sleutel.'); end if;
  update public.device_credentials set revoked_at = now(), revoked_reason = 'Afgemeld door het apparaat'
   where secret_hash = app.secret_hash(p_token) and revoked_at is null returning id, org_id, component_id into c;
  if c.id is null then return jsonb_build_object('status', 401, 'error', 'Sleutel is onbekend of al ingetrokken.'); end if;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id, new_data)
  values (c.org_id, null, 'UPDATE', 'device_credentials', c.id, jsonb_build_object('component_id', c.component_id, 'revoked_reason', 'Afgemeld door het apparaat'));
  return jsonb_build_object('status', 200, 'revoked', true);
end $$;

-- 3. Agentoverzicht ------------------------------------------------------------------------------
-- device_credentials is alleen voor beheerders leesbaar; leden zien hier de koppeling zonder sleutelgegevens.
create function public.agent_overview(p_org uuid)
returns table (component_id uuid, component_name text, component_status text, agent_version text, connected_at timestamptz, last_used_at timestamptz,
               monitoring_state text, last_inventory_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.component_id, c.name::text, c.status::text, d.agent_version, d.created_at, d.last_used_at, m.state::text,
         (select max(s.scanned_at) from public.inventory_scans s where s.component_id = d.component_id and s.org_id = d.org_id)
    from public.device_credentials d
    join public.components c on c.id = d.component_id and c.org_id = d.org_id
    left join public.monitoring_states m on m.component_id = d.component_id and m.org_id = d.org_id
   where d.org_id = p_org and d.revoked_at is null and app.is_member(p_org)
   order by c.name;
$$;

-- 4. Dubbele of verwisselde apparaten (§8.5) -----------------------------------------------------
-- Alleen signaleren: een mens beslist. Waarden die fabrikanten als opvulling gebruiken en adressen van
-- virtuele adapters (op elke pc gelijk) tellen niet mee. Security invoker: RLS bepaalt wat je ziet.
create function public.device_identity_signals(p_org uuid)
returns table (kind text, value text, component_ids uuid[], component_names text[])
language sql stable security invoker set search_path = '' as $$
  with devices as (
    select c.id, c.name::text as name, c.hostname::text as hostname, c.mac_address::text as mac, h.source,
           h.inventory -> 'system' as system, h.inventory -> 'network' as network
      from public.components c left join public.hardware_inventory h on h.component_id = c.id and h.org_id = c.org_id
     where c.org_id = p_org and c.status <> 'retired'
  ), keys as (
    select d.id, d.name, 'serial' as kind, upper(trim(d.system ->> 'serialNumber')) as value from devices d
     where char_length(trim(d.system ->> 'serialNumber')) >= 4
       and lower(trim(d.system ->> 'serialNumber')) !~ '^(to be filled.*|default string|system serial number|not (specified|applicable|available)|none|unknown|invalid|serial|[0 .-]+|1234567.*|x+)$'
    union
    select d.id, d.name, 'uuid', upper(trim(d.system ->> 'uuid')) from devices d
     where d.system ->> 'uuid' ~* '^[0-9a-f-]{36}$'
       and d.system ->> 'uuid' !~* '^(0{8}-0{4}-0{4}-0{4}-0{12}|f{8}-f{4}-f{4}-f{4}-f{12}|03000200-0400-0500-0006-000700080009)$'
    union
    select d.id, d.name, 'mac', m.mac from devices d
      cross join lateral (
        select upper(replace(d.mac, '-', ':')) as mac
        union select upper(replace(n ->> 'macAddress', '-', ':'))
          from jsonb_array_elements(case when jsonb_typeof(d.network) = 'array' then d.network else '[]'::jsonb end) n) m
     where m.mac ~ '^[0-9A-F]{2}(:[0-9A-F]{2}){5}$'
       and m.mac !~ '^.[2367ABEF]:' and m.mac !~ '^(00:00:00:00:00:00|00:50:56:C0:00:|00:15:5D:)'
    union
    select d.id, d.name, 'hostname', lower(trim(d.hostname)) from devices d
     where nullif(trim(d.hostname), '') is not null and lower(trim(d.hostname)) not in ('localhost', 'unknown')
  )
  select k.kind, k.value, array_agg(k.id order by k.name, k.id), array_agg(k.name order by k.name, k.id)
    from keys k group by k.kind, k.value having count(distinct k.id) > 1
  union all
  -- Het token is mogelijk op het verkeerde apparaat gebruikt.
  select 'mismatch', d.system ->> 'hostname', array[d.id], array[d.name] from devices d
   where d.source in ('agent', 'integration') and nullif(trim(d.system ->> 'hostname'), '') is not null and nullif(trim(d.hostname), '') is not null
     and lower(split_part(d.hostname, '.', 1)) <> lower(split_part(d.system ->> 'hostname', '.', 1))
  order by 1, 2;
$$;

revoke all on function app.valid_hardware(jsonb), app.save_reported_hardware(uuid, uuid, text, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.unenroll_device(text, text), public.agent_overview(uuid), public.device_identity_signals(uuid) from public, anon, authenticated;
grant execute on function public.unenroll_device(text, text) to anon, authenticated;
grant execute on function public.agent_overview(uuid), public.device_identity_signals(uuid) to authenticated;

-- Terugdraaien (handmatig, alleen als nodig):
--   drop function public.unenroll_device(text, text), public.agent_overview(uuid), public.device_identity_signals(uuid);
--   public.ingest(text, jsonb, text) opnieuw aanmaken uit 20261213000000_phase6a_ingest_and_status.sql;
--   drop function app.save_reported_hardware(uuid, uuid, text, jsonb, timestamptz), app.valid_hardware(jsonb);
--   rijen in hardware_inventory met source = 'integration' omzetten of verwijderen, daarna
--   hardware_inventory_source_check terugzetten op ('manual', 'agent', 'demo').
