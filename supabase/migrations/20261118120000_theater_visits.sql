-- Theater visits + ticket proof (movies only, public, owner-managed)

alter table public.ratings
  add column if not exists theater_visit_count int not null default 0
  check (theater_visit_count >= 0);

create table if not exists public.rating_theater_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_id uuid not null references public.media(id) on delete cascade,
  slot int not null check (slot >= 1),
  image_path text not null,
  created_at timestamptz not null default now(),
  unique (user_id, media_id, slot)
);

create index if not exists rating_theater_tickets_user_media_idx
  on public.rating_theater_tickets (user_id, media_id);

alter table public.rating_theater_tickets enable row level security;

drop policy if exists "Theater tickets are viewable by all authenticated users" on public.rating_theater_tickets;
create policy "Theater tickets are viewable by all authenticated users"
  on public.rating_theater_tickets for select
  using (auth.role() = 'authenticated');

drop policy if exists "Users can insert their own theater tickets" on public.rating_theater_tickets;
create policy "Users can insert their own theater tickets"
  on public.rating_theater_tickets for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own theater tickets" on public.rating_theater_tickets;
create policy "Users can update their own theater tickets"
  on public.rating_theater_tickets for update
  using (auth.uid() = user_id);

drop policy if exists "Users can delete their own theater tickets" on public.rating_theater_tickets;
create policy "Users can delete their own theater tickets"
  on public.rating_theater_tickets for delete
  using (auth.uid() = user_id);

grant all on public.rating_theater_tickets to anon, authenticated, service_role;

-- Storage bucket for public ticket stub images.
insert into storage.buckets (id, name, public)
values ('ticket-stubs', 'ticket-stubs', true)
on conflict (id) do nothing;

-- Storage policies (bucket: ticket-stubs). Path convention: {user_id}/{media_id}/{filename}
drop policy if exists "Ticket stubs are publicly readable" on storage.objects;
create policy "Ticket stubs are publicly readable"
  on storage.objects for select
  using (bucket_id = 'ticket-stubs');

drop policy if exists "Users can upload their own ticket stubs" on storage.objects;
create policy "Users can upload their own ticket stubs"
  on storage.objects for insert
  with check (
    bucket_id = 'ticket-stubs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users can update their own ticket stubs" on storage.objects;
create policy "Users can update their own ticket stubs"
  on storage.objects for update
  using (
    bucket_id = 'ticket-stubs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users can delete their own ticket stubs" on storage.objects;
create policy "Users can delete their own ticket stubs"
  on storage.objects for delete
  using (
    bucket_id = 'ticket-stubs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
