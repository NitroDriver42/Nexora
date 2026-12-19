# Domeinmodel (ERD) NEXORA

Stand na Fase 7c (migratie `20261217000000_phase7c_collector_monitoring.sql`); alerts en meldingen staan in ADR 0013. Alle tenantgegevens hangen aan
`organizations` via `org_id` en worden met RLS per organisatie afgeschermd. Verwijzingen tussen tenanttabellen
zijn **samengestelde** foreign keys `(id, org_id)`: een rij kan dus nooit naar een rij van een andere organisatie
wijzen, ook niet tussen een productie-organisatie en haar demo-omgeving.

```mermaid
erDiagram
  organizations ||--o| organizations : "demo-omgeving (parent_id, kind = demo)"
  organizations ||--o{ memberships : "alleen productie"
  profiles ||--o{ memberships : "rol"
  organizations ||--o{ locations : ""
  locations ||--o{ networks : "subnet, VLAN"
  locations ||--o{ components : ""
  networks ||--o{ components : "IP ligt in het netwerk"
  organizations ||--o{ components : "apparaten en diensten"
  components ||--o{ dependencies : "hangt af van"
  components ||--o{ topology_connections : "fysiek of logisch"
  components ||--o{ component_workloads : "draait"
  components ||--o{ metric_samples : "metingen"
  components ||--o{ infrastructure_events : "gebeurtenissen"
  components ||--o{ risks : "risico's"
  components ||--o| hardware_inventory : "hardware"
  components ||--o{ software_inventory : "software"
  components ||--o{ inventory_scans : "scans"
  components ||--o{ hardware_agents : "oude Python-agent, niet meer gebruikt"
  hardware_agents ||--o{ hardware_inventory : ""
  hardware_agents ||--o{ inventory_scans : ""
  components ||--o| collectors : "rol van een computer met de agent"
  collectors ||--o{ discovery_scopes : "toegestane subnetten"
  discovery_scopes ||--o{ discovery_scans : "scanlogboek"
  collectors ||--o{ discovery_candidates : "gevonden, nog geen apparaat"
  components ||--o{ discovery_candidates : "na toevoegen of koppelen"
  components ||--o| monitoring_states : "gemeten status (samen in de view device_overview)"
  components ||--o{ network_ports : "poorten naar andere netwerkapparaten"
  components ||--o{ network_neighbours : "gevonden via LLDP of CDP"
  topology_connections |o--o{ network_neighbours : "na bevestigen"
  organizations ||--o{ automation_rules : ""
  automation_rules ||--o{ automation_tasks : "(rule_id, org_id)"
  components ||--o{ automation_tasks : ""
  organizations ||--o{ audit_log : "via triggers"
  organizations ||--o{ ai_usage : "quotum (productie-organisatie)"
```

## Regels die het schema afdwingt
| Regel | Waar |
|---|---|
| Demo is een eigen organisatie; lidmaatschap alleen in productie, rol geldt in beide | `organizations.kind`/`parent_id`, `app.membership_org`, trigger `memberships_production_only` |
| `org_id`, `kind` en `parent_id` zijn na aanmaak onveranderlijk | triggers `org_id_locked`, `organizations_kind_locked` |
| Netwerk hoort bij de locatie van het apparaat; IP ligt in het netwerk; gateway ligt in het netwerk | trigger `components_network_check`, check `networks_gateway_in_cidr` |
| Demofuncties alleen in demo, aansluiten en ingest alleen in productie | `app.assert_demo_org`, `app.assert_production_org` |
| Hardware- en software-inventaris alleen via RPC's (geen schrijfpolicy) | RLS op `hardware_inventory`, `software_inventory` |
| Alleen privé-IPv4 tot 4096 adressen scannen; collectors alleen in productie | check `discovery_scopes_private`, trigger `production_only` |
| Een vondst wordt pas een apparaat via een RPC, en verliest de koppeling als het apparaat verdwijnt | `accept_candidate`, `link_candidate`, trigger `component_gone` |
| De collector meet alleen toegevoegde apparaten binnen een actief subnet, zonder andere bron | view `app.collector_targets`, functie `collector_measure` |
| Een gevonden verbinding komt pas op de kaart via een RPC | `accept_neighbour`, trigger `neighbour_connection_gone` |
| Een melding van een apparaat overschrijft geen ingevulde hostname, MAC, fabrikant of model | `app.save_reported_hardware` |

`risk_findings` is een view (regelrisico's afgeleid van `components` en `dependencies`).
`components.is_demo` is afgeleid van de organisatie en verdwijnt in de contractstap (zie `docs/BACKLOG.md`).

## Demo-dataset
Eén bron: `app.demo_catalog()`, `app.demo_locations()`, `app.demo_networks()` en `app.demo_extra_links()`
(ADR 0009). `app.seed_demo_dataset` vult een demo-organisatie; `app.seed_demo_telemetry_impl` maakt metingen
en gebeurtenissen relatief aan nu. De invarianten staan in `supabase/tests/phase3b_smoke.sql`.

## Demo-simulatie (ADR 0027)
- `demo_simulations` (één rij per demo-organisatie, `org_id` is de sleutel): `status` (running of paused),
  `speed` (slow, normal of fast), `started_at`, `last_tick_at`, `last_viewed_at`, `last_action_at`, `ticks`,
  `auto_paused`, `history_anchor` en `history_complete`.
- `demo_scenarios`:
  - `kind`: tien soorten;
  - `component_id`: samengestelde FK met `org_id` naar `components`, `on delete cascade`;
  - verder `intensity` 1-3, `duration_minutes` 1-240, `starts_at`, `ends_at`, `recovery` (gradual of instant),
    `status` (scheduled, active, recovering, finished of stopped), `created_by`, `stopped_at` en `finished_at`.
- Beide tabellen zijn alleen leesbaar voor leden en hebben geen schrijfrechten voor `authenticated`; schrijven gaat
  via de functies `demo_control`, `demo_start_scenario`, `demo_stop_scenario`, `demo_reset` en `demo_tick`. Die
  weigeren een productie-organisatie (`app.assert_demo_org`).
- Nieuwe soorten apparaten: `kubernetes`, `load_balancer` en `api_gateway`.
- Nieuwe meetwaarden in `metric_samples`: `requests_per_second`, `error_rate_percent`, `response_time_ms`,
  `disk_iops`, `query_latency_ms`, `cache_hit_percent`, `container_restarts` en `pod_count`.
