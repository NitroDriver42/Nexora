# Kernregels NEXORA

- Lees eerst `@AI_CONTEXT.md`.
- Bewaar Nederlandse UI-teksten (als sleutel via `t()`, met Engelse vertaling in `src/lib/i18n/en/`; ADR 0021), strikte TypeScript en bestaande mappen.
- Server Actions: formulierfouten via `flashError`; client-acties via `ActionResult`.
- Valideer invoer, gebruik `.eq("org_id", orgId)` voor updates/deletes en vertrouw RLS als eindgrens.
- Themakleuren en hoeken alleen via CSS-variabelen in `src/app/globals.css`.
- Geen secrets in code, `.env.local`, `node_modules`, `.next` of `supabase/.temp`.
