-- Persistent story, episode and storyboard planning for multi-page comics.
create table if not exists public.comic_series (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  premise text not null default '',
  genre text not null default 'Fantasy',
  character_set_id uuid references public.character_sets(id) on delete set null,
  status text not null default 'active' check (status in ('active','completed','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists comic_series_user_updated_idx on public.comic_series(user_id, updated_at desc);
alter table public.comic_series enable row level security;
create policy "Users manage their own comic series" on public.comic_series for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.comic_series to authenticated;

create table if not exists public.comic_episodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  series_id uuid not null references public.comic_series(id) on delete cascade,
  episode_number integer not null check (episode_number >= 1),
  title text not null check (char_length(title) between 1 and 120),
  synopsis text not null default '',
  page_count integer not null default 1 check (page_count between 1 and 100),
  status text not null default 'planning' check (status in ('planning','in_progress','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint comic_episodes_series_number_unique unique(series_id, episode_number)
);
create index if not exists comic_episodes_user_series_idx on public.comic_episodes(user_id, series_id, episode_number);
alter table public.comic_episodes enable row level security;
create policy "Users manage their own comic episodes" on public.comic_episodes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.comic_episodes to authenticated;

create table if not exists public.comic_story_pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  episode_id uuid not null references public.comic_episodes(id) on delete cascade,
  page_number integer not null check (page_number between 1 and 100),
  title text not null default '',
  scene text not null default '',
  dialogue text not null default '',
  panel_plan jsonb not null default '{}'::jsonb,
  generation_config jsonb not null default '{}'::jsonb,
  comic_id uuid references public.comics(id) on delete set null,
  status text not null default 'planned' check (status in ('planned','generating','generated','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint comic_story_pages_episode_number_unique unique(episode_id, page_number)
);
create index if not exists comic_story_pages_user_episode_idx on public.comic_story_pages(user_id, episode_id, page_number);
alter table public.comic_story_pages enable row level security;
create policy "Users manage their own story pages" on public.comic_story_pages for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.comic_story_pages to authenticated;

create or replace function public.set_comic_story_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists comic_series_updated_at on public.comic_series;
create trigger comic_series_updated_at before update on public.comic_series
for each row execute function public.set_comic_story_updated_at();
drop trigger if exists comic_episodes_updated_at on public.comic_episodes;
create trigger comic_episodes_updated_at before update on public.comic_episodes
for each row execute function public.set_comic_story_updated_at();
drop trigger if exists comic_story_pages_updated_at on public.comic_story_pages;
create trigger comic_story_pages_updated_at before update on public.comic_story_pages
for each row execute function public.set_comic_story_updated_at();


-- Keep cross-record validation helpers outside the exposed public schema.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Enforce ownership across linked records, not just on each row independently.
create or replace function private.validate_comic_series_links()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.character_set_id is not null and not exists (
    select 1 from public.character_sets where id = new.character_set_id and user_id = new.user_id
  ) then
    raise exception 'Character setup must belong to the same user as the series';
  end if;
  return new;
end;
$$;
drop trigger if exists comic_series_validate_links on public.comic_series;
create trigger comic_series_validate_links before insert or update on public.comic_series
for each row execute function private.validate_comic_series_links();

create or replace function private.validate_comic_episode_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.comic_series where id = new.series_id and user_id = new.user_id
  ) then
    raise exception 'Episode series must belong to the same user';
  end if;
  return new;
end;
$$;
drop trigger if exists comic_episodes_validate_owner on public.comic_episodes;
create trigger comic_episodes_validate_owner before insert or update on public.comic_episodes
for each row execute function private.validate_comic_episode_owner();

create or replace function private.validate_comic_story_page_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.comic_episodes where id = new.episode_id and user_id = new.user_id
  ) then
    raise exception 'Storyboard episode must belong to the same user';
  end if;
  if new.comic_id is not null and not exists (
    select 1 from public.comics where id = new.comic_id and user_id = new.user_id
  ) then
    raise exception 'Linked comic must belong to the same user';
  end if;
  return new;
end;
$$;
drop trigger if exists comic_story_pages_validate_owner on public.comic_story_pages;
create trigger comic_story_pages_validate_owner before insert or update on public.comic_story_pages
for each row execute function private.validate_comic_story_page_owner();

revoke all on function private.validate_comic_series_links() from public, anon, authenticated;
revoke all on function private.validate_comic_episode_owner() from public, anon, authenticated;
revoke all on function private.validate_comic_story_page_owner() from public, anon, authenticated;
