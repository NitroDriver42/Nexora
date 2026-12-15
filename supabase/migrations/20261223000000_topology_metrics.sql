-- Topologie 2.0 (ADR 0025): meetwaarden voor de topologiekaart, de detailkolom en de grafieken.
--
-- Drie leesfuncties op public.metric_samples. Net als public.metric_series (ADR 0010) zijn ze security definer en
-- controleren ze het lidmaatschap één keer met app.is_member, in plaats van per rij via RLS. Ze geven alleen
-- gegevens van de gevraagde organisatie terug en schrijven niets. Losse metingen leven 30 dagen
-- (app.purge_metric_samples), dus geen enkele functie kijkt verder terug dan 31 dagen.

-- 1. De laatste waarde per apparaat en meetwaarde, voor de knooppunten, de warmtekaart en de kerncijfers.
create function public.topology_metric_latest(p_org uuid, p_since timestamptz)
returns table (component_id uuid, metric text, value numeric, unit text, source text, recorded_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_member(p_org) then
    raise exception 'geen toegang' using errcode = '42501';
  end if;
  if p_since is null or p_since < now() - interval '2 days' then
    raise exception 'periode te lang' using errcode = '22023';
  end if;

  -- distinct on volgt de index (org_id, component_id, metric, recorded_at desc).
  return query
    select distinct on (s.component_id, s.metric) s.component_id, s.metric, s.value, s.unit, s.source, s.recorded_at
      from public.metric_samples s
     where s.org_id = p_org
       and s.recorded_at >= p_since
     order by s.component_id, s.metric, s.recorded_at desc;
end;
$$;

-- 2. Reeksen met begin én eind (eigen periode), met minimum en maximum per tijdvak.
--    Zonder p_components: één reeks over de hele organisatie (component_id is dan null).
--    Met p_components (1-8 apparaten): één reeks per apparaat, om apparaten te vergelijken.
create function public.topology_metric_series(
  p_org uuid,
  p_metrics text[],
  p_from timestamptz,
  p_to timestamptz,
  p_bucket interval,
  p_components uuid[] default null
) returns table (bucket timestamptz, component_id uuid, metric text, avg_value numeric, min_value numeric, max_value numeric, total_value numeric, samples integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_member(p_org) then
    raise exception 'geen toegang' using errcode = '42501';
  end if;
  if p_bucket is null or p_bucket < interval '1 minute' or p_bucket > interval '1 day' then
    raise exception 'ongeldig tijdvak' using errcode = '22023';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_from < now() - interval '31 days' or p_to > now() + interval '5 minutes' then
    raise exception 'ongeldige periode' using errcode = '22023';
  end if;
  if extract(epoch from (p_to - p_from)) / extract(epoch from p_bucket) > 1000 then
    raise exception 'periode te lang voor dit tijdvak' using errcode = '22023';
  end if;
  if coalesce(array_length(p_metrics, 1), 0) not between 1 and 4 then
    raise exception 'kies 1 tot 4 meetwaarden' using errcode = '22023';
  end if;
  if p_components is not null and coalesce(array_length(p_components, 1), 0) not between 1 and 8 then
    raise exception 'kies 1 tot 8 apparaten' using errcode = '22023';
  end if;

  if p_components is null then
    return query
      select date_bin(p_bucket, s.recorded_at, p_from), null::uuid, s.metric,
             round(avg(s.value), 2), round(min(s.value), 2), round(max(s.value), 2),
             -- Totaal over apparaten: som per meetmoment, gemiddeld over de meetmomenten in het tijdvak (zoals metric_series).
             round(sum(s.value) / greatest(count(distinct s.recorded_at), 1), 2),
             count(*)::integer
        from public.metric_samples s
       where s.org_id = p_org and s.metric = any (p_metrics)
         and s.recorded_at >= p_from and s.recorded_at < p_to
       group by 1, 3
       order by 1, 3;
  else
    return query
      select date_bin(p_bucket, s.recorded_at, p_from), s.component_id, s.metric,
             round(avg(s.value), 2), round(min(s.value), 2), round(max(s.value), 2), round(avg(s.value), 2),
             count(*)::integer
        from public.metric_samples s
       where s.org_id = p_org and s.metric = any (p_metrics) and s.component_id = any (p_components)
         and s.recorded_at >= p_from and s.recorded_at < p_to
       group by 1, 2, 3
       order by 1, 2, 3;
  end if;
end;
$$;

-- 3. Samenvatting van een periode: aantal, gemiddelde, minimum, maximum en percentielen (P50-P99).
--    p_by_component = true geeft één rij per apparaat en meetwaarde (verdeling, vergelijken, warmtekaart).
create function public.topology_metric_stats(
  p_org uuid,
  p_metrics text[],
  p_from timestamptz,
  p_to timestamptz,
  p_by_component boolean default false
) returns table (component_id uuid, metric text, samples integer, avg_value numeric, min_value numeric, max_value numeric, p50 numeric, p90 numeric, p95 numeric, p99 numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_member(p_org) then
    raise exception 'geen toegang' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_from < now() - interval '62 days' or p_to > now() + interval '5 minutes' then
    raise exception 'ongeldige periode' using errcode = '22023';
  end if;
  if coalesce(array_length(p_metrics, 1), 0) not between 1 and 4 then
    raise exception 'kies 1 tot 4 meetwaarden' using errcode = '22023';
  end if;

  return query
    select case when p_by_component then s.component_id end, s.metric, count(*)::integer,
           round(avg(s.value), 2), round(min(s.value), 2), round(max(s.value), 2),
           round((percentile_cont(0.50) within group (order by s.value))::numeric, 2),
           round((percentile_cont(0.90) within group (order by s.value))::numeric, 2),
           round((percentile_cont(0.95) within group (order by s.value))::numeric, 2),
           round((percentile_cont(0.99) within group (order by s.value))::numeric, 2)
      from public.metric_samples s
     where s.org_id = p_org and s.metric = any (p_metrics)
       and s.recorded_at >= p_from and s.recorded_at < p_to
     group by 1, 2
     order by 1, 2;
end;
$$;

revoke all on function public.topology_metric_latest(uuid, timestamptz),
  public.topology_metric_series(uuid, text[], timestamptz, timestamptz, interval, uuid[]),
  public.topology_metric_stats(uuid, text[], timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.topology_metric_latest(uuid, timestamptz),
  public.topology_metric_series(uuid, text[], timestamptz, timestamptz, interval, uuid[]),
  public.topology_metric_stats(uuid, text[], timestamptz, timestamptz, boolean) to authenticated;

-- Terugdraaien (handmatig, alleen als nodig):
--   drop function public.topology_metric_latest(uuid, timestamptz),
--     public.topology_metric_series(uuid, text[], timestamptz, timestamptz, interval, uuid[]),
--     public.topology_metric_stats(uuid, text[], timestamptz, timestamptz, boolean);
