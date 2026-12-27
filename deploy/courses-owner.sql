-- Run after courses.sql. Safe to run again.
-- Lets owners unpublish courses, lets players rename themselves, limits each
-- account to 10 courses and 40 MB of encoded course data, and records whether
-- a time was run by day or night, on a phone or a computer, with its split times, distance and track.
-- Also counts visits and runs without identifying anyone.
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

-- Usage statistics: totals per day, never single visits. To count a person once a
-- day without storing who it was, the address and browser are hashed with a random
-- value. Both the hashes and that value are deleted when the next day starts.
create table if not exists orienteering.usage (
  day date not null, event text not null, course text not null, device text not null,
  night boolean not null, member boolean not null,
  total integer not null default 0, people integer not null default 0,
  primary key (day,event,course,device,night,member)
);
create table if not exists orienteering.usage_seen (day date not null, mark bytea not null, primary key (day,mark));
create table if not exists orienteering.usage_salt (day date primary key, salt uuid not null default gen_random_uuid());
-- Who may read the statistics. Add yourself in the SQL editor, see docs/privacy.md.
create table if not exists orienteering.admins (player uuid primary key references auth.users on delete cascade);
alter table orienteering.usage enable row level security;
alter table orienteering.usage_seen enable row level security;
alter table orienteering.usage_salt enable row level security;
alter table orienteering.admins enable row level security;

create or replace function public.log_event(event text,course text default '',device text default 'computer',
  night boolean default false,member boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  today date:=(now() at time zone 'Europe/Tallinn')::date;
  headers json:=nullif(current_setting('request.headers',true),'')::json;
  secret uuid;
  fresh boolean;
begin
  -- Only known values, so nobody can fill the table with invented ones.
  if event is null or event not in ('visit','studio','run','finish','map')
    or device is null or device not in ('phone','computer') or course is null then return; end if;
  if course not in ('','private') and not exists(select from orienteering.courses c where c.id=log_event.course) then return; end if;
  insert into orienteering.usage_salt(day) values(today) on conflict do nothing;
  if found then
    delete from orienteering.usage_salt s where s.day<today;
    delete from orienteering.usage_seen s where s.day<today;
  end if;
  select s.salt into secret from orienteering.usage_salt s where s.day=today;
  insert into orienteering.usage_seen(day,mark) values(today,sha256(convert_to(concat_ws('|',secret,
    split_part(headers->>'x-forwarded-for',',',1),headers->>'user-agent',event,course),'UTF8'))) on conflict do nothing;
  fresh:=found;
  insert into orienteering.usage as u(day,event,course,device,night,member,total,people)
  values(today,log_event.event,log_event.course,log_event.device,coalesce(log_event.night,false),coalesce(log_event.member,false),1,fresh::int)
  on conflict on constraint usage_pkey do update set total=u.total+1,people=u.people+fresh::int;
end;
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from orienteering.admins a where a.player=auth.uid());
$$;

-- Null for everyone who is not an administrator. period: days up to and including today.
drop function if exists public.usage_report();
create or replace function public.usage_report(period int default 30) returns jsonb
language sql stable security definer set search_path = '' as $$
  with recent as (select * from orienteering.usage u where u.day>(now() at time zone 'Europe/Tallinn')::date-least(greatest(period,1),366))
  select jsonb_build_object(
    'today',(now() at time zone 'Europe/Tallinn')::date,
    'accounts',(select count(*) from auth.users u where not coalesce(u.is_anonymous,false)),
    'players',(select count(distinct t.player) from orienteering.times t),
    'courses',(select count(*) from orienteering.courses c where c.owner_id is not null),
    'events',coalesce((select jsonb_object_agg(e.event,to_jsonb(e)-'event') from (select r.event,sum(r.total) total,sum(r.people) people,
      coalesce(sum(r.total) filter(where r.device='phone'),0) phone,coalesce(sum(r.total) filter(where r.member),0) member,
      coalesce(sum(r.total) filter(where r.night),0) night from recent r group by r.event) e),'{}'),
    'days',coalesce((select jsonb_agg(to_jsonb(d) order by d.day desc) from (select r.day,
      coalesce(sum(r.people) filter(where r.event='visit'),0) visitors,coalesce(sum(r.total) filter(where r.event='run'),0) runs,
      coalesce(sum(r.total) filter(where r.event='finish'),0) finishes from recent r group by r.day) d),'[]'),
    'played',coalesce((select jsonb_agg(to_jsonb(p) order by p.runs desc,p.name) from (select r.course,
      coalesce(c.name,case r.course when 'private' then 'Private maps' else 'Removed course' end) as name,
      coalesce(sum(r.total) filter(where r.event='run'),0) runs,coalesce(sum(r.people) filter(where r.event='run'),0) people,
      coalesce(sum(r.total) filter(where r.event='finish'),0) finishes,
      (select percentile_disc(0.5) within group(order by b.best) from (select min(t.elapsed) best
        from orienteering.times t where t.map_id=r.course group by t.player) b) typical
      from recent r left join orienteering.courses c on c.id=r.course where r.event in ('run','finish') group by r.course,c.name) p),'[]'))
  where public.is_admin();
$$;
revoke all on function public.log_event(text,text,text,boolean,boolean),public.usage_report(int),public.is_admin() from public,anon,authenticated;
grant execute on function public.log_event(text,text,text,boolean,boolean) to anon,authenticated;
grant execute on function public.usage_report(int),public.is_admin() to authenticated;

-- The nickname on the caller's saved times, for use on another device.
create or replace function public.my_nickname() returns text
language sql stable security definer set search_path = '' as $$
  select t.runner from orienteering.times t where t.player=auth.uid() limit 1;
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

-- Each player keeps a best time per device and for day and night. The device is empty
-- for times saved before this existed. A key cannot hold the null of night, so light
-- repeats it as text.
alter table orienteering.times add column if not exists device text not null default ''
  check (device in ('','phone','computer'));
alter table orienteering.times add column if not exists light text not null
  generated always as (case when night then 'night' when not night then 'day' else '' end) stored;
-- version: which version of the course a time was run on. Replacing a published course
-- raises it. The leaderboard shows all versions together and the site never shows the number.
-- legs_from: the first version with the present controls, whose leg times and routes still
-- fit the map.
alter table orienteering.courses add column if not exists version int not null default 1,
  add column if not exists legs_from int not null default 1;
alter table orienteering.times add column if not exists version int not null default 1;
alter table orienteering.times drop constraint if exists times_pkey, add primary key (map_id,player,version,device,light);

-- Puts a new version in the place of a published course. The ID, times and order stay.
-- version: what the new version will be, so two updates at once cannot mix.
create or replace function public.replace_course(course text,title text,metres int,flags int,preview text,content text,version int,moved boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or (auth.jwt()->'app_metadata'->>'provider') is distinct from 'google' then
    raise exception 'Sign in with Google';
  end if;
  if preview is null or content is null or metres is null or flags is null or moved is null or length(content)<20 then
    raise exception 'Invalid map';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  if (select coalesce(sum(octet_length(c.payload)),0) from orienteering.courses c where c.owner_id=auth.uid() and c.id<>course)
    +octet_length(content)>40000000 then
    raise exception 'Publishing limit reached. Unpublish a course first.';
  end if;
  -- The new version brings its own season and weather.
  update orienteering.courses c set name=trim(title),distance=metres,controls=flags,thumb=preview,payload=content,
      season=null,weather=null,version=replace_course.version,
      legs_from=case when moved then replace_course.version else c.legs_from end
    where c.id=course and c.owner_id=auth.uid() and c.version=replace_course.version-1;
  if not found then
    raise exception 'This map was changed or removed meanwhile. Reload the page.';
  end if;
end;
$$;

-- on_device: only times from a phone or a computer. at_night: only night or day.
-- Without them each player's best of all.
drop function if exists public.course_scores(text);
drop function if exists public.course_scores(text,text);
drop function if exists public.course_scores(text,text,boolean);
create function public.course_scores(course text,on_device text default null,at_night boolean default null)
returns table(runner text,elapsed int,night boolean,device text)
language sql stable security definer set search_path = '' as $$
  select b.runner,b.elapsed,b.night,b.device from (select distinct on (t.player) t.*
    from orienteering.times t where t.map_id=course and (on_device is null or t.device=on_device)
      and (at_night is null or t.night=at_night)
    order by t.player,t.elapsed,t.device desc) b
  order by b.elapsed,b.runner limit 50;
$$;

-- Null for times saved without them. Splits are milliseconds from the start to
-- each control and the finish. Distance is in metres. Everyone can
-- read a shared track. Tracks saved while the site called them private are not shared.
alter table orienteering.times
  add column if not exists splits int[],
  add column if not exists distance int,
  add column if not exists track text,
  add column if not exists shared boolean not null default false,
  add column if not exists saved timestamptz;
-- Hiding routes existed for a short while.
drop function if exists public.share_route(text,boolean);
drop table if exists orienteering.route_choices;

drop function if exists public.course_splits(text);
drop function if exists public.course_splits(text,text);
drop function if exists public.course_splits(text,text,boolean);
create function public.course_splits(course text,on_device text default null,at_night boolean default null)
returns table(runner text,elapsed int,splits int[],distance int,night boolean,mine boolean,shared boolean,device text)
language sql stable security definer set search_path = '' as $$
  -- shared is null for a run without a track.
  select b.runner,b.elapsed,b.splits,b.distance,b.night,coalesce(b.player=auth.uid(),false),
    case when b.track is not null then b.shared end,b.device from (select distinct on (t.player) t.*
    from orienteering.times t join orienteering.courses c on c.id=t.map_id
    where t.map_id=course and t.version>=c.legs_from and t.splits is not null and (on_device is null or t.device=on_device)
      and (at_night is null or t.night=at_night)
    order by t.player,t.elapsed,t.device desc) b
  order by b.elapsed,b.runner limit 500;
$$;

-- For pages loaded before course_route existed.
create or replace function public.my_track(course text) returns text
language sql stable security definer set search_path = '' as $$
  select t.track from orienteering.times t where t.map_id=course and t.player=auth.uid()
  order by t.elapsed limit 1;
$$;

-- A shared track or the caller's own, found by what the leaderboard shows.
create or replace function public.course_route(course text,runner text,elapsed int) returns text
language sql stable security definer set search_path = '' as $$
  select t.track from orienteering.times t where t.map_id=course and t.runner=course_route.runner
    and t.elapsed=course_route.elapsed and (t.shared or t.player=auth.uid()) and t.track is not null
  order by coalesce(t.player=auth.uid(),false) desc limit 1;
$$;

-- For administrators: the newest results, and tools against false times and rude names.
drop function if exists public.admin_results();
create function public.admin_results()
returns table(course text,title text,player uuid,runner text,elapsed int,night boolean,device text,light text,saved timestamptz,version int)
language sql stable security definer set search_path = '' as $$
  select t.map_id,c.name,t.player,t.runner,t.elapsed,t.night,t.device,t.light,t.saved,t.version
  from orienteering.times t join orienteering.courses c on c.id=t.map_id where public.is_admin()
  order by t.saved desc nulls last,t.elapsed limit 1000;
$$;
drop function if exists public.admin_delete_result(text,uuid,text,text);
create or replace function public.admin_delete_result(course text,player uuid,device text,light text,version int default 1) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can do this'; end if;
  delete from orienteering.times t where t.map_id=admin_delete_result.course and t.player=admin_delete_result.player
    and t.device=admin_delete_result.device and t.light=admin_delete_result.light and t.version=admin_delete_result.version;
end;
$$;
-- The order on the map browser. Courses nobody has placed come last, newest first.
alter table orienteering.courses add column if not exists position int;
-- season, weather: how the course looks in 3D. Null keeps what the map maker chose.
alter table orienteering.courses add column if not exists season text check (season in ('summer','autumn','winter'));
alter table orienteering.courses add column if not exists weather text check (weather in ('sunny','cloudy'));
drop function if exists public.course_list();
create function public.course_list()
returns table(id text,name text,distance int,controls int,thumb text,season text,weather text,version int)
language sql stable security definer set search_path = '' as $$
  select c.id,c.name,c.distance,c.controls,c.thumb,c.season,c.weather,c.version from orienteering.courses c
  where c.owner_id is not null order by c.position nulls last,c.created desc;
$$;
create or replace function public.admin_order_courses(ids text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can do this'; end if;
  -- Supabase refuses updates without a where clause when they come from the site.
  update orienteering.courses c set position=array_position(ids,c.id)
    where c.position is distinct from array_position(ids,c.id);
end;
$$;
create or replace function public.admin_set_season(course text,season text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can do this'; end if;
  update orienteering.courses c set season=nullif(admin_set_season.season,'') where c.id=course;
end;
$$;
create or replace function public.admin_set_weather(course text,weather text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can do this'; end if;
  update orienteering.courses c set weather=nullif(admin_set_weather.weather,'') where c.id=course;
end;
$$;
create or replace function public.admin_rename_player(player uuid,nickname text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can do this'; end if;
  if coalesce(length(trim(nickname)),0) not between 1 and 24 then
    raise exception 'Choose a name of 1 to 24 characters';
  end if;
  update orienteering.times t set runner=trim(nickname) where t.player=admin_rename_player.player;
end;
$$;

-- Only one version may exist, or calls with fewer arguments become ambiguous.
-- The defaults keep pages loaded before these changes working.
drop function if exists public.save_time(text,int,text);
drop function if exists public.save_time(text,int,text,boolean);
drop function if exists public.save_time(text,int,text,boolean,int[],int,text);
drop function if exists public.save_time(text,int,text,boolean,int[],int,text,boolean);
drop function if exists public.save_time(text,int,text,boolean,int[],int,text,boolean,text);
-- share: the page has told the player that others can see the route. version: the version of
-- the course that was run. It can be replaced during a run.
create or replace function public.save_time(course text,milliseconds int,nickname text,night boolean default null,
  splits int[] default null,distance int default null,track text default null,share boolean default false,device text default null,version int default 1)
returns int language plpgsql security definer set search_path = '' as $$
declare
  flags int;
  present int;
begin
  -- Players without an account get an anonymous one for their browser. It can save times,
  -- but publishing a course needs Google.
  if auth.uid() is null or (auth.jwt()->'app_metadata'->>'provider') is distinct from 'google'
    and coalesce((auth.jwt()->>'is_anonymous')::boolean,false) is false then
    raise exception 'Sign in first';
  end if;
  -- Unusable extras are dropped, so a fault in them never costs a player the time.
  select c.controls,c.version into flags,present from orienteering.courses c where c.id=course;
  version:=least(greatest(coalesce(version,1),1),present);
  -- An earlier version may have had other controls.
  if version<present then flags:=null; end if;
  if (array_ndims(splits)=1 and cardinality(splits)=coalesce(flags+1,cardinality(splits))
    and cardinality(splits)<=1999 and array_position(splits,null) is null
    and splits[1]>0 and splits[cardinality(splits)]=milliseconds
    and not exists(select from generate_series(2,cardinality(splits)) i where splits[i]<=splits[i-1])) is not true then
    splits:=null;
  end if;
  -- 24 hours at full speed is 1260 km.
  if distance not between 0 and 2000000 then
    distance:=null;
  end if;
  -- Base64 of gzip data, as written by encodeTrack in web/track.mjs.
  if device is null or device not in ('phone','computer') then
    device:='';
  end if;
  if length(track)>100000 or track !~ '^H4sI[A-Za-z0-9+/]+=*$' then
    track:=null;
  end if;
  insert into orienteering.times as t(map_id,player,runner,elapsed,night,splits,distance,track,device,saved,shared,version)
  values(course,auth.uid(),trim(nickname),milliseconds,save_time.night,save_time.splits,save_time.distance,save_time.track,save_time.device,now(),
    coalesce(save_time.share,false),coalesce(save_time.version,1))
  -- Everything about the run changes together, and only for a faster one.
  on conflict on constraint times_pkey do update
    set splits=case when excluded.elapsed<t.elapsed then excluded.splits else t.splits end,
        distance=case when excluded.elapsed<t.elapsed then excluded.distance else t.distance end,
        track=case when excluded.elapsed<t.elapsed then excluded.track else t.track end,
        saved=case when excluded.elapsed<t.elapsed then excluded.saved else t.saved end,
        shared=case when excluded.elapsed<t.elapsed then excluded.shared else t.shared end,
        elapsed=least(t.elapsed,excluded.elapsed),runner=excluded.runner;
  -- The best of all versions, as on the leaderboard.
  return (select min(t.elapsed) from orienteering.times t where t.map_id=course and t.player=auth.uid()
    and t.device=save_time.device and t.night is not distinct from save_time.night);
end;
$$;

revoke all on function public.save_time(text,int,text,boolean,int[],int,text,boolean,text,int) from public,anon,authenticated;
grant execute on function public.save_time(text,int,text,boolean,int[],int,text,boolean,text,int) to authenticated;
revoke all on function public.course_route(text,text,int) from public,anon,authenticated;
grant execute on function public.course_scores(text,text,boolean),public.course_splits(text,text,boolean),public.course_route(text,text,int) to anon,authenticated;
grant execute on function public.course_list() to anon,authenticated;
revoke all on function public.admin_set_season(text,text),public.admin_set_weather(text,text),public.admin_order_courses(text[]),public.admin_results(),public.admin_delete_result(text,uuid,text,text,int),public.admin_rename_player(uuid,text)
  from public,anon,authenticated;
grant execute on function public.admin_set_season(text,text),public.admin_set_weather(text,text),public.admin_order_courses(text[]),public.admin_results(),public.admin_delete_result(text,uuid,text,text,int),public.admin_rename_player(uuid,text)
  to authenticated;
revoke all on function public.my_courses(),public.my_nickname(),public.my_track(text),public.unpublish_course(text),public.rename_runner(text),
  public.publish_course(text,text,int,int,text,text),public.replace_course(text,text,int,int,text,text,int,boolean) from public,anon,authenticated;
grant execute on function public.my_courses(),public.my_nickname(),public.my_track(text),public.unpublish_course(text),public.rename_runner(text),
  public.publish_course(text,text,int,int,text,text),public.replace_course(text,text,int,int,text,text,int,boolean) to authenticated;
commit;
