-- Alerts voor netwerk en diensten, en automatisering die op alerts reageert (ADR 0028).
--
-- 1. Vier drempelregels erbij: hoge latentie, pakketverlies, hoog foutpercentage en trage responstijd. Ze werken
--    zoals CPU, geheugen en opslag: alle metingen in het venster op of boven de drempel = open; laatste eronder = dicht.
--    Zonder metingen van die soort doet de regel niets (geen alert, geen sluiten).
-- 2. Elke organisatie krijgt de vier regels als standaard. In productie staan ze UIT (niets verandert tot een
--    beheerder ze aanzet); in de demo staan ze aan, met drempels die bij de simulatie passen.
-- 3. Acht automatiseringen die op een geopende alert reageren met een intern opvolgpunt (een risico); nooit een
--    externe actie. Ook die staan in productie uit en in de demo aan.
-- Alleen functies, checks en standaardrijen; geen bestaande gegevens gewijzigd.

-- 1. Regeltypes en drempels -------------------------------------------------------------------------------------

alter table public.alert_rules drop constraint alert_rules_rule_type_check, drop constraint alert_rules_threshold_check;
alter table public.alert_rules
  add constraint alert_rules_rule_type_check check (rule_type in ('offline', 'heartbeat_missing', 'connection_down', 'cpu_high',
    'memory_high', 'disk_full', 'latency_high', 'packet_loss_high', 'error_rate_high', 'response_time_high', 'cert_expiring', 'os_outdated')),
  add constraint alert_rules_threshold_check check (
         (rule_type in ('cpu_high', 'memory_high', 'disk_full') and threshold between 1 and 100)
      or (rule_type in ('packet_loss_high', 'error_rate_high') and threshold between 0.1 and 100)
      or (rule_type in ('latency_high', 'response_time_high') and threshold between 1 and 60000 and threshold = trunc(threshold))
      or (rule_type = 'cert_expiring' and threshold between 1 and 365 and threshold = trunc(threshold))
      or (rule_type in ('offline', 'heartbeat_missing', 'connection_down', 'os_outdated') and threshold is null));

-- 2. Signalen: de drempeltak kent de vier nieuwe meetwaarden; de eenheid in de tekst volgt de meetwaarde.
--    Verder gelijk aan 20261224010000_alert_signals_org_filter.sql.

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
         'Laatste meting ' || app.nl_number(s.latest) || u.unit || '; drempel ' || app.nl_number(t.threshold) || u.unit || ' gedurende '
           || greatest(t.duration_minutes, 5) || ' minuten.'
    from t
   cross join lateral (
     select count(*) as n, min(ms.value) as min_v, (array_agg(ms.value order by ms.recorded_at desc))[1] as latest
       from public.metric_samples ms
      where ms.org_id = t.org_id and ms.component_id = t.component_id
        and ms.metric = case t.rule_type when 'cpu_high' then 'cpu_percent' when 'memory_high' then 'memory_percent' when 'disk_full' then 'storage_used_percent'
                            when 'latency_high' then 'latency_ms' when 'packet_loss_high' then 'packet_loss_percent'
                            when 'error_rate_high' then 'error_rate_percent' else 'response_time_ms' end
        and ms.recorded_at > p_now - make_interval(mins => greatest(t.duration_minutes, 5))
        and ms.recorded_at <= p_now
   ) s
   cross join lateral (select case when t.rule_type in ('latency_high', 'response_time_high') then ' ms' else ' %' end as unit) u
   where t.rule_type in ('cpu_high', 'memory_high', 'disk_full', 'latency_high', 'packet_loss_high', 'error_rate_high', 'response_time_high')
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
$function$;

-- 3. Standaard-alertregels: de vier nieuwe staan in productie uit, in de demo aan met demodrempels ------------------

create or replace function app.add_default_alert_rules(p_org uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.alert_rules (org_id, rule_type, name, severity, threshold, duration_minutes, default_key, created_by, enabled)
  select p_org, v.rule_type, v.name, v.severity, v.threshold, v.duration_minutes, v.rule_type, null, v.enabled
    from (select kind = 'demo' as demo from public.organizations where id = p_org) o
   cross join lateral (values
    ('offline', 'Apparaat offline', 'critical', null::numeric, 5, true),
    ('heartbeat_missing', 'Heartbeat ontbreekt', 'warning', null, 0, true),
    ('connection_down', 'Verbinding weggevallen', 'warning', null, 10, true),
    ('cpu_high', 'Hoge CPU-belasting', 'warning', 90, 15, true),
    ('memory_high', 'Hoog geheugengebruik', 'warning', 90, 15, true),
    ('disk_full', 'Schijf bijna vol', 'critical', 90, 0, true),
    ('latency_high', 'Hoge latentie', 'warning', case when o.demo then 75 else 100 end, case when o.demo then 5 else 10 end, o.demo),
    ('packet_loss_high', 'Pakketverlies', 'warning', case when o.demo then 1.5 else 2 end, case when o.demo then 5 else 10 end, o.demo),
    ('error_rate_high', 'Hoog foutpercentage', 'critical', case when o.demo then 4 else 5 end, 5, o.demo),
    ('response_time_high', 'Trage responstijd', 'warning', case when o.demo then 450 else 500 end, case when o.demo then 5 else 10 end, o.demo),
    ('cert_expiring', 'Certificaat verloopt binnenkort', 'warning', 30, 0, true),
    ('os_outdated', 'Verouderd besturingssysteem', 'warning', null, 0, true)
   ) v(rule_type, name, severity, threshold, duration_minutes, enabled)
  on conflict (org_id, default_key) do nothing;
$$;

-- Bestaande organisaties krijgen alleen de vier nieuwe regels (eerder verwijderde standaardregels komen niet terug).
insert into public.alert_rules (org_id, rule_type, name, severity, threshold, duration_minutes, default_key, created_by, enabled)
select o.id, v.rule_type, v.name, v.severity,
       case when o.kind = 'demo' then v.demo_threshold else v.threshold end,
       case when o.kind = 'demo' then v.demo_minutes else v.minutes end,
       v.rule_type, null, o.kind = 'demo'
  from public.organizations o
 cross join (values
   ('latency_high', 'Hoge latentie', 'warning', 100::numeric, 75::numeric, 10, 5),
   ('packet_loss_high', 'Pakketverlies', 'warning', 2, 1.5, 10, 5),
   ('error_rate_high', 'Hoog foutpercentage', 'critical', 5, 4, 5, 5),
   ('response_time_high', 'Trage responstijd', 'warning', 500, 450, 10, 5)
 ) v(rule_type, name, severity, threshold, demo_threshold, minutes, demo_minutes)
on conflict (org_id, default_key) do nothing;

-- 4. Automatisering bij alerts -------------------------------------------------------------------------------------
-- Trigger 'alert_<regeltype>': een alert van dat type gaat open (of opnieuw open) en is niet onderdrukt.
-- Elke actie legt alleen een intern opvolgpunt vast (risico met bron 'rule'); er wordt niets aan apparaten of
-- daarbuiten veranderd.

alter table public.automation_rules drop constraint automation_rules_trigger_key_check, drop constraint automation_rules_action_key_check;
alter table public.automation_rules
  add constraint automation_rules_trigger_key_check check (trigger_key in ('no_owner', 'outdated', 'cert_expiry', 'spof', 'discovered',
    'alert_offline', 'alert_cpu_high', 'alert_memory_high', 'alert_disk_full', 'alert_latency_high', 'alert_packet_loss_high',
    'alert_error_rate_high', 'alert_response_time_high')),
  add constraint automation_rules_action_key_check check (action_key in ('assign_owner', 'prepare_upgrade', 'renew_certificate',
    'investigate_redundancy', 'accept_discovered', 'investigate_outage', 'investigate_load', 'investigate_memory', 'expand_storage',
    'investigate_network', 'investigate_service'));

create or replace function app.add_default_rules(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_demo boolean;
begin
  select kind = 'demo' into v_demo from public.organizations where id = p_org;
  insert into public.automation_rules (org_id, name, trigger_key, action_key, params, requires_approval, enabled) values
    (p_org, 'Ontbrekende eigenaar laten beoordelen', 'no_owner', 'assign_owner', '{"owner":"IT-beheer"}'::jsonb, true, true),
    (p_org, 'Verouderde software laten plannen', 'outdated', 'prepare_upgrade', '{}'::jsonb, true, true),
    (p_org, 'Certificaatvernieuwing vastleggen', 'cert_expiry', 'renew_certificate', '{}'::jsonb, false, true),
    (p_org, 'Redundantieonderzoek vastleggen', 'spof', 'investigate_redundancy', '{}'::jsonb, false, true),
    (p_org, 'Nieuw ontdekt apparaat opnemen', 'discovered', 'accept_discovered', '{}'::jsonb, true, true)
  on conflict (org_id, trigger_key, action_key) do nothing;
  perform app.add_alert_automation_rules(p_org, coalesce(v_demo, false));
end $$;

create function app.add_alert_automation_rules(p_org uuid, p_enabled boolean) returns void
language sql security definer set search_path = '' as $$
  insert into public.automation_rules (org_id, name, trigger_key, action_key, params, requires_approval, enabled) values
    (p_org, 'Uitval direct opvolgen', 'alert_offline', 'investigate_outage', '{}'::jsonb, false, p_enabled),
    (p_org, 'Hoge CPU-belasting laten onderzoeken', 'alert_cpu_high', 'investigate_load', '{}'::jsonb, true, p_enabled),
    (p_org, 'Geheugendruk laten onderzoeken', 'alert_memory_high', 'investigate_memory', '{}'::jsonb, true, p_enabled),
    (p_org, 'Opslag laten uitbreiden of opruimen', 'alert_disk_full', 'expand_storage', '{}'::jsonb, true, p_enabled),
    (p_org, 'Hoge latentie opvolgen', 'alert_latency_high', 'investigate_network', '{}'::jsonb, false, p_enabled),
    (p_org, 'Pakketverlies opvolgen', 'alert_packet_loss_high', 'investigate_network', '{}'::jsonb, false, p_enabled),
    (p_org, 'Fouten in een dienst laten onderzoeken', 'alert_error_rate_high', 'investigate_service', '{}'::jsonb, true, p_enabled),
    (p_org, 'Trage dienst laten onderzoeken', 'alert_response_time_high', 'investigate_service', '{}'::jsonb, true, p_enabled)
  on conflict (org_id, trigger_key, action_key) do nothing;
$$;

select app.add_alert_automation_rules(o.id, o.kind = 'demo') from public.organizations o;

create or replace function app.enqueue_automation_tasks(p_org uuid, p_trigger text, p_component uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.automation_rules%rowtype;
  c public.components%rowtype;
  v_title text;
  v_detail text;
begin
  select * into c from public.components where id = p_component and org_id = p_org;
  if not found then return; end if;
  for r in select * from public.automation_rules where org_id = p_org and trigger_key = p_trigger and enabled loop
    v_title := case r.action_key
      when 'assign_owner' then 'Eigenaar toewijzen aan ' || c.name
      when 'prepare_upgrade' then 'Upgrade voorbereiden voor ' || c.name
      when 'renew_certificate' then 'Certificaatvernieuwing vastleggen voor ' || c.name
      when 'investigate_redundancy' then 'Redundantie onderzoeken voor ' || c.name
      when 'accept_discovered' then 'Nieuw ontdekt apparaat opnemen: ' || c.name
      when 'investigate_outage' then 'Uitval onderzoeken: ' || c.name
      when 'investigate_load' then 'CPU-belasting onderzoeken: ' || c.name
      when 'investigate_memory' then 'Geheugengebruik onderzoeken: ' || c.name
      when 'expand_storage' then 'Opslag uitbreiden of opruimen: ' || c.name
      when 'investigate_network' then 'Netwerkkwaliteit onderzoeken: ' || c.name
      when 'investigate_service' then 'Dienst onderzoeken: ' || c.name
      else 'Automatiseringsvoorstel voor ' || c.name end;
    v_detail := case r.action_key
      when 'assign_owner' then 'Er is geen eigenaar geregistreerd. De voorgestelde eigenaar is ' || coalesce(r.params->>'owner', 'IT-beheer') || '.'
      when 'prepare_upgrade' then 'Het apparaat is als verouderd gemarkeerd. Het voorstel zet het in onderhoud en legt een upgraderisico vast.'
      when 'renew_certificate' then 'Het certificaat nadert de ingestelde waarschuwingsgrens. Er wordt alleen een opvolgrisico vastgelegd.'
      when 'investigate_redundancy' then 'De impactanalyse wijst op een mogelijk single point of failure. Er wordt alleen een opvolgrisico vastgelegd.'
      when 'accept_discovered' then 'Dit apparaat komt uit de gesimuleerde ontdekking en moet eerst worden beoordeeld.'
      when 'investigate_outage' then 'Er is een offline-alert geopend. Er wordt alleen een opvolgpunt vastgelegd; het apparaat zelf wordt niet aangeraakt.'
      when 'investigate_load' then 'Er is een alert voor hoge CPU-belasting geopend. Het voorstel legt een opvolgpunt vast om de oorzaak te zoeken.'
      when 'investigate_memory' then 'Er is een alert voor hoog geheugengebruik geopend. Het voorstel legt een opvolgpunt vast om de oorzaak te zoeken.'
      when 'expand_storage' then 'Er is een alert voor bijna volle opslag geopend. Het voorstel legt een opvolgpunt vast om op te ruimen of uit te breiden.'
      when 'investigate_network' then 'Er is een alert voor latentie of pakketverlies geopend. Er wordt alleen een opvolgpunt vastgelegd.'
      when 'investigate_service' then 'Er is een alert voor fouten of een trage responstijd geopend. Het voorstel legt een opvolgpunt vast.'
      else 'Veilig intern voorstel.' end;
    insert into public.automation_tasks (org_id, rule_id, component_id, action_key, title, detail, payload, status, decided_by, decided_at)
      values (p_org, r.id, c.id, r.action_key, v_title, v_detail, jsonb_build_object('component_name', c.name),
        case when r.requires_approval then 'pending'::public.task_status else 'applied'::public.task_status end,
        null,
        case when r.requires_approval then null else now() end)
    on conflict (org_id, rule_id, component_id) do nothing;
    if not r.requires_approval then
      perform app.apply_automation_task((select id from public.automation_tasks where org_id = p_org and rule_id = r.id and component_id = c.id), null);
    end if;
  end loop;
end $$;

create or replace function app.apply_automation_task(p_task uuid, p_decider uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.automation_tasks%rowtype;
  r public.automation_rules%rowtype;
  v_follow record;
begin
  select * into t from public.automation_tasks where id = p_task for update;
  if not found or t.status <> 'pending' and t.status <> 'applied' then return; end if;
  select * into r from public.automation_rules where id = t.rule_id;
  if r.action_key = 'assign_owner' then
    update public.components set owner_name = coalesce(r.params->>'owner', 'IT-beheer') where id = t.component_id and org_id = t.org_id;
  elsif r.action_key = 'prepare_upgrade' then
    update public.components set status = 'maintenance' where id = t.component_id and org_id = t.org_id;
    insert into public.risks (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
      values (t.org_id, t.component_id, 'Upgrade voorbereiden', 'Automatisering heeft een onderhoudsvoorstel uitgevoerd voor verouderde software.', 'high', 'open', 'rule', 'Plan de upgrade in een onderhoudsvenster.', 'automation_upgrade')
      on conflict (org_id, component_id, rule_key) where source = 'rule' do nothing;
  elsif r.action_key = 'renew_certificate' then
    insert into public.risks (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
      values (t.org_id, t.component_id, 'Certificaatvernieuwing opvolgen', 'Automatisering heeft een intern opvolgpunt aangemaakt; er is geen extern certificaat gewijzigd.', 'high', 'open', 'rule', 'Vernieuw het certificaat en controleer de uitrol.', 'automation_cert_renewal')
      on conflict (org_id, component_id, rule_key) where source = 'rule' do nothing;
  elsif r.action_key = 'investigate_redundancy' then
    insert into public.risks (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
      values (t.org_id, t.component_id, 'Redundantie onderzoeken', 'Automatisering heeft een intern opvolgpunt aangemaakt; er is geen infrastructuur gewijzigd.', 'high', 'open', 'rule', 'Onderzoek redundantie of een failover-optie.', 'automation_redundancy')
      on conflict (org_id, component_id, rule_key) where source = 'rule' do nothing;
  elsif r.action_key = 'accept_discovered' then
    update public.components set discovered = false where id = t.component_id and org_id = t.org_id;
  elsif r.action_key in ('investigate_outage', 'investigate_load', 'investigate_memory', 'expand_storage', 'investigate_network', 'investigate_service') then
    select * into v_follow from (values
      ('investigate_outage', 'Uitval onderzoeken', 'critical'::public.risk_priority, 'Zoek de oorzaak van de uitval en leg vast hoe die is opgelost.', 'automation_outage'),
      ('investigate_load', 'CPU-belasting onderzoeken', 'high'::public.risk_priority, 'Zoek het proces of de piek achter de belasting; spreid de last of schaal op.', 'automation_load'),
      ('investigate_memory', 'Geheugengebruik onderzoeken', 'high'::public.risk_priority, 'Controleer op een geheugenlek of te weinig geheugen en plan zo nodig uitbreiding.', 'automation_memory'),
      ('expand_storage', 'Opslag uitbreiden of opruimen', 'high'::public.risk_priority, 'Ruim op of breid de opslag uit voordat die vol raakt.', 'automation_storage'),
      ('investigate_network', 'Netwerkkwaliteit onderzoeken', 'high'::public.risk_priority, 'Controleer de verbindingen onderweg: bezetting, fouten op poorten en de route.', 'automation_network'),
      ('investigate_service', 'Dienst onderzoeken', 'high'::public.risk_priority, 'Bekijk de logboeken en afhankelijkheden van de dienst; draai zo nodig de laatste wijziging terug.', 'automation_service')
    ) f(action_key, title, priority, recommendation, rule_key) where f.action_key = r.action_key;
    insert into public.risks (org_id, component_id, title, description, priority, status, source, recommendation, rule_key)
      values (t.org_id, t.component_id, v_follow.title,
              'Automatisering heeft na een alert een intern opvolgpunt aangemaakt; er is niets aan het apparaat of daarbuiten gewijzigd.',
              v_follow.priority, 'open', 'rule', v_follow.recommendation, v_follow.rule_key)
      on conflict (org_id, component_id, rule_key) where source = 'rule' do nothing;
  end if;
  update public.automation_tasks set status = 'applied', decided_by = coalesce(p_decider, decided_by), decided_at = coalesce(decided_at, now()) where id = t.id;
end $$;

-- Een alert gaat open of opnieuw open, en is niet onderdrukt (onderhoud, bovenliggend apparaat offline): de regel
-- voor dat alerttype loopt. Ook bij het opheffen van de onderdrukking van een open alert.
create function app.automation_alert_opened() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'resolved' or new.suppressed_reason is not null then return null; end if;
  if tg_op = 'INSERT'
     or (old.status = 'resolved')
     or (old.suppressed_reason is not null) then
    perform app.enqueue_automation_tasks(new.org_id, 'alert_' || new.rule_type, new.component_id);
  end if;
  return null;
end $$;
create trigger automation_alerts after insert or update of status, suppressed_reason on public.alerts
  for each row execute function app.automation_alert_opened();

-- Volledige run ("Regels nu uitvoeren"): ook open, niet-onderdrukte alerts. Verder gelijk aan
-- 20261224000000_automation_dependencies_statement.sql.
create or replace function app.run_automations_internal(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.components%rowtype; v_threshold int; v_cert_days int; a record;
begin
  select coalesce((settings->>'spof_threshold')::int, 4), coalesce((settings->>'cert_warn_days')::int, 30)
    into v_threshold, v_cert_days from public.organizations where id = p_org;
  for c in select * from public.components where org_id = p_org and status <> 'retired' loop
    if c.owner_name is null and c.owner_user_id is null then perform app.enqueue_automation_tasks(p_org, 'no_owner', c.id); end if;
    if c.is_outdated then perform app.enqueue_automation_tasks(p_org, 'outdated', c.id); end if;
    if c.cert_expires_on is not null and c.cert_expires_on - current_date <= v_cert_days then perform app.enqueue_automation_tasks(p_org, 'cert_expiry', c.id); end if;
    if c.discovered then perform app.enqueue_automation_tasks(p_org, 'discovered', c.id); end if;
    if app.impact_reaches(c.id, v_threshold) then perform app.enqueue_automation_tasks(p_org, 'spof', c.id); end if;
  end loop;
  for a in select distinct al.rule_type, al.component_id from public.alerts al
            where al.org_id = p_org and al.status <> 'resolved' and al.suppressed_reason is null loop
    perform app.enqueue_automation_tasks(p_org, 'alert_' || a.rule_type, a.component_id);
  end loop;
end $$;

revoke all on function app.add_alert_automation_rules(uuid, boolean), app.automation_alert_opened() from public, anon, authenticated;

-- Terugdraaien:
--   drop trigger automation_alerts on public.alerts; drop function app.automation_alert_opened(), app.add_alert_automation_rules(uuid, boolean);
--   delete from public.automation_rules where trigger_key like 'alert\_%';
--   delete from public.alert_rules where rule_type in ('latency_high', 'packet_loss_high', 'error_rate_high', 'response_time_high');
--   de checks op alert_rules en automation_rules herstellen uit 20261218000000 en 20261118010000;
--   app.alert_signals uit 20261224010000, app.add_default_alert_rules uit 20261218000000, en add_default_rules,
--   enqueue_automation_tasks en apply_automation_task uit 20261118010000, run_automations_internal uit 20261224000000.
