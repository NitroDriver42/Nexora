-- Alerts voor netwerk en diensten, en automatisering bij alerts (ADR 0028): draai na `supabase db reset` of
-- `supabase migration up`. Alles in één transactie die wordt teruggedraaid.
begin;

insert into auth.users (id, email) values ('a2a2a2a2-0000-4000-8000-000000000001', 'alert-auto-admin@test.nl');
select set_config('request.jwt.claim.sub', 'a2a2a2a2-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.create_organization('Alertautomatisering BV') as org \gset
select set_config('nexora.org', :'org', true);

-- 1. Productie: de vier nieuwe regels en acht automatiseringen bestaan, maar staan uit.
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  assert (select count(*) from public.alert_rules where org_id = v_org) = 12, 'twaalf standaard-alertregels';
  assert (select array_agg(rule_type || ':' || threshold || ':' || duration_minutes || ':' || enabled order by rule_type) from public.alert_rules
           where org_id = v_org and rule_type in ('latency_high', 'packet_loss_high', 'error_rate_high', 'response_time_high'))
       = array['error_rate_high:5:5:false', 'latency_high:100:10:false', 'packet_loss_high:2:10:false', 'response_time_high:500:10:false'],
    'productie: nieuwe regels uit, met gewone drempels';
  assert (select count(*) from public.automation_rules where org_id = v_org and trigger_key like 'alert\_%' and not enabled) = 8, 'acht alertautomatiseringen, uit';
  assert (select count(*) from public.automation_rules where org_id = v_org and trigger_key not like 'alert\_%' and enabled) = 5, 'de vijf bestaande regels blijven aan';
end $$;

-- Drempels buiten de grenzen worden geweigerd.
do $$
declare v_org uuid := current_setting('nexora.org')::uuid;
begin
  begin
    update public.alert_rules set threshold = 0.05 where org_id = v_org and rule_type = 'packet_loss_high';
    assert false, 'pakketverlies onder 0,1 % geweigerd';
  exception when check_violation then null;
  end;
  begin
    update public.alert_rules set threshold = 12.5 where org_id = v_org and rule_type = 'latency_high';
    assert false, 'latentie in hele milliseconden';
  exception when check_violation then null;
  end;
end $$;

-- Een server met hoge latentie. De regel staat uit: geen alert.
insert into public.components (org_id, name, type, owner_name) values (:'org', 'LAT-SRV-01', 'server', 'Beheer') returning id as srv \gset
reset role;
insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
select :'org', :'srv', 'latency_ms', 180 + g, 'ms', 'manual', now() + interval '20 minutes' + g * interval '1 minute' from generate_series(0, 10) g;
select app.evaluate_alerts(now() + interval '30 minutes');
do $$ begin
  assert not exists (select 1 from public.alerts where org_id = current_setting('nexora.org')::uuid), 'een uitgeschakelde regel geeft geen alert';
end $$;

-- Regel aan, automatisering nog uit: wel een alert, geen voorstel.
update public.alert_rules set enabled = true where org_id = :'org' and rule_type = 'latency_high';
select app.evaluate_alerts(now() + interval '30 minutes');
do $$ begin
  assert (select detail from public.alerts where org_id = current_setting('nexora.org')::uuid and rule_type = 'latency_high')
       = 'Laatste meting 190,0 ms; drempel 100,0 ms gedurende 10 minuten.', 'latentie-alert met eenheid ms';
  assert not exists (select 1 from public.automation_tasks where org_id = current_setting('nexora.org')::uuid), 'automatisering uit: geen voorstel';
end $$;

-- Automatisering aan en "Regels nu uitvoeren": de open alert levert een voorstel op, automatisch uitgevoerd.
update public.automation_rules set enabled = true where org_id = :'org' and trigger_key = 'alert_latency_high';
select app.run_automations_internal(:'org');
do $$ begin
  assert (select count(*) from public.automation_tasks where org_id = current_setting('nexora.org')::uuid and action_key = 'investigate_network' and status = 'applied') = 1,
    'volledige run pakt open alerts op';
  assert exists (select 1 from public.risks where org_id = current_setting('nexora.org')::uuid and rule_key = 'automation_network' and source = 'rule'),
    'opvolgpunt vastgelegd';
end $$;

-- Een nieuwe alert opent een voorstel via de trigger; daarna opnieuw openen maakt geen tweede voorstel.
update public.automation_rules set enabled = true where org_id = :'org' and trigger_key = 'alert_packet_loss_high';
update public.alert_rules set enabled = true where org_id = :'org' and rule_type = 'packet_loss_high';
insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
select :'org', :'srv', 'packet_loss_percent', 4, '%', 'manual', now() + interval '20 minutes' + g * interval '1 minute' from generate_series(0, 10) g;
select app.evaluate_alerts(now() + interval '30 minutes');
do $$ begin
  assert exists (select 1 from public.alerts where org_id = current_setting('nexora.org')::uuid and rule_type = 'packet_loss_high' and status = 'open'
                  and detail like 'Laatste meting 4,0 %%'), 'pakketverlies-alert';
  assert (select count(*) from public.automation_tasks t join public.automation_rules r on r.id = t.rule_id
           where t.org_id = current_setting('nexora.org')::uuid and r.trigger_key = 'alert_packet_loss_high') = 1, 'voorstel bij openen';
end $$;
insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
values (:'org', :'srv', 'packet_loss_percent', 0, '%', 'manual', now() + interval '31 minutes');
select app.evaluate_alerts(now() + interval '31 minutes');
insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
select :'org', :'srv', 'packet_loss_percent', 5, '%', 'manual', now() + interval '32 minutes' + g * interval '1 minute' from generate_series(0, 10) g;
select app.evaluate_alerts(now() + interval '42 minutes');
do $$ begin
  assert (select occurrences from public.alerts where org_id = current_setting('nexora.org')::uuid and rule_type = 'packet_loss_high') = 2, 'alert ging opnieuw open';
  assert (select count(*) from public.automation_tasks t join public.automation_rules r on r.id = t.rule_id
           where t.org_id = current_setting('nexora.org')::uuid and r.trigger_key = 'alert_packet_loss_high') = 1, 'opnieuw openen: geen tweede voorstel';
end $$;

-- In onderhoud onderdrukt: geen voorstel.
update public.automation_rules set enabled = true where org_id = :'org' and trigger_key = 'alert_response_time_high';
update public.alert_rules set enabled = true where org_id = :'org' and rule_type = 'response_time_high';
insert into public.components (org_id, name, type, owner_name) values (:'org', 'API-ONDERHOUD', 'application', 'Beheer') returning id as api \gset
insert into public.maintenance_windows (org_id, name, scope_type, component_id, recurrence, starts_at, ends_at)
values (:'org', 'Onderhoud API', 'component', :'api', 'once', now(), now() + interval '2 hours');
insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
select :'org', :'api', 'response_time_ms', 900, 'ms', 'manual', now() + interval '50 minutes' + g * interval '1 minute' from generate_series(0, 10) g;
select app.evaluate_alerts(now() + interval '60 minutes');
do $$ begin
  assert (select suppressed_reason from public.alerts where org_id = current_setting('nexora.org')::uuid and rule_type = 'response_time_high') = 'maintenance',
    'responstijd-alert onderdrukt door onderhoud';
  assert not exists (select 1 from public.automation_tasks t join public.automation_rules r on r.id = t.rule_id
                      where t.org_id = current_setting('nexora.org')::uuid and r.trigger_key = 'alert_response_time_high'), 'onderdrukt: geen voorstel';
end $$;

-- 2. Demo: regels en automatiseringen aan, met drempels voor de simulatie.
select set_config('request.jwt.claim.sub', 'a2a2a2a2-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.create_demo_organization(:'org') as demo \gset
reset role;
select set_config('nexora.demo', :'demo', true);
do $$
declare v_demo uuid := current_setting('nexora.demo')::uuid;
begin
  assert (select array_agg(rule_type || ':' || threshold || ':' || duration_minutes || ':' || enabled order by rule_type) from public.alert_rules
           where org_id = v_demo and rule_type in ('latency_high', 'packet_loss_high', 'error_rate_high', 'response_time_high'))
       = array['error_rate_high:4:5:true', 'latency_high:75:5:true', 'packet_loss_high:1.5:5:true', 'response_time_high:450:5:true'],
    'demo: nieuwe regels aan, met demodrempels';
  assert (select count(*) from public.automation_rules where org_id = v_demo and trigger_key like 'alert\_%' and enabled) = 8, 'demo: acht alertautomatiseringen aan';
end $$;

-- De gewone simulatie geeft in het venster na openen geen netwerk- of dienstalert (drempels boven het normale niveau).
select app.evaluate_alerts();
do $$ begin
  assert not exists (select 1 from public.alerts where org_id = current_setting('nexora.demo')::uuid
                      and rule_type in ('latency_high', 'packet_loss_high', 'error_rate_high', 'response_time_high')),
    'geen netwerk- of dienstalert zonder scenario';
  -- Offline apparaten: een uitvalvoorstel, automatisch uitgevoerd; niet voor onderdrukte alerts (bovenliggend apparaat offline).
  assert (select count(*) from public.automation_tasks t join public.alerts a on a.component_id = t.component_id and a.rule_type = 'offline'
           where t.org_id = current_setting('nexora.demo')::uuid and t.action_key = 'investigate_outage' and t.status = 'applied' and a.suppressed_reason is null)
       = (select count(*) from public.alerts where org_id = current_setting('nexora.demo')::uuid and rule_type = 'offline' and suppressed_reason is null),
    'elke niet-onderdrukte offline-alert krijgt een uitvalvoorstel';
  assert not exists (select 1 from public.automation_tasks t join public.alerts a on a.component_id = t.component_id and a.rule_type = 'offline'
                      where t.org_id = current_setting('nexora.demo')::uuid and t.action_key = 'investigate_outage' and a.suppressed_reason is not null),
    'onderdrukte offline-alerts krijgen geen voorstel';
  assert exists (select 1 from public.risks where org_id = current_setting('nexora.demo')::uuid and rule_key = 'automation_outage' and priority = 'critical'),
    'uitval: kritiek opvolgpunt';
  -- Het verhaal: SRV-APP-02 heeft hoge CPU-belasting; het voorstel wacht op goedkeuring.
  assert exists (select 1 from public.automation_tasks t join public.components c on c.id = t.component_id
                  where t.org_id = current_setting('nexora.demo')::uuid and c.name = 'SRV-APP-02' and t.action_key = 'investigate_load' and t.status = 'pending'),
    'CPU-alert op SRV-APP-02 geeft een voorstel dat wacht op goedkeuring';
end $$;

-- Verminderde dienst op FRA-GW-001 (hoog): na een paar stappen een foutpercentage-alert en een voorstel.
select set_config('request.jwt.claim.sub', 'a2a2a2a2-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.demo_start_scenario(:'demo', 'service_degradation', (select id from public.components where org_id = :'demo' and name = 'FRA-GW-001'), 3, 60);
reset role;
update public.demo_simulations set last_tick_at = now() - interval '1 minute', speed = 'normal' where org_id = :'demo';
-- Scenario loopt op in 1-5 minuten; daarna 5 minuten boven de drempel.
select app.demo_tick_internal(:'demo', now() + make_interval(mins => g), true) from generate_series(0, 14) g;
select app.evaluate_alerts(now() + interval '14 minutes');
do $$ begin
  assert exists (select 1 from public.alerts a join public.components c on c.id = a.component_id
                  where a.org_id = current_setting('nexora.demo')::uuid and c.name = 'FRA-GW-001' and a.rule_type = 'error_rate_high' and a.status = 'open'),
    'foutpercentage-alert op FRA-GW-001';
  assert exists (select 1 from public.automation_tasks t join public.components c on c.id = t.component_id
                  where t.org_id = current_setting('nexora.demo')::uuid and c.name = 'FRA-GW-001' and t.action_key = 'investigate_service' and t.status = 'pending'),
    'dienstvoorstel wacht op goedkeuring';
end $$;

-- Goedkeuren legt het opvolgpunt vast.
select set_config('request.jwt.claim.sub', 'a2a2a2a2-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.approve_task((select t.id from public.automation_tasks t join public.components c on c.id = t.component_id
                             where t.org_id = :'demo' and c.name = 'FRA-GW-001' and t.action_key = 'investigate_service'));
reset role;
do $$ begin
  assert exists (select 1 from public.risks r join public.components c on c.id = r.component_id
                  where r.org_id = current_setting('nexora.demo')::uuid and c.name = 'FRA-GW-001' and r.rule_key = 'automation_service'),
    'goedgekeurd: opvolgpunt vastgelegd';
end $$;

-- 3. Rechten: de nieuwe interne functies zijn niet aan te roepen.
do $$ begin
  assert not has_function_privilege('authenticated', 'app.automation_alert_opened()', 'execute'), 'trigger niet aanroepbaar';
  assert not has_function_privilege('authenticated', 'app.add_alert_automation_rules(uuid, boolean)', 'execute'), 'standaardregels niet aanroepbaar';
  assert not has_function_privilege('anon', 'app.add_alert_automation_rules(uuid, boolean)', 'execute'), 'ook niet voor anon';
end $$;

rollback;
