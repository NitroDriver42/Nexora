# ADR 0006: term 'Demo' (D6)

Status: aanvaard (2026-12-08).

## Besluit
De UI zegt 'Demo'. De code accepteert tijdens de overgang de cookiewaarden `test` én `demo` (expand/contract). Met ADR 0001 wordt de cookie-omgeving vervangen door organisatiekeuze; daarna vervalt `test`.

Update 2026-12-09 (Fase 3): de cookie-omgeving is vervangen door organisatiekeuze (`nexora_org`). De waarden `test`/`demo` worden niet meer gelezen; de oude cookie wordt bij wisselen verwijderd.
