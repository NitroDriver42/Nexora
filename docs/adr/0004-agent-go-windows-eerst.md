# ADR 0004: agent en collector (D4)

Status: aanvaard (2026-12-08). Agent uitgevoerd in Fase 7a (ADR 0014: ondertekening, MSI, winget en updates zijn uitgesteld); collector in Fase 7b.

## Besluit
- Eén statische Go-binary, Windows eerst, ondertekend.
- Verspreiding via MSI en winget, met ondertekende updates.
- Open, versiegebonden protocol (`schema`-veld), zodat Linux en macOS later passen.

## Gevolgen
De Python-agent leverde tot Fase 7a de lokale scan en is daarna verwijderd.
