-- Add watched_on date for backlog/older ratings
alter table public.ratings
  add column if not exists watched_on date;
