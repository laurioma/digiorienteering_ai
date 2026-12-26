# Course sharing and leaderboards

[Architecture](architecture.md) · [Hosting setup](../deploy/README.md) · [Open work](../TODO.md)

## Deployment status

At the last verified deployment the Pages build could read Supabase courses
and scores. A guest score write was rejected. The database migration and
site URL were configured. Google sign-in was still disabled in production on
26 December 2026. [courses-owner.sql](../deploy/courses-owner.sql) must be run
on the existing database. Sign-in return, publishing, unpublishing and nickname
changes were tested with a mock. They still need live verification.

## User flow

1. Anyone can browse and run a public course. **On this device** identifies
   a private IndexedDB snapshot. It has no shared leaderboard.
2. **Publish map** requires sign-in and confirmation that the course,
   location and map image can be shared. After a successful upload, the
   local snapshot is removed. Retain the editable session separately.
3. A public finish offers **Save my time with Google**. The app holds
   the course ID and elapsed milliseconds in session storage when sign-in
   starts. The pending attempt expires after one hour. Reloading before
   starting sign-in can lose the displayed result.
4. After the redirect, the player selects a public nickname of 1–24
   characters. The browser remembers it for that account. Later signed-in
   finishes with a remembered nickname submit automatically.
5. The board shows the fastest 50 personal bests for that course. The public
   response exposes nicknames and times. Google names and emails are not
   required as leaderboard labels.
6. **Change nickname** updates the player's name on every board. The browser
   remembers the new name for that account.
7. **Unpublish** appears on the owner's public courses. After confirmation,
   the browser saves a private copy, then deletes the public course and its
   leaderboard permanently. If deletion fails, the course stays public.
   Publishing the private copy again starts an empty board.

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
| `course_list` | Anyone | Published course summaries and thumbnails |
| `course_data` | Anyone | Encoded compressed course payload for the chosen ID |
| `course_scores` | Anyone | Ranked nicknames and times, each marked day, night or unknown |
| `publish_course` | Google-authenticated player | Insert a new snapshot owned by the account |
| `save_time` | Google-authenticated player | Keep the lower elapsed time for the course and account, and whether it was run by day or night |
| `my_courses` | Signed-in player | IDs of the account's published courses |
| `unpublish_course` | Course owner | Delete the course and all its times |
| `rename_runner` | Signed-in player | Change the nickname on all the account's times |

An account can publish 10 courses and 40 MB of encoded data in total. If
`my_courses` is missing (`PGRST202`), the site hides **Unpublish** and
**Change nickname**. Everything else keeps working, without account limits.

The test course `nomme-v1` is hidden from the map browser. Open it with
`?map=nomme-v1`. It is seeded in SQL. Its playable content is
bundled with the site. Keep the ID consistent across the two. A materially
different route should receive a new ID so the old board remains meaningful.
Times are client-reported. Identity and database checks cannot prove a
player completed a run legitimately.

## Enabling and testing Google

- Create a Google web OAuth client. Register the callback shown by Supabase
  for this project, `https://sxkxjdkxcenhxagwqdmu.supabase.co/auth/v1/callback`.
  Enter the client ID and secret in the Supabase Google provider settings.
- Verify the Supabase site URL and redirect allowlist include the game
  homepage `https://laurioma.github.io/digiorienteering_ai/`. Allow
  `http://127.0.0.1:5181/` separately for local tests.
- Pages uses a public project URL and publishable key with repository variable
  overrides. Local builds read `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`
  at build time. Keep privileged keys, client secrets and database passwords
  out of source control, frontend bundles and screenshots.
- In a clean browser, test guest play, sign-in after finishing, nickname
  selection, a slower second run, sign-out and a different map. Check that
  guest writes remain blocked and published data loads in a second profile.
  Then change the nickname and unpublish a disposable course.
- After `npm run studio`, run `python web/test-online.py` for the mocked backend
  test. It needs Playwright. `CHROMIUM` can point to an installed browser.

## Diagnosing messages

| Message | Check |
|---|---|
| Private course | Confirm the selected card is a local snapshot. Publish only with permission. |
| Online scores are currently unavailable | Check that both public build variables were supplied. Rebuild and reload. |
| Google sign-in is not enabled yet | Check the provider settings and the Auth settings request. |
| Online courses are not responding | Check the Supabase project status and the `course_list` request. Local courses still run. |
| Publishing limit reached | The account has 10 courses or would exceed 40 MB. Unpublish one first. |
| Times have no Day or Night label | They were saved before `courses-owner.sql` was run. |
| No **Unpublish** or **Change nickname** when signed in | Run `courses-owner.sql`. Unpublish appears only on courses the account owns. |
| No times yet | A successful leaderboard query returned no scores for that course. |
