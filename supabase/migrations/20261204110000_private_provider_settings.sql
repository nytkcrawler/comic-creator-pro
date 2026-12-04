-- Encrypted per-user provider credentials for the personal Comic Creator Pro Control Room.
create table if not exists public.private_app_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  encrypted_settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.private_app_settings enable row level security;
drop policy if exists "Users can access their own encrypted app settings" on public.private_app_settings;
create policy "Users can access their own encrypted app settings"
  on public.private_app_settings for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.private_app_settings from anon, public;
grant select, insert, update, delete on public.private_app_settings to authenticated;
