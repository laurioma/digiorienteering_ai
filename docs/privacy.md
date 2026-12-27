# What the site counts and stores

This page describes what the code does. It is not legal advice.

## Counted for everyone

The published site counts five events: opening the homepage, opening Fieldwork,
starting a run, finishing a run and saving a map. Each adds one to a total for:

- the day
- the course. Maps saved only on the device are counted together as private
  maps, without their name, place or content.
- phone or computer
- day or night running
- signed in with Google or not

No cookie or identifier is set for this. To count a person once a day, the
database combines the network address, the browser's name, the event and the
course with a random value and stores only the resulting hash. The first event
of the next day deletes the hashes and the random value. The totals remain.

Supabase and GitHub Pages receive network addresses like any web host and keep
their own logs.

Browsers that send Global Privacy Control or Do Not Track are not counted. Local
builds and exported games never count anything.

## Stored with a saved time

Saving a time needs only a name. The database stores the name, time, when it
was saved, phone or computer, day or night, leg times, distance and the track run on the virtual map.
The browser remembers the name and the key of an anonymous account, which holds no
e-mail address or profile. Later finishes in that browser are saved automatically.

Signing in with Google is needed only to publish maps. It creates an account in
Supabase with the e-mail address and the profile details Google provides.

Everyone can see all of these. Only the best run on
each course is kept, separately for phone and
computer and for day and night.

Tracks saved before 27 December 2026 stay hidden, because the site then said that
others could not see them. A new best run replaces them.

A published course is public until its owner unpublishes it, which also deletes
its times.

## Reading the statistics

An administrator sees **Admin** at the top of the homepage, or opens `/admin/` and
signs in there. It is a page with the
statistics and the results, where a false time can be deleted and a rude name changed. It
also sets the order of the maps, and the season and weather of each.
The database checks the account for every request. After running
[courses-owner.sql](../deploy/courses-owner.sql), add yourself in the Supabase
SQL editor with the e-mail address you sign in with:

~~~sql
insert into orienteering.admins
select id from auth.users where email = 'you@example.com';
~~~

Visitors and runners are counted per day and added up, so someone who plays on
three days counts three times. People sharing a network and the same browser
version count as one. Counts come from browsers and can be inflated on purpose.
