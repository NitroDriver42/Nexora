-- Rooktest Fase 6b: alertregels en levenscyclus, onderhoud, beschikbaarheid en outbox (ADR 0013).
begin;

insert into auth.users (id, email) values
  ('f6b00000-0000-4000-8000-0000000000a1', 'p6b-admin@test.nl'),
  ('f6b00000-0000-4000-8000-0000000000a2', 'p6b-engineer@test.nl'),
  ('f6b00000-0000-4000-8000-0000000000a3', 'p6b-viewer@test.nl'),
  ('f6b00000-0000-4000-8000-0000000000b1', 'p6b-ander@test.nl');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a1', true);
select public.create_organization('Fase 6b A') as org_a \gset
select public.add_member_by_email(:'org_a', 'p6b-engineer@test.nl', 'engineer');
select public.add_member_by_email(:'org_a', 'p6b-viewer@test.nl', 'viewer');
select public.create_demo_organization(:'org_a') as demo_a \gset
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000b1', true);
select public.create_organization('Fase 6b B') as org_b \gset
reset role;

select set_config('nexora.org_a', :'org_a', false);
select set_config('nexora.org_b', :'org_b', false);
select set_config('nexora.demo_a', :'demo_a', false);

insert into public.components (id, org_id, name, type) values
  ('f6b00000-0000-4000-8000-00000000c001', :'org_a', 'P6B-SRV-1', 'server'),
  ('f6b00000-0000-4000-8000-00000000c002', :'org_a', 'P6B-SW-1', 'switch'),
  ('f6b00000-0000-4000-8000-00000000c003', :'org_a', 'P6B-AP-1', 'access_point'),
  ('f6b00000-0000-4000-8000-00000000c004', :'org_a', 'P6B-SRV-CPU', 'server'),
  ('f6b00000-0000-4000-8000-00000000c005', :'org_a', 'P6B-SRV-BESCH', 'server');
insert into public.dependencies (org_id, component_id, depends_on_id)
values (:'org_a', 'f6b00000-0000-4000-8000-00000000c003', 'f6b00000-0000-4000-8000-00000000c002');

-- 1. Standaardregels en rechten op regels.
do $$
begin
  assert (select count(*) from public.alert_rules where org_id = current_setting('nexora.org_a')::uuid) = 12, 'twaalf standaardregels (ADR 0028)';
  assert (select count(*) from public.alert_rules where org_id = current_setting('nexora.demo_a')::uuid) = 12, 'ook in de demo';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a2', true);
do $$
begin
  begin
    insert into public.alert_rules (org_id, rule_type, name, threshold) values (current_setting('nexora.org_a')::uuid, 'cpu_high', 'x', 80);
    assert false, 'engineer maakt geen regels';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a1', true);
do $$
declare v_org uuid := current_setting('nexora.org_a')::uuid;
begin
  insert into public.alert_rules (org_id, rule_type, name, severity, threshold, duration_minutes, scope_type, scope_component_type)
  values (v_org, 'cpu_high', 'CPU kritiek op servers', 'critical', 99, 5, 'component_type', 'server');
  begin
    update public.alert_rules set rule_type = 'offline' where org_id = v_org and rule_type = 'cpu_high';
    assert false, 'type ligt vast';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.alert_rules set threshold = 150 where org_id = v_org and default_key = 'cpu_high';
    assert false, 'drempel boven 100 geweigerd';
  exception when check_violation then null;
  end;
  begin
    insert into public.alert_rules (org_id, rule_type, name, threshold) values (v_org, 'offline', 'x', 5);
    assert false, 'offline heeft geen drempel';
  exception when check_violation then null;
  end;
  delete from public.alert_rules where org_id = v_org and name = 'CPU kritiek op servers';
end $$;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000b1', true);
do $$ begin assert (select count(*) from public.alert_rules where org_id = current_setting('nexora.org_a')::uuid) = 0, 'B ziet regels van A niet'; end $$;
reset role;

-- 2. Levenscyclus: open, melden (idempotent), bevestigen, automatisch oplossen, heropenen.
insert into public.monitoring_states (component_id, org_id, interval_s, last_seen_at, state, state_since)
values ('f6b00000-0000-4000-8000-00000000c001', :'org_a', 60, now() - interval '15 minutes', 'offline', now() - interval '10 minutes');
do $$
declare v_c uuid := 'f6b00000-0000-4000-8000-00000000c001'; v_alert uuid;
begin
  perform app.evaluate_alerts(now());
  select id into v_alert from public.alerts where component_id = v_c and rule_type = 'offline' and status = 'open';
  assert v_alert is not null, 'offline-alert open';
  assert (select severity from public.alerts where id = v_alert) = 'critical', 'ernst uit de regel';
  assert exists (select 1 from public.alert_activity where alert_id = v_alert and action = 'opened' and actor_id is null), 'geopend door NEXORA';
  assert (select count(*) from public.notification_outbox where alert_id = v_alert and event = 'opened') = 2, 'admin en engineer krijgen standaard kritieke meldingen';
  assert not exists (select 1 from public.notification_outbox where alert_id = v_alert and user_id = 'f6b00000-0000-4000-8000-0000000000a3'), 'viewer standaard niet';
  assert (select payload ->> 'component' from public.notification_outbox where alert_id = v_alert limit 1) = 'P6B-SRV-1', 'payload met apparaatnaam';
  assert not exists (select 1 from public.notification_outbox where alert_id = v_alert and payload::text like '%@%'), 'geen e-mailadres in de payload';

  perform app.evaluate_alerts(now());
  assert (select count(*) from public.alerts where component_id = v_c and rule_type = 'offline') = 1, 'geen dubbele alert';
  assert (select count(*) from public.notification_outbox where alert_id = v_alert) = 2, 'geen dubbele melding';
  perform set_config('nexora.alert_c1', v_alert::text, false);
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a3', true);
do $$
begin
  begin
    perform public.acknowledge_alert(current_setting('nexora.org_a')::uuid, current_setting('nexora.alert_c1')::uuid);
    assert false, 'viewer bevestigt niet';
  exception when raise_exception then null;
  end;
  begin
    insert into public.alerts (org_id, component_id, rule_type, severity, title) values (current_setting('nexora.org_a')::uuid, 'f6b00000-0000-4000-8000-00000000c001', 'offline', 'warning', 'x');
    assert false, 'geen directe schrijfrechten';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000b1', true);
do $$
begin
  begin
    perform public.acknowledge_alert(current_setting('nexora.org_b')::uuid, current_setting('nexora.alert_c1')::uuid);
    assert false, 'andere organisatie vindt de alert niet';
  exception when raise_exception then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a2', true);
select public.acknowledge_alert(:'org_a', current_setting('nexora.alert_c1')::uuid, 'Ik kijk ernaar');
do $$
declare v_alert uuid := current_setting('nexora.alert_c1')::uuid;
begin
  assert (select status from public.alerts where id = v_alert) = 'acknowledged', 'bevestigd';
  assert exists (select 1 from public.alert_activity where alert_id = v_alert and action = 'acknowledged'
                 and actor_id = 'f6b00000-0000-4000-8000-0000000000a2' and note = 'Ik kijk ernaar'), 'wie en waarom vastgelegd';
  begin
    perform public.acknowledge_alert(current_setting('nexora.org_a')::uuid, v_alert);
    assert false, 'twee keer bevestigen kan niet';
  exception when raise_exception then null;
  end;
end $$;
reset role;

update public.monitoring_states set state = 'online', state_since = now() where component_id = 'f6b00000-0000-4000-8000-00000000c001';
do $$
declare v_alert uuid := current_setting('nexora.alert_c1')::uuid;
begin
  perform app.evaluate_alerts(now());
  assert (select status || '/' || resolution from public.alerts where id = v_alert) = 'resolved/auto', 'automatisch opgelost';
  assert (select count(*) from public.notification_outbox where alert_id = v_alert and event = 'resolved') = 2, 'oplossing gemeld aan wie de opening kreeg';

  update public.monitoring_states set state = 'offline', state_since = now() - interval '10 minutes' where component_id = 'f6b00000-0000-4000-8000-00000000c001';
  perform app.evaluate_alerts(now());
  assert (select status from public.alerts where id = v_alert) = 'open', 'binnen het uur: dezelfde alert weer open';
  assert (select occurrences from public.alerts where id = v_alert) = 2, 'tweede keer';
  assert (select acknowledged_by from public.alerts where id = v_alert) is null, 'bevestiging vervalt bij heropenen';
  assert (select count(*) from public.notification_outbox where alert_id = v_alert and event = 'reopened') = 2, 'heropening gemeld';
  assert (select count(*) from public.alerts where component_id = 'f6b00000-0000-4000-8000-00000000c001' and rule_type = 'offline') = 1, 'nog steeds één alert';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a2', true);
select public.resolve_alert(:'org_a', current_setting('nexora.alert_c1')::uuid, 'Kabel vervangen');
reset role;
do $$
declare v_alert uuid := current_setting('nexora.alert_c1')::uuid;
begin
  assert (select resolution from public.alerts where id = v_alert) = 'manual', 'handmatig opgelost';
  assert (select resolved_by from public.alerts where id = v_alert) = 'f6b00000-0000-4000-8000-0000000000a2', 'door wie';
  perform app.evaluate_alerts(now());
  assert (select status || '/' || occurrences from public.alerts where id = v_alert) = 'open/3', 'probleem bestaat nog: heropend';
end $$;

-- 3. Topologie: een uitgevallen bovenliggend apparaat onderdrukt de alert van het afhankelijke apparaat.
insert into public.monitoring_states (component_id, org_id, interval_s, last_seen_at, state, state_since) values
  ('f6b00000-0000-4000-8000-00000000c002', :'org_a', 60, now() - interval '15 minutes', 'offline', now() - interval '10 minutes'),
  ('f6b00000-0000-4000-8000-00000000c003', :'org_a', 60, now() - interval '15 minutes', 'offline', now() - interval '10 minutes');
do $$
declare v_sw uuid := 'f6b00000-0000-4000-8000-00000000c002'; v_ap uuid := 'f6b00000-0000-4000-8000-00000000c003'; v_alert uuid;
begin
  perform app.evaluate_alerts(now());
  select id into v_alert from public.alerts where component_id = v_ap and rule_type = 'offline' and status = 'open';
  assert (select suppressed_reason from public.alerts where id = v_alert) = 'parent_down', 'onderdrukt door bovenliggend apparaat';
  assert (select suppressed_by from public.alerts where id = v_alert) = v_sw, 'welk apparaat';
  assert not exists (select 1 from public.notification_outbox where alert_id = v_alert), 'geen melding voor onderdrukte alert';
  assert exists (select 1 from public.notification_outbox o join public.alerts a on a.id = o.alert_id where a.component_id = v_sw), 'wel voor de switch';

  update public.monitoring_states set state = 'online', state_since = now() where component_id = v_sw;
  perform app.evaluate_alerts(now());
  assert (select suppressed_reason from public.alerts where id = v_alert) is null, 'niet meer onderdrukt';
  assert exists (select 1 from public.alert_activity where alert_id = v_alert and action = 'unsuppressed'), 'vastgelegd';
  assert (select count(*) from public.notification_outbox where alert_id = v_alert and event = 'opened') = 2, 'nu wel gemeld';
  perform set_config('nexora.alert_ap', v_alert::text, false);
end $$;

-- 4. Onderhoudsvensters: rechten, actief-berekening (ook rond zomertijd) en onderdrukking.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a3', true);
do $$
begin
  begin
    insert into public.maintenance_windows (org_id, name, scope_type, component_id, recurrence, starts_at, ends_at)
    values (current_setting('nexora.org_a')::uuid, 'x', 'component', 'f6b00000-0000-4000-8000-00000000c001', 'once', now(), now() + interval '1 hour');
    assert false, 'viewer plant geen onderhoud';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a2', true);
insert into public.maintenance_windows (org_id, name, scope_type, component_id, recurrence, starts_at, ends_at)
values (:'org_a', 'Firmware-update', 'component', 'f6b00000-0000-4000-8000-00000000c001', 'once', now() - interval '5 minutes', now() + interval '1 hour');
do $$
begin
  begin
    insert into public.maintenance_windows (org_id, name, scope_type, component_type, recurrence, starts_at, start_time, duration_minutes)
    values (current_setting('nexora.org_a')::uuid, 'Zonder dagen', 'component_type', 'server', 'weekly', now(), '09:00', 60);
    assert false, 'wekelijks zonder weekdagen geweigerd';
  exception when check_violation then null;
  end;
  begin
    insert into public.maintenance_windows (org_id, name, scope_type, component_id, recurrence, starts_at, ends_at)
    values (current_setting('nexora.org_a')::uuid, 'Te lang', 'component', 'f6b00000-0000-4000-8000-00000000c001', 'once', now(), now() + interval '40 days');
    assert false, 'eenmalig hoogstens 31 dagen';
  exception when check_violation then null;
  end;
  assert (select count(*) from public.maintenance_schedule(current_setting('nexora.org_a')::uuid) s where s.active_until is not null) = 1, 'schema: nu actief';
end $$;
reset role;

do $$
declare v_alert uuid := current_setting('nexora.alert_c1')::uuid;
begin
  assert app.in_maintenance('f6b00000-0000-4000-8000-00000000c001', now()), 'in onderhoud';
  assert not app.in_maintenance('f6b00000-0000-4000-8000-00000000c004', now()), 'ander apparaat niet';
  perform app.evaluate_alerts(now());
  assert (select suppressed_reason from public.alerts where id = v_alert) = 'maintenance', 'onderdrukt door onderhoud';

  -- Dagelijks 22:00 lokale tijd, 3 uur: loopt over middernacht.
  assert app.occurrence_active('daily', '2026-01-01', null, null, '22:00', 180, 'Europe/Amsterdam', '2026-07-01 22:30Z'), 'zomer 00:30 lokaal: actief';
  assert not app.occurrence_active('daily', '2026-01-01', null, null, '22:00', 180, 'Europe/Amsterdam', '2026-07-01 23:30Z'), 'zomer 01:30 lokaal: voorbij';
  assert app.occurrence_active('daily', '2026-01-01', null, null, '22:00', 180, 'Europe/Amsterdam', '2026-01-15 21:30Z'), 'winter 22:30 lokaal: actief';
  assert not app.occurrence_active('daily', '2026-01-01', null, null, '22:00', 180, 'Europe/Amsterdam', '2026-01-15 20:30Z'), 'winter 21:30 lokaal: nog niet';
  -- Zomertijd begint 29-03-2026 om 02:00: 01:00 CET is 00:00Z; drie echte uren later is 03:00Z.
  assert app.occurrence_active('daily', '2026-01-01', null, null, '01:00', 180, 'Europe/Amsterdam', '2026-03-29 02:30Z'), 'over de zomertijdwissel';
  assert not app.occurrence_active('daily', '2026-01-01', null, null, '01:00', 180, 'Europe/Amsterdam', '2026-03-29 03:00Z'), 'einde exclusief';
  -- Wekelijks op maandag (14-12-2026 is een maandag), 09:00-10:00 lokaal.
  assert extract(isodow from date '2026-12-14') = 1, 'controle: maandag';
  assert app.occurrence_active('weekly', '2026-01-01', null, '{1}', '09:00', 60, 'Europe/Amsterdam', '2026-12-14 08:30Z'), 'maandag actief';
  assert not app.occurrence_active('weekly', '2026-01-01', null, '{1}', '09:00', 60, 'Europe/Amsterdam', '2026-12-15 08:30Z'), 'dinsdag niet';
  assert not app.occurrence_active('weekly', '2027-01-01', null, '{1}', '09:00', 60, 'Europe/Amsterdam', '2026-12-14 08:30Z'), 'reeks nog niet begonnen';
  assert not app.occurrence_active('weekly', '2026-01-01', '2026-12-01', '{1}', '09:00', 60, 'Europe/Amsterdam', '2026-12-14 08:30Z'), 'reeks afgelopen';
end $$;

-- 5. Drempels: alle metingen in het venster erboven = open, laatste eronder = dicht, geen metingen = niets.
insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at) values
  (:'org_a', 'f6b00000-0000-4000-8000-00000000c004', 'cpu_percent', 95, '%', 'integration', now() - interval '10 minutes'),
  (:'org_a', 'f6b00000-0000-4000-8000-00000000c004', 'cpu_percent', 96, '%', 'integration', now() - interval '5 minutes'),
  (:'org_a', 'f6b00000-0000-4000-8000-00000000c004', 'cpu_percent', 97.25, '%', 'integration', now() - interval '1 minute');
do $$
declare v_c uuid := 'f6b00000-0000-4000-8000-00000000c004'; v_alert uuid;
begin
  perform app.evaluate_alerts(now());
  select id into v_alert from public.alerts where component_id = v_c and rule_type = 'cpu_high' and status = 'open';
  assert v_alert is not null, 'CPU-alert open';
  assert (select value from public.alerts where id = v_alert) = 97.25, 'laatste meting';
  assert (select detail from public.alerts where id = v_alert) like 'Laatste meting 97,3 %%', 'Nederlandse notatie';
  assert not exists (select 1 from public.notification_outbox where alert_id = v_alert), 'waarschuwing gaat standaard niet per e-mail';
  assert not exists (select 1 from public.alerts where component_id = v_c and rule_type = 'memory_high'), 'geen metingen: geen alert';
  perform set_config('nexora.alert_cpu', v_alert::text, false);
end $$;
insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at)
values (:'org_a', 'f6b00000-0000-4000-8000-00000000c004', 'cpu_percent', 40, '%', 'integration', now());
do $$
begin
  perform app.evaluate_alerts(now());
  assert (select status from public.alerts where id = current_setting('nexora.alert_cpu')::uuid) = 'resolved', 'laatste meting onder de drempel: opgelost';
end $$;

-- 6. Snoozen.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a2', true);
do $$
declare v_alert uuid := current_setting('nexora.alert_ap')::uuid;
begin
  perform public.snooze_alert(current_setting('nexora.org_a')::uuid, v_alert, 60);
  assert (select snoozed_until from public.alerts where id = v_alert) > now() + interval '59 minutes', 'gesnoozed';
  begin
    perform public.snooze_alert(current_setting('nexora.org_a')::uuid, v_alert, 7);
    assert false, 'alleen vaste duur';
  exception when raise_exception then null;
  end;
end $$;
reset role;
update public.alerts set snoozed_until = now() - interval '1 minute' where id = current_setting('nexora.alert_ap')::uuid;
do $$
begin
  perform app.evaluate_alerts(now());
  assert (select snoozed_until from public.alerts where id = current_setting('nexora.alert_ap')::uuid) is null, 'snooze verlopen';
  assert exists (select 1 from public.alert_activity where alert_id = current_setting('nexora.alert_ap')::uuid and action = 'unsnoozed' and actor_id is null), 'vastgelegd';
end $$;

-- 7. Voorkeuren: stille uren stellen waarschuwingen uit; rate limit geeft 'skipped'.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a2', true);
insert into public.notification_preferences (org_id, min_severity, quiet_start, quiet_end)
values (:'org_a', 'warning',
        ((now() at time zone 'Europe/Amsterdam') - interval '1 hour')::time,
        ((now() at time zone 'Europe/Amsterdam') + interval '1 hour')::time);
do $$
begin
  begin
    insert into public.notification_preferences (org_id, min_severity) values (current_setting('nexora.demo_a')::uuid, 'warning');
    assert false, 'geen voorkeuren voor de demo';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a3', true);
do $$ begin assert (select count(*) from public.notification_preferences) = 0, 'viewer ziet voorkeuren van een ander niet'; end $$;
reset role;

insert into public.metric_samples (org_id, component_id, metric, value, unit, source, recorded_at) values
  (:'org_a', 'f6b00000-0000-4000-8000-00000000c004', 'memory_percent', 93, '%', 'integration', now() - interval '20 minutes'),
  (:'org_a', 'f6b00000-0000-4000-8000-00000000c004', 'memory_percent', 94, '%', 'integration', now() - interval '2 minutes');
do $$
declare v_alert uuid; v_eng uuid := 'f6b00000-0000-4000-8000-0000000000a2'; v_existing integer;
begin
  perform app.evaluate_alerts(now());
  select id into v_alert from public.alerts where component_id = 'f6b00000-0000-4000-8000-00000000c004' and rule_type = 'memory_high';
  assert (select count(*) from public.notification_outbox where alert_id = v_alert) = 1, 'alleen de engineer wil waarschuwingen';
  assert (select not_before from public.notification_outbox where alert_id = v_alert and user_id = v_eng) > now() + interval '50 minutes', 'uitgesteld tot na de stille uren';

  -- Vul het uurbudget van de engineer en open dan nog een alert.
  select count(*) into v_existing from public.notification_outbox where user_id = v_eng and status <> 'skipped' and created_at > now() - interval '1 hour';
  insert into public.notification_outbox (org_id, alert_id, user_id, channel, event, idempotency_key, payload)
  select current_setting('nexora.org_a')::uuid, v_alert, v_eng, 'email', 'opened', 'test:' || g, '{}'::jsonb
    from generate_series(1, 20 - v_existing) g;
  insert into public.monitoring_states (component_id, org_id, interval_s, last_seen_at, state, state_since)
  values ('f6b00000-0000-4000-8000-00000000c004', current_setting('nexora.org_a')::uuid, 60, now() - interval '3 minutes', 'unknown', now() - interval '1 minute');
  perform app.evaluate_alerts(now());
  select id into v_alert from public.alerts where component_id = 'f6b00000-0000-4000-8000-00000000c004' and rule_type = 'heartbeat_missing';
  assert (select status from public.notification_outbox where alert_id = v_alert and user_id = v_eng) = 'skipped', 'boven de limiet: overgeslagen';
  assert (select last_error from public.notification_outbox where alert_id = v_alert and user_id = v_eng) like 'Meldingslimiet%', 'met reden';
end $$;

-- 8. Demo: alerts wel, meldingen nooit.
do $$
declare v_demo uuid := current_setting('nexora.demo_a')::uuid;
begin
  assert exists (select 1 from public.alerts where org_id = v_demo and rule_type = 'offline'), 'demo heeft offline-alerts uit de demodata';
  assert exists (select 1 from public.alerts where org_id = v_demo and rule_type = 'cert_expiring'), 'en certificaat-alerts';
  assert not exists (select 1 from public.notification_outbox where org_id = v_demo), 'demo-alert levert geen outboxrij';
  assert app.queue_alert_notification((select id from public.alerts where org_id = v_demo limit 1), 'opened', now()) = 0, 'ook niet rechtstreeks';
  begin
    insert into public.notification_outbox (org_id, alert_id, user_id, channel, event, idempotency_key, payload)
    values (v_demo, (select id from public.alerts where org_id = v_demo limit 1), 'f6b00000-0000-4000-8000-0000000000a1', 'email', 'opened', 'demo:test', '{}');
    assert false, 'trigger weigert demorijen';
  exception when raise_exception then null;
  end;
end $$;

-- 9. Outbox voor de verzender: claimen, mislukken met wachttijd, opgeven na het maximum.
do $$
declare v_id uuid; v_status text;
begin
  select id into v_id from app.claim_outbox(1, now() + interval '1 day');
  assert v_id is not null, 'iets te verzenden';
  assert (select status || '/' || attempts from public.notification_outbox where id = v_id) = 'sending/1', 'geclaimd';
  assert not exists (select 1 from app.claim_outbox(100, now()) c where c.id = v_id), 'niet twee keer geclaimd';
  v_status := app.complete_outbox(v_id, false, 'SMTP 451', now());
  assert v_status = 'pending', 'opnieuw proberen';
  assert (select not_before from public.notification_outbox where id = v_id) = now() + interval '2 minutes', 'wachttijd 2^1 minuten';
  update public.notification_outbox set status = 'sending', attempts = 5 where id = v_id;
  assert app.complete_outbox(v_id, false, 'SMTP 550', now()) = 'failed', 'na vijf pogingen opgegeven';
  select id into v_id from app.claim_outbox(1, now() + interval '1 day');
  assert app.complete_outbox(v_id, true, null, now()) = 'sent', 'verzonden';
  assert not exists (select 1 from public.notification_outbox where status = 'skipped' and attempts > 0), 'overgeslagen rijen worden niet geclaimd';
end $$;

-- 10. Beschikbaarheid: gemeten, onderhoud apart.
insert into public.monitoring_state_history (org_id, component_id, state, started_at, ended_at) values
  (:'org_a', 'f6b00000-0000-4000-8000-00000000c005', 'online', '2026-11-01 02:00Z', '2026-11-01 11:00Z'),
  (:'org_a', 'f6b00000-0000-4000-8000-00000000c005', 'offline', '2026-11-01 11:00Z', '2026-11-01 12:00Z');
insert into public.maintenance_windows (org_id, name, scope_type, component_id, recurrence, starts_at, ends_at)
values (:'org_a', 'Gepland', 'component', 'f6b00000-0000-4000-8000-00000000c005', 'once', '2026-11-01 11:30Z', '2026-11-01 13:00Z');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a3', true);
do $$
declare r record;
begin
  select * into r from public.availability(current_setting('nexora.org_a')::uuid, '2026-11-01 02:00Z', '2026-11-01 12:00Z')
   where component_id = 'f6b00000-0000-4000-8000-00000000c005';
  assert r.online_s = 32400 and r.offline_s = 1800 and r.maintenance_s = 1800, 'seconden: ' || r::text;
  assert r.availability = 94.737, 'beschikbaarheid ' || r.availability;
  begin
    perform public.availability(current_setting('nexora.org_a')::uuid, now(), now() - interval '1 day');
    assert false, 'periode gecontroleerd';
  exception when raise_exception then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000b1', true);
do $$ begin
  assert not exists (select 1 from public.availability(current_setting('nexora.org_a')::uuid, '2026-11-01 02:00Z', '2026-11-01 12:00Z')), 'B ziet niets van A';
end $$;
reset role;

-- 11. RLS op alerts, geschiedenis en outbox.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000b1', true);
do $$ begin
  assert (select count(*) from public.alerts) = 0, 'B: geen alerts van A';
  assert (select count(*) from public.alert_activity) = 0, 'B: geen geschiedenis van A';
  assert (select count(*) from public.notification_outbox) = 0, 'B: geen meldingen van A';
  assert (select count(*) from public.maintenance_windows) = 0, 'B: geen onderhoud van A';
end $$;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a3', true);
do $$ begin
  assert (select count(*) from public.alerts where org_id = current_setting('nexora.org_a')::uuid) > 0, 'viewer ziet alerts';
  assert (select count(*) from public.alerts where org_id = current_setting('nexora.demo_a')::uuid) > 0, 'en die van de demo';
  assert (select count(*) from public.notification_outbox) = 0, 'viewer ziet alleen eigen meldingen (geen)';
end $$;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a2', true);
do $$ begin
  assert (select count(*) from public.notification_outbox where user_id <> 'f6b00000-0000-4000-8000-0000000000a2') = 0, 'engineer ziet alleen eigen meldingen';
end $$;
select set_config('request.jwt.claim.sub', 'f6b00000-0000-4000-8000-0000000000a1', true);
do $$ begin
  assert (select count(*) from public.notification_outbox where user_id = 'f6b00000-0000-4000-8000-0000000000a2') > 0, 'beheerder ziet alle meldingen';
  update public.alert_rules set enabled = false where org_id = current_setting('nexora.org_a')::uuid and default_key = 'heartbeat_missing';
end $$;
reset role;

-- 12. Regel uit: openstaande alerts sluiten; statushistorie volgt de monitoringtoestand.
do $$
begin
  perform app.evaluate_alerts(now());
  assert not exists (select 1 from public.alerts where org_id = current_setting('nexora.org_a')::uuid and rule_type = 'heartbeat_missing' and status <> 'resolved'), 'regel uit: alert dicht';
  assert (select count(*) from public.monitoring_state_history where component_id = 'f6b00000-0000-4000-8000-00000000c001') = 3, 'statuswissels vastgelegd (offline, online, offline)';
  assert (select count(*) from public.monitoring_state_history where component_id = 'f6b00000-0000-4000-8000-00000000c001' and ended_at is null) = 1, 'één open periode';
  assert exists (select 1 from cron.job where jobname = 'nexora_evaluate_alerts' and schedule = '* * * * *'), 'evaluatie ingepland';
  assert exists (select 1 from cron.job where jobname = 'nexora_purge_alerting'), 'opruimen ingepland';
end $$;

rollback;
