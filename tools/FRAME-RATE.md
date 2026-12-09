# Floor chunking experiment

Enable only for controlled comparisons with `?floorChunks=1` on the browser URL. Default behavior is unchanged. The experiment partitions only big dungeon floor instance sets, retaining each tile's transform, materials, colors and shadow flags. More localized bounding spheres let Three.js reject distant batches without changing game simulation or navigation.

`node tools/bench-floor-culling.mjs [baselineGitRef]` compares the original and candidate source on 100 seeded dungeon layouts and 400 views with Three.js frustum checks and bounds read from the game's GLBs. It verifies all tile instance records are identical and that discarded chunks contain no individual tile sphere intersecting the camera.

- Floor tile instances in visible batches: 331,208 → 163,463 (50.6% fewer).
- Visible floor batches: 1,600 → 3,325 (2.08×). These are prospective floor draws, not total renderer draw counts.
- This is a geometry workload result, not a measured FPS gain. The extra draws could outweigh the benefit. Enable by default only after before/after GPU timing and actual gameplay checks on representative devices. Compare identical settings with dynamic resolution disabled, include p50/p95/p99 frame times, and check stability during dungeon combat and room transitions.

The normal browser bundles built using lockfile-verified Three.js and esbuild. A real Chromium run was unavailable in the test environment.
