-- Run once in a new Supabase project, then run courses-owner.sql, which adds the other
-- functions. Only functions expose data.
begin;
create schema orienteering;
revoke all on schema orienteering from public, anon, authenticated;
create table orienteering.courses (
  id text primary key,
  owner_id uuid references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 70),
  distance integer check (distance between 0 and 10000000),
  controls integer check (controls between 0 and 1998),
  thumb text check (length(thumb) <= 400000),
  payload text check (length(payload) <= 12000000),
  created timestamptz not null default now()
);
create table orienteering.times (
  map_id text references orienteering.courses on delete cascade,
  player uuid references auth.users on delete cascade,
  runner text not null check (length(trim(runner)) between 1 and 24),
  elapsed integer not null check (elapsed between 1 and 86400000),
  primary key (map_id,player)
);
alter table orienteering.courses enable row level security;
alter table orienteering.times enable row level security;

create function public.course_data(course text) returns text
language sql stable security definer set search_path = '' as $$
  select payload from orienteering.courses where id=course;
$$;

grant execute on function public.course_data(text) to anon,authenticated;
commit;
