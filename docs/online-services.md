# Course sharing and leaderboards

[Architecture](architecture.md) · [Hosting setup](../deploy/README.md) · [Open work](../TODO.md)

## Deployment status

Checked on 27 December 2026: Google sign-in is enabled and the current
[courses-owner.sql](../deploy/courses-owner.sql) is installed. Courses have been
published and unpublished, and a time has been saved, on the live site. Guests
can read courses, scores and leg times, and their writes are refused. Anonymous
sign-in is on. Saved times have leg times, day or night, and phone or computer. Name
changes were tested with a mock only.

## User flow

1. Anyone can browse and run a public course. **On this device** identifies
   a private IndexedDB snapshot. It has no shared leaderboard.
2. **Publish map** requires signing in with Google and confirmation that the course,
   location and map image can be shared. After a successful upload, the
   local snapshot is removed. Retain the editable session separately.
3. Saving a time needs only a name. After the first finish on a public course the
   page asks for one of 1–24 characters, once per visit. **Save my time** stays in
   the result. Later finishes in the same browser are saved at once under that name.
4. Behind the name, Supabase gives the browser an anonymous account, kept in local
   storage. It lets only this browser improve or rename its times. Clearing the
   site's data, or using another browser, starts a new player, and the old times
   stay. Names are not unique and are not checked. If saving fails, the result says
   so and can be sent again. A signed-in player's times belong to the Google account,
   and the name comes along to other devices. Times saved before signing in stay with
   the anonymous account.

   If anonymous accounts are switched off, the finish waits in session storage while
   the player signs in with Google. If storage is full, it leaves out the track, then
   the leg times and distance. It expires after one hour.
5. The board shows the fastest 50 personal bests for that course. Two menus limit
   it, and the leg comparison, to phones or computers and to day or night. A run with touch controls
   counts as a phone, also on a tablet. The public
   response exposes nicknames, times, day or night, leg times and distance.
   Google names and emails are not required as leaderboard labels.
6. **Change name** updates the player's name on every board. The browser
   remembers the new name.
7. **Update map** appears on the owner's public courses. It opens Fieldwork, downloads
   the same area again and puts the course, season and weather back. Saving makes a
   private map to try. **Replace published map** then puts it in the place of the public
   one, which keeps its link, order and times.
8. **Unpublish** appears on the owner's public courses. After confirmation,
   the browser saves a private copy, then deletes the public course and its
   leaderboard permanently. If deletion fails, the course stays public.
   Publishing the private copy again starts an empty board.

## What is stored

For each player and course the database keeps the fastest run on each device by day
and by night: nickname, time, phone or computer, day or night, the time at every control, distance and the timed track. A
faster run replaces all of it. If it arrives without leg times, for example from
a page opened before the update, the old ones are removed.

Everyone, signed in or not, can read the nickname, time, day or night, leg
times and distance. They can also read the track. Tracks saved before
27 December 2026, or from a page that did not say others can see them, stay
hidden. People with access to the Supabase project can. Unpublishing a course
deletes all of its runs.

Each time also has the version of the course it was run on, which goes up when the
course is replaced. The site does not show it: the leaderboard has all times together,
although new versions can have harder forest. A run that started before a replacement is
stored with the version that was run. If the replacement moved the start or a control,
earlier runs keep their times but their legs and routes can no longer be analysed.

## Comparing legs

After a finish the map browser shows each leg with its rank, the difference
from the winner on that leg, the time so far and the place at that control.
Guests see it before saving. A player with a saved run also sees it on later visits.
[splits.mjs](../web/splits.mjs) contains the calculations.

- The comparison covers runs with leg times for the same number of controls, up
  to the fastest 500. Older times on the leaderboard have none. If the fastest
  time is one of them, the page says who is compared instead.
- The player's current run replaces their stored one. Ties share a place.
- A player who leads is compared with the next fastest.
- The percentage compares the distance run with straight lines between controls.

**Analyse the run on the map** opens the full comparison for the finished or
stored run ([review.mjs](../web/review.mjs)). Choosing a row on the leaderboard opens
it for that runner, also for visitors without a run of their own:

- The table adds the total behind the winner at each control, the speed along the
  straight line, the time won or lost against the player's own average speed, and
  the detour on each leg. The last one needs the track.
- The average is all straight lines divided by the total time. Up to three legs
  that lost most, and over 5%, are marked red in the table and on the route.
  The ground counts too: a leg through marsh or thick forest is slower for everyone, which
  the winner column shows.
- The compared runner's shared track is drawn in yellow. Tracks from the database
  are checked for size, order and position before they are drawn.
- Choosing a leg zooms the map to it. The map drags, pinches and scrolls.
- The graph shows the time behind the winner for the player and up to five others.

## Slow or unavailable backend

Courses saved on the device appear immediately and can be run while
online courses load. After 8 seconds without an answer, a notice appears.
Late results do not move a course the player has selected or is running. A
shared `?map=` link opens when the list arrives. Until then its address is
kept unless the player chooses another course. A finish or publish request
waiting for sign-in is kept until the course list has loaded. A waiting finish
still expires after one hour.

## Database contract

[home.mjs](../web/home.mjs) uses the Supabase client with PKCE. The
[SQL migration](../deploy/courses.sql) places tables in the `orienteering`
schema with row-level security enabled. [courses-owner.sql](../deploy/courses-owner.sql)
adds the owner functions and publishing limits. The site calls these functions.

| Function | Caller | Result |
|---|---|---|
| `course_list` | Anyone | Published course summaries and thumbnails, in the administrator's order, then newest first, and the season and weather if an administrator set them |
| `course_data` | Anyone | Encoded compressed course payload for the chosen ID |
| `course_scores` | Anyone | Each player's best time with nickname, day or night, and phone or computer. `on_device` and `at_night` limit it |
| `publish_course` | Google-authenticated player | Insert a new snapshot owned by the account |
| `course_splits` | Anyone | Up to 500 fastest runs with leg times: nickname, time, leg times, distance, day or night, phone or computer, whether the run is the caller's own and whether its track is shared. `on_device` and `at_night` work here too |
| `save_time` | Anonymous or Google-authenticated player | Keep the fastest run for the course, account, device, and day or night, with day or night, leg times, distance and track |
| `my_nickname` | Signed-in player | The nickname on the account's saved times |
| `log_event` | Anyone | Add one to the daily totals. See [privacy](privacy.md) |
| `is_admin` | Signed-in player | Whether the account is an administrator |
| `usage_report` | Administrator | Totals for the last `period` days, 30 by default. Empty for everyone else |
| `admin_results` | Administrator | The newest 1000 results on all courses. Empty for everyone else |
| `admin_set_season`, `admin_set_weather` | Administrator | Set how a course looks in 3D, or empty for what the map maker chose |
| `admin_order_courses` | Administrator | Store the order of all courses |
| `admin_delete_result` | Administrator | Delete one result |
| `admin_rename_player` | Administrator | Change the name on all times of a player |
| `course_route` | Anyone | A shared track or the caller's own, found by course, nickname and time |
| `my_track` | Signed-in player | The track of the own best run, for pages loaded before `course_route` existed |
| `my_courses` | Signed-in player | IDs of the account's published courses |
| `replace_course` | Course owner | Put a new version in the place of a published course. Refused if someone else replaced it meanwhile |
| `unpublish_course` | Course owner | Delete the course and all its times |
| `rename_runner` | Signed-in player | Change the nickname on all the account's times |

An account can publish 10 courses and 40 MB of encoded data in total. If
`my_courses` is missing (`PGRST202`), the site hides **Unpublish** and
**Change name**. Everything else keeps working, without account limits.

`save_time` accepts splits only if they increase, end at the elapsed time and
match the course's number of controls. Distance is limited to 2,000 km and the
track to 100,000 characters. An unusable value is stored as empty and the time
still counts. If the database lacks the newest version, the site retries without
sharing, then without these values, then without day or night. If `course_splits` is missing, players
see only their own legs.

The track is gzip data in base64. Positions are in decimetres and times in
tenths of a second, each stored as the difference from the previous point.
`encodeTrack` and `decodeTrack` in [track.mjs](../web/track.mjs) define it.

The map browser lists only published courses and courses saved on the device.
Databases created before 27 December 2026 also contain an unused `nomme-v1` row.
A different route should be published as a new course so the old board remains
meaningful. Use **Update map** for fresh map data under the same route.
Times are client-reported. Identity and database checks cannot prove a
player completed a run legitimately.

## Enabling and testing sign-in

- In Supabase, open **Authentication**, then **Sign In / Providers**, and turn on
  **Allow anonymous sign-ins**. Supabase limits new anonymous accounts per network
  address and hour. Raise the limit under **Rate Limits** before an event where many
  people share one network.
- Create a Google web OAuth client. Register the callback shown by Supabase
  for this project, `https://sxkxjdkxcenhxagwqdmu.supabase.co/auth/v1/callback`.
  Enter the client ID and secret in the Supabase Google provider settings.
- Verify the Supabase site URL and redirect allowlist include the game
  homepage `https://digiorienteering.net/`. The old github.io address redirects there. Allow
  `http://127.0.0.1:5181/` separately for local tests.
- Pages uses a public project URL and publishable key with repository variable
  overrides. Local builds read `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`
  at build time. Keep privileged keys, client secrets and database passwords
  out of source control, frontend bundles and screenshots.
- In a clean browser, test guest play, saving with a name, nickname
  selection, a slower second run, sign-out and a different map. Check that
  publishing stays blocked for guests and published data loads in a second profile.
  Then change the nickname and unpublish a disposable course.
- After `npm run studio`, run `python web/test-online.py` for the mocked backend
  test. It needs Playwright. `CHROMIUM` can point to an installed browser.

## Diagnosing messages

| Message | Check |
|---|---|
| Private course | Confirm the selected card is a local snapshot. Publish only with permission. |
| Online scores are currently unavailable | Check that both public build variables were supplied. Rebuild and reload. |
| Saving a time leads to Google | Turn on **Allow anonymous sign-ins**. |
| Your time is not saved yet. Sign in with Google | Run the current `courses-owner.sql`. |
| Your time is not saved yet. Request rate limit reached | Many new players on one network. Try again later or raise the limit. |
| Google sign-in is not enabled yet | Check the provider settings and the Auth settings request. |
| Online courses are not responding | Check the Supabase project status and the `course_list` request. Local courses still run. |
| Publishing limit reached | The account has 10 courses or would exceed 40 MB. Unpublish one first. |
| Times have no Phone or Computer label | They were saved before `courses-owner.sql` was updated. They count only under **All devices**. |
| Times have no Day or Night label | They were saved before `courses-owner.sql` was run. |
| Only own legs are shown | Run the current `courses-owner.sql`. Other runners appear after they save a faster time. |
| This map was changed or removed meanwhile | The map was replaced or unpublished elsewhere. Reload the page. |
| No **Unpublish** or **Change name** when signed in | Run `courses-owner.sql`. Unpublish appears only on courses the account owns. |
| No **Admin** button | Run `courses-owner.sql`, [add your account](privacy.md#reading-the-statistics), sign in and reload. |
| No weather list on the admin page | Run the current `courses-owner.sql`. |
| The route of this run is not available | Run the current `courses-owner.sql`. Runs saved without a track have no route. |
| No times yet | A successful leaderboard query returned no scores for that course. |
