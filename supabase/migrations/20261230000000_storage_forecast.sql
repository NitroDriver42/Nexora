-- Voorspelling "Opslag loopt vol" (src/lib/capacity.ts): de metingen ervoor, en een voorbeeld in de demo (ADR 0027).

-- 1. Daggemiddelden van het opslaggebruik per apparaat over de laatste 14 dagen. topology_metric_series geeft voor de
--    hele organisatie één opgetelde reeks, of losse reeksen voor hoogstens 8 apparaten; hier zijn ze allemaal nodig.
create function public.storage_daily(p_org uuid, p_component uuid default null)
returns table (component_id uuid, bucket timestamptz, avg_value numeric)
language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz := now() - interval '14 days';
begin
  if not app.is_member(p_org) then
    raise exception 'geen toegang' using errcode = '42501';
  end if;
  return query
    select s.component_id, date_bin(interval '1 day', s.recorded_at, v_from), round(avg(s.value), 2)
      from public.metric_samples s
     where s.org_id = p_org and s.metric = 'storage_used_percent'
       and s.recorded_at >= v_from and s.recorded_at < now()
       and (p_component is null or s.component_id = p_component)
     group by 1, 2
     order by 1, 2;
end $$;
revoke all on function public.storage_daily(uuid, uuid) from public, anon;
grant execute on function public.storage_daily(uuid, uuid) to authenticated;

-- 2. Demo: opslag die echt volloopt.
-- De opslag van demo-apparaten schommelde rond een vaste waarde; er liep dus nooit iets vol. Vier systemen groeien nu
-- 0,9 procentpunt per dag, van 52% tot 88%, en worden dan opgeruimd (elke 40 dagen). Ze lopen 10 dagen uit elkaar:
-- er zijn er altijd een paar op weg naar vol. Onder de 90%, dus zonder alert: de voorspelling is eerder dan de drempel.
-- Verder is app.demo_values gelijk aan de definitie in 20261225010000_demo_simulation.sql. Productie verandert niet.

create or replace function app.demo_values(p_org uuid, p_times timestamptz[], p_skip jsonb default '{}'::jsonb)
returns table (component_id uuid, metric text, unit text, recorded_at timestamptz, value numeric)
language sql stable set search_path = '' as $$
  with tp as (
    select t, extract(epoch from t)::double precision as e, app.demo_load(t, false) as ld, app.demo_load(t, true) as lnight
      from unnest(p_times) t
  ), cm as (
    select c.id, c.name, k.class, m.metric, m.unit, h.seed,
           (h.seed & 2147483647)::double precision / 2147483648.0 as r,
           (hashtextextended(c.id::text || ':' || m.metric, 11) & 2147483647)::double precision / 2147483648.0 as r2,
           case when c.name like 'FRA-%' then 14 when c.name like '%TLB%' then 8 when c.name like 'EHV-%' then 4 else 0 end as site,
           (p_skip ->> c.id::text)::timestamptz as off_at, gr.phase
      from public.components c
      cross join lateral (select app.demo_class(c.type::text, c.name) as class) k
      join app.demo_metrics() m on m.class = k.class
      cross join lateral (select hashtextextended(c.id::text || ':' || m.metric, 7) as seed) h
      left join (values ('EHV-SRV-003', 0), ('RDC-DB-002', 10), ('FRA-DB-001', 20), ('RDC-STO-002', 30)) gr(name, phase) on gr.name = c.name
     where c.org_id = p_org and c.status <> 'retired' and (c.status <> 'offline' or p_skip ? c.id::text)
  ), ef as (
    select tp.t, f.component_id, f.metric, f.add_v, f.mul_v, f.toward, f.weight
      from tp cross join lateral app.demo_effects(p_org, tp.t) f
  ), x as (
    select cm.id, cm.name, cm.class, cm.metric, cm.unit, cm.r, cm.r2, cm.site, cm.phase, tp.t, tp.e,
           case when cm.class in ('database', 'storage') then tp.lnight else tp.ld end as l,
           (q.a1 + (q.b1 - q.a1) * (1 - cos(pi() * g.f1)) / 2) * 2 - 1 as n1,
           (q.a2 + (q.b2 - q.a2) * (1 - cos(pi() * g.f2)) / 2) * 2 - 1 as n2,
           case when q.sp < 0.25 then greatest(0, 1 - abs(tp.e - (g.w * 21600 + 2400 + q.sc * 16800)) / (600 + q.sh * 600)) else 0 end as s
      from cm cross join tp
      cross join lateral (select tp.e / 900 - floor(tp.e / 900) as f1, floor(tp.e / 900)::bigint as i1,
                                 tp.e / 150 - floor(tp.e / 150) as f2, floor(tp.e / 150)::bigint as i2,
                                 floor(tp.e / 21600)::bigint as w) g
      cross join lateral (select
          (hashint8extended(g.i1, cm.seed) & 2147483647)::double precision / 2147483648.0 as a1,
          (hashint8extended(g.i1 + 1, cm.seed) & 2147483647)::double precision / 2147483648.0 as b1,
          (hashint8extended(g.i2, cm.seed # 1) & 2147483647)::double precision / 2147483648.0 as a2,
          (hashint8extended(g.i2 + 1, cm.seed # 1) & 2147483647)::double precision / 2147483648.0 as b2,
          (hashint8extended(g.w, cm.seed # 2) & 2147483647)::double precision / 2147483648.0 as sp,
          (hashint8extended(g.w, cm.seed # 3) & 2147483647)::double precision / 2147483648.0 as sc,
          (hashint8extended(g.w, cm.seed # 4) & 2147483647)::double precision / 2147483648.0 as sh) q
     where cm.off_at is null or tp.t <= cm.off_at
  ), b as (
    select x.id, x.metric, x.unit, x.t, case x.metric
      when 'cpu_percent' then
        (case x.class when 'workstation' then 4 + 8 * x.r when 'database' then 22 + 14 * x.r when 'kubernetes' then 28 + 14 * x.r
                      when 'network' then 6 + 10 * x.r when 'container' then 8 + 18 * x.r else 10 + 18 * x.r end)
        + (case x.class when 'network' then 12 when 'workstation' then 28 when 'database' then 30 else 32 end) * x.l * (0.7 + 0.3 * x.r2)
        + 5 * x.n1 + 1.5 * x.n2 + 34 * x.s
      when 'memory_percent' then 34 + 30 * x.r + 9 * x.l + 3 * x.n1 + 0.6 * x.n2 + 8 * x.s
      when 'storage_used_percent' then
        case when x.name = 'NAS-UTR-01' then 92.5 + 0.8 * sin(x.e / 864000.0) + 0.3 * x.n1
             when x.name = 'SRV-FILE-01' then 83 + 2 * sin(x.e / 864000.0) + 0.3 * x.n1
             when x.phase is not null then 52 + 0.9 * ((x.e / 86400.0 + x.phase)::numeric % 40)::double precision + 0.3 * x.n1
             else 28 + 46 * x.r + 4 * sin(x.e / 1728000.0 + x.r * 6) + 0.4 * x.n1 end
      when 'network_in_mbps' then
        (case x.class when 'network' then 140 + 520 * x.r when 'ap' then 18 + 60 * x.r when 'server' then 25 + 110 * x.r
                      when 'storage' then 40 + 160 * x.r when 'vm' then 6 + 40 * x.r else 0.6 + 4 * x.r end)
        * (0.22 + 0.78 * x.l) * (1 + 0.14 * x.n1 + 0.04 * x.n2) * (1 + 0.6 * x.s)
      when 'network_out_mbps' then
        (case x.class when 'network' then 60 + 260 * x.r when 'server' then 12 + 60 * x.r when 'vm' then 3 + 22 * x.r else 1 + 3 * x.r end)
        * (0.2 + 0.8 * x.l) * (1 + 0.16 * x.n1 + 0.05 * x.n2) * (1 + 0.5 * x.s)
      when 'latency_ms' then
        (case x.class when 'network' then 0.5 + 1.4 * x.r when 'workstation' then 1.8 + 4 * x.r when 'ap' then 2.5 + 4 * x.r
                      when 'service' then 18 + 20 * x.r when 'gateway' then 8 + 10 * x.r when 'printer' then 2 + 3 * x.r else 0.7 + 2 * x.r end
         + x.site) * (1 + 0.25 * x.l) * (1 + 0.12 * x.n1) + x.s * (8 + 18 * x.r)
      when 'packet_loss_percent' then 0.01 + 0.04 * x.r + 0.03 * greatest(x.n1, 0) + 0.7 * x.s
      when 'uptime_percent' then 99.9 + 0.09 * x.r - 0.25 * x.s
      when 'active_connections' then
        (case x.class when 'network' then 600 + 2600 * x.r when 'ap' then 8 + 34 * x.r when 'database' then 40 + 110 * x.r
                      when 'gateway' then 300 + 900 * x.r else 60 + 240 * x.r end) * (0.18 + 0.82 * x.l) * (1 + 0.1 * x.n1)
      when 'requests_per_second' then
        (case x.class when 'gateway' then 280 + 900 * x.r when 'database' then 180 + 800 * x.r when 'container' then 18 + 140 * x.r
                      else 35 + 190 * x.r end) * (0.12 + 0.88 * x.l) * (1 + 0.12 * x.n1 + 0.04 * x.n2) * (1 + 0.8 * x.s)
      when 'response_time_ms' then
        (case x.class when 'gateway' then 22 + 36 * x.r when 'container' then 14 + 55 * x.r else 75 + 120 * x.r end)
        * (1 + 0.28 * x.l) * (1 + 0.1 * x.n1) * (1 + 1.4 * x.s)
      when 'error_rate_percent' then 0.04 + 0.35 * x.r + 0.06 * greatest(x.n1, 0) + 1.8 * x.s
      when 'disk_iops' then
        (case x.class when 'storage' then 4500 + 14000 * x.r when 'database' then 1800 + 6000 * x.r when 'server' then 700 + 2400 * x.r
                      else 150 + 700 * x.r end) * (0.28 + 0.72 * x.l) * (1 + 0.15 * x.n1)
      when 'query_latency_ms' then (2 + 6 * x.r) * (1 + 0.4 * x.l) * (1 + 0.2 * x.n1) * (1 + 3 * x.s)
      when 'cache_hit_percent' then 95.5 + 3.8 * x.r - 2 * x.l - 5 * x.s + 0.4 * x.n1
      when 'container_restarts' then case when x.s > 0.6 then 1 + floor(3 * x.r2) when x.n2 > 0.97 then 1 else 0 end
      when 'pod_count' then round((26 + 40 * x.r) * (0.82 + 0.3 * x.l))
      else 1 end::double precision as v, x.n1
      from x
  )
  select b.id, b.metric, b.unit, b.t, round(case
      when b.metric in ('storage_used_percent', 'cache_hit_percent') then least(99.9, greatest(0, w.v))
      when b.metric in ('cpu_percent', 'memory_percent', 'error_rate_percent', 'packet_loss_percent', 'uptime_percent') then least(100, greatest(0, w.v))
      when b.metric in ('container_restarts', 'pod_count') then greatest(0, round(w.v))
      else greatest(0, w.v) end::numeric, 2)
    from b
    left join ef on ef.t = b.t and ef.component_id = b.id and ef.metric = b.metric
    cross join lateral (select b.v * coalesce(ef.mul_v, 1) + coalesce(ef.add_v, 0) as raw) m
    cross join lateral (select case when ef.toward is not null then m.raw + (ef.toward + 1.5 * b.n1 - m.raw) * coalesce(ef.weight, 0) else m.raw end as v) w
$$;
-- create or replace behoudt de rechten: niet aanroepbaar voor public, anon en authenticated.

-- Bestaande demo's: de opgeslagen metingen van deze vier systemen volgen dezelfde lijn, anders zit er een sprong in.
-- Alleen demo-organisaties en bron demo.
update public.metric_samples s
   set value = round((52 + 0.9 * ((extract(epoch from s.recorded_at) / 86400.0 + gr.phase)::numeric % 40)::double precision)::numeric, 2)
  from public.components c
  join public.organizations o on o.id = c.org_id and o.kind = 'demo'
  join (values ('EHV-SRV-003', 0), ('RDC-DB-002', 10), ('FRA-DB-001', 20), ('RDC-STO-002', 30)) gr(name, phase) on gr.name = c.name
 where s.component_id = c.id and s.org_id = c.org_id and s.metric = 'storage_used_percent' and s.source = 'demo';

-- Terugdraaien (handmatig, alleen als nodig): drop function public.storage_daily(uuid, uuid); app.demo_values opnieuw aanmaken uit 20261225010000_demo_simulation.sql;
-- daarna in de demo "Metingen terugzetten" bij Simulatie.
