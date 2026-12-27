# Navigation and gameplay

[Architecture](architecture.md) · [Map generation](map-generation.md)

The running experience is designed around the paper map, compass and visible
terrain. Players estimate their position. There is no live position marker,
direction hint or distance to the target. The START flag is a visual reference.
The first numbered flag is the first target.

## Inputs

| State | Action | Result |
|---|---|---|
| Running | Move mouse or use left/right arrows | Turn. Esc releases pointer lock. |
| Running | WASD or up/down arrows | Move relative to heading |
| Running or map open | Space | Jump |
| Running or map open | Left-click or M | Open the map, or shrink it to the corner. Drag pans and wheel zooms. |
| Map open | + and −, pinch or double-tap | Zoom. The view stays until the next run, also after closing the map or turning the phone. |
| Map open | Leg or L | Show the current leg, and the next one after each punch. Zooming or dragging by hand ends this. |
| Map open | Whole map or 0 | Show the whole sheet |
| Running | N, or the speaker button | Turn sound off or on. While the mouse is captured, use the key. |
| Map open | Align to compass | On by default: up on the open and the small map is the heading. Off: north is up. The browser remembers it. |

Phones are played sideways. The homepage locks them to landscape in full screen where the
browser allows it, as on Android. Elsewhere the game is covered by a request to turn the
phone, which stops the runner but not the clock. Tablets work both ways.

On touch screens a thumb pad moves and dragging the scenery turns. Tapping the small
map, **Close** and **Exit** replace the keys. There is
no restart during a run. **Run again** appears after the finish. Touch
mode starts when touch is the main input, or at the first touch on other devices
([touch.mjs](../web/touch.mjs)). [mapview.mjs](../web/mapview.mjs) keeps the map
view as a fraction of the sheet, so it survives closing the map and rotation. The
closed map stays in the bottom right corner at a third of its size, or 40% on touch
screens. On touch
screens a tap opens it and a drag still turns the view. CSS scales the same
element, so zoom and visible part are those of the open map.

The race clock keeps running while the map is open. The compass
([compass.js](../web/compass.js)) shows the heading and remains visible during the
run, including map reading.

An aligned map turns around the middle of its window. It keeps
its size at every angle. Near the smallest zoom its corners stand out of the window,
and on narrow screens they can pass the edge. Dragging brings them back. The result is always north
up.

## Movement and punching

Slow frames are split into steps of at most 50 ms, up to half a second per
frame, so a low frame rate does not shorten the distance run. Each movement
cell covers 2 × 2 map pixels. A path touching any of them sets the cell.

`rules` in a saved world says how trees treat the runner. New maps get 3. Older worlds
keep their number, so their times stay comparable. Raise it when a change makes times
incomparable. The number changes only when the map is made again or
[updated](online-services.md#user-flow). Owners are offered an update when their map has a
lower number than `latestRules` in [movement.mjs](../web/movement.mjs). An updated map keeps its old times on purpose.

| `rules` | Trees |
|---|---|
| none | Trunks only push the runner aside. |
| 2 | Bumping into a tree over about 9 m, or a boulder, slows the runner for up to 0.6 s and turns the heading by up to 10° to the side on which they pass. Lower trees turn it by up to 5° without a stop, and pushing through their branches takes 45% of the speed. |
| 3 | Also trunks lying on the ground, which stop a runner who meets them. |

Without turning, holding one key led straight to a flag. In the Harku forest a runner
now bumps about 6 times in 100 m and ends 14 m to the side without correcting.

[fallen.mjs](../web/fallen.mjs) lays the trunks where there is less than 11 m² for each
tree, and in mapped scrub. They are 5 to 14 m long. Someone within about 32° of the
trunk, or who also holds a sideways key, slips along it. They keep away from paths,
flags, water and buildings, leave 2.6 m between each other and are not on the map. In
200 random runs of 220 m near Harku, holding one key got through 50 times instead of
150. A runner who steps aside lost 3 s on average.

Jumping needs a keyboard. On touch screens the way is round. A jump is 0.9 m high and lasts two thirds of a second. It clears lying trunks only: fences,
walls, cliffs, buildings and deep water stop the runner in the air too, and standing trees
still turn the heading. The ground sets the speed as usual. Landing slows the runner for
0.3 s, and the next jump has to wait for that. In the same runs a jump at every trunk
took 30 s for 220 m, going round 34 s and jumping all the way 36 s. Every map has
jumping, but only `rules: 3` has something to jump over.

Trees without surveyed positions are planted when a map opens, not when it is saved. A
change to their density therefore reaches published maps with measured tree heights and
no surveyed trees. Check whether such a map has times first, and make the change depend
on a new `rules` number if it does.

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
opens a gap in a fence. Standing trunks and rocks use separate circular
obstacles, and lying trunks their own check.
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
is remembered where the browser allows storage. Each time is marked as
day or night, and the leaderboard can show either or both. See [night.mjs](../web/night.mjs).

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
ones. The species comes from the forest register where a stand is registered. Elsewhere
the data only tells conifers from broadleaf trees, so pine or spruce is a guess from
height and position. Trunk positions and radii come from the data.
[look.mjs](../web/look.mjs) holds the season, light and wind for all shaders. The
map maker picks the season and sunny or cloudy weather in Fieldwork. Otherwise the
season follows the calendar and the latitude, and the sky is sunny. An administrator can
change both for a published course. Players cannot. A sunny sky has the sun in the south,
low enough to see, and clouds part around it. A cloudy one has no sun or shadows. They
change light and colours only: speeds, the haze and the size of tree crowns
stay the same, so results are comparable.
Wind, falling snow and leaves stop for players who ask for reduced motion, and the
lowest quality level has no wind.
[sound.mjs](../web/sound.mjs) synthesises wind, birds and footsteps, so sound adds no
downloads. Steps follow the distance run and the ground class.
Without surveyed trees, [woodland.mjs](../web/woodland.mjs) fills mapped forest with
solid trees at the density measured in Nõmme. New maps also use measured tree
heights and registered species and density, so gaps stay open and parks have trees.
Without measured heights a course keeps its trees and speeds. They are the same for every
runner, stay off paths and are not shown on the map. It also fills mapped scrub,
green on the map, with bushes. They are not solid. The slowdown comes from the
ground class and covers the whole scrub area. Check that new details remain
legible near flags and do not obscure the paper map or compass.
