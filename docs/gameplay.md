# Navigation and gameplay

[Architecture](architecture.md) · [Map generation](map-generation.md)

The running experience is designed around the paper map, compass and visible
terrain. Players estimate their position. There is no live position marker,
direction hint or distance to the target. The START flag is a visual reference.
The first numbered flag is the first target.

## Inputs and bearing state

| State | Action | Result |
|---|---|---|
| Running | Move mouse or use left/right arrows | Turn. Esc releases pointer lock. |
| Running | WASD or up/down arrows | Move relative to heading |
| Running or map open | Left-click or M | Open the map, or shrink it to the corner. Drag pans and wheel zooms. |
| Map open | + and −, pinch or double-tap | Zoom. The view stays until the next run, also after closing the map or turning the phone. |
| Map open | Leg or L | Show the current leg, and the next one after each punch. Zooming or dragging by hand ends this. |
| Map open | Whole map or 0 | Show the whole sheet |
| Map open | Align to compass | Turn the open and the small map so that up is the heading. The browser remembers it. |
| Running or map open | Double-click or B | Enter bearing mode with the north-up map visible |
| Choosing origin | Move mouse, then click | Compass follows the pointer, then pins to the estimated position |
| Choosing destination | Aim and click again | Preview the direction, then retain the selected azimuth |
| Bearing set | Click another point or press B | Start another measurement or resume with the bearing retained |
| Running | Drag the compass, or click its centre | Set a bearing, or lock the current heading and clear it again |

The bearing tool is off by default. **Options** on the start panel turns it on, and
the browser remembers it. Until then the bearing rows above do nothing, the compass
only shows the heading, and a click opens the map at once.

On touch screens a thumb pad moves and dragging the scenery turns. Tapping the small
map, **Close**, **Bearing** and **Exit** replace the keys. There is
no restart during a run. **Run again** appears after the finish. Touch
mode starts when touch is the main input, or at the first touch on other devices
([touch.mjs](../web/touch.mjs)). [mapview.mjs](../web/mapview.mjs) keeps the map
view as a fraction of the sheet, so it survives closing the map and rotation. The
closed map stays in the bottom right corner at a third of its size, or 40% on touch
screens. On touch
screens a tap opens it and a drag still turns the view. CSS scales the same
element, so zoom and visible part are those of the open map.

[preview.js](../web/preview.js) separates a single click from a double-click
with a 300 ms delay when the bearing tool is on. Movement pauses in bearing mode. The race clock keeps
running. The compass remains visible during the run, including map reading.

An aligned map turns around the middle of its window, so the corners of the whole
sheet can leave it. They can be dragged into view. Bearing mode and the result are
always north up.

[compass.js](../web/compass.js) stores points relative to the displayed square
so zooming and panning preserve the anchor. On the north-up sheet, use
`atan2(dx, -dy)` in degrees clockwise from north. Wrap to 0–359°. During a
run the target shows the shortest turn from the current heading. Test east
at 090°, and check that turning from 359° toward 001° gives a 2° correction.

## Movement and punching

Slow frames are split into steps of at most 50 ms, up to half a second per
frame, so a low frame rate does not shorten the distance run. Each movement
cell covers 2 × 2 map pixels. A path touching any of them sets the cell.

[movement.mjs](../web/movement.mjs) uses a base speed of 35 km/h. Direction is
normalized so diagonal movement is no faster. There is no walking.

| Land class | Speed |
|---|---:|
| Forest | 35 km/h |
| Open, including unclassified ground | 40.25 km/h |
| Roads and paths | 52.5 km/h |
| Light vegetation | 78% of base |
| Dense vegetation | 48% of base |
| Passable water | 35% of base |

[barriers.mjs](../web/barriers.mjs) checks movement in steps of at most
0.2 m and resolves axes separately to allow sliding. Building edges, fences
and cliffs at least 1.2 m high, and deep-water cells block movement. A gate
opens a gap in a fence. Trunks and rocks use separate circular obstacles.
Mapped depth and fence height are often unavailable, so classifications and
default heights matter. A visible decorative object need not block the runner.

Only the next target can register. Passing within 5 m automatically punches
it. The radius is measured from the mapped coordinate, even if the visible
flag had to move beside a tree. The final target stops the timer and sends
the time, leg times, distance and track to the [map browser](online-services.md).

## Leg times and distance

[track.mjs](../web/track.mjs) records the elapsed milliseconds at every punch.
The last one is the finish time. Controls punched in the same slow frame are
placed 1 ms apart. The distance adds up every movement step after collisions.
The track keeps up to 8192 points, each with its time, and drops every second
point when it is full. Running again clears all of it.

The finish screen shows the leg times and distance. The map browser also
[compares them](online-services.md#comparing-legs) with other runners.

## Night running

The start panel offers day or night. Night uses a headlamp that follows the view.
Mapped street lamps glow, and only the nearest few cast real light. The choice
is remembered where the browser allows storage. Day and night runs share a
leaderboard, where each time is marked as day or night. See [night.mjs](../web/night.mjs).

## Quality levels

[quality.mjs](../web/quality.mjs) picks a level from the GPU, processor, memory
and touch input. It can drop once early in a run if frames are slow, and never
rises. The level never changes speed, collisions, punching or the clock.

| | High | Medium | Low |
|---|---|---|---|
| Pixel ratio limit | 2 | 1.5 | 1 |
| Sun shadows | 58 m around the runner | 42 m | None |
| Trees and objects visible to | 180 m | 180 m | 140 m |

## Visual detail

[details.mjs](../web/details.mjs) builds street fixtures, power infrastructure,
railways and undergrowth. [structures.mjs](../web/structures.mjs)
adds architectural detail, water and cliffs. Repeated meshes are instanced
and grouped into spatial cells in the runner.
[textures.mjs](../web/textures.mjs) blends procedural ground textures by the
mapped cover. Saved courses without that grid use their movement classes.
[foliage.mjs](../web/foliage.mjs) varies tree shapes and simplifies distant
ones. The data only tells conifers from broadleaf trees, so pine or spruce is a
guess from height and position. Trunk positions and radii come from the data.
Without a survey, [woodland.mjs](../web/woodland.mjs) fills mapped forest with
solid trees at the density measured in Nõmme. They are the same for every
runner, stay off paths and are not shown on the map. It also fills mapped scrub,
green on the map, with bushes. They are not solid. The slowdown comes from the
ground class and covers the whole scrub area. Check that new details remain
legible near flags and do not obscure the paper map or compass.
