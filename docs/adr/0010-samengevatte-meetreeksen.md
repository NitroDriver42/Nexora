# ADR 0010: samengevatte meetreeksen voor grafieken

Status: aanvaard (2026-12-09).

## Context
Het dashboard en Infrastructuur › Monitoring haalden de laatste 1000 ruwe metingen op en tekenden elke meting als een focusbare SVG-cirkel. Bij 94 apparaten dekt 1000 rijen maar enkele minuten, dus "30 dagen" toonde niet wat het beloofde. De pagina was 523 kB met ~760 interactieve elementen, en elke automatische verversing (30 s) blokkeerde de browser 0,5-0,95 s bij een 4× tragere CPU. Dit is de oorzaak van het gemelde "vastlopen" (master prompt §12).

Samenvatten in SQL onder RLS kostte 1,2 s (30 dagen), omdat het beleid `app.is_member(org_id)` per rij wordt aangeroepen; zonder die rijcontrole 24 ms.

## Besluit
`public.metric_series(p_org, p_metrics, p_from, p_bucket, p_component)`: security definer, controleert lidmaatschap één keer met dezelfde functie als het RLS-beleid (`app.is_member`) en geeft per tijdvak gemiddelde en totaal. Grenzen: tijdvak 1 min-1 dag, max. 1000 tijdvakken, max. 31 dagen, 1-4 meetwaarden. `anon` heeft geen execute.

## Gevolgen
- Gemeten (lokaal, 4× CPU-vertraging): DOM 4212 → ~665 elementen, HTML 523 → 128 kB, focusbare elementen 758 → 2, lange taken bij verversen van 5-6× (0,5-0,95 s) naar meestal 1× ~0,1 s. Query: 30 dagen 49 ms, 24 uur 16 ms.
- RLS is niet versoepeld: de functie geeft alleen geaggregeerde waarden van organisaties waarvan de aanroeper lid is. `supabase/tests/phase4_smoke.sql` controleert weigering voor niet-leden en de grenzen.
- Grafieken tonen geen herkomst per meetpunt meer op het dashboard; per apparaat kiezen kan nog via het apparaatfilter.
