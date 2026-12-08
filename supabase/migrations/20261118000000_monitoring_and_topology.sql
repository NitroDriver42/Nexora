-- NEXORA monitoring- en infrastructuuruitbreiding.
-- Meetwaarden worden alleen opgeslagen als ze door een integratie of handmatige invoer zijn aangeleverd.

alter type public.component_type add value if not exists 'router';
alter type public.component_type add value if not exists 'switch';
alter type public.component_type add value if not exists 'access_point';
alter type public.component_type add value if not exists 'storage';
alter type public.component_type add value if not exists 'virtual_machine';
alter type public.component_type add value if not exists 'container';
alter type public.component_status add value if not exists 'offline';

alter table public.components
  add column if not exists mac_address text,
  add column if not exists vendor text,
  add column if not exists model text,
  add column if not exists last_seen_at timestamptz,
  add column if not exists monitoring_source text not null default 'manual'
    check (monitoring_source in ('manual', 'integration'));

-- Fysieke en logische verbindingen zijn bewust gescheiden van software-afhankelijkheden.
create table public.topology_connections (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references public.organizations on delete cascade,
  source_component_id uuid not null,
  target_component_id uuid not null,
  kind                text not null check (kind in ('physical', 'logical')),
  connection_type     text not null default 'ethernet'
                        check (connection_type in ('ethernet', 'fiber', 'wireless', 'virtual', 'storage', 'api', 'other')),
  source_interface    text,
  target_interface    text,
  label               text,
  vlan                text,
  subnet              cidr,
  status              text not null default 'active' check (status in ('active', 'degraded', 'offline')),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (source_component_id <> target_component_id),
  foreign key (source_component_id, org_id) references public.components (id, org_id) on delete cascade,
  foreign key (target_component_id, org_id) references public.components (id, org_id) on delete cascade
);
create index topology_connections_org_idx on public.topology_connections (org_id);
create index topology_connections_source_idx on public.topology_connections (source_component_id);
create index topology_connections_target_idx on public.topology_connections (target_component_id);

-- Handmatige inventarisatie en automatische inventarisatie blijven expliciet van elkaar te onderscheiden.
create table public.component_workloads (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations on delete cascade,
  component_id      uuid not null,
  kind              text not null check (kind in ('application', 'service', 'container', 'virtual_machine', 'database', 'process', 'other')),
  name              text not null check (char_length(name) between 1 and 120),
  version           text,
  status            text not null default 'registered' check (status in ('running', 'stopped', 'degraded', 'registered', 'unknown')),
  description       text,
  source            text not null default 'manual' check (source in ('manual', 'integration')),
  last_verified_at  timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade,
  unique (component_id, kind, name)
);
create index component_workloads_component_idx on public.component_workloads (component_id, status);

-- Ruwe samples: geen afgeleide of fictieve tijdreeksen. Een collector/integratie kan hier veilig naartoe schrijven.
create table public.metric_samples (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations on delete cascade,
  component_id    uuid not null,
  metric          text not null check (metric in (
                    'cpu_percent', 'memory_percent', 'storage_used_percent', 'storage_total_gb',
                    'network_in_mbps', 'network_out_mbps', 'latency_ms', 'packet_loss_percent',
                    'uptime_percent', 'temperature_c', 'active_connections')),
  value           numeric not null,
  unit            text,
  source          text not null check (source in ('manual', 'integration')),
  recorded_at     timestamptz not null default now(),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
create index metric_samples_component_metric_time_idx on public.metric_samples (component_id, metric, recorded_at desc);
create index metric_samples_org_time_idx on public.metric_samples (org_id, recorded_at desc);

create table public.infrastructure_events (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations on delete cascade,
  component_id  uuid,
  event_type    text not null check (event_type in ('component_added', 'online', 'offline', 'configuration_changed', 'service_started', 'service_stopped', 'warning', 'incident')),
  severity      text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  message       text not null check (char_length(message) between 1 and 500),
  source        text not null default 'manual' check (source in ('manual', 'integration')),
  created_at    timestamptz not null default now(),
  foreign key (component_id, org_id) references public.components (id, org_id) on delete cascade
);
create index infrastructure_events_org_time_idx on public.infrastructure_events (org_id, created_at desc);

alter table public.topology_connections enable row level security;
alter table public.component_workloads enable row level security;
alter table public.metric_samples enable row level security;
alter table public.infrastructure_events enable row level security;

do $$ declare t text; begin
  foreach t in array array['topology_connections', 'component_workloads', 'metric_samples', 'infrastructure_events'] loop
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using (app.is_member(org_id))', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check (app.has_role(org_id, ''{admin,engineer}''))', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using (app.has_role(org_id, ''{admin,engineer}'')) with check (app.has_role(org_id, ''{admin,engineer}''))', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated using (app.has_role(org_id, ''{admin,engineer}''))', t);
  end loop;
end $$;

create trigger touch before update on public.topology_connections for each row execute function app.touch_updated_at();
create trigger touch before update on public.component_workloads for each row execute function app.touch_updated_at();
do $$ declare t text; begin
  foreach t in array array['topology_connections', 'component_workloads', 'metric_samples', 'infrastructure_events'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit_trigger()', t);
  end loop;
end $$;

grant select, insert, update, delete on public.topology_connections, public.component_workloads,
  public.metric_samples, public.infrastructure_events to authenticated;
