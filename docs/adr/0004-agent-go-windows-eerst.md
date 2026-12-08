# ADR 0004: agent en collector (D4)

Status: aanvaard (2026-12-08), uitvoering in Fase 7.

## Besluit
- Eén statische Go-binary, Windows eerst, ondertekend.
- Verspreiding via MSI en winget, met ondertekende updates.
- Open, versiegebonden protocol (`schema`-veld), zodat Linux en macOS later passen.

## Gevolgen
De bestaande Python-agent (agent/nexora_agent.py) blijft tot Fase 7 de lokale scan leveren.
