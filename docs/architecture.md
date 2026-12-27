# Browser architecture

[README](../README.md) · [Roadmap](../TODO.md)

The homepage is the place to find and run courses. Fieldwork is the editor.
Keeping the two separate lets a guest start running without downloading a
fresh OSM extract or signing in.

~~~mermaid
flowchart LR
  Sources[OSM and Estonian services] --> Studio[Fieldwork]
  Studio --> Paper[Navigation sheet]
  Studio --> World[World JSON]
  Studio --> Session[Editable .fieldwork session]
  Paper --> Snapshot[Playable snapshot]
  World --> Snapshot
  Snapshot --> Local[IndexedDB]
  Local --> Home[Map browser]
  Home -->|Publish with consent| Shared[Supabase]
  Shared -->|Public courses and times| Home
  Home --> Game[Three.js runner]
  Studio -->|Preview| Game
  Game -->|Time, legs and track| Home
~~~

## Code ownership

| Responsibility | Entry points |
|---|---|
| Browse, play, publish and submit a time | [home.mjs](../web/home.mjs), [library.mjs](../web/library.mjs) |
| Statistics and results for administrators | [admin.mjs](../web/admin.mjs), [report.mjs](../web/report.mjs) |
| Area picker, editing, sessions and export | [studio.mjs](../web/studio.mjs), [area-map.mjs](../web/area-map.mjs) |
| Download heights and national map data, find landforms | [live.mjs](../web/live.mjs), [landforms.mjs](../web/landforms.mjs), [progress.mjs](../web/progress.mjs) |
| Check that every control can be punched | [route.mjs](../web/route.mjs) |
| Merge sources, draw features and place the route | [layers.mjs](../web/layers.mjs), [world.mjs](../web/world.mjs), [course.mjs](../web/course.mjs) |
| Draw the paper map | [paper.mjs](../web/paper.mjs), [symbols.mjs](../web/symbols.mjs), [relief.mjs](../web/relief.mjs) |
| Render the world and process player input | [preview.js](../web/preview.js), [gameplay design](gameplay.md) |
| Speeds, trees, fallen trunks and barriers | [movement.mjs](../web/movement.mjs), [woodland.mjs](../web/woodland.mjs), [fallen.mjs](../web/fallen.mjs), [barriers.mjs](../web/barriers.mjs) |
| Seasons, weather, sky, light and sound | [look.mjs](../web/look.mjs), [sky.mjs](../web/sky.mjs), [night.mjs](../web/night.mjs), [sound.mjs](../web/sound.mjs) |
| Record the track, compare leg times | [track.mjs](../web/track.mjs), [splits.mjs](../web/splits.mjs), [review.mjs](../web/review.mjs) |
| Local HTTP routes and optional Python queries | [serve.mjs](../web/serve.mjs), [estonia.py](../tools/estonia.py) |
| Database access and deployment | [courses.sql](../deploy/courses.sql), [hosting guide](../deploy/README.md) |

## What survives editing

| Action | Result | Best use |
|---|---|---|
| Save map | Compressed world and navigation image plus thumbnail and course metadata in this browser | Play again locally |
| Export session | Version 2 JSON with area, extract, survey, survey choice, course, season and weather | Resume editing or transfer between devices |
| Export browser game | Standalone HTML with a bundled runner, world and navigation sheet | Play a fixed course offline |
| Export Unity ZIP | Map.png and World.json | Load into the separate Unity client |
| Publish map | Public playable snapshot with a stable course ID | Share a course and its leaderboard |

Keep an editable session before changing areas or publishing. Publishing removes
the local snapshot after the server accepts it. **Open session** restores a
session as saved and never fetches survey data. Image layers in older version 2
sessions are ignored.

## Build and release

`npm --prefix web run studio` bundles the runner into `web/preview.bundle.js`.
[package-studio.mjs](../web/package-studio.mjs) embeds the game template,
libraries and Nõmme sample into the studio and homepage builds. Edit source modules
and templates, then regenerate tracked outputs. Do not hand-edit bundles.
The homepage and Fieldwork show their version at the bottom: the published
commit and date, or "local build".

| URL under the site root | Build artifact |
|---|---|
| `/` | `Builds/Home.html` generated during the build |
| `/admin/` | `Builds/Admin.html` generated during the build |
| `/studio/` | `Fieldwork.html` |
| `/studio/nomme-keskus.gz` | On-demand regional survey |
| `/play/` | Legacy redirect to the homepage on Pages |

The hosted site runs without a Node or Python server. The local server adds
OSM proxying and extraction from the prepared survey files. Keep paths relative so the
site also works below a folder. The standalone editor includes the sample and supports
exports. Saving to the map browser requires an HTTP or HTTPS origin.

See [map generation](map-generation.md) and [online services](online-services.md)
before changing world formats or the publishing contract.
