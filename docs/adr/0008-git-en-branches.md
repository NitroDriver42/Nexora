# ADR 0008: versiebeheer

Status: aanvaard (2026-12-08).

## Besluit
- Git-repository met `main` als uitgangsstand (commit 7cf8972).
- Eén branch per fase (`fase-2a`, …); niet rechtstreeks op `main`.
- LF-regeleindes via .gitattributes.
- `supabase/.temp`, `test-results` en Python-caches worden genegeerd.
