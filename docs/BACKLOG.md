# Backlog

Punten die bewust buiten een fase zijn gelaten. Nummer = herkomst.

| Punt | Herkomst | Waarom nog niet |
|---|---|---|
| `@supabase/ssr` bijwerken naar 0.12 en de cast in `src/lib/supabase/server.ts` verwijderen | 2b | Afhankelijkheidswijziging: akkoord nodig (R10) |
| Next 15 → 16 (postcss-advies) | 1 / 2b | Grote upgrade, eigen werkpakket (R7) |
| Secret-scan in CI (bijv. gitleaks-action) | 2b | Externe action: akkoord nodig |
| MFA (TOTP) voorbereiden voor beheerders | 2b | Fase 9 (beveiliging), na Supabase-projectkeuze |
| `src/app/global-error.tsx` voor fouten in de root-layout | 2b | Klein; samen met de ontwerpfase (4) |
| Limiet op de ingest van de agent | 2b | Komt met de Go-agent (ADR 0004) |
| Ingelogde gebruiker op `/login?next=…` gaat naar het dashboard i.p.v. `next` | 2b | Klein gebruiksgemak |
| Contractstap: kolom `components.is_demo`, trigger `components_derive_is_demo` en de tussentijdse 2a-triggers verwijderen | 3 | Eerst moet de expand-stap (Fase 3) overal gedraaid zijn |
| Restende `is_demo` in `src/lib/types.ts` (pagina-selects zijn in 3b weg) | 3 | Verdwijnt met de contractstap |
| Toevoegen op `/infrastructure/environment` wordt niet altijd verwerkt (R11) | 3 (gezien in browsercontrole, bestaat al op `main`) | Buiten de scope van Fase 3 |
| CI: migratietest (`db reset --version 20261209000000`, pre, `migration up`, post) | 3 | Handmatig geverifieerd; eenmalige migratie |
| Apparaatstatus afleiden (niet geregistreerd, online, offline, onbekend, monitoring niet beschikbaar, laatst gezien) | 3b (§6.4) | Hoort bij de statusmachine van Fase 6 (§9.1); vraagt heartbeats en een latest-value-RPC |
| Live simulator voor demo-heartbeats (§6.3) | 3b | Na de ingest-API (Fase 6) |
| Fictieve gebruikers per rol in de demo (§6.3) | 3b | Accounts zijn echte Auth-gebruikers; ontwerpkeuze nodig |
| Topologie met 90+ apparaten is druk (werkplekken, draadloze lijnen) | 3b (screenshot) | Fase 5: groeperen per locatie/netwerk, filters |
| Apparatenlijst prefetcht elke zichtbare detaillink (tientallen RSC-verzoeken) | 3b (browsercontrole) | Fase 5: `prefetch={false}` of paginering bij server-side tabellen |
| ~~Horizontale overloop op 390 px (dashboard, kop)~~ | 3b | Opgelost in Fase 4 (schermafbeelding mobiel) |
| Lektest voor de AI-route met gegevens (vraagt een OpenAI-sleutel of een nep-API) | 3b | Zonder sleutel laadt de route geen gegevens; code filtert op `orgId` |
| Risico's, hardware, automatisering, toegang en auditlog nog als kaartlijst in plaats van tabel met `<Status>` | 4 | Volgende fase die deze schermen raakt |
| Grafiekas op 390 px is klein (SVG schaalt mee) | 4 (schermafbeelding mobiel) | Aparte mobiele weergave of as-labels verbergen |
| Visuele regressie (schermafbeelding-vergelijking) in CI | 4 | Vraagt referentiebeelden per OS-renderer; nu handmatig bekeken |
| Detailpagina apparaat: formulier en relaties naar de indeling uit de mockups (tabbladen, gegevenslijst) | 4 | Fase 5 |
