# ADR 0011: één inventaris voor hardware en IT-omgeving

Status: aanvaard (2026-12-09), uitgevoerd in Fase 5.

## Context
Er waren drie ingangen naar dezelfde apparaten: `/components` (IT-omgeving), `/hardware` en `/infrastructure/hardware`, met elk een eigen lijst en detailpagina. In de database bestaat een apparaat al één keer: `hardware_inventory.component_id` is verplicht en uniek en verwijst naar `components`. De dubbeling zat dus alleen in de schermen. De master prompt (§7, §19) vraagt één centrale omgeving zonder dubbele registratie of navigatie, met de topologie los in de hoofdnavigatie.

## Besluit
- Eén lijst op `/infrastructure/environment`, één detailpagina per apparaat (`/infrastructure/environment/[id]`) met een tabblad Hardware. Geen databasewijziging.
- Oude adressen verwijzen permanent door (`next.config.mjs`); adressen staan centraal in `src/lib/routes.ts`.
- De lijst wordt in de server gefilterd, gesorteerd en gepagineerd; alle keuzes staan in de URL en worden tegen vaste lijsten gevalideerd (`src/lib/inventory.ts`).
- Handmatig hardware registreren hoort bij Detectie en agents: daar komen apparaten binnen.
- Topologie blijft `/topology`. Verwijderen gebeurt nooit met een toets, alleen via een knop met bevestiging.

## Gevolgen
- Minder code (twee lijstpagina's en twee stubs weg) en één plek om een apparaat te vinden.
- Bladwijzers blijven werken. Een permanente doorverwijzing blijft in browsers bewaard (R16).
- Zoeken op IP-begin gebeurt in de server over de apparaten van de organisatie, omdat `inet` geen `ilike` via PostgREST ondersteunt (R17).
