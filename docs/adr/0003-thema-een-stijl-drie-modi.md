# ADR 0003: één stijl, drie kleurmodi (D3)

Status: aanvaard (2026-12-08), uitgevoerd in Fase 4 (2026-12-09).

## Besluit
Eén stijl met System, Light en Dark. De Aero-skin vervalt. Een tweede stijl mag later alleen als pure tokenoverschrijving.

## Gevolgen
- De Aero-specifieke CSS en de dode `data-theme="frutiger"`-CSS (src/app/globals.css) verdwijnen in Fase 4.
- Fase 2a herstelt alleen de fout dat 'Licht' niet werkt op een donker besturingssysteem.

## Uitvoering (Fase 4)
- De keuze staat in `profiles.theme_mode` (per gebruiker) en in het cookie `nexora_theme`. De server rendert `data-mode` en bij Donker `class="dark"`, dus geen flits; alleen Systeem hangt van het initscript af.
- Aero, Console en Frutiger zijn verwijderd; `globals.css` ging van 492 naar 251 regels. Er is geen blur meer, ook niet op zijbalk of bovenbalk.
- De oude voorkeur in `localStorage` wordt niet overgenomen: wie eerder Donker koos, ziet eenmalig Systeem.
