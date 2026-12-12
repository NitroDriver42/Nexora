-- Rooktest taalkeuze (ADR 0021): standaard 'nl', 'en' toegestaan, andere waarden niet, alleen het eigen profiel.
begin;

insert into auth.users (id, email) values
  ('f6000000-0000-4000-8000-0000000000e1', 'taal-a@test.nl'),
  ('f6000000-0000-4000-8000-0000000000e2', 'taal-b@test.nl');

do $$
begin
  assert (select locale from public.profiles where id = 'f6000000-0000-4000-8000-0000000000e1') = 'nl', 'nieuw profiel begint in het Nederlands';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-8000-0000000000e1', true);
update public.profiles set locale = 'en' where id = 'f6000000-0000-4000-8000-0000000000e1';
-- Het profiel van een ander mag niet veranderen (RLS: 0 rijen).
update public.profiles set locale = 'en' where id = 'f6000000-0000-4000-8000-0000000000e2';
reset role;

do $$
begin
  assert (select locale from public.profiles where id = 'f6000000-0000-4000-8000-0000000000e1') = 'en', 'en opgeslagen in het eigen profiel';
  assert (select locale from public.profiles where id = 'f6000000-0000-4000-8000-0000000000e2') = 'nl', 'profiel van een ander ongewijzigd';
end $$;

do $$
declare v_bad text;
begin
  foreach v_bad in array array['de', 'EN', 'en-GB', ''] loop
    begin
      update public.profiles set locale = v_bad where id = 'f6000000-0000-4000-8000-0000000000e1';
      assert false, format('ongeldige taal %L geweigerd', v_bad);
    exception when check_violation then null;
    end;
  end loop;
  assert (select locale from public.profiles where id = 'f6000000-0000-4000-8000-0000000000e1') = 'en', 'ongeldige waarden veranderen niets';
end $$;

rollback;
