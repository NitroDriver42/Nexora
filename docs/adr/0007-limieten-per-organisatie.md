# ADR 0007: plannen en limieten (D7)

Status: aanvaard (2026-12-08), uitvoering in Fase 9.

## Besluit
Alleen limieten modelleren: tabel `organization_limits` met apparaten, retentiedagen, API-sleutels en AI-verzoeken per uur, afgedwongen in de database. Facturatie valt buiten scope. Sluit aan op de bestaande `ai_usage`.
