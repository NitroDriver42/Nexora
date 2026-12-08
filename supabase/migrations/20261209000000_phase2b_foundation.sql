-- Fase 2b: rate limiting in de database, transactioneel 'alles goedkeuren' en een health-check.
-- Wijzigt of verwijdert geen bestaande gegevens. Terugdraaien: zie onderaan.

-- ---------------------------------------------------------------------------
-- 1. Rate limiting (vast venster). Sleutels zijn sha256-hashes of id's; er worden
--    geen e-mailadressen of IP-adressen in leesbare vorm opgeslagen.
--    De tabel staat in schema app (niet via de API bereikbaar) en heeft RLS zonder policies.
-- ---------------------------------------------------------------------------
create table if not exists app.rate_limits (
  scope        text not null check (char_length(scope) between 1 and 60),
  key          text not null check (char_length(key) between 1 and 200),
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (scope, key, window_start)
);
create index if not exists rate_limits_window_idx on app.rate_limits (window_start);
alter table app.rate_limits enable row level security;
revoke all on app.rate_limits from public, anon, authenticated;

-- Telt een verzoek en geeft 0 terug als het is toegestaan, anders het aantal seconden tot het volgende venster.
create or replace function app.hit_rate_limit(p_scope text, p_key text, p_limit integer, p_window_seconds integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_hits integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then raise exception 'Ongeldige rate-limitparameters'; end if;
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into app.rate_limits (scope, key, window_start, hits) values (p_scope, p_key, v_window, 1)
  on conflict (scope, key, window_start) do update set hits = app.rate_limits.hits + 1
  returning hits into v_hits;
  -- Opruimen zonder aparte job: oude vensters zijn na een dag waardeloos.
  if random() < 0.02 then delete from app.rate_limits where window_start < now() - interval '1 day'; end if;
  if v_hits <= p_limit then return 0; end if;
  return greatest(1, ceil(extract(epoch from (v_window + make_interval(secs => p_window_seconds) - now())))::integer);
end $$;

-- Gooit een Nederlandse foutmelding (SQLSTATE P0001) als de limiet is overschreden.
create or replace function app.enforce_rate_limit(p_scope text, p_key text, p_limit integer, p_window_seconds integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_retry integer;
begin
  v_retry := app.hit_rate_limit(p_scope, p_key, p_limit, p_window_seconds);
  if v_retry > 0 then
    raise exception 'Te veel verzoeken. Probeer het over % minuut/minuten opnieuw.', greatest(1, ceil(v_retry / 60.0)::integer)
      using hint = 'retry_after=' || v_retry;
  end if;
end $$;

revoke all on function app.hit_rate_limit(text, text, integer, integer), app.enforce_rate_limit(text, text, integer, integer) from public, anon, authenticated;

-- Inloggen en registreren: aangeroepen door de Next-server vóór Supabase Auth.
-- Supabase Auth begrenst per IP, maar alle verzoeken komen van de Next-server; daarom ook hier.
-- p_ip_key = sha256(ip), p_account_key = sha256(e-mail + ip), beide berekend op de server.
create or replace function public.check_auth_rate_limit(p_action text, p_ip_key text, p_account_key text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_ip integer; v_account integer;
begin
  if p_action not in ('login', 'signup') then raise exception 'Onbekende actie'; end if;
  if p_ip_key !~ '^[0-9a-f]{64}$' or p_account_key !~ '^[0-9a-f]{64}$' then raise exception 'Ongeldige sleutel'; end if;
  if p_action = 'login' then
    v_ip := app.hit_rate_limit('login_ip', p_ip_key, 30, 900);
    v_account := app.hit_rate_limit('login_account', p_account_key, 10, 900);
  else
    v_ip := app.hit_rate_limit('signup_ip', p_ip_key, 10, 3600);
    v_account := 0;
  end if;
  return greatest(v_ip, v_account);
end $$;

revoke all on function public.check_auth_rate_limit(text, text, text) from public;
grant execute on function public.check_auth_rate_limit(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Zware acties: limiet in de database, zodat een directe API-aanroep die niet omzeilt.
--    De bestaande functies verhuizen naar schema app (*_impl, met behoud van rechten);
--    de public-naam wordt een wrapper die eerst de limiet afdwingt (per gebruiker).
-- ---------------------------------------------------------------------------
alter function public.seed_demo_telemetry(uuid) set schema app;
alter function app.seed_demo_telemetry(uuid) rename to seed_demo_telemetry_impl;
alter function public.simulate_discovery(uuid) set schema app;
alter function app.simulate_discovery(uuid) rename to simulate_discovery_impl;
alter function public.run_automations(uuid) set schema app;
alter function app.run_automations(uuid) rename to run_automations_impl;

create function public.seed_demo_telemetry(p_org uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform app.enforce_rate_limit('seed_demo_telemetry', coalesce(auth.uid()::text, 'anoniem') || ':' || p_org, 6, 3600);
  perform app.seed_demo_telemetry_impl(p_org);
end $$;

create function public.simulate_discovery(p_org uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform app.enforce_rate_limit('simulate_discovery', coalesce(auth.uid()::text, 'anoniem') || ':' || p_org, 30, 3600);
  perform app.simulate_discovery_impl(p_org);
end $$;

create function public.run_automations(p_org uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform app.enforce_rate_limit('run_automations', coalesce(auth.uid()::text, 'anoniem') || ':' || p_org, 30, 3600);
  perform app.run_automations_impl(p_org);
end $$;

-- De wrappers zijn security invoker en roepen definer-functies in app aan;
-- authenticated mag die uitvoeren (rechten zijn met de functies meeverhuisd).
grant execute on function app.enforce_rate_limit(text, text, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Alle openstaande voorstellen in één transactie goedkeuren (was een lus van losse RPC's).
-- ---------------------------------------------------------------------------
create function public.approve_all_tasks(p_org uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_task uuid; v_count integer := 0;
begin
  if not app.has_role(p_org, '{admin}') then raise exception 'Alleen beheerders mogen voorstellen goedkeuren'; end if;
  perform app.enforce_rate_limit('approve_all_tasks', auth.uid()::text || ':' || p_org, 30, 3600);
  for v_task in select id from public.automation_tasks where org_id = p_org and status = 'pending' order by created_at for update loop
    perform app.apply_automation_task(v_task, auth.uid());
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

revoke all on function public.seed_demo_telemetry(uuid), public.simulate_discovery(uuid), public.run_automations(uuid), public.approve_all_tasks(uuid) from public, anon;
grant execute on function public.seed_demo_telemetry(uuid), public.simulate_discovery(uuid), public.run_automations(uuid), public.approve_all_tasks(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Health-check voor /api/health (ook zonder sessie): database bereikbaar + schemaversie.
--    Geeft geen organisatiegegevens prijs.
-- ---------------------------------------------------------------------------
create function public.health_check() returns jsonb
language plpgsql security definer set search_path = '' stable as $$
declare v_version text;
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute 'select max(version) from supabase_migrations.schema_migrations' into v_version;
  end if;
  return jsonb_build_object('database', 'ok', 'schema_version', v_version);
end $$;

revoke all on function public.health_check() from public;
grant execute on function public.health_check() to anon, authenticated;

-- Terugdraaien (in een nieuwe migratie):
--   drop function public.seed_demo_telemetry(uuid), public.simulate_discovery(uuid), public.run_automations(uuid);
--   alter function app.seed_demo_telemetry_impl(uuid) rename to seed_demo_telemetry; alter function app.seed_demo_telemetry(uuid) set schema public;
--   (idem simulate_discovery_impl en run_automations_impl)
--   drop function public.approve_all_tasks(uuid), public.health_check(), public.check_auth_rate_limit(text, text, text);
--   drop function app.enforce_rate_limit(text, text, integer, integer), app.hit_rate_limit(text, text, integer, integer);
--   drop table app.rate_limits;
