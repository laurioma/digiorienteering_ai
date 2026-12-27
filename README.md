# Digital Orienteering · Map browser and Fieldwork

[Map browser](https://digiorienteering.net/) · [Fieldwork](https://digiorienteering.net/studio/) · [Offline studio](Fieldwork.html) · [Hosting guide](deploy/README.md)

Choose a course in the map browser and run in 3D as a guest. To make a course,
open **Fieldwork**, select an OpenStreetMap area and place the start, controls and finish.
The Nõmme sample Fieldwork opens with includes surveyed terrain, vegetation and structures. Uncheck
**Use Estonian survey data** before loading an area to compare with OSM alone.

Open **Fieldwork** from the map browser. **Save map** adds a playable snapshot to
**My maps** in this browser. Export a session separately for editing or backup.
**Publish map** shares a course and its map image. Publishing
requires Google sign-in. Saving a time needs only a name. After a run you can compare your leg times with the
winner. See the [remaining work](TODO.md).

## Run locally

From the repository root with Node 22.13+ installed, run the following commands.
On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

~~~sh
npm --prefix web ci
npm --prefix web start
~~~

Open the [local map browser](http://127.0.0.1:5181/) or
[local Fieldwork](http://127.0.0.1:5181/studio/). Keep the terminal open.
Run `ci` on first setup and after dependency changes. Local and hosted maps
are stored separately. A map saved on one origin will not appear on the other.
Local builds have no sign-in, leaderboards or shared courses. Restart the server
after changes to `serve.mjs` or `osm.mjs`. It keeps running the code it started with.
The local server requests only the chosen geographic area from the public Overpass
API. Standalone pages try Overpass directly, subject to browser and service restrictions.

## Make a course

1. Choose **Change area**. Drag or click the map to centre the highlighted
   square, or enter latitude and longitude in decimal degrees. Choose 500 m,
   1 km or 2 km and click **Load area**. This replaces the current session.
   The hosted studio requests visible preview tiles from tile.openstreetmap.org.
   Opening the HTML directly shows the current generated map instead.
2. Check the generated navigation map. It uses the same OSM and survey data as
   the 3D world.
3. Choose **New course**, click the start, controls and finish, then choose **Pan**
   to move markers. The route is checked after every change against the walls,
   fences and water that stop the runner. A control nobody can punch blocks
   saving. One inside a building, in deep water or behind a fence gives a warning.
4. **Season in 3D** sets how the map looks to everyone who runs it, or lets it follow
   the calendar. **Weather in 3D** makes it sunny or cloudy. **Run 3D** opens the
   browser preview. Press M for the navigation map. The START flag marks the departure area and requires no punch.
   Flags can stand up to 3.2 m beside an obstacle. The 5 m punch radius
   remains centred on the mapped point.
5. Export a standalone game, a Unity ZIP (Map.png and World.json) or an editable
   .fieldwork session. Reopen a session with **Open session** in the sidebar or
   drop the file on the page. Sessions open as saved and never request survey data.
   Load the area again to add it. Version 2 sessions include the OSM extract, any
   survey data and the course. Older ones with a navigation image open without the
   image. Earlier raster sessions are incompatible. Sessions stay in the browser
   until you share an export or publish a course.

### Regional survey data

Loading an area anywhere in Estonia downloads ground heights and national map
data straight from the services of Maa- ja Ruumiamet, about 5 MB for 1 km. A bar
shows the progress. Species, age and density of forest stands, and springs, come from the
environment registers. Forest there gets trees at typical, not real, positions.
Two prepared sources add surveyed trees and detailed buildings: central Nõmme
on the live site, and Harku to Nõmme (59.366–59.400 N, 24.560–24.706 E) on a
local server with the cache below. Outside Estonia maps use OSM alone.
The data is free to use under its [open data licence](https://geoportaal.maaruum.ee/opendata-licence),
which asks for the source, the date and a link to the licence.
Static hosting includes the Nõmme sample plus a 2.1 km survey square centred
at 59.39038, 24.67894. Rebuild that file with `python tools/estonia.py keskus`.
Sessions that include survey data retain it when reopened offline.

To prepare the optional local cache, use a
Python 3.11+ virtual environment named .venv in the repository root. Activate it,
then run these commands. Allow several GB of disk space. Downloads are skipped
for files already present in Builds.

~~~sh
python -m pip install -r requirements-estonia.txt
python tools/fetch_estonia.py
python tools/estonia.py prepare
npm --prefix web start
~~~

The server uses .venv when present or FIELDWORK_PYTHON for a custom interpreter.
To regenerate the embedded survey pack, run `python tools/estonia.py sample`
then `npm --prefix web run studio`. Keep the OSM samples and survey centres aligned.

- [Geo3D](https://geoportaal.maaruum.ee/est/ruumiandmed/geo3d/laadi-3d-andmed-alla-p833.html)
  supplies Harku and Tallinn crown centres, diameter, height and coniferous or
  deciduous classification. A crown may represent a group. Trunk placement and
  tree meshes are approximations. The paper map shows individual OSM tree symbols.
- [DTM sheets 63831 and 63832](https://geoportaal.maaruum.ee/est/ruumiandmed/korgusandmed/laadi-korgusandmed-alla-p614.html)
  provide 1 m ground elevations. The game samples a grid at
  1 m spacing for 500 m areas and 2 m for wider ones. The map uses 2.5 m contours, or 5 m for 2 km.
  Positions are transformed to EPSG:3301 and heights remain in EH2000.
- [ETAK](https://geoportaal.maaruum.ee/est/teenused/wms-wfs-wcs-teenused-p65.html)
  supplies building footprints linked by ID to Geo3D LOD2 walls and roofs, plus paths,
  ditches, slopes, earth walls, railways, tree rows, land cover and private yards.
  Missing models use extrusions. Fences, walls, rock piles, stones, chimneys,
  masts and towers use simplified shapes. See [collision rules](docs/gameplay.md).
  Overlapping sources are matched approximately. Survey years can differ.
- Forest register (metsaregister) and springs (EELIS) © Kliimaministeerium, CC BY 4.0.
- DTM, Geo3D and ETAK © Maa- ja Ruumiamet. Sample extracted 26 December 2026.
  The Three.js preview and standalone browser game render the survey layers.
  The Unity ZIP carries the world data. Its existing renderer does not implement
  the new buildings, fences, detailed vegetation or tower models.

### Data and limits

- The OSM adapter produces map features in a shared 1024 × 1024 north-up coordinate
  system. The world composer accepts multiple layers. Course markers are user or
  editor placed.
- Roads, paths, waterways, common land cover, buildings and individual tree and rock
  nodes are supported. Without a survey the game fills mapped woods with trees
  at typical positions, sizes and density. Other sparse mapping means sparse scenery. Unclassified ground is open. Without a survey the terrain is flat.
  Heights and road widths use estimates when necessary.
- Coverage depends on returned OSM objects. Large enclosing areas, complex relations
  and features crossing the boundary can be incomplete. Local metre conversion is
  approximate. The map is a simulation, not a surveyed course.
- Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
  under the Open Database License (ODbL). The filtered Nõmme extract is available
  in [web/nomme.json](web/nomme.json) under ODbL. Before refreshing it, review
  the [sample tag preservation issue](TODO.md). The refresh script overwrites the file.

### Controls

After finishing, your actual track appears in red on the course map, both
in standalone games and the map browser's result. It stays hidden during
the run and clears when you run again. Saving a leaderboard time also stores your leg
times, distance and timed track. Others can see them.
**Analyse the run on the map** shows your place and time behind
the winner at each control, your slowest legs, and your route beside
the winner's on each leg.

On Android phones and tablets a run opens in full screen. iPhones allow this
only for sites opened from the Home Screen: tap Share, then Add to Home Screen.

On a phone or tablet, use the left thumb pad to move and drag the scenery
with the right thumb to look. Tap the small map in the corner to open it and
Close to shrink it again. Drag the open map to pan, and pinch, double-tap or use + and - to zoom. Leg shows the way to the
next control and keeps up with your progress. The small map keeps
the same view. Both maps turn so that up is the way
you are facing. Clear **Align to compass** on the open map to keep north up.
Movement stops when opening the map; the timer continues. Exit returns to the
maps without saving the run. Phones are played sideways: Android turns the screen when a
map starts, and iPhones ask you to turn the phone. Touch
controls do not require mouse capture. The editor remains desktop-first;
real-device performance and offline installation are not yet verified.

Left-click or M toggles the map. The compass stays visible during the run.
Drag the map to pan or scroll to zoom. L shows the current leg and 0 the whole
map. When closed, it stays small in the corner
with the same view. Esc releases the mouse.

Use WASD or ↑/↓ to run at 35 km/h in forest, 40.25 km/h on open ground and 52.5 km/h on roads and paths. Vegetation and water slow you down.
On newer maps trees turn you a little when you bump into them, big ones also slow you, and
fallen trunks in dense forest have to be run round. They are not on the map, so check the
compass. Turn with ←/→ or the mouse. Press M to read the map. Controls and finish register automatically within 5 metres. The timer
includes map reading. The map hides your location.

### Browser map detail

New areas include mapped street furniture, gates, power infrastructure,
hedges, water channels and cliffs. Roads use surface tags with road-class
fallbacks. Surveyed building shapes take precedence. Window placements,
fallback roofs, cliff geometry and undergrowth are illustrative.
Older saved courses retain the map data and rules captured when they were created.
**Update map** on your published maps gives them newly supported features, such as denser
forest and fallen trees, and keeps the course and times. Loading the area with **Change
area** replaces the course.

The browser blocks buildings, fences and cliffs at least 1.2 m high, and
water polygons and large river channels. Mapped gates leave gaps. Road
crossings take priority over water on the terrain grid. Narrow channels
slow movement. The route check relies on mapped gates, so a missing gate can
make a control look closed in. The Unity client has separate rendering
and movement code.

## Design and working methods

| Question | Reference |
|---|---|
| How do the homepage, studio and runner fit together? | [Architecture](docs/architecture.md) |
| Which source owns each feature and how do coordinates line up? | [Map generation](docs/map-generation.md) |
| How do the map, speed, controls and barriers work? | [Gameplay](docs/gameplay.md) |
| What gets stored, shared or scored? | [Online services](docs/online-services.md) |
| What should we work on next? | [TODO](TODO.md) |

1. Reproduce the issue with a named map, centre, width and data source. Record
   whether it came from a new selection, a saved snapshot or a session.
2. Edit the source under `web/`, `tools/` or `Assets/Trail/`. Rebuild generated
   files. Keep private maps, credentials and large source datasets out of Git.
3. Check both the navigation map and the 3D run. Add a regression test for
   changed behaviour. Verify exports and existing saves when data formats change.
4. Commit independent changes separately, including their tests and rebuilt
   tracked outputs. Review `git status --short` and `git diff --cached --check`.
5. To release, push the tested commits to `main`. Follow the [Pages workflow](.github/workflows/pages.yml)
   through deployment. Compare the version at the bottom of the live homepage
   with your commit, then check the homepage, studio and a real run. Report which checks ran and any unverified clients or integrations.

## Build and test

Use Node 22.13+ and Python 3.11+ from the repository root.

~~~sh
npm --prefix web ci
npm --prefix web test
npm --prefix web run studio
python -m pip install -r requirements.txt
python -m unittest discover -s tools
~~~

For browser checks, install Playwright in the same Python environment.
Run the following in a second terminal with the local server running.
Set `CHROMIUM` to an existing browser executable to skip the browser download.

~~~sh
python -m pip install playwright
python -m playwright install chromium
python web/test-studio.py
python web/test-mobile.py
python web/test-online.py
python web/test-home.py
~~~

The studio and mobile checks read generated files. The online check builds its
own homepage with a simulated backend. Only the homepage check needs the local
server, on port 5181. All use isolated browser profiles. These checks are separate from Pages CI.

## Use in Unity
1. Create a fresh Unity 6 Universal 3D (URP) project. Use the Input System package with Active Input Handling set to Input System Package (New) or Both.
2. Copy the contents of the supplied Assets folder into the project's Assets folder. Export a Unity ZIP from Fieldwork and place World.json and Map.png in Assets/Resources. Use an empty 3D scene, optionally with a main camera and a directional light. No prefab setup is required. Explore creates the runtime scene on entering Play Mode.
3. Press Play and click to capture the mouse. Move the mouse to turn. Esc releases it and pauses. Close the map with M to move and punch. The last control is the finish.
4. For Web, install Unity Web Build Support, save and add the scene to a Web build profile, then use Build And Run. Compilation and Web export still need verification on a machine with Unity installed.

## Import OCAD 9

~~~sh
python tools/build.py my-map.ocd --out imported --html imported.html
~~~

Replace my-map.ocd with your authorized OCAD 9 file. Inspect imported.html, then copy imported/World.json and imported/Map.png into Unity's Assets/Resources to use that course. Large maps may require cropping beforehand for browser performance. The browser preview is embedded at build time. After changing web/preview.js run npm ci and npm run build inside web, then regenerate the HTML with Python. The bundled Three.js license appears in the HTML and web/THREE-LICENSE.txt.

## Import limits
- Only OCAD 9 point, line and area geometry is imported. Hidden symbols are filtered after computing bounds. Styles approximate a subset of older ISOM symbols. Text, original courses and page furniture are omitted. Inspect custom symbol IDs before using a new map.
- Coordinates are in local metres. The lower left of the imported geometry is (0,0), x points right and z up the map. Compass north follows map up. Geographic projection and magnetic rotation are not applied. The area extends over the full rectangular bounds.
- OCAD contours alone do not supply ground heights. Imported scenes are flat by default even though their map displays contours. To supply terrain, add --heights ground.npy with a prealigned rectangular NumPy array of finite metre heights, 2–512 samples along each axis. Row zero is the southern edge and the last row the northern edge. Columns run west to east. Edge samples lie on the exact bounds. Check alignment before navigation.
- Trails, rocks, trees and flags are modelled in 3D. Vegetation areas affect tree placement. Other features such as streams and buildings can appear only on the map. Tree positions and test courses are generated. Inspect route feasibility before using a new course.
- No third-party orienteering map files are bundled. Confirm reuse rights before publishing any imported map.
