-- Uitdunnen van demometingen met een vast queryplan (ADR 0027). Alleen de functie verandert, geen gegevens.
-- Met verouderde statistieken (metric_samples geschat op 0 rijen, vlak na het vullen van een demo) koos Postgres een
-- nested loop die alle metingen met alle te verwijderen id's vergeleek: het uitdunnen liep dan uren door en CI bleef
-- hangen op demo_simulation_smoke.sql. De id's worden nu één keer verzameld en daarna via de primaire sleutel verwijderd.
create or replace function app.purge_demo_samples(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer := 0; v_d integer; v_org uuid; w record;
begin
  for v_org in select o.id from public.organizations o where o.kind = 'demo' loop
    for w in select * from (values (p_now - interval '3 hours', p_now - interval '1 hour', 600),
                                   (p_now - interval '28 hours', p_now - interval '26 hours', 43200)) x(lo, hi, bucket) loop
      delete from public.metric_samples m
       where m.id = any (array(
              select r.id from (
                select k.id, row_number() over (partition by k.component_id, k.metric, floor(extract(epoch from k.recorded_at) / w.bucket) order by k.recorded_at) as rn
                  from public.metric_samples k
                 where k.org_id = v_org and k.source = 'demo' and k.metric <> 'storage_total_gb' and k.recorded_at > w.lo and k.recorded_at <= w.hi) r
               where r.rn > 1));
      get diagnostics v_d = row_count;
      v_n := v_n + v_d;
    end loop;
  end loop;
  -- Ouder dan 31 dagen: weg (de opruimtaak voor productie slaat demo's over).
  delete from public.metric_samples m using public.organizations o
   where o.id = m.org_id and o.kind = 'demo' and m.recorded_at < p_now - interval '31 days';
  get diagnostics v_d = row_count;
  return v_n + v_d;
end $$;
-- create or replace behoudt de rechten: niet aanroepbaar voor public, anon en authenticated.

-- Terugdraaien (handmatig, alleen als nodig): de functie opnieuw aanmaken uit 20261225010000_demo_simulation.sql.
