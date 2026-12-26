# Course sharing and leaderboards

[Architecture](architecture.md) · [Hosting setup](../deploy/README.md) · [Open work](../TODO.md)

## Deployment status

At the last verified deployment the Pages build could read Supabase courses
and scores. A guest score write was rejected. The database migration and
site URL were configured. Google sign-in was disabled at the last provider
check. The sign-in return was tested with a mock. A live authenticated
publish and score submission still need verification.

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

## Database contract

[home.mjs](../web/home.mjs) uses the Supabase client with PKCE. The
[SQL migration](../deploy/courses.sql) places tables in the `orienteering`
schema with row-level security enabled. The site calls these functions.

| Function | Caller | Result |
|---|---|---|
| `course_list` | Anyone | Published course summaries and thumbnails |
| `course_data` | Anyone | Encoded compressed course payload for the chosen ID |
| `course_scores` | Anyone | Ranked nickname and elapsed time pairs |
| `publish_course` | Google-authenticated player | Insert a new snapshot owned by the account |
| `save_time` | Google-authenticated player | Keep the lower elapsed time for the course and account |

The built-in course `nomme-v1` is seeded in SQL. Its playable content is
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

## Diagnosing messages

| Message | Check |
|---|---|
| Private course | Confirm the selected card is a local snapshot. Publish only with permission. |
| Online scores are currently unavailable | Check that both public build variables were supplied. Rebuild and reload. |
| Google sign-in is not enabled yet | Check the provider settings and the Auth settings request. |
| No times yet | A successful leaderboard query returned no scores for that course. |
