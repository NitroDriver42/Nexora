-- Rooktest thema Windows Vista Aero (ADR 0020): 'vista' is toegestaan, andere waarden niet, alleen het eigen profiel.
begin;

insert into auth.users (id, email) values
  ('f5000000-0000-4000-8000-0000000000d1', 'vista-a@test.nl'),
  ('f5000000-0000-4000-8000-0000000000d2', 'vista-b@test.nl');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f5000000-0000-4000-8000-0000000000d1', true);
update public.profiles set theme_mode = 'vista' where id = 'f5000000-0000-4000-8000-0000000000d1';
-- Het profiel van een ander mag niet veranderen (RLS: 0 rijen).
update public.profiles set theme_mode = 'vista' where id = 'f5000000-0000-4000-8000-0000000000d2';
reset role;

do $$
begin
  assert (select theme_mode from public.profiles where id = 'f5000000-0000-4000-8000-0000000000d1') = 'vista', 'vista opgeslagen in het eigen profiel';
  assert (select theme_mode from public.profiles where id = 'f5000000-0000-4000-8000-0000000000d2') = 'system', 'profiel van een ander ongewijzigd';
end $$;

do $$
declare v_bad text;
begin
  foreach v_bad in array array['aero', 'frutiger', 'Vista', ''] loop
    begin
      update public.profiles set theme_mode = v_bad where id = 'f5000000-0000-4000-8000-0000000000d1';
      assert false, format('ongeldige modus %L geweigerd', v_bad);
    exception when check_violation then null;
    end;
  end loop;
  assert (select theme_mode from public.profiles where id = 'f5000000-0000-4000-8000-0000000000d1') = 'vista', 'ongeldige waarden veranderen niets';
end $$;

rollback;
