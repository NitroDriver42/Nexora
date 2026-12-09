# ADR 0009: netwerkmodel en één centrale demo-dataset

Status: aanvaard (2026-12-09), uitgevoerd in Fase 3b.

## Context
Master prompt §6.3 vraagt één deterministische demo-dataset (2 locaties, 4 afdelingen, 60-120 apparaten, software,
netwerk, 30 dagen monitoring, gebeurtenissen met een verhaal) met geteste invarianten. De oude seed had 11 apparaten
en 30 uur metingen. Voor locaties, subnetten en VLAN's bestonden geen tabellen. Alerts krijgen pas in Fase 6 een tabel.

## Besluiten (gekozen door de gebruiker op 2026-12-09)
1. **Netwerkmodel**: nieuwe tabellen `locations` en `networks` (CIDR, VLAN, gateway, DNS) per organisatie, met RLS,
   samengestelde FK's en databasecontroles. `components` krijgt `location_id`, `network_id`, `department`,
   `purchased_on` en `warranty_until`. Herbruikbaar voor productie en Fase 5.
2. **Datavolume**: getrapte metingen; laatste 24 uur per 10 minuten, daarna per 4 uur tot 30 dagen. Elk apparaat krijgt
   alleen de meetpunten die bij zijn soort horen (een printer heeft geen CPU-meting). Gemeten: 205.081 metingen per demo;
   aanmaken 4,8 s en verversen 4,0 s lokaal, onder de 8 s-limiet van PostgREST voor ingelogde gebruikers.
3. **Alerts**: het verhaal (switch valt uit, afhankelijke apparaten melden zich) staat als `infrastructure_events`.
   Fase 6 zet dit om naar alerts met een levenscyclus.

## Gevolgen
- Eén bron: `app.demo_catalog()` en drie kleine hulpfuncties. Seed, telemetrie en tests lezen alleen daaruit.
- De seed is idempotent en vult bestaande (Fase 3-)sandboxen aan zonder apparaten te verdubbelen of te overschrijven;
  alleen apparaten zonder afdeling worden aangevuld, zodat verversen geen auditregels voor apparaten schrijft.
- De index `metric_samples_component_metric_time_idx` is verwijderd (overbodig naast
  `(org_id, component_id, metric, recorded_at)`); queries op metingen filteren daarom altijd ook op `org_id`.
- Nog niet in de dataset: fictieve gebruikersaccounts per rol (accounts zijn echte Auth-gebruikers) en een live simulator.
