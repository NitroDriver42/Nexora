-- Fase 6a: ingest-API, sleutels en apparaatcredentials, heartbeats en statusafleiding (ADR 0012).
-- Alleen toevoegingen; één bestaande check (inventory_scans.source) wordt verruimd met 'integration'.
--
-- Geheimen (API-sleutels, enrollment-tokens, apparaatcredentials) worden in de database gemaakt en
-- één keer teruggegeven. Opgeslagen wordt alleen een SHA-256-hash; de kolom is voor gebruikers niet leesbaar.
-- De app gebruikt geen service-role-sleutel: de ingest-route roept met de anon-sleutel een
-- security-definer-functie aan die het token controleert en alleen binnen die organisatie schrijft.

-- 1. Sleutels en credentials -------------------------------------------------------------------

create table public.integration_keys (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations on delete cascade,
  name         text not null check (char_length(name) between 1 and 80),
  prefix       text not null check (char_length(prefix) = 12),
  secret_hash  bytea not null unique,
  scopes       text[] not null default '{ingest}' check (cardinality(scopes) >= 1 and scopes <@ array['ingest']),
  created_by   uuid references public.profiles on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz,
  last_used_at timestamptz,
  revoked_at   timestamptz,
  unique (id, org_id)
);
create index integration_keys_org_idx on public.integration_keys (org_id, created_at desc);

create table public.enrollment_tokens (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations on delete cascade,
  component_id  uuid not null,
  prefix        text not null check (char_length(prefix) = 12),
  secret_hash   bytea not null unique,
  created_by    uuid references public.profiles on delete set null,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  used_at       timestamptz,
  revoked_at    timestamptz,
  credential_id uuid,
  check (expires_at > created_at and expires_at <= created_at + interval '24 hours'),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
create index enrollment_tokens_org_idx on public.enrollment_tokens (org_id, created_at desc);

create table public.device_credentials (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations on delete cascade,
  component_id   uuid not null,
  prefix         text not null check (char_length(prefix) = 12),
  secret_hash    bytea not null unique,
  enrollment_id  uuid references public.enrollment_tokens on delete set null,
  agent_version  text check (char_length(agent_version) <= 40),
  created_at     timestamptz not null default now(),
  last_used_at   timestamptz,
  revoked_at     timestamptz,
  revoked_reason text check (char_length(revoked_reason) <= 200),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
-- Eén actief credential per apparaat: opnieuw aansluiten vervangt het vorige.
create unique index device_credentials_one_active on public.device_credentials (component_id) where revoked_at is null;
create index device_credentials_org_idx on public.device_credentials (org_id, created_at desc);

-- Lezen: alleen beheerders, en nooit de hash (kolomrechten). Schrijven alleen via de functies hieronder.
alter table public.integration_keys enable row level security;
alter table public.enrollment_tokens enable row level security;
alter table public.device_credentials enable row level security;
create policy integration_keys_select on public.integration_keys for select to authenticated using (app.has_role(org_id, '{admin}'));
create policy enrollment_tokens_select on public.enrollment_tokens for select to authenticated using (app.has_role(org_id, '{admin}'));
create policy device_credentials_select on public.device_credentials for select to authenticated using (app.has_role(org_id, '{admin}'));
revoke all on public.integration_keys, public.enrollment_tokens, public.device_credentials from anon, authenticated;
grant select (id, org_id, name, prefix, scopes, created_by, created_at, expires_at, last_used_at, revoked_at) on public.integration_keys to authenticated;
grant select (id, org_id, component_id, prefix, created_by, created_at, expires_at, used_at, revoked_at, credential_id) on public.enrollment_tokens to authenticated;
grant select (id, org_id, component_id, prefix, enrollment_id, agent_version, created_at, last_used_at, revoked_at, revoked_reason) on public.device_credentials to authenticated;

-- Idempotentie: per credential telt een volgnummer één keer. Niet via de Data API bereikbaar.
create table app.ingest_receipts (
  credential_id uuid not null,
  sequence      bigint not null,
  received_at   timestamptz not null default now(),
  result        jsonb not null,
  primary key (credential_id, sequence)
);
create index ingest_receipts_received_idx on app.ingest_receipts (received_at);
alter table app.ingest_receipts enable row level security;
revoke all on app.ingest_receipts from public, anon, authenticated;

-- 2. Monitoringtoestand (master prompt §9.1) ----------------------------------------------------
-- Eigen tabel zonder audit-trigger: een heartbeat per minuut op components zou de auditlog vullen.

create table public.monitoring_states (
  component_id    uuid primary key,
  org_id          uuid not null references public.organizations on delete cascade,
  interval_s      integer not null default 60 check (interval_s between 10 and 3600),
  last_seen_at    timestamptz not null,
  uptime_s        bigint check (uptime_s >= 0),
  state           text not null default 'online' check (state in ('online', 'unknown', 'offline')),
  state_since     timestamptz not null default now(),
  candidate_state text check (candidate_state in ('online', 'unknown', 'offline')),
  candidate_count smallint not null default 0 check (candidate_count >= 0),
  evaluated_at    timestamptz,
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
create index monitoring_states_org_idx on public.monitoring_states (org_id);
alter table public.monitoring_states enable row level security;
create policy monitoring_states_select on public.monitoring_states for select to authenticated using (app.is_member(org_id));
revoke all on public.monitoring_states from anon, authenticated;
grant select on public.monitoring_states to authenticated;

alter table public.inventory_scans drop constraint inventory_scans_source_check;
alter table public.inventory_scans add constraint inventory_scans_source_check check (source in ('manual', 'agent', 'integration'));

-- 3. Hulpfuncties -------------------------------------------------------------------------------

-- 4 tekens voorvoegsel + 64 hex (twee keer 122 willekeurige bits uit gen_random_uuid).
create function app.new_secret(p_prefix text) returns text
language sql volatile set search_path = '' as $$
  select p_prefix || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
$$;

create function app.secret_hash(p_token text) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(p_token, 'UTF8'));
$$;

-- Afgeleide toestand uit leeftijd van de laatste heartbeat (§9.1): < 2× interval online, < 5× onbekend, anders offline.
create function app.derive_monitoring_state(p_last_seen timestamptz, p_interval_s integer, p_now timestamptz)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_now - p_last_seen < make_interval(secs => 2 * p_interval_s) then 'online'
    when p_now - p_last_seen < make_interval(secs => 5 * p_interval_s) then 'unknown'
    else 'offline' end;
$$;

create function app.write_audit(p_org uuid, p_action text, p_table text, p_record uuid, p_data jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (org_id, user_id, action, table_name, record_id, new_data)
  values (p_org, auth.uid(), p_action, p_table, p_record, p_data);
$$;

create function app.assert_admin(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_role(p_org, '{admin}') then
    raise exception 'Alleen beheerders beheren sleutels en apparaatkoppelingen.' using errcode = '42501';
  end if;
end $$;

-- 4. Beheer door beheerders (ingelogd) ---------------------------------------------------------

create function public.create_integration_key(p_org uuid, p_name text, p_valid_days integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_token text; v_id uuid; v_expires timestamptz;
begin
  perform app.assert_admin(p_org);
  perform app.assert_production_org(p_org);
  perform app.enforce_rate_limit('manage_credentials', auth.uid()::text || ':' || p_org, 30, 3600);
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'Geef de sleutel een naam van 1 tot 80 tekens.';
  end if;
  if p_valid_days is not null and p_valid_days not between 1 and 730 then
    raise exception 'Geldigheid moet tussen 1 en 730 dagen liggen.';
  end if;
  if (select count(*) from public.integration_keys k where k.org_id = p_org and k.revoked_at is null) >= 20 then
    raise exception 'Maximaal 20 actieve sleutels per organisatie. Trek eerst een sleutel in.';
  end if;
  v_token := app.new_secret('nxk_');
  v_expires := case when p_valid_days is null then null else now() + make_interval(days => p_valid_days) end;
  insert into public.integration_keys (org_id, name, prefix, secret_hash, created_by, expires_at)
  values (p_org, trim(p_name), left(v_token, 12), app.secret_hash(v_token), auth.uid(), v_expires)
  returning id into v_id;
  perform app.write_audit(p_org, 'INSERT', 'integration_keys', v_id, jsonb_build_object('name', trim(p_name), 'prefix', left(v_token, 12), 'expires_at', v_expires));
  return jsonb_build_object('id', v_id, 'token', v_token, 'prefix', left(v_token, 12), 'expires_at', v_expires);
end $$;

create function public.revoke_integration_key(p_org uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_admin(p_org);
  update public.integration_keys set revoked_at = now() where id = p_id and org_id = p_org and revoked_at is null;
  if not found then raise exception 'Sleutel niet gevonden of al ingetrokken.'; end if;
  perform app.write_audit(p_org, 'UPDATE', 'integration_keys', p_id, jsonb_build_object('revoked', true));
end $$;

create function public.create_enrollment_token(p_org uuid, p_component uuid, p_valid_minutes integer default 60)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_token text; v_id uuid; v_expires timestamptz;
begin
  perform app.assert_admin(p_org);
  perform app.assert_production_org(p_org);
  perform app.enforce_rate_limit('manage_credentials', auth.uid()::text || ':' || p_org, 30, 3600);
  if p_valid_minutes is null or p_valid_minutes not between 5 and 1440 then
    raise exception 'Geldigheid moet tussen 5 minuten en 24 uur liggen.';
  end if;
  if not exists (select 1 from public.components c where c.id = p_component and c.org_id = p_org) then
    raise exception 'Apparaat niet gevonden in deze organisatie.';
  end if;
  v_token := app.new_secret('nxe_');
  v_expires := now() + make_interval(mins => p_valid_minutes);
  insert into public.enrollment_tokens (org_id, component_id, prefix, secret_hash, created_by, expires_at)
  values (p_org, p_component, left(v_token, 12), app.secret_hash(v_token), auth.uid(), v_expires)
  returning id into v_id;
  perform app.write_audit(p_org, 'INSERT', 'enrollment_tokens', v_id, jsonb_build_object('component_id', p_component, 'prefix', left(v_token, 12), 'expires_at', v_expires));
  return jsonb_build_object('id', v_id, 'token', v_token, 'prefix', left(v_token, 12), 'expires_at', v_expires);
end $$;

create function public.revoke_enrollment_token(p_org uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_admin(p_org);
  update public.enrollment_tokens set revoked_at = now() where id = p_id and org_id = p_org and revoked_at is null and used_at is null;
  if not found then raise exception 'Token niet gevonden, al gebruikt of al ingetrokken.'; end if;
  perform app.write_audit(p_org, 'UPDATE', 'enrollment_tokens', p_id, jsonb_build_object('revoked', true));
end $$;

create function public.revoke_device_credential(p_org uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_admin(p_org);
  update public.device_credentials set revoked_at = now(), revoked_reason = 'Ingetrokken door beheerder'
   where id = p_id and org_id = p_org and revoked_at is null;
  if not found then raise exception 'Koppeling niet gevonden of al ingetrokken.'; end if;
  perform app.write_audit(p_org, 'UPDATE', 'device_credentials', p_id, jsonb_build_object('revoked', true));
end $$;

-- 5. Enrollment (zonder sessie) ------------------------------------------------------------------
-- Ruilt een eenmalig token in voor een apparaatcredential. p_ip_key is sha256(ip) uit de route.
create function public.enroll_device(p_token text, p_info jsonb, p_ip_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_retry integer; t public.enrollment_tokens%rowtype; v_secret text; v_cred uuid; v_version text;
begin
  v_retry := app.hit_rate_limit('enroll_ip', left(coalesce(p_ip_key, 'onbekend'), 200), 20, 900);
  if v_retry > 0 then return jsonb_build_object('status', 429, 'error', 'Te veel pogingen.', 'retry_after', v_retry); end if;
  if p_token is null or char_length(p_token) <> 68 or left(p_token, 4) <> 'nxe_' then
    return jsonb_build_object('status', 401, 'error', 'Ongeldig enrollment-token.');
  end if;
  select * into t from public.enrollment_tokens e where e.secret_hash = app.secret_hash(p_token) for update;
  if not found or t.revoked_at is not null or t.used_at is not null or t.expires_at <= now() then
    return jsonb_build_object('status', 401, 'error', 'Enrollment-token is ongeldig, verlopen of al gebruikt.');
  end if;
  if not exists (select 1 from public.organizations o where o.id = t.org_id and o.kind = 'production') then
    return jsonb_build_object('status', 403, 'error', 'Apparaten worden alleen in productie aangesloten.');
  end if;
  v_version := left(nullif(trim(coalesce(p_info ->> 'agent_version', '')), ''), 40);

  update public.device_credentials set revoked_at = now(), revoked_reason = 'Vervangen door nieuwe koppeling'
   where component_id = t.component_id and revoked_at is null;
  v_secret := app.new_secret('nxd_');
  insert into public.device_credentials (org_id, component_id, prefix, secret_hash, enrollment_id, agent_version)
  values (t.org_id, t.component_id, left(v_secret, 12), app.secret_hash(v_secret), t.id, v_version)
  returning id into v_cred;
  update public.enrollment_tokens set used_at = now(), credential_id = v_cred where id = t.id;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id, new_data)
  values (t.org_id, null, 'INSERT', 'device_credentials', v_cred, jsonb_build_object('component_id', t.component_id, 'enrollment_id', t.id, 'agent_version', v_version));
  return jsonb_build_object('status', 201, 'credential', v_secret, 'credential_id', v_cred, 'component_id', t.component_id);
end $$;

-- 6. Ingest (zonder sessie) ----------------------------------------------------------------------

-- Koppelt een organisatiesleutel aan precies één apparaat (§8.5), in volgorde van betrouwbaarheid.
-- Nooit raden: geen treffer is 404, meerdere treffers is 409.
create function app.resolve_ingest_device(p_org uuid, p_device jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ids uuid[]; v_text text; v_macs text[];
begin
  v_text := p_device ->> 'component_id';
  if v_text is not null then
    if v_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return jsonb_build_object('status', 400, 'error', 'device.component_id is geen geldige id.');
    end if;
    select array_agg(c.id) into v_ids from public.components c where c.org_id = p_org and c.id = v_text::uuid;
    if v_ids is null then return jsonb_build_object('status', 404, 'error', 'Apparaat met dit component_id bestaat niet in deze organisatie.'); end if;
    return jsonb_build_object('status', 200, 'component_id', v_ids[1], 'matched_on', 'component_id');
  end if;

  v_text := p_device ->> 'agent_id';
  if v_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select array_agg(a.component_id) into v_ids from public.hardware_agents a where a.org_id = p_org and a.agent_uid = v_text::uuid;
    if cardinality(v_ids) = 1 then return jsonb_build_object('status', 200, 'component_id', v_ids[1], 'matched_on', 'agent_id'); end if;
  end if;

  v_text := nullif(trim(coalesce(p_device ->> 'serial', '')), '');
  if v_text is not null then
    select array_agg(h.component_id) into v_ids from public.hardware_inventory h
     where h.org_id = p_org and h.inventory -> 'system' ->> 'serialNumber' = v_text;
    if cardinality(v_ids) > 1 then return jsonb_build_object('status', 409, 'error', 'Meerdere apparaten hebben dit serienummer. Geef device.component_id mee.'); end if;
    if cardinality(v_ids) = 1 then return jsonb_build_object('status', 200, 'component_id', v_ids[1], 'matched_on', 'serial'); end if;
  end if;

  select array_agg(lower(m)) into v_macs from jsonb_array_elements_text(coalesce(p_device -> 'macs', '[]'::jsonb)) m;
  if v_macs is not null then
    select array_agg(c.id) into v_ids from public.components c where c.org_id = p_org and lower(c.mac_address) = any (v_macs);
    if cardinality(v_ids) > 1 then return jsonb_build_object('status', 409, 'error', 'Meerdere apparaten passen bij deze MAC-adressen. Geef device.component_id mee.'); end if;
    if cardinality(v_ids) = 1 then return jsonb_build_object('status', 200, 'component_id', v_ids[1], 'matched_on', 'mac'); end if;
  end if;

  v_text := nullif(trim(coalesce(p_device ->> 'hostname', '')), '');
  if v_text is not null then
    select array_agg(c.id) into v_ids from public.components c where c.org_id = p_org and lower(c.hostname) = lower(v_text);
    if cardinality(v_ids) > 1 then return jsonb_build_object('status', 409, 'error', 'Meerdere apparaten hebben deze hostname. Geef device.component_id mee.'); end if;
    if cardinality(v_ids) = 1 then return jsonb_build_object('status', 200, 'component_id', v_ids[1], 'matched_on', 'hostname'); end if;
  end if;

  return jsonb_build_object('status', 404, 'error', 'Onbekend apparaat. Registreer het eerst in NEXORA of geef device.component_id mee.');
end $$;

-- p_payload is in de route al met Zod gevalideerd; hier wordt alles opnieuw begrensd, want de functie is publiek.
create function public.ingest(p_token text, p_payload jsonb, p_ip_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_kind text; v_hash bytea; v_cred uuid; v_org uuid; v_component uuid; v_seq bigint; v_retry integer;
  v_prev jsonb; v_resolved jsonb; v_matched text; v_result jsonb; v_metric jsonb; v_at timestamptz; v_value numeric;
  v_accepted integer := 0; v_rejections jsonb := '[]'::jsonb; v_rejected integer := 0; v_interval integer;
  v_os text; v_software jsonb; v_count integer; v_now timestamptz := now(); v_new boolean;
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
    insert into public.inventory_scans (org_id, component_id, source, software_count)
    values (v_org, v_component, 'integration', v_count);
  end if;

  if v_kind = 'nxd_' then update public.device_credentials set last_used_at = v_now where id = v_cred;
  else update public.integration_keys set last_used_at = v_now where id = v_cred; end if;

  v_result := jsonb_build_object('status', 202, 'component_id', v_component, 'matched_on', v_matched,
    'accepted_metrics', v_accepted, 'rejected_metrics', v_rejected, 'rejections', v_rejections, 'duplicate', false);
  insert into app.ingest_receipts (credential_id, sequence, result) values (v_cred, v_seq, v_result);
  return v_result;
end $$;

-- 7. Statusafleiding met hysterese (§9.1) --------------------------------------------------------
-- Een nieuwe toestand geldt pas na twee opeenvolgende evaluaties; zo flappert een apparaat niet.
-- Bij een overgang komt er een infrastructuurgebeurtenis, behalve bij apparaten in onderhoud.
create function app.evaluate_monitoring(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_derived text; v_transitions integer := 0; v_maintenance boolean;
begin
  for r in select m.*, c.status as component_status from public.monitoring_states m
           join public.components c on c.id = m.component_id and c.org_id = m.org_id for update of m loop
    v_derived := app.derive_monitoring_state(r.last_seen_at, r.interval_s, p_now);
    if v_derived = r.state then
      update public.monitoring_states set candidate_state = null, candidate_count = 0, evaluated_at = p_now where component_id = r.component_id;
    elsif r.candidate_state = v_derived and r.candidate_count + 1 >= 2 then
      update public.monitoring_states set state = v_derived, state_since = p_now, candidate_state = null, candidate_count = 0, evaluated_at = p_now
       where component_id = r.component_id;
      v_transitions := v_transitions + 1;
      v_maintenance := r.component_status = 'maintenance';
      if not v_maintenance then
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

-- 8. Rechten -------------------------------------------------------------------------------------

revoke all on function app.new_secret(text), app.secret_hash(text), app.derive_monitoring_state(timestamptz, integer, timestamptz),
  app.write_audit(uuid, text, text, uuid, jsonb), app.assert_admin(uuid), app.resolve_ingest_device(uuid, jsonb),
  app.evaluate_monitoring(timestamptz) from public, anon, authenticated;
revoke all on function public.create_integration_key(uuid, text, integer), public.revoke_integration_key(uuid, uuid),
  public.create_enrollment_token(uuid, uuid, integer), public.revoke_enrollment_token(uuid, uuid),
  public.revoke_device_credential(uuid, uuid), public.enroll_device(text, jsonb, text), public.ingest(text, jsonb, text) from public;
grant execute on function public.create_integration_key(uuid, text, integer), public.revoke_integration_key(uuid, uuid),
  public.create_enrollment_token(uuid, uuid, integer), public.revoke_enrollment_token(uuid, uuid),
  public.revoke_device_credential(uuid, uuid) to authenticated;
-- Zonder sessie aanroepbaar: het token is de authenticatie.
grant execute on function public.enroll_device(text, jsonb, text), public.ingest(text, jsonb, text) to anon, authenticated;

-- 9. Planner: elke minuut evalueren (pg_cron, zit in elk Supabase-project) -----------------------
create extension if not exists pg_cron;
select cron.schedule('nexora_evaluate_monitoring', '* * * * *', 'select app.evaluate_monitoring()');

-- Terugdraaien (handmatig, alleen als nodig):
--   select cron.unschedule('nexora_evaluate_monitoring');
--   drop function public.ingest(text, jsonb, text), public.enroll_device(text, jsonb, text),
--     public.revoke_device_credential(uuid, uuid), public.revoke_enrollment_token(uuid, uuid),
--     public.create_enrollment_token(uuid, uuid, integer), public.revoke_integration_key(uuid, uuid),
--     public.create_integration_key(uuid, text, integer), app.evaluate_monitoring(timestamptz),
--     app.resolve_ingest_device(uuid, jsonb), app.assert_admin(uuid), app.write_audit(uuid, text, text, uuid, jsonb),
--     app.derive_monitoring_state(timestamptz, integer, timestamptz), app.secret_hash(text), app.new_secret(text);
--   drop table app.ingest_receipts, public.monitoring_states, public.device_credentials, public.enrollment_tokens, public.integration_keys;
--   delete from public.inventory_scans where source = 'integration';
--   alter table public.inventory_scans drop constraint inventory_scans_source_check;
--   alter table public.inventory_scans add constraint inventory_scans_source_check check (source in ('manual', 'agent'));
