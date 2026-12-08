# ADR 0003: één stijl, drie kleurmodi (D3)

Status: aanvaard (2026-12-08), uitvoering in Fase 4.

## Besluit
Eén stijl met System, Light en Dark. De Aero-skin vervalt. Een tweede stijl mag later alleen als pure tokenoverschrijving.

## Gevolgen
- De Aero-specifieke CSS en de dode `data-theme="frutiger"`-CSS (src/app/globals.css) verdwijnen in Fase 4.
- Fase 2a herstelt alleen de fout dat 'Licht' niet werkt op een donker besturingssysteem.
