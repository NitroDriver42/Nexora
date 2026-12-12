-- Thema Windows Vista Aero (ADR 0020): een vierde waarde voor profiles.theme_mode.
-- Alleen de check-constraint wordt verruimd. Geen enkele rij, kolom of policy verandert,
-- en het bestaande beleid profiles_update (alleen het eigen profiel) blijft gelden.
alter table public.profiles drop constraint profiles_theme_mode_check;
alter table public.profiles
  add constraint profiles_theme_mode_check check (theme_mode in ('system', 'light', 'dark', 'vista'));

-- Terugdraaien (handmatig, alleen als nodig):
--   update public.profiles set theme_mode = 'system' where theme_mode = 'vista';
--   alter table public.profiles drop constraint profiles_theme_mode_check;
--   alter table public.profiles add constraint profiles_theme_mode_check check (theme_mode in ('system', 'light', 'dark'));
