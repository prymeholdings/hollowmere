# Floor chunking experiment

Enable only for controlled comparisons with `?floorChunks=1` on the browser URL. Default behavior is unchanged. The experiment partitions only big dungeon floor instance sets, retaining each tile's transform, materials, colors and shadow flags. More localized bounding spheres let Three.js reject distant batches without changing game simulation or navigation.

`node tools/bench-floor-culling.mjs [baselineGitRef]` compares the original and candidate source on 100 seeded dungeon layouts and 400 views with Three.js frustum checks and bounds read from the game's GLBs. It verifies all tile instance records are identical and that discarded chunks contain no individual tile sphere intersecting the camera.

- Floor tile instances in visible batches: 331,208 → 163,463 (50.6% fewer).
- Visible floor batches: 1,600 → 3,325 (2.08×). These are prospective floor draws, not total renderer draw counts.
- This is a geometry workload result, not a measured FPS gain. The extra draws could outweigh the benefit. Enable by default only after before/after GPU timing and actual gameplay checks on representative devices. Compare identical settings with dynamic resolution disabled, include p50/p95/p99 frame times, and check stability during dungeon combat and room transitions.

The normal browser bundles built using lockfile-verified Three.js and esbuild. A real Chromium run was unavailable in the test environment.

## Minimap and exploration

The small map skips terrain outside the canvas while preserving any edge
strokes. The full map and entity markers retain their draw ordering. The
exploration disk updates when the player crosses a tile boundary (or when
the radius or level buffer changes), rather than on every frame.

Run `node tools/bench-minimap.mjs [baselineGitRef]` to repeat the operation
comparison. Across 400 view configurations, visible draw commands, including
markers, matched. For the small map cases, terrain reads fell from 1,049,250
to 193,032 and paint calls from 608,750 to 97,661. Across a synthetic
6,000-frame route with varying radius and a map replacement, exploration
tile writes fell from 791,289 to 58,855 with identical end state. These
are operation counts, not measured FPS or a GPU benchmark.

## Per-frame pointer targeting

Pointer targeting now uses scalar arithmetic instead of allocating two
temporary vectors per eligible entity. It retains hit order, strict radius
checks and the existing handling of hits behind the ray origin.

`node tools/bench-picking.mjs [baselineGitRef]` compares the original and
updated methods over 20,000 deterministic rays, plus explicit edge cases.
A separate running-game check in headless Chrome 159 with SwiftShader matched
25,347 target selections across town and two seeded dungeon floors.
Alternating six batches of 8,192 calls per method measured about 6–10% lower
median CPU time for this routine in those scenes, not an FPS measurement.

## Navigation search allocations

A* reuses its per-level search buffers and heap storage instead of allocating
three grid-sized arrays per search and a pair per heap entry. It preserves
the same scores, neighbor order, priority ties, iteration cap, and corner
checks. Returned waypoints do not reference the reused buffers.

Run `node tools/bench-pathfinding.mjs [baselineGitRef]` to compare exact
world-space routes and check that later searches do not mutate a route.
The fixture covers 5,760 queries across 36 grids, including open, blocked,
and disconnected areas.

In a running Chrome 159 build (SwiftShader, Low settings), 2,104 route
comparisons on the actual town and dungeon layouts (floors 1 and 40) matched
exactly, including 304 routes from live entity positions. In eight alternating
passes per layout, median route-batch CPU time fell from 93.6 to 48.5 ms in town,
74.6 to 46.9 ms on floor 1, and 69.1 to 41.4 ms on floor 40. These deliberately
path-heavy batches isolate the routine; they are not frame times or hardware FPS.
