-- Rooktest Fase 3: demo als sandbox-organisatie (ADR 0001), inclusief lektest demo <-> productie.
begin;

insert into auth.users (id, email) values
  ('f3000000-0000-4000-8000-0000000000a1', 'p3-admin@test.nl'),
  ('f3000000-0000-4000-8000-0000000000a2', 'p3-engineer@test.nl'),
  ('f3000000-0000-4000-8000-0000000000a3', 'p3-viewer@test.nl'),
  ('f3000000-0000-4000-8000-0000000000a4', 'p3-vreemde@test.nl');

select set_config('request.jwt.claim.sub', 'f3000000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
select public.create_organization('Fase 3 test') as org \gset
select public.add_member_by_email(:'org', 'p3-engineer@test.nl', 'engineer');
select public.add_member_by_email(:'org', 'p3-viewer@test.nl', 'viewer');
select public.create_demo_organization(:'org') as sandbox \gset
select set_config('nexora.test_org', :'org', false);
select set_config('nexora.test_sandbox', :'sandbox', false);

-- 1. Sandbox: soort, koppeling, demodata, idempotent; productie blijft leeg.
do $$
declare v_org uuid := current_setting('nexora.test_org')::uuid; v_sb uuid := current_setting('nexora.test_sandbox')::uuid;
begin
  assert (select kind from public.organizations where id = v_sb) = 'demo', 'sandbox is soort demo';
  assert (select parent_id from public.organizations where id = v_sb) = v_org, 'sandbox hoort bij de productie-organisatie';
  assert public.create_demo_organization(v_org) = v_sb, 'tweede aanroep geeft dezelfde sandbox';
  assert (select count(*) from public.components where org_id = v_sb) = 256, 'sandbox heeft de demo-omgeving';
  -- Bij openen de laatste 3 uur; de rest van de historie vult pg_cron daarna aan (ADR 0027).
  assert (select count(*) from public.metric_samples where org_id = v_sb) > 25000, 'sandbox heeft demotelemetrie';
  assert not exists (select 1 from public.components where org_id = v_sb and not is_demo), 'is_demo volgt de sandbox';
  assert (select count(*) from public.components where org_id = v_org) = 0, 'productie blijft leeg (geen lek)';
  assert (select count(*) from public.metric_samples where org_id = v_org) = 0, 'geen demotelemetrie in productie';

  -- Zelfde naam mag in productie en demo naast elkaar bestaan.
  insert into public.components (org_id, name, type) values (v_org, 'SRV-DB-01', 'database');
  assert not (select is_demo from public.components where org_id = v_org and name = 'SRV-DB-01'), 'productieapparaat is geen demo';

  -- Demo-functies weigeren productie.
  begin perform public.simulate_discovery(v_org); raise exception 'simulatie in productie toegestaan';
  exception when raise_exception then if sqlerrm <> 'Dit kan alleen in de demo-omgeving.' then raise; end if; end;
  begin perform public.seed_demo_environment(v_org); raise exception 'demo-seed in productie toegestaan';
  exception when raise_exception then if sqlerrm <> 'Dit kan alleen in de demo-omgeving.' then raise; end if; end;
  begin perform public.seed_demo_telemetry(v_org); raise exception 'demotelemetrie in productie toegestaan';
  exception when raise_exception then if sqlerrm <> 'Dit kan alleen in de demo-omgeving.' then raise; end if; end;
  perform public.simulate_discovery(v_sb);

  -- Agentgegevens (echte apparaten) alleen in productie.
  begin
    perform public.save_agent_hardware(v_sb, '123e4567-e89b-42d3-a456-426614174abc', '1.0.0', 'laptop',
      '{"system":{"hostname":"ECHT"},"processor":{},"memory":{},"storage":[],"volumes":[],"network":[],"gpu":[],"warnings":[]}'::jsonb, '[]'::jsonb);
    raise exception 'agentscan in de demo toegestaan';
  exception when raise_exception then if sqlerrm not like 'Echte apparaten worden alleen%' then raise; end if; end;

  -- Leden horen bij productie, niet bij de sandbox.
  begin perform public.add_member_by_email(v_sb, 'p3-vreemde@test.nl', 'viewer'); raise exception 'lid toegevoegd aan sandbox';
  exception when raise_exception then if sqlerrm not like 'Leden van de demo-omgeving%' then raise; end if; end;

  -- Grens is vast: soort, koppeling en org_id kunnen niet veranderen.
  begin update public.organizations set kind = 'production', parent_id = null where id = v_sb; raise exception 'soort gewijzigd';
  exception when raise_exception then if sqlerrm not like 'Het soort organisatie%' then raise; end if; end;
  begin update public.components set org_id = v_org where org_id = v_sb and name = 'FW-01 (Cisco)'; raise exception 'apparaat verplaatst';
  exception when raise_exception then if sqlerrm not like 'Een record kan niet%' then raise; end if; end;

  -- Koppeling over de grens kan niet (samengestelde FK).
  begin
    insert into public.dependencies (org_id, component_id, depends_on_id)
      select v_org, p.id, d.id from public.components p, public.components d
       where p.org_id = v_org and d.org_id = v_sb limit 1;
    raise exception 'koppeling tussen demo en productie toegestaan';
  -- Geweigerd door de 2a-trigger of door de samengestelde FK; beide is goed.
  exception when foreign_key_violation or raise_exception then
    if sqlerrm = 'koppeling tussen demo en productie toegestaan' then raise; end if;
  end;
end $$;

-- 2. Engineer: zelfde rol in de sandbox; mag daar schrijven, mag geen sandbox maken.
reset role;
select set_config('request.jwt.claim.sub', 'f3000000-0000-4000-8000-0000000000a2', true);
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.test_org')::uuid; v_sb uuid := current_setting('nexora.test_sandbox')::uuid;
begin
  insert into public.components (org_id, name, type) values (v_sb, 'ENG-DEMO', 'server');
  assert (select is_demo from public.components where org_id = v_sb and name = 'ENG-DEMO'), 'engineer schrijft in de sandbox als demo';

  -- Topologie maakt het apparaat in de gekozen organisatie, niet in de eerste van de gebruiker.
  perform public.create_topology_component(jsonb_build_object('orgId', v_sb, 'name', 'TOPO-DEMO', 'type', 'server',
    'connections', '[]'::jsonb, 'workloads', '[]'::jsonb));
  assert (select org_id from public.components where name = 'TOPO-DEMO') = v_sb, 'topologie-apparaat staat in de sandbox';
  perform public.create_topology_component(jsonb_build_object('orgId', v_org, 'name', 'TOPO-PROD', 'type', 'server'));
  assert (select org_id from public.components where name = 'TOPO-PROD') = v_org, 'topologie-apparaat staat in productie';

  -- Eén AI-quotum voor productie en demo samen.
  assert app.consume_ai_quota(v_sb, 1, 60), 'eerste AI-vraag (demo) binnen quotum';
  assert not app.consume_ai_quota(v_org, 1, 60), 'tweede AI-vraag (productie) telt mee in hetzelfde quotum';
  begin perform public.create_demo_organization(v_org); raise exception 'engineer maakte een sandbox';
  exception when raise_exception then if sqlerrm not like 'Alleen beheerders%' then raise; end if; end;
end $$;

-- 3. Viewer: ziet de sandbox, schrijft niet.
reset role;
select set_config('request.jwt.claim.sub', 'f3000000-0000-4000-8000-0000000000a3', true);
set local role authenticated;
do $$
declare v_sb uuid := current_setting('nexora.test_sandbox')::uuid;
begin
  assert (select count(*) from public.components where org_id = v_sb) >= 12, 'viewer ziet de sandbox';
  begin insert into public.components (org_id, name, type) values (v_sb, 'VIEWER', 'server'); raise exception 'viewer schreef';
  exception when insufficient_privilege then null; end;
end $$;

-- 4. Buitenstaander: ziet niets van productie of sandbox en kan geen sandbox maken.
reset role;
select set_config('request.jwt.claim.sub', 'f3000000-0000-4000-8000-0000000000a4', true);
set local role authenticated;
do $$
declare v_org uuid := current_setting('nexora.test_org')::uuid; v_sb uuid := current_setting('nexora.test_sandbox')::uuid;
begin
  assert (select count(*) from public.organizations where id in (v_org, v_sb)) = 0, 'buitenstaander ziet de organisaties niet';
  assert (select count(*) from public.components where org_id in (v_org, v_sb)) = 0, 'buitenstaander ziet geen apparaten';
  assert (select count(*) from public.metric_samples where org_id in (v_org, v_sb)) = 0, 'buitenstaander ziet geen telemetrie';
  begin perform public.create_demo_organization(v_org); raise exception 'buitenstaander maakte een sandbox';
  exception when raise_exception then if sqlerrm not like 'Alleen beheerders%' then raise; end if; end;
end $$;

rollback;
