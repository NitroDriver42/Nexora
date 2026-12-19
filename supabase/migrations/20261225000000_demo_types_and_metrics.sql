-- Demo 2.0 (ADR 0027), stap 1: soorten apparaten en meetwaarden die de simulatie nodig heeft.
--
-- Nieuwe enumwaarden mogen in dezelfde transactie niet gebruikt worden; daarom een eigen migratie vóór de motor.
-- Alleen uitbreidingen: bestaande waarden en rijen veranderen niet.

-- Kubernetes-cluster, load balancer en API-gateway. Containers bestonden al.
alter type public.component_type add value if not exists 'kubernetes';
alter type public.component_type add value if not exists 'load_balancer';
alter type public.component_type add value if not exists 'api_gateway';

-- Meetwaarden voor applicaties, databases, opslag en containers. Productie kan ze nu nog niet aanleveren: public.ingest
-- heeft een eigen lijst en die verandert niet. Alleen de demosimulatie schrijft ze (bron 'demo').
alter table public.metric_samples drop constraint metric_samples_metric_check;
alter table public.metric_samples add constraint metric_samples_metric_check check (metric = any (array[
  'cpu_percent', 'memory_percent', 'storage_used_percent', 'storage_total_gb', 'network_in_mbps', 'network_out_mbps',
  'latency_ms', 'packet_loss_percent', 'uptime_percent', 'temperature_c', 'active_connections',
  'requests_per_second', 'error_rate_percent', 'response_time_ms', 'disk_iops', 'query_latency_ms',
  'cache_hit_percent', 'container_restarts', 'pod_count'
]::text[])) not valid;
alter table public.metric_samples validate constraint metric_samples_metric_check;

-- Terugdraaien (handmatig): de check terugzetten met de oude elf waarden (eerst rijen met de nieuwe meetwaarden
-- verwijderen). Enumwaarden kunnen in Postgres niet worden verwijderd; ze blijven ongebruikt staan.
