# Map generation and survey coverage

[Architecture](architecture.md) · [Data sources and attribution](../README.md#regional-survey-data)

## What determines the world

1. Pick a square in [area-map.mjs](../web/area-map.mjs). Leaflet tiles are a
   visual aid. **Load area** uses the centre and width. **Offline option**
   opens a separate fixed 500 m demo.
2. [osm.mjs](../web/osm.mjs) queries Overpass with a small margin, validates
   geometry and clips crossing lines. OSM supplies the base paths, roads,
   land cover, structures, water and landmarks.
3. In Estonia, if enabled, [survey.mjs](../web/survey.mjs) adds DTM heights and
   ETAK objects, and Geo3D trees and buildings where a prepared survey has them. It reconciles overlapping
   footprints, trees, fences and landmarks before composition.
   [merge.mjs](../web/merge.mjs) adds only the stretches of ETAK paths, roads,
   ditches and tree rows that OSM lacks. Explicit OSM land cover wins over
   ETAK cover, except that woods and other cover show through parks.
4. [layers.mjs](../web/layers.mjs) draws the paper map and a separate terrain
   mask. The same geometry produces the 3D world. Roads take precedence over
   water in the movement grid. Buildings also have vector boundaries.
5. [world.mjs](../web/world.mjs) suggests a route near paths and rocks.
   [route.mjs](../web/route.mjs) then checks that every control can be punched.
   It cannot judge how good a leg is, so try the course in 3D.

## Coordinates to preserve

| Space | Convention |
|---|---|
| Geographic input | Latitude and longitude in decimal degrees, square width in metres |
| Editor | 1024 × 1024, north up, origin at top left, y increases south |
| World | Metres from southwest corner, x east and z north |
| Three.js | Render world positions as `(x, groundHeight, -z)` |
| Terrain | 501 × 501 height samples, or 1001 × 1001 for 2 km, at grid nodes including edges, south row first |
| Movement | 512 × 512 land cells, south row first, separate deep-water indices |

For square width `m`, convert editor coordinates with `xWorld = x * m / 1024`
and `zWorld = (1024 - y) * m / 1024`. Keep grid nodes distinct from cell
centres. Survey packs hold centimetres. The world uses metres. Contours and
the 3D surface share the same elevation grid.

## Map symbols

[symbols.mjs](../web/symbols.mjs) holds every colour, size and the drawing order.
Sizes are in map millimetres from ISOM 2017-2 and ISSprOM 2019-2, both
Revision 6, January 2024.

| Width | Specification | Print scale | Contours |
|---|---|---:|---:|
| 500 m | ISSprOM | 1:4 000 | 2.5 m |
| 1 km | ISOM | 1:10 000 | 2.5 m |
| 2 km | ISOM | 1:15 000 | 5 m |

[paper.mjs](../web/paper.mjs) draws the sheet. The movement mask is separate, so
a wider symbol never changes speed or collisions. Fences, walls and cliffs look
impassable exactly when [barriers.mjs](../web/barriers.mjs) blocks them.
Unmapped ground appears as rough open land. Lamps, bins, signs and benches exist
only in 3D. The IOF defines print colours, so the screen colours are close
matches. Saved courses keep the map image they were created with.

## Small landforms

[landforms.py](../tools/landforms.py) finds knolls, depressions, steep earth
banks, gullies and walls in the 1 m ground model when `estonia.py prepare` runs.
[landforms.mjs](../web/landforms.mjs) does the same in the browser for live areas,
from 2 m heights in 2 km squares. Change both when a threshold changes.
It smooths the ground, masks buildings, roads and rail, and prefers missing a
doubtful feature over inventing one. The thresholds are named constants with
reasons. They were tuned by eye on hillshades, not in the field. Dumped or
quarried ground is the least certain. Check a sample outdoors before relying
on them for a competition.

## Canopy

Prepared surveys include the 2022 canopy height model with 4 m cells. Live areas
download the national tree heights (`ndsm-5`, 5 m cells, about 160 kB for a square
kilometre). [live.mjs](../web/live.mjs) clears buildings from them with a margin. The service gives the mean of each cell, which
includes gaps between crowns. In 23 registered stands near Harku it was half of the tree
height, so heights above 2 m are raised to match.
Neither heights nor aerial photos count trunks under the crowns, so spacing is an
estimate. A 20 m forest gets one tree per 19 m², near the 20 m² of registered
stands around Harku. A stand gets more trees if its registered basal area and height ask
for it. Young trees grow between them, more if the register has a second storey. Low
forest, bogs with small pines and clearings are filled the same way.
Canopy height guides decorative undergrowth, and in live areas also where trees and
bushes stand and how tall they are ([woodland.mjs](../web/woodland.mjs)).
A connected patch of at least 800 m² of low forest becomes light green, and a
similar gap in the canopy becomes open land. Mapped scrub without bushes becomes
rough open land from 150 m², and lawn under trees becomes forest from 400 m².
Canopy height is only a hint of
runnability. Laser returns near the ground would be needed to measure it.

## Wet and stony ground

ETAK bogs, fens and reed beds (`306`) and OSM wetland are drawn as marsh (308) over the
forest or grass they lie on. They have their own ground class 9. ETAK marks stony
ground (`Kivine ala`) with single points, 30 to 140 m apart. Each is drawn as dots
(210) within 18 m and gets loose stones in 3D. Both slow the runner like light
undergrowth. Single boulders stay solid. The sea (`201`) is deep water.

## Diagnosing flat terrain

Check the source label and elevation range in Fieldwork before investigating
the renderer. If a survey request fails, Fieldwork loads OSM alone and says so.
Load the area again to retry. Sessions open as saved, without a survey request.

| Selection | Expected behaviour with survey enabled |
|---|---|
| Nõmme demo, 59.392584, 24.690785, 500 m | Embedded survey, available offline |
| 59.39038, 24.67894, 1 km | Hosted survey, approximately 23.3–63.4 m |
| 59.3887851, 24.6834469, 500 m | Hosted survey, approximately 30.2–62.5 m |
| Elsewhere in Estonia | Heights and ETAK downloaded live. A message says if a service did not answer. |
| Outside Estonia | OSM alone, flat terrain |

## Live download

[live.mjs](../web/live.mjs) reads the national 1 m height model (WCS) and ETAK
(WFS) in the browser when an area is loaded, and returns the same pack format
as the prepared surveys. [landforms.mjs](../web/landforms.mjs) is the browser
version of the landform detector. Heights are required. A map layer that fails
or may be cut off is left out and named. Forest stands with their main species, age and trunk density
(`metsaregister:eraldis`) and springs (`eelis:kr_allikas`) follow from the
environment registers, published under CC BY 4.0. City parks have few or no
registered stands. Health trails were tried and left out, because they follow paths
that are already mapped. Live packs hold no surveyed trees and no detailed building
models. The finished pack is stored in
sessions and saved courses, so players never contact these services.

Prepared surveys come first where they cover the whole square.
The hosted [regional adapter](../web/keskus.mjs) crops a 2.1 km square and
interpolates a 1051 × 1051 grid. A smaller output spacing cannot recover finer
source detail. The optional local Python service reads the original terrain
sheets and a wider regional cache. The entire requested square must fit.

For an older flat snapshot inside hosted coverage the homepage can supply
elevation and survey trees at play time. It preserves the saved artwork,
course and original snapshot. A world marked `flatByChoice` skips this repair.
Fieldwork marks every new course saved without survey data, so only older
snapshots are repaired.
Recreate the area to fetch newly mapped objects or regenerate contours.

## Tried and left out

- Ground colour from the aerial photo, in 8 m cells: hardly visible in the game, for
  about 30 kB and 1.5 s of loading per map.
- Photographed CC0 ground textures: about 340 kB for eight, and not better than the
  generated ones, because the game colours the ground itself.

## Adding a source

Start with a known location and a small fixture. Keep source IDs and credits,
project geometry into editor coordinates, clip it and decide how to resolve
duplicates. Specify its paper symbol, world representation and effect on
movement separately. Test the generated sheet, save/reload and
standalone export. Decorative variation should never create a false control
or a spurious mapped landmark.
