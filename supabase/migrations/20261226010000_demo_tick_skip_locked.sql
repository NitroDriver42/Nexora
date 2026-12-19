-- Demo: een paginalading wacht niet meer op het aanvullen van de historie (ADR 0027, gevonden in de lektest).
--
-- app.demo_backfill (pg_cron) houdt de rij in demo_simulations vast zolang het de historie aanvult: lokaal ~18 s,
-- online mogelijk langer. public.demo_tick werkte eerst last_viewed_at bij met een gewone UPDATE en wachtte dus op
-- dat slot. Elke paginalading in de demo (de layout en /api/live roepen demo_tick aan) hing daardoor in de eerste
-- minuut na het openen tot de statement-limiet van 8 s en gaf dan een fout.
-- Nu slaat de UPDATE een vastgehouden rij over; de stap zelf deed dat al (app.demo_tick_internal: skip locked).
-- Verder gelijk aan de definitie in 20261225010000_demo_simulation.sql.

create or replace function public.demo_tick(p_org uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_demo_org(p_org);
  if not app.is_member(p_org) then raise exception 'geen toegang' using errcode = '42501'; end if;
  update public.demo_simulations set last_viewed_at = now()
   where org_id = (select s.org_id from public.demo_simulations s
                    where s.org_id = p_org and (s.last_viewed_at is null or s.last_viewed_at < now() - interval '30 seconds')
                      for update skip locked);
  return app.demo_tick_internal(p_org, now());
end $$;

-- Terugdraaien: de definitie uit 20261225010000_demo_simulation.sql opnieuw aanmaken.
