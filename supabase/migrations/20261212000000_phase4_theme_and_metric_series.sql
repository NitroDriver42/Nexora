-- Fase 4: themavoorkeur per gebruiker en samengevatte meetreeksen voor grafieken.
-- Alleen toevoegingen: geen bestaande rij of kolom verandert van inhoud.

-- 1. Themavoorkeur per gebruiker (master prompt §12: per gebruiker opgeslagen, Systeem is standaard).
--    Het bestaande beleid profiles_update laat een gebruiker alleen het eigen profiel wijzigen.
alter table public.profiles
  add column theme_mode text not null default 'system'
  constraint profiles_theme_mode_check check (theme_mode in ('system', 'light', 'dark'));

-- 2. Meetreeksen per tijdvak.
--    Het dashboard haalde tot 1000 losse metingen op en tekende die als losse punten. Bij 94 apparaten
--    dekt dat maar enkele minuten, en het opnieuw tekenen blokkeerde de browser (docs/DESIGN.md §10).
--    Deze functie vat samen in de database. Lidmaatschap wordt één keer gecontroleerd met dezelfde
--    regel als het RLS-beleid metric_samples_select (app.is_member); per rij controleren kostte ~1,2 s.
create function public.metric_series(
  p_org uuid,
  p_metrics text[],
  p_from timestamptz,
  p_bucket interval,
  p_component uuid default null
) returns table (bucket timestamptz, metric text, avg_value numeric, total_value numeric, samples integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_member(p_org) then
    raise exception 'geen toegang' using errcode = '42501';
  end if;
  if p_bucket < interval '1 minute' or p_bucket > interval '1 day' then
    raise exception 'ongeldig tijdvak' using errcode = '22023';
  end if;
  if p_from < now() - interval '31 days' or extract(epoch from (now() - p_from)) / extract(epoch from p_bucket) > 1000 then
    raise exception 'periode te lang voor dit tijdvak' using errcode = '22023';
  end if;
  if coalesce(array_length(p_metrics, 1), 0) not between 1 and 4 then
    raise exception 'kies 1 tot 4 meetwaarden' using errcode = '22023';
  end if;

  return query
    select date_bin(p_bucket, s.recorded_at, p_from) as bucket,
           s.metric,
           round(avg(s.value), 2) as avg_value,
           -- Totaal over apparaten: som per meetmoment, gemiddeld over de meetmomenten in het tijdvak.
           round(sum(s.value) / greatest(count(distinct s.recorded_at), 1), 2) as total_value,
           count(*)::integer as samples
      from public.metric_samples s
     where s.org_id = p_org
       and s.metric = any (p_metrics)
       and s.recorded_at >= p_from
       and (p_component is null or s.component_id = p_component)
     group by 1, 2
     order by 1, 2;
end;
$$;

revoke all on function public.metric_series(uuid, text[], timestamptz, interval, uuid) from public, anon;
grant execute on function public.metric_series(uuid, text[], timestamptz, interval, uuid) to authenticated;

-- Terugdraaien (handmatig, alleen als nodig):
--   drop function public.metric_series(uuid, text[], timestamptz, interval, uuid);
--   alter table public.profiles drop column theme_mode;
