-- Taal van de interface per account (ADR 0021): Nederlands (standaard) of Engels.
-- Alleen een toevoeging; bestaande profielen krijgen 'nl' en zien dus niets veranderen.
alter table public.profiles
  add column locale text not null default 'nl'
  constraint profiles_locale_check check (locale in ('nl', 'en'));

-- Terugdraaien:
--   alter table public.profiles drop column locale;
