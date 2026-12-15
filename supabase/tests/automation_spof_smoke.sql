-- Automatisering bij afhankelijkheden (ADR 0026): draai na `supabase db reset` of `supabase migration up`.
-- Alles in één transactie die wordt teruggedraaid.
begin;

insert into auth.users (id, email) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'spof-admin@test.nl');
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true);
set local role authenticated;
select public.create_organization('SPOF test') as org \gset

-- Een eigenaar overal, zodat alleen de SPOF-regel voorstellen kan maken.
insert into public.components (org_id, name, type, owner_name)
select :'org', n, 'server', 'Beheer' from unnest(array['H', 'A', 'B', 'C', 'D', 'U', 'W', 'R', 'R1', 'R2', 'R3', 'R4']) n;
update public.components set status = 'retired' where org_id = :'org' and name = 'R';

create temp table spof_ids on commit drop as select name, id from public.components where org_id = :'org';
grant select on spof_ids to authenticated;

-- W <- U (U hangt af van W). Drie apparaten hangen af van H, in één statement: onder de drempel van 4.
insert into public.dependencies (org_id, component_id, depends_on_id)
select :'org', a.id, b.id from spof_ids a, spof_ids b where (a.name, b.name) in (('U', 'W'), ('A', 'H'), ('B', 'H'), ('C', 'H'));

do $$ begin
  assert not exists (select 1 from public.automation_tasks where action_key = 'investigate_redundancy'), 'drie afhankelijken halen de drempel niet';
end $$;

-- De vierde afhankelijke van H: H wordt een mogelijk single point of failure.
insert into public.dependencies (org_id, component_id, depends_on_id)
select :'org', a.id, b.id from spof_ids a, spof_ids b where a.name = 'D' and b.name = 'H';

do $$ begin
  assert (select array_agg(i.name order by i.name) from public.automation_tasks t join spof_ids i on i.id = t.component_id where t.action_key = 'investigate_redundancy') = array['H'],
    'alleen H haalt de drempel';
  assert exists (select 1 from public.risks r join spof_ids i on i.id = r.component_id where i.name = 'H' and r.rule_key = 'automation_redundancy'),
    'het automatische voorstel legt een opvolgrisico vast';
end $$;

-- H gaat afhangen van U: de impact van U (5) en van W (6, via U) groeit. Ook verder stroomopwaarts wordt nagekeken.
insert into public.dependencies (org_id, component_id, depends_on_id)
select :'org', a.id, b.id from spof_ids a, spof_ids b where a.name = 'H' and b.name = 'U';

do $$ begin
  assert (select array_agg(i.name order by i.name) from public.automation_tasks t join spof_ids i on i.id = t.component_id where t.action_key = 'investigate_redundancy') = array['H', 'U', 'W'],
    'U en W halen de drempel via H';
end $$;

-- Een buiten gebruik gesteld apparaat krijgt geen voorstel, ook niet met vier afhankelijken.
insert into public.dependencies (org_id, component_id, depends_on_id)
select :'org', a.id, b.id from spof_ids a, spof_ids b where a.name in ('R1', 'R2', 'R3', 'R4') and b.name = 'R';

do $$ begin
  assert not exists (select 1 from public.automation_tasks t join spof_ids i on i.id = t.component_id where i.name = 'R'), 'buiten gebruik telt niet mee';
end $$;

-- Verwijderen verkleint de impact; het bestaande voorstel blijft, zoals voorheen.
delete from public.dependencies where org_id = :'org' and component_id = (select id from spof_ids where name = 'D');
do $$ begin
  assert exists (select 1 from public.automation_tasks t join spof_ids i on i.id = t.component_id where i.name = 'H'), 'een voorstel verdwijnt niet bij verwijderen';
end $$;

-- Middelgrote boom met dwarsverbanden (200 apparaten): hier is impact_of nog betaalbaar, dus vergelijkbaar.
insert into public.components (org_id, name, type, owner_name)
select :'org', 'BOOM-' || g, 'server', 'Beheer' from generate_series(1, 200) g;
insert into public.dependencies (org_id, component_id, depends_on_id)
select :'org', a.id, b.id from generate_series(2, 200) g
  join public.components a on a.org_id = :'org' and a.name = 'BOOM-' || g
  join public.components b on b.org_id = :'org' and b.name = 'BOOM-' || (g / 3 + case when g % 17 = 0 then 5 else 0 end)
 where a.id <> b.id
on conflict do nothing;

-- "Automatiseringen uitvoeren" loopt nog steeds alles na.
select public.run_automations(:'org');

reset role;
-- Gelijkwaardig aan impact_of: voor elk apparaat en elke drempel 0-7 hetzelfde antwoord.
do $$ declare v_org uuid := (select id from public.organizations where name = 'SPOF test'); begin
  create temp table spof_impact on commit drop as
    select c.id, c.status, (select count(*) from public.impact_of(c.id)) as n from public.components c where c.org_id = v_org;
  assert not exists (
    select 1 from spof_impact i cross join generate_series(0, 7) t where app.impact_reaches(i.id, t) is distinct from (i.n >= t)
  ), 'impact_reaches geeft hetzelfde antwoord als impact_of';
  assert app.impact_reaches((select id from public.components where org_id = v_org and name = 'A'), -1), 'een negatieve drempel geeft geen fout';
  assert not exists (select 1 from spof_impact i where i.status <> 'retired' and i.n >= 4
                       and not exists (select 1 from public.automation_tasks t where t.component_id = i.id and t.action_key = 'investigate_redundancy')),
    'elk apparaat met impact >= 4 heeft een voorstel';
  -- Alleen H heeft een voorstel zonder de drempel te halen: D is verwijderd en voorstellen blijven staan.
  assert (select array_agg(c.name) from public.automation_tasks t join spof_impact i on i.id = t.component_id join public.components c on c.id = i.id
           where t.action_key = 'investigate_redundancy' and i.n < 4) = array['H'],
    'geen voorstel zonder reden';
  assert not has_function_privilege('authenticated', 'app.impact_reaches(uuid, integer)', 'execute'), 'geen directe aanroep door gebruikers';
  assert not has_function_privilege('anon', 'app.check_spof(uuid, uuid[])', 'execute'), 'geen aanroep zonder login';
  assert (select count(*) from pg_trigger where tgrelid = 'public.dependencies'::regclass and tgname = 'automation_dependencies') = 1, 'één automatiseringstrigger';
end $$;
set local role authenticated;

-- Grote, verbonden graaf: 600 apparaten en ~1800 afhankelijkheden in één statement, binnen de limiet van 8 s.
insert into public.components (org_id, name, type, owner_name)
select :'org', 'GROOT-' || g, 'server', 'Beheer' from generate_series(1, 600) g;
-- De rijen eerst klaarzetten (zonder RLS: dat is de test niet); daarna valt alleen de insert onder de limiet.
reset role;
create temp table spof_big on commit drop as
select distinct :'org'::uuid as org_id, a.id as component_id, b.id as depends_on_id
  from generate_series(1, 600) g
  cross join lateral (values (1), (2), (3)) k(k)
  join public.components a on a.org_id = :'org' and a.name = 'GROOT-' || g
  join public.components b on b.org_id = :'org' and b.name = 'GROOT-' || (((g * 37 + k * 101) % 600) + 1)
 where a.id <> b.id;
grant select on spof_big to authenticated;
set local role authenticated;
set local statement_timeout = '8s';
insert into public.dependencies (org_id, component_id, depends_on_id) select * from spof_big on conflict do nothing;
-- Eén extra lijn in die grote graaf (zoals tekenen in de kaart).
insert into public.dependencies (org_id, component_id, depends_on_id)
select :'org', a.id, b.id from public.components a, public.components b
 where a.org_id = :'org' and b.org_id = :'org' and a.name = 'GROOT-1' and b.name = 'GROOT-2'
on conflict do nothing;
reset statement_timeout;

reset role;
-- Elk GROOT-apparaat dat de drempel haalt, kreeg via de statementtrigger een voorstel (stroomopwaarts volledig).
do $$ declare v_org uuid := (select id from public.organizations where name = 'SPOF test'); begin
  assert (select count(*) from public.dependencies where org_id = v_org) > 1700, 'de grote graaf is ingevoegd';
  assert not exists (
    select 1 from public.components c
     where c.org_id = v_org and c.name like 'GROOT-%' and app.impact_reaches(c.id, 4)
       and not exists (select 1 from public.automation_tasks t where t.component_id = c.id and t.action_key = 'investigate_redundancy')
  ), 'geen gemist voorstel in de grote graaf';
  assert (select count(*) from public.automation_tasks t join public.components c on c.id = t.component_id
           where c.org_id = v_org and c.name like 'GROOT-%' and t.action_key = 'investigate_redundancy') > 100, 'de grote graaf levert voorstellen op';
end $$;

rollback;
