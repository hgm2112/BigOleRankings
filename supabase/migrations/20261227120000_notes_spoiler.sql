-- Add spoiler flag for rating notes
alter table public.ratings
  add column if not exists notes_spoiler boolean not null default false;
