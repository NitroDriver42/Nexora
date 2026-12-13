-- Rooktest leden toevoegen (ADR 0023): alleen beheerders, vaste foutcodes, geen stille rolwijziging,
-- en de ledenlijst met e-mailadres alleen voor beheerders.
begin;

insert into auth.users (id, email) values
  ('f7000000-0000-4000-8000-0000000000a1', 'beheer@uitnodig.test'),
  ('f7000000-0000-4000-8000-0000000000b2', 'Lezer@Uitnodig.test'),
  ('f7000000-0000-4000-8000-0000000000c3', 'buiten@uitnodig.test');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7000000-0000-4000-8000-0000000000a1', true);
create temp table t_org on commit drop as select public.create_organization('Uitnodig BV') as id;
grant select on t_org to authenticated;

do $$
declare v_org uuid := (select id from t_org);
begin
  -- Onbekend e-mailadres: P0002, zodat de server weet dat er een uitnodiging nodig is.
  begin
    perform public.add_member_by_email(v_org, 'niemand@uitnodig.test', 'viewer');
    assert false, 'onbekend adres geweigerd';
  exception when sqlstate 'P0002' then null;
  end;
  -- Bestaand account, ander hoofdlettergebruik en spaties: wordt lid met de gekozen rol.
  perform public.add_member_by_email(v_org, '  lezer@uitnodig.TEST ', 'viewer');
  assert (select role from public.memberships where org_id = v_org and user_id = 'f7000000-0000-4000-8000-0000000000b2') = 'viewer', 'lid toegevoegd';
  -- Nogmaals toevoegen met een andere rol: 23505, de rol blijft staan.
  begin
    perform public.add_member_by_email(v_org, 'lezer@uitnodig.test', 'admin');
    assert false, 'dubbel lid geweigerd';
  exception when unique_violation then null;
  end;
  assert (select role from public.memberships where org_id = v_org and user_id = 'f7000000-0000-4000-8000-0000000000b2') = 'viewer', 'rol niet stil overschreven';
  -- De beheerder ziet e-mailadressen van de eigen leden.
  assert (select count(*) from public.org_member_accounts(v_org)) = 2, 'twee leden';
  assert (select email from public.org_member_accounts(v_org) where user_id = 'f7000000-0000-4000-8000-0000000000b2') = 'Lezer@Uitnodig.test', 'e-mailadres zichtbaar voor beheerder';
end $$;

-- Een lezer mag niets toevoegen en ziet geen e-mailadressen.
select set_config('request.jwt.claim.sub', 'f7000000-0000-4000-8000-0000000000b2', true);
do $$
declare v_org uuid := (select id from t_org);
begin
  begin
    perform public.add_member_by_email(v_org, 'buiten@uitnodig.test', 'admin');
    assert false, 'lezer mag geen leden toevoegen';
  exception when raise_exception then null;
  end;
  begin
    perform public.org_member_accounts(v_org);
    assert false, 'lezer ziet geen accountgegevens';
  exception when raise_exception then null;
  end;
  -- Zichzelf beheerder maken: RLS laat de rij niet zien om te wijzigen, de rol blijft viewer.
  update public.memberships set role = 'admin' where org_id = v_org and user_id = 'f7000000-0000-4000-8000-0000000000b2';
  -- Een tweede rij voor zichzelf als beheerder invoegen mag ook niet.
  begin
    insert into public.memberships (org_id, user_id, role) values (v_org, 'f7000000-0000-4000-8000-0000000000b2', 'admin');
    assert false, 'lezer mag zichzelf niet als beheerder invoegen';
  exception when insufficient_privilege or unique_violation then null;
  end;
  -- Iemand anders beheerder maken of de beheerder verwijderen ook niet.
  update public.memberships set role = 'viewer' where org_id = v_org and user_id = 'f7000000-0000-4000-8000-0000000000a1';
  delete from public.memberships where org_id = v_org and user_id = 'f7000000-0000-4000-8000-0000000000a1';
end $$;
reset role;
do $$
declare v_org uuid := (select id from t_org);
begin
  assert (select role from public.memberships where org_id = v_org and user_id = 'f7000000-0000-4000-8000-0000000000b2') = 'viewer', 'lezer is geen beheerder geworden';
  assert (select count(*) from public.memberships where org_id = v_org and user_id = 'f7000000-0000-4000-8000-0000000000b2') = 1, 'geen tweede lidmaatschap';
  assert (select role from public.memberships where org_id = v_org and user_id = 'f7000000-0000-4000-8000-0000000000a1') = 'admin', 'beheerder ongewijzigd';
end $$;
set local role authenticated;

-- Wie zelf een organisatie maakt, is daar beheerder, maar krijgt daarmee niets in een andere organisatie.
select set_config('request.jwt.claim.sub', 'f7000000-0000-4000-8000-0000000000c3', true);
create temp table t_eigen on commit drop as select public.create_organization('Eigen BV') as id;
grant select on t_eigen to authenticated;
do $$
begin
  assert app.has_role((select id from t_eigen), '{admin}'), 'beheerder van de eigen organisatie';
  assert not app.is_member((select id from t_org)), 'geen lid van een andere organisatie';
  begin
    perform public.add_member_by_email((select id from t_org), 'buiten@uitnodig.test', 'admin');
    assert false, 'zichzelf niet toevoegen aan een andere organisatie';
  exception when raise_exception then null;
  end;
end $$;

-- Iemand van buiten de organisatie ook niet.
select set_config('request.jwt.claim.sub', 'f7000000-0000-4000-8000-0000000000c3', true);
do $$
begin
  begin
    perform public.org_member_accounts((select id from t_org));
    assert false, 'buitenstaander ziet geen accountgegevens';
  exception when raise_exception then null;
  end;
end $$;
reset role;

-- Anoniem mag de functie niet eens aanroepen.
set local role anon;
do $$
begin
  perform public.org_member_accounts('00000000-0000-4000-8000-000000000000');
  assert false, 'anon geweigerd';
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;
