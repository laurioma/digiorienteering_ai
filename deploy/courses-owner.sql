-- Run after courses.sql. Safe to run again.
-- Lets owners unpublish courses, lets players rename themselves, limits each
-- account to 10 courses and 40 MB of encoded course data, and records whether
-- a time was run by day or night.
begin;

create or replace function public.my_courses() returns table(id text)
language sql stable security definer set search_path = '' as $$
  select c.id from orienteering.courses c where c.owner_id=auth.uid();
$$;

create or replace function public.unpublish_course(course text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Times for the course are removed by the foreign key cascade.
  delete from orienteering.courses where id=course and owner_id=auth.uid();
  if not found then
    raise exception 'Only the owner can unpublish this course';
  end if;
end;
$$;

create or replace function public.rename_runner(nickname text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in with Google';
  end if;
  -- Without times to update, the table constraint alone would accept any name.
  if coalesce(length(trim(nickname)),0) not between 1 and 24 then
    raise exception 'Choose a nickname of 1 to 24 characters';
  end if;
  update orienteering.times set runner=trim(nickname) where player=auth.uid();
end;
$$;

create or replace function public.publish_course(course text,title text,metres int,flags int,preview text,content text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  published int;
  stored bigint;
begin
  if auth.uid() is null or (auth.jwt()->'app_metadata'->>'provider') is distinct from 'google' then
    raise exception 'Sign in with Google';
  end if;
  if course::uuid::text <> course or preview is null or content is null
    or metres is null or flags is null or length(content)<20 then
    raise exception 'Invalid map';
  end if;
  -- Serialize publishing per account so parallel requests cannot pass the limit.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  select count(*),coalesce(sum(octet_length(payload)),0) into published,stored
  from orienteering.courses where owner_id=auth.uid();
  if published>=10 or stored+octet_length(content)>40000000 then
    raise exception 'Publishing limit reached. Unpublish a course first.';
  end if;
  insert into orienteering.courses(id,owner_id,name,distance,controls,thumb,payload)
  values(course,auth.uid(),trim(title),metres,flags,preview,content);
end;
$$;

-- Null for times saved before this column existed.
alter table orienteering.times add column if not exists night boolean;

drop function if exists public.course_scores(text);
create function public.course_scores(course text) returns table(runner text,elapsed int,night boolean)
language sql stable security definer set search_path = '' as $$
  select t.runner,t.elapsed,t.night from orienteering.times t where t.map_id=course
  order by t.elapsed,t.runner limit 50;
$$;

-- The default keeps pages loaded before this change working.
drop function if exists public.save_time(text,int,text);
create or replace function public.save_time(course text,milliseconds int,nickname text,night boolean default null)
returns int language plpgsql security definer set search_path = '' as $$
declare best int;
begin
  if auth.uid() is null or (auth.jwt()->'app_metadata'->>'provider') is distinct from 'google' then
    raise exception 'Sign in with Google';
  end if;
  insert into orienteering.times as t(map_id,player,runner,elapsed,night)
  values(course,auth.uid(),trim(nickname),milliseconds,save_time.night)
  on conflict(map_id,player) do update
    set night=case when excluded.elapsed<t.elapsed then excluded.night else t.night end,
        elapsed=least(t.elapsed,excluded.elapsed),runner=excluded.runner
  returning t.elapsed into best;
  return best;
end;
$$;

revoke all on function public.save_time(text,int,text,boolean) from public,anon,authenticated;
grant execute on function public.save_time(text,int,text,boolean) to authenticated;
grant execute on function public.course_scores(text) to anon,authenticated;
revoke all on function public.my_courses(),public.unpublish_course(text),public.rename_runner(text),
  public.publish_course(text,text,int,int,text,text) from public,anon,authenticated;
grant execute on function public.my_courses(),public.unpublish_course(text),public.rename_runner(text),
  public.publish_course(text,text,int,int,text,text) to authenticated;
commit;
