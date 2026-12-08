# Automatisering

NEXORA-automatisering werkt uitsluitend binnen de eigen database. Een regel kan een voorstel maken
of een veilige interne vervolgactie vastleggen; er worden nooit servers, firewalls of cloudaccounts
aangestuurd.

## Standaardregels

- Geen eigenaar: voorstel om `IT-beheer` als eigenaar te registreren.
- Verouderde software: voorstel om onderhoud te plannen en een upgraderisico vast te leggen.
- Certificaat binnen de waarschuwingsgrens: automatisch intern opvolgrisico.
- Mogelijke single point of failure: automatisch intern opvolgrisico voor redundantie.
- Gesimuleerd ontdekt apparaat: voorstel om het in de inventaris op te nemen.

Beheerders kunnen regels uitvoeren, de gesimuleerde scan starten en voorstellen goedkeuren of
afwijzen. Engineers en viewers kunnen de status zien, maar geen beslissingen nemen. Alle mutaties
komen in de auditlog terecht.

## Testen

Na `supabase db reset`:

```bash
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/automation_smoke.sql
```

Een geslaagde test eindigt met `ROLLBACK` zonder fout.
