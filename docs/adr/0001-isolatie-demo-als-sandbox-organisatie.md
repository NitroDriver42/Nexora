# ADR 0001: demo als sandbox-organisatie (D1)

Status: aanvaard (2026-12-08), uitgevoerd in Fase 3 (2026-12-09, `supabase/migrations/20261210000000_phase3_demo_sandbox.sql`). Contractstap (`is_demo` verwijderen) volgt.

## Context
De scheiding tussen demo en productie steunt op één vlag `components.is_demo`. De audit (docs/audit/2026-12-08-fase-0-1-audit.md §4) toonde zes lekken: de seed koppelt op naam, `simulate_discovery` schrijft naar productie, een engineer kan de vlag omzetten, `unique (org_id, name)` geldt over beide omgevingen, de standaardomgeving is demo, en RLS kent geen omgeving.

## Opties
A. Een kolom `environment` op elke tenanttabel, plus policies en samengestelde FK's.
B. Demo als aparte organisatie (`organizations.kind = 'demo'`), gekoppeld aan de productie-organisatie.

## Besluit
B. Alle 19 tabellen zijn al per `org_id` geïsoleerd met RLS en samengestelde FK's. Een organisatiegrens kan per constructie niet mengen.

## Gevolgen
- De omgevingsschakelaar kiest straks een organisatie: cookie `nexora_org`, server-side gevalideerd tegen `memberships`.
- Lidmaatschap van de sandbox volgt het lidmaatschap van de productie-organisatie.
- Bestaande `is_demo = true`-rijen migreren met expand/contract naar de sandbox-organisatie.
- Tot Fase 3 dichten tussentijdse databasecontroles de ergste lekken (Fase 2a).
