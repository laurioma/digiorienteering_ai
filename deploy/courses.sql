-- Run once in a new Supabase project. Only the RPCs expose data.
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
insert into orienteering.courses(id,name) values ('nomme-v1','Nõmme');
create table orienteering.times (
  map_id text references orienteering.courses on delete cascade,
  player uuid references auth.users on delete cascade,
  runner text not null check (length(trim(runner)) between 1 and 24),
  elapsed integer not null check (elapsed between 1 and 86400000),
  primary key (map_id,player)
);
alter table orienteering.courses enable row level security;
alter table orienteering.times enable row level security;

create function public.course_list()
returns table(id text,name text,distance int,controls int,thumb text)
language sql stable security definer set search_path = '' as $$
  select id,name,distance,controls,thumb from orienteering.courses
  where owner_id is not null order by created desc;
$$;

create function public.course_data(course text) returns text
language sql stable security definer set search_path = '' as $$
  select payload from orienteering.courses where id=course;
$$;

create function public.course_scores(course text) returns table(runner text,elapsed int)
language sql stable security definer set search_path = '' as $$
  select runner,elapsed from orienteering.times where map_id=course
  order by elapsed,runner limit 50;
$$;

create function public.publish_course(course text,title text,metres int,flags int,preview text,content text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or (auth.jwt()->'app_metadata'->>'provider') is distinct from 'google' then
    raise exception 'Sign in with Google';
  end if;
  if course::uuid::text <> course or preview is null or content is null
    or metres is null or flags is null or length(content)<20 then
    raise exception 'Invalid map';
  end if;
  insert into orienteering.courses(id,owner_id,name,distance,controls,thumb,payload)
  values(course,auth.uid(),trim(title),metres,flags,preview,content);
end;
$$;

create function public.save_time(course text,milliseconds int,nickname text)
returns int language plpgsql security definer set search_path = '' as $$
declare best int;
begin
  if auth.uid() is null or (auth.jwt()->'app_metadata'->>'provider') is distinct from 'google' then
    raise exception 'Sign in with Google';
  end if;
  insert into orienteering.times as t(map_id,player,runner,elapsed)
  values(course,auth.uid(),trim(nickname),milliseconds)
  on conflict(map_id,player) do update
    set elapsed=least(t.elapsed,excluded.elapsed),runner=excluded.runner
  returning elapsed into best;
  return best;
end;
$$;

revoke all on function public.publish_course(text,text,int,int,text,text),public.save_time(text,int,text) from public,anon,authenticated;
grant execute on function public.publish_course(text,text,int,int,text,text),public.save_time(text,int,text) to authenticated;
grant execute on function public.course_list(),public.course_scores(text),public.course_data(text) to anon,authenticated;
commit;
