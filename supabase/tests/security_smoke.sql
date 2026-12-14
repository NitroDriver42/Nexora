-- Vangnet voor de hele database (ADR 0024). Faalt zodra een nieuwe migratie een van deze regels breekt.
begin;
do $$
declare v text;
begin
  -- Elke tabel in public heeft RLS.
  select string_agg(c.relname, ', ') into v from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;
  assert v is null, 'tabellen zonder RLS: ' || v;

  -- Geen policy die alles toestaat.
  select string_agg(tablename || '.' || policyname, ', ') into v from pg_policies
  where schemaname = 'public' and (qual = 'true' or with_check = 'true');
  assert v is null, 'policies met true: ' || v;

  -- anon heeft geen tabelrechten in public.
  select string_agg(distinct table_name, ', ') into v from information_schema.role_table_grants
  where grantee = 'anon' and table_schema = 'public';
  assert v is null, 'anon heeft tabelrechten op: ' || v;

  -- Views lopen onder de rechten van de aanroeper, anders omzeilen ze RLS.
  select string_agg(c.relname, ', ') into v from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('v', 'm')
    and not coalesce('security_invoker=true' = any(c.reloptions) or 'security_invoker=on' = any(c.reloptions), false);
  assert v is null, 'views zonder security_invoker: ' || v;

  -- security definer alleen met een vaste search_path.
  select string_agg(p.proname, ', ') into v from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'app') and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  assert v is null, 'security definer zonder search_path: ' || v;

  -- anon mag alleen deze functies aanroepen: inloglimiet, health check en de token-API voor apparaten.
  select string_agg(p.proname, ', ' order by p.proname) into v from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not in ('check_auth_rate_limit', 'health_check', 'enroll_device', 'ingest', 'unenroll_device',
                          'collector_config', 'collector_measure', 'collector_report');
  assert v is null, 'anon mag onverwacht aanroepen: ' || v;
end $$;
rollback;
