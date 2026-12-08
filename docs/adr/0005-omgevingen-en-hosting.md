# ADR 0005: omgevingen en hosting (D5)

Status: aanvaard (2026-12-08).

## Besluit
- Omgevingen: dev (lokale Supabase), staging en productie als aparte Supabase-projecten.
- Hosting op Vercel.
- Migraties uitsluitend via CI.

## Gevolgen
- Vereist Git (sinds 2026-12-08 aanwezig) en een remote (nog in te richten).
- Secrets per omgeving in de CI- en Vercel-instellingen, nooit in de repo.
