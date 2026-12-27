# Host Fieldwork

[GitHub Pages](https://digiorienteering.net/) serves the
map browser at the project root. Fieldwork lives at /studio/, the admin page at /admin/, and /play/ redirects home.

The [Pages workflow](../.github/workflows/pages.yml) runs the JavaScript and
Python tests on pushes to main, builds Fieldwork and publishes the map browser, studio
and redirect page. Use [Actions](https://github.com/laurioma/digiorienteering_ai/actions)
to review or rerun a deployment. Select GitHub Actions as the Pages source.

The default Nõmme sample is embedded. Other public map selections query
Overpass directly, and in Estonia also teenus.maaamet.ee and gsavalik.envir.ee.
A content security policy on your own host must allow these. Pages serves a
separate survey pack for central Nõmme.
The larger regional cache stays on the development server. Keep private maps, credentials,
and course exports outside the public directory.

## Shared courses and best times

Run [courses.sql](courses.sql) once in a new Supabase database, then
[courses-owner.sql](courses-owner.sql). An existing database needs only
courses-owner.sql, which is safe to run again. It adds unpublishing, nickname
changes, day or night labels, and leg times, distance and track for each best time.
It limits each account to 10 courses and 40 MB of encoded data. It also counts
visits and runs, and holds what the admin page needs. See [privacy](../docs/privacy.md) for what is counted and how to see it.
Run it again after every update of this file: existing times are kept.
To change the limits, edit the `published>=10` and `40000000` check in
`publish_course` and run the file again. Apply it before enabling sign-in.
Until then the site works without the owner controls, account limits and leg comparison.

Turn on **Allow anonymous sign-ins** under **Authentication**, **Sign In / Providers**,
so players can save times with just a name. For publishing maps, enable
[Google login](https://supabase.com/docs/guides/auth/social-login/auth-google).
Configure the Google web client with the callback URL shown by Supabase.
Keep the Google client secret in Supabase. Set the Supabase site URL and
allowed redirect URL to `https://digiorienteering.net/`
and allow `http://127.0.0.1:5181/` for local tests.

The Pages workflow defaults to the existing public project. For a different
project, override both GitHub Actions variables `SUPABASE_URL` and
`SUPABASE_PUBLISHABLE_KEY`. Local builds use environment variables with the
same names. Use only a public publishable key. Rebuild after setting them.
Without them, local builds support device-local saves and guest runs.
See [online services](../docs/online-services.md) for status and verification.

Publishing stores a compressed snapshot in Postgres (12 MB encoded limit per course).
The leaderboard trusts browser-reported times. It checks identity and keeps
each person's fastest time, but cannot verify gameplay. A stored track takes at
most 100 kB per player and course.

## Run on a Linux server

From the repository root after building the studio, use Docker Compose v2.

~~~sh
install -d -m 755 deploy/public
install -d -m 755 deploy/public/studio deploy/public/admin
install -m 644 Builds/Home.html deploy/public/index.html
install -m 644 Builds/Admin.html deploy/public/admin/index.html
install -m 644 Fieldwork.html deploy/public/studio/index.html
install -m 644 web/nomme-keskus.gz deploy/public/studio/
chmod 644 deploy/nginx.conf
docker compose -f deploy/compose.yaml up -d
curl -fI http://127.0.0.1:8080/
~~~

The container listens on loopback. Use an HTTPS reverse proxy for public
access. Stop the service with `docker compose -f deploy/compose.yaml down`.

## Optional Unity Web build

Copy the exported `World.json` and `Map.png` into Unity's `Assets/Resources/` and rebuild Web. Copy the full clean build output into `deploy/public/unity/`, including `index.html`, `Build/` and template assets. Make directories traversable and files readable by the container user. Changing the standalone game does not update Unity.

This example targets single-threaded builds, including gzip or Brotli with Unity's Decompression Fallback disabled. Serve Brotli over HTTPS. Confirm that a real build asset returns `Content-Type: application/wasm` and the matching `Content-Encoding: br` or `gzip` when compressed. Check the proxy preserves those headers and does not compress an already compressed response. Threaded Unity builds also need cross-origin isolation.
