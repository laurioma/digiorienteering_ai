# Project plan

This list distinguishes shipped behaviour from proposed changes. The order below
reflects the last discussion. See the [working methods](README.md#design-and-working-methods)
for the release checklist.

## Next release

- [ ] **Finish checking live accounts.** Sign-in, publishing, unpublishing and
  saving times with leg times and day or night labels work on the live site. Still
  confirm there: a slower run that changes nothing, and a name change.
- [ ] **Retain unsent results.** A finish survives signing in, but an ordinary
  reload still loses it. Test refresh, cancelled login and publishing a private
  course after finishing it. Never attach a result to another map.
- [ ] **Try phones sideways.** Confirm on a real Android phone that the screen turns by
  itself, and on an iPhone that the request to turn it goes away.
- [ ] **Watch new players.** Forest on new maps became much harder: denser, with trees
  that turn the runner and fallen trunks. Compare started and finished runs on the admin
  page and adjust before many times are saved.
- [ ] **Protect the bundled sample on refresh.** Compare the tag filter in
  [update-sample.mjs](web/update-sample.mjs) with [osm.mjs](web/osm.mjs).
  Preserve surface, power, amenity, sign, bridge, tunnel, roof and fence tags.
  Refresh to a temporary file first and check fixture counts and route identity
  before replacing the tracked extract.

## Follow-up on Phases 1 and 2

- [ ] Distinguish mapped bridges and fords from roads merely overlapping water.
  Test narrow gaps, high-speed diagonal movement and riverbanks on all three scales.
- [ ] Review clipping and duplicate objects at survey boundaries. Test offset
  Nõmme squares, out-of-coverage areas and intentional OSM-only saves.
- [ ] Evaluate server-side run validation before treating scores as competitive.
  Players need only a name, so anyone can use any name. Elapsed time still comes from the browser.

## Phase 3 · Investigate higher-detail data

- [ ] Check the detected depressions, knolls, banks and gullies on foot in Nõmme.
  Record false and missed features before wider rollout.
- [ ] Estimate undergrowth, visibility and runnability from laser returns. Density now
  comes from tree heights and the forest register, which say nothing about undergrowth.
  Validate separately from decorative bushes and tree crowns.
- [ ] Find a live source for single surveyed trees.
- [ ] Explore small trails using terrain, aerial imagery and
  national datasets. Check licensing and avoid duplicating OSM features.

## Phase 4 · Visual quality and performance

- [ ] Benchmark generation, time to first frame, memory and frame times at
  500 m, 1 km and 2 km. Include dense urban buildings and surveyed forests.
- [ ] Profile terrain tiles, foliage, windows and water geometry before
  tuning distance culling, instancing or level of detail.
- [ ] Test speed with about 70,000 trees, heat, starting quality level and night brightness on real phones.
- [ ] Make the purple course easier to see over housing on 2 km maps.
- [ ] Rebuild and test the Unity 6 client separately. Document remaining
  differences in rendering, collision handling and navigation controls.

## Ideas, not decided

- [ ] Race a ghost: see another runner's saved track, or your own best, during a run.
- [ ] A picture of the finished route with time, place and a link, for sharing.
- [ ] A one-minute practice course, difficulty labels and help for lost runners.
- [ ] A course of the week with its own leaderboard, and medal times for every map.
- [ ] Finland: open 2 m heights, boulders, block fields, rock and bogs from the National
  Land Survey (CC BY 4.0) can be read by a browser. Tested near Kotka, not built.
- [ ] Load smaller map thumbnails on the homepage only when they come into view.

## Delivered in the browser

- [x] Heights, ETAK map data and landforms downloaded live for any area in
  Estonia, with a progress bar and cancelling.
- [x] Route check in Fieldwork: controls out of reach, inside buildings, in deep
  water or behind fences, and a closed-in start ([route.mjs](web/route.mjs)).
- [x] Small landforms, ETAK layers and canopy heights around Nõmme, IOF map
  symbols, ground textures, varied trees, shadows, quality levels and night runs.
- [x] Split times, distance and leg comparison with the winner. Tracks are
  public. Unpublishing, nickname changes and publishing limits.
- [x] Update map: fresh map data for a published course, which keeps its link and times.
- [x] Phone or computer shown for each time, with leaderboards for
  each and for day or night.
- [x] The closed map stays small in the corner with the same zoom and view. On touch
  screens a tap opens it. It turns with the runner unless that is switched off.
- [x] Touch controls, phones played sideways, full screen on Android, an Exit button, and a map that zooms
  by pinch, double-tap or to the current leg and keeps its view.
- [x] Synthesised wind, birds and footsteps that follow the ground.
- [x] Dense forest with real tree heights and registered density, and trees that slow and
  turn the runner, for new maps. Saved courses carry the version of their rules.
- [x] Fallen trees in the densest forest that have to be run round, for new maps.
- [x] Stony ground, bogs, reed beds and the sea for new maps in Estonia.
- [x] Seasons and sunny or cloudy weather chosen by the map maker, or later on the admin
  page. A visible sun, clouds, wind, moving water, falling snow and leaves.
- [x] Measured tree heights, forest species and springs for new maps in Estonia.
- [x] Analysis of any run on the leaderboard, without running first.
- [x] Run analysis: place and time behind at every control, slowest legs against your
  own average, a graph, and your route beside the winner's on the map.
- [x] Times saved with just a name, remembered by the browser. Google sign-in is only
  for publishing maps.
- [x] Admin page with daily charts, courses played, the order, season and weather of the
  maps, and deleting or renaming results.
- [x] Visit and run statistics without cookies or identifiers ([privacy](docs/privacy.md)).
- [x] Published version at the bottom of the homepage and Fieldwork.
- [x] Map browser homepage, Fieldwork under `/studio/`, local snapshots,
  editable sessions, standalone HTML and Unity exports. Navigation image import was
  removed. Courses use OSM and external survey data.
- [x] OSM base, optional Estonian surveys, embedded Nõmme sample and hosted
  Nõmme keskus terrain. Retired Pine Ridge and Harku demo entry points.
- [x] Guest runs, visible START flag, ordered automatic punches, always-visible
  compass and terrain-dependent running. The bearing tool was removed for now.
- [x] Phase 1 initial implementation — road surfaces, stairs, vegetation,
  street furniture, gates, poles, pylons and wires ([2c350e5](https://github.com/laurioma/digiorienteering_ai/commit/2c350e5)).
- [x] Phase 2 initial implementation — building details, walls, fences,
  waterways, bridges, cliffs and collision handling ([62b6749](https://github.com/laurioma/digiorienteering_ai/commit/62b6749)).
