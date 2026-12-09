import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

// Compare exact waypoints, not merely reachability or path length.
const root = new URL('../', import.meta.url);
const base = process.argv[2] || 'd710f7d193e1c68eaa9145e457a33d515f1a43d8';
const before = execFileSync('git', ['show', base + ':src/level.js'], { cwd: root, encoding: 'utf8' });
const after = readFileSync(new URL('src/level.js', root), 'utf8');
const range = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b));
function methods(s) {
  return new Function('THREE', 'CELL', 'return new (class {' +
    range(s, '  idx(x, y)', '  alloc(w, h)') +
    range(s, '  nearestFloor(x, y)', '  randomFloorIn(r)') + '})()')(THREE, 2);
}

const a = methods(before), b = methods(after);
let seed = 7983;
const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
let checks = 0;
for (let map = 0; map < 36; map++) {
  const w = 12 + map, h = 16 + map, cells = new Uint8Array(w * h);
  for (let i = 0; i < cells.length; i++) cells[i] = +(
    map % 6 === 0 || (map % 6 === 1 ? i % w !== (w >> 1) : rng() > .27)
  );
  Object.assign(a, { w, h, cells });
  Object.assign(b, { w, h, cells });
  const point = () => new THREE.Vector3(rng() * (w * 2 + 8) - 4, rng() * 4, rng() * (h * 2 + 8) - 4);
  for (let i = 0; i < 160; i++) {
    // Includes short routes, off-grid clicks, open fields and blocked paths.
    const from = point(), to = i % 20 ? point() : from.clone();
    const expect = a.findPath(from, to), got = b.findPath(from, to);
    assert.deepEqual(got, expect);
    const snapshot = got.map(p => p.clone());
    b.findPath(point(), point());
    assert.deepEqual(got, snapshot, 'subsequent searches must not mutate returned waypoints');
    checks++;
  }
}
console.log(`${checks} exact waypoint comparisons and retained-route checks passed.`);
