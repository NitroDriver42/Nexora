-- Beheer van sleutels en apparaatkoppelingen alleen voor ingelogde gebruikers (ADR 0024).
-- 20261213000000 trok de rechten in "from public", maar Supabase geeft anon een eigen recht op nieuwe functies.
-- De functies weigerden anon al zelf (app.assert_admin, 42501); dit haalt ook het recht om ze aan te roepen weg.
-- Alleen rechten; geen tabellen, kolommen of gegevens.
revoke execute on function
  public.create_integration_key(uuid, text, integer),
  public.revoke_integration_key(uuid, uuid),
  public.create_enrollment_token(uuid, uuid, integer),
  public.revoke_enrollment_token(uuid, uuid),
  public.revoke_device_credential(uuid, uuid)
from anon;

-- Terugdraaien: grant execute on function <dezelfde vijf> to anon;
