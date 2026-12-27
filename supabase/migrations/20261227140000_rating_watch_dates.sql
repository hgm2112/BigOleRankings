-- Store multiple watched dates per user/media (manual history)
create table if not exists public.rating_watch_dates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_id uuid not null references public.media(id) on delete cascade,
  watched_on date not null,
  created_at timestamptz not null default now()
);

create index if not exists rating_watch_dates_user_media_idx
  on public.rating_watch_dates(user_id, media_id, watched_on desc, created_at desc);

alter table public.rating_watch_dates enable row level security;

drop policy if exists "Watch dates are viewable by authenticated users" on public.rating_watch_dates;
create policy "Watch dates are viewable by authenticated users" on public.rating_watch_dates
  for select using (auth.role() = 'authenticated');

drop policy if exists "Users can insert own watch dates" on public.rating_watch_dates;
create policy "Users can insert own watch dates" on public.rating_watch_dates
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users can delete own watch dates" on public.rating_watch_dates;
create policy "Users can delete own watch dates" on public.rating_watch_dates
  for delete using (auth.uid() = user_id);

grant select, insert, delete on public.rating_watch_dates to authenticated;
grant all on public.rating_watch_dates to service_role;

-- Backfill from existing single watched_on values
insert into public.rating_watch_dates (user_id, media_id, watched_on)
select r.user_id, r.media_id, r.watched_on
from public.ratings r
where r.watched_on is not null
  and not exists (
    select 1 from public.rating_watch_dates d
    where d.user_id = r.user_id and d.media_id = r.media_id and d.watched_on = r.watched_on
  );
