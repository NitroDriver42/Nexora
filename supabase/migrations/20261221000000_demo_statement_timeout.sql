-- R13: demo aanmaken en verversen schrijft ± 205.000 metingen in één aanroep. Lokaal 4,7–7,2 s; op de
-- GitHub-runner liep dit over de standaardlimiet van 8 s (authenticated) en faalden de e2e-tests met 57014.
-- PostgREST past een statement_timeout uit de SET-clausule van een functie toe op die aanroep, dus alleen
-- deze twee functies krijgen meer ruimte. Alle andere verzoeken houden 8 s. Misbruik is begrensd door de
-- bestaande rate limit en de beheerderscontrole in de functies. Geen rij, kolom of policy verandert.
alter function public.create_demo_organization(uuid) set statement_timeout = '30s';
alter function public.seed_demo_telemetry(uuid) set statement_timeout = '30s';

-- Terugdraaien (handmatig, alleen als nodig):
--   alter function public.create_demo_organization(uuid) reset statement_timeout;
--   alter function public.seed_demo_telemetry(uuid) reset statement_timeout;
