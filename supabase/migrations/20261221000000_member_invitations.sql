-- Accounts uitnodigen zonder openbare registratie (ADR 0023).
-- Het account zelf maakt de server aan via de beheer-API van Supabase (alleen na deze rolcontrole); de database
-- koppelt het lidmaatschap en blijft de eindgrens voor wie dat mag.

-- 1. Een lid toevoegen overschrijft een bestaand lid niet meer stil, en meldt met vaste foutcodes:
--    P0002: er is nog geen account met dit e-mailadres (de server maakt dan een uitnodiging);
--    23505: het account is al lid (de rol wijzig je in de ledenlijst).
create or replace function public.add_member_by_email(p_org uuid, p_email text, p_role public.member_role)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not app.has_role(p_org, '{admin}') then raise exception 'Alleen beheerders mogen leden toevoegen'; end if;
  select id into v from auth.users where lower(email) = lower(trim(p_email));
  if v is null then raise exception 'Er is nog geen account met dit e-mailadres.' using errcode = 'P0002'; end if;
  if exists (select 1 from public.memberships m where m.org_id = p_org and m.user_id = v) then
    raise exception 'Dit account is al lid van de organisatie. Wijzig de rol in de ledenlijst.' using errcode = '23505';
  end if;
  insert into public.memberships (org_id, user_id, role) values (p_org, v, p_role);
end $$;

-- 2. De ledenlijst met e-mailadres en inlogstand, alleen voor beheerders van de organisatie.
--    profiles bevat bewust geen e-mailadres; dit is de enige plek waar de app het van een ander ziet.
create function public.org_member_accounts(p_org uuid)
returns table (user_id uuid, email text, full_name text, role public.member_role, member_since timestamptz, invited_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_role(p_org, '{admin}') then raise exception 'Alleen beheerders zien de accountgegevens van leden'; end if;
  return query
    select m.user_id, u.email::text, p.full_name, m.role, m.created_at, u.invited_at, u.last_sign_in_at
    from public.memberships m
    join auth.users u on u.id = m.user_id
    left join public.profiles p on p.id = m.user_id
    where m.org_id = p_org
    order by m.created_at;
end $$;
revoke all on function public.org_member_accounts(uuid) from public, anon;
grant execute on function public.org_member_accounts(uuid) to authenticated;

-- Terugdraaien:
--   drop function public.org_member_accounts(uuid);
--   en add_member_by_email terugzetten naar de versie in 20260101000000_nexora_schema.sql
--   (die overschrijft de rol van een bestaand lid).
