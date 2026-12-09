# ADR 0002: ontwerprichting (D2)

Status: aanvaard (2026-12-09).

## Context
De ontwerpbrief (`docs/DESIGN.md`) toonde drie richtingen: A Werkbank (compact, tabel eerst), B Rustig overzicht (samenvatting in één zin) en C Controlekamer (panelen, feed, monospace cijfers).

## Besluit
De gebruiker koos een mix, met de eis dat het niet als een AI-gegenereerd sjabloon mag ogen. Uitgewerkt in `docs/DESIGN.md` §12:
- **A**: zijbalk met iconen, compacte tabellen, statustelling bovenaan die naar een gefilterde lijst leidt.
- **B**: één samenvattende zin bovenaan het dashboard, lijst "Wat aandacht vraagt".
- **C**: gebeurtenissenfeed met tijd in monospace, monospace voor IP-adressen en getallen, panelen.
- Koel grafiet met één blauw accent; geen verlopen, glans, blur, paars/teal of decoratieve illustraties; kleine hoeken (4-8 px); systeemfonts.

## Gevolgen
- Eén icoonset in eigen beheer (`src/components/Icon.tsx`), geen nieuwe afhankelijkheid.
- Bestaande schermen erven het nieuwe uiterlijk via de gedeelde klassen; schermen die nog oude kaartlijsten gebruiken (Risico's, hardware, automatisering) worden in latere fasen omgezet (BACKLOG).
