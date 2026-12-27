# Project plan

This list distinguishes shipped behaviour from proposed changes. The order below
reflects the last discussion. Start with the items that prevent players from
publishing or finishing a course. See the [working methods](README.md#design-and-working-methods)
for the release checklist.

## Next release

- [ ] **Apply the owner functions.** Run [courses-owner.sql](deploy/courses-owner.sql)
  on the existing Supabase database before enabling sign-in. It adds unpublishing, day and night labels,
  nickname changes and publishing limits.
- [ ] **Enable Google sign-in.** The Supabase database and public Nõmme
  leaderboard reads were verified. Configure the Google web client and
  Supabase provider using the [online services checklist](docs/online-services.md).
  Verify a real guest finish survives sign-in, a nickname appears, a slower
  time cannot replace a faster one and two courses have independent boards.
- [ ] **Test publishing end to end.** Use a disposable course. Confirm the public link works in a clean browser, rejection leaves
  the private copy intact and the owner can recover the original session.
  Keep the user's private Nõmme keskus course private unless they choose to publish.
- [ ] **Retain pending results.** Today an ordinary reload loses an unsent
  finish. Test refresh, cancelled login, disabled provider and publishing a
  private course after finishing it. Never attach a result to another map.
- [ ] **Protect the bundled demo on refresh.** Compare the tag filter in
  [update-sample.mjs](web/update-sample.mjs) with [osm.mjs](web/osm.mjs).
  Preserve surface, power, amenity, sign, bridge, tunnel, roof and fence tags.
  Refresh to a temporary file first and check fixture counts and route identity
  before replacing the tracked extract.

## Follow-up on Phases 1 and 2

- [ ] Distinguish mapped bridges and fords from roads merely overlapping water.
  Test narrow gaps, high-speed diagonal movement and riverbanks on all three scales.
- [ ] Review clipping and duplicate objects at survey boundaries. Test offset
  Nõmme squares, out-of-coverage areas and intentional OSM-only saves.
- [ ] Decide how to version competitive courses when terrain, routes, collision
  rules or speed changes make existing times incomparable. Keep old results accessible.
- [ ] Evaluate server-side run validation before treating scores as competitive.
  Google verifies the account. Elapsed time still comes from the browser.

## Phase 3 · Investigate higher-detail data

- [ ] Check the detected depressions, knolls, banks and gullies on foot in Nõmme.
  Record false and missed features before wider rollout.
- [ ] Estimate forest density, visibility and runnability from vegetation returns.
  Validate separately from decorative bushes and tree crowns.
- [ ] Find a live source for surveyed trees, and add ETAK marshes to the map.
- [ ] Explore small trails and marshes using terrain, aerial imagery and
  national datasets. Check licensing and avoid duplicating OSM features.

## Phase 4 · Visual quality and performance

- [ ] Benchmark generation, time to first frame, memory and frame times at
  500 m, 1 km and 2 km. Include dense urban buildings and surveyed forests.
- [ ] Profile terrain tiles, foliage, windows and water geometry before
  tuning distance culling, instancing or level of detail.
- [ ] Test speed, heat, starting quality level and night brightness on real phones.
- [ ] Decide whether night runs need their own leaderboard.
- [ ] Make the purple course easier to see over housing on 2 km maps.
- [ ] Rebuild and test the Unity 6 client separately. Document remaining
  differences in rendering, collision handling and navigation controls.

## Delivered in the browser

- [x] Heights, ETAK map data and landforms downloaded live for any area in
  Estonia, with a progress bar and cancelling.
- [x] Route check in Fieldwork: controls out of reach, inside buildings, in deep
  water or behind fences, and a closed-in start ([route.mjs](web/route.mjs)).
- [x] Small landforms, ETAK layers and canopy heights around Nõmme, IOF map
  symbols, ground textures, varied trees, shadows, quality levels and night runs.

- [x] Map browser homepage, Fieldwork under `/studio/`, local snapshots,
  editable sessions, standalone HTML and Unity exports. Navigation image import was
  removed. Courses use OSM and external survey data.
- [x] OSM base, optional Estonian surveys, offline Nõmme demo and hosted
  Nõmme keskus terrain. Retired Pine Ridge and Harku demo entry points.
- [x] Guest runs, visible START flag, ordered automatic punches, always-visible
  compass, two-click bearing mode and terrain-dependent running.
- [x] Phase 1 initial implementation — road surfaces, stairs, vegetation,
  street furniture, gates, poles, pylons and wires ([2c350e5](https://github.com/laurioma/digiorienteering_ai/commit/2c350e5)).
- [x] Phase 2 initial implementation — building details, walls, fences,
  waterways, bridges, cliffs and collision handling ([62b6749](https://github.com/laurioma/digiorienteering_ai/commit/62b6749)).
