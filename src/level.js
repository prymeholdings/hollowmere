import * as THREE from 'three';
import { diff } from './difficulty.js';
import { Settings } from './settings.js';
import { bakeStatic } from './perf.js';
import { makeWater, tickWater } from './water.js';
import { G, MAX_FLOOR } from './state.js';
import { ENEMIES, BOSSES, QUEST_GIVER, FINAL_BOSS } from './data.js';
import { rand, randi, pick, box, cyl, cone, sphere } from './util.js';
import { generate, randomGem } from './items.js';
import { Enemy, Interact, Loot, Villager, resetRealNpcBudget } from './entities.js';
import { prop, propMesh } from './assets.js';
import { genInterior, buildInteriorEnv, buildInterior, interiorPeople, interiorStation, buildingTitle } from './interior.js';
import { weatherize, groundDetail, addDetail, grassField, flowers, grimeTexture } from './textures.js';

export const CELL = 2;

// Keep the experiment opt-in until hardware frame-time benchmarks show a win.
const floorChunking = typeof location !== 'undefined' &&
  new URLSearchParams(location.search).get('floorChunks') === '1';

export const TOWN_W = 84, TOWN_H = 80;
// rows of buildings packed along a street: names cycle, widths come from the footprint (homes ~2.4 cells, big buildings ~4)
const HOMES = ['building_home_A_red', 'building_home_B_green', 'building_home_A_yellow', 'building_home_B_blue', 'building_home_A_green', 'building_home_B_red', 'building_home_A_blue', 'building_home_B_yellow'];
const BIG = { tavern: 3.9, market: 4.9, church: 3.4, blacksmith: 3.6, lumbermill: 3.9, tower: 2.6, barracks: 4.6, mine: 5.4 };
function row(axis, fixed, from, to, ry, specials, skip = [], seed = 0) {
  const out = []; let cur = from, k = seed, si = 0;
  while (cur < to) {
    const special = specials[si] && specials[si][1] <= cur ? specials[si++][0] : null;
    const name = special || HOMES[k++ % HOMES.length];
    const kind = Object.keys(BIG).find((n) => name.includes(n));
    const w = kind ? BIG[kind] : 2.6;
    if (cur + w > to) break;
    const c = cur + w / 2;
    const hit = skip.find(([a, b2]) => c + w / 2 > a && c - w / 2 < b2);
    if (hit) { if (special) si--; else k--; cur = hit[1] + 0.3; continue; }
    out.push({ name, c: axis === 'y' ? [fixed, c] : [c, fixed], s: kind ? 5.6 : 5.3, ry });
    cur += w + 0.75;
  }
  return out;
}
const LANTERN_ROW = [
  ...row('y', 67, 3, 59, Math.PI / 2, [['building_tavern_green', 14], ['building_market_green', 24], ['building_tower_B_green', 40], ['building_blacksmith_blue', 44]], [[10.5, 13.5], [29.5, 32.5], [50.5, 53.5]], 0),
  ...row('y', 75, 3, 59, -Math.PI / 2, [['building_church_red', 14], ['building_market_red', 30], ['building_lumbermill_red', 44]], [], 3),
  ...row('y', 62.6, 3, 59, -Math.PI / 2, [['building_tower_A_green', 20], ['building_barracks_blue', 36]], [[10.5, 13.5], [29, 33], [50.5, 53.5]], 5),
];
const LOW_MARKET = [
  ...row('x', 72.6, 2.5, 82, Math.PI, [['building_tavern_yellow', 8], ['building_market_blue', 20], ['building_blacksmith_yellow', 52], ['building_church_green', 64], ['building_tower_A_red', 74]], [[33.5, 50]], 1),
  ...row('x', 63.2, 2.5, 82, 0, [['building_market_green', 22], ['building_tavern_blue', 56]], [[32.5, 35.5], [33.5, 50.5], [69, 73]], 6),
  { name: 'building_well_red', c: [41.5, 70.5], s: 4, ry: 0 },
];
// interiors exist for every proper building (not stages, scaffolds, ranges, catapult towers or wells)
export const enterable = (b) => !/stage|scaffolding|archery|catapult|well|bridge/.test(b.name);
export function townBuildings() {
  return [
      { name: 'building_market_red', c: [8, 6.5], s: 6, ry: 0, npc: 'merchant' },
      { name: 'building_tavern_blue', c: [26, 6.5], s: 6.5, ry: 0 },
      { name: 'building_church_blue', c: [27, 25], s: 6, ry: 0 },
      { name: 'building_blacksmith_green', c: [6, 15.5], s: 5.5, ry: Math.PI / 2 },
      { name: 'building_home_A_yellow', c: [15, 5], s: 6, ry: 0 },
      { name: 'building_home_B_red', c: [19.5, 26.5], s: 5.5, ry: Math.PI },
      { name: 'building_home_A_blue', c: [28.5, 15.5], s: 6, ry: -Math.PI / 2 },
      { name: 'building_tower_A_blue', c: [13, 27], s: 4.5, ry: 0 },
      // east lane
      { name: 'building_home_B_blue', c: [37.5, 5], s: 5.5, ry: 0 },
      { name: 'building_home_A_red', c: [44, 5], s: 5.5, ry: 0 },
      { name: 'building_lumbermill_yellow', c: [43.5, 15], s: 5.5, ry: -Math.PI / 2 },
      { name: 'building_home_A_green', c: [37, 22], s: 5.5, ry: Math.PI / 2 },
      { name: 'building_home_B_green', c: [44, 26], s: 5.5, ry: -Math.PI / 2 },
      { name: 'building_archeryrange_green', c: [43.5, 35.5], s: 5, ry: -Math.PI / 2 },
      // south lane
      { name: 'building_grain', c: [4.5, 43], s: 5.5, ry: 0 },
      { name: 'building_home_B_yellow', c: [12, 44], s: 5.5, ry: 0 },
      { name: 'building_home_A_blue', c: [19, 44], s: 5.5, ry: 0 },
      { name: 'building_stage_A', c: [28, 43.5], s: 5, ry: 0 },
      { name: 'building_market_yellow', c: [35.5, 44], s: 5.5, ry: 0 },
      { name: 'building_tower_B_red', c: [44, 44.5], s: 4.5, ry: 0 },
      // the keep district (east)
      { name: 'building_castle_blue', c: [54, 7.5], s: 7, ry: 0 },
      { name: 'building_barracks_red', c: [54.5, 18], s: 6, ry: -Math.PI / 2 },
      { name: 'building_tower_catapult_red', c: [57, 25.5], s: 4.2, ry: -Math.PI / 2 },
      { name: 'building_tavern_red', c: [54.5, 31], s: 6, ry: -Math.PI / 2 },
      { name: 'building_home_A_red', c: [53, 38], s: 5.5, ry: -Math.PI / 2 },
      { name: 'building_mine_yellow', c: [55, 47.5], s: 6, ry: -Math.PI / 2 },
      // the mill road (south)
      { name: 'building_watermill_green', c: [6, 54], s: 6, ry: 0 },
      { name: 'building_windmill_red', c: [14, 54.5], s: 6, ry: 0 },
      { name: 'building_market_blue', c: [22, 54], s: 5.5, ry: 0 },
      { name: 'building_blacksmith_red', c: [30, 54], s: 5.5, ry: 0 },
      { name: 'building_church_yellow', c: [38, 54], s: 5.5, ry: 0 },
      { name: 'building_scaffolding', c: [45.5, 54.5], s: 5, ry: 0 },
      { name: 'building_tower_A_yellow', c: [52, 55], s: 4.5, ry: 0 },
      // Lantern Row (new east quarter): homes and shops either side of a long street
      ...LANTERN_ROW,
      // Low Market (new south quarter)
      ...LOW_MARKET,
    ].map((b) => ({ ...b }));
}

// Ambient townsfolk (original characters and lines)
const VILLAGERS = [
  { name: 'Marta the Baker', model: 'Mage', tint: 0xffe0c0, at: [22, 16], lines: ['Fresh bread at dawn, if the Wells stay quiet.', 'My oven has been warmer since you came to town.', 'Bring me wheat from the farm and I will bake you something grand. Someday.'] },
  { name: 'Old Tobin', model: 'Knight', tint: 0xb0b0b0, scale: 0.95, at: [12, 18], lines: ['I went down the Well once. Once.', 'Back in my day the skeletons had manners.', 'Mind the third floor. It hums.'] },
  { name: 'Lettie', model: 'Rogue', tint: 0xffd0e0, scale: 0.62, speed: 2.6, roam: 12, at: [18, 24], lines: ['Are you a real hero?', 'I found a shiny rock. It is mine now.', 'Mama says not to go near the Well.'] },
  { name: 'Pell', model: 'Barbarian', tint: 0xd0ffd0, scale: 0.6, speed: 2.6, roam: 12, at: [16, 24], lines: ['Race you to the pond!', 'When I grow up I will fight the Drowned Warden.', 'Your fox is the best fox.'] },
  { name: 'Hanne the Farmer', model: 'Barbarian', tint: 0xffe8a0, at: [8, 39.5], roam: 4, lines: ['Good soil this year. Strange glowing worms, though.', 'The crows will not go near the Well field.', 'Nothing beats an honest harvest.'] },
  { name: 'Gaffer Rusk', model: 'Knight', tint: 0xc8a080, mode: 'fish', at: [10.5, 25.5], ry: -Math.PI / 2, lines: ['Shh. You will scare the perch.', 'Feed a glowfin to your fox. Trust me.', 'Biggest catch I ever saw was an old boot. Still proud of it.'] },
  { name: 'Wren the Bard', model: 'Rogue_Hooded', tint: 0xd8c0ff, mode: 'perform', cape: '#7a2a8a', at: [28, 41.2], lines: ['A song for the brave, a coin for the bard!', 'I am writing a ballad about you. It needs more dragons.', 'Every hero needs a theme tune.'] },
  { name: 'Captain Arlo', model: 'Knight', mode: 'guard', helm: true, headgear: 'Knight_Helmet', gear: { weapon: ['2H_Sword'], offhand: [] }, cape: '#1f3f8c', at: [17, 31.5], lines: ['The south road is safe. For now.', 'Report anything strange that crawls out of the Well.', 'Stand tall, adventurer.'] },
  { name: 'Guard Bexley', model: 'Knight', mode: 'guard', helm: true, headgear: 'Knight_Helmet', gear: { weapon: ['2H_Sword'], offhand: [] }, cape: '#1f3f8c', at: [33, 11.5], ry: -Math.PI / 2, lines: ['Move along.', 'Quiet shift. I like quiet shifts.', 'Heard the lumbermill is hiring.'] },
  { name: 'Sister Ama', model: 'Mage', tint: 0xffffff, cape: '#e8e8e8', at: [26, 21], roam: 5, lines: ['Brother Fennick never sleeps. I worry.', 'May the light keep your lantern lit.', 'Rest is a weapon too.'] },
  { name: 'Joss the Woodcutter', model: 'Barbarian', tint: 0xc0a080, at: [40, 16], roam: 6, lines: ['Timber for the walls, timber for the bridges.', 'Hear that creak? That is the mill singing.', 'Never trust a tree that moves.'] },
  { name: 'Archer Tamsin', model: 'Rogue', tint: 0xc0ffc0, mode: 'guard', at: [39, 35.5], ry: Math.PI / 2, lines: ['Bullseye, three times running.', 'Want lessons? Bring arrows.', 'The skeleton archers below cheat. I am sure of it.'] },
  { name: 'Merchant Faye', model: 'Rogue_Hooded', tint: 0xfff0b0, cape: '#c08020', at: [35.5, 41.5], roam: 3, lines: ['Silks from the coast! Well, from the cart.', 'Odessa undercuts me. Do not tell her I said that.', 'Everything is for sale, eventually.'] },
  { name: 'Brin', model: 'Mage', tint: 0xb0d0ff, mode: 'sit', at: [23, 30], ry: Math.PI, lines: ['Lovely day for doing nothing.', 'I counted the clouds. Nineteen.', 'Shh, I am thinking.'] },
  { name: 'Dorran', model: 'Knight', tint: 0xffc0a0, at: [36, 26], roam: 8, lines: ['My roof leaks. Again.', 'You look like someone who fights things.', 'Have you seen my goat?'] },
  { name: 'Commander Hale', model: 'Knight', mode: 'guard', helm: true, headgear: 'Knight_Helmet', gear: { weapon: ['1H_Sword'], offhand: ['Badge_Shield'] }, cape: '#8c1f1f', at: [54, 13.5], lines: ['The keep has stood for three hundred years. It will stand three hundred more.', 'Every tenth floor, the Wells grow a new heart. Be ready.', 'If you see the Sovereign below, do not bow.'] },
  { name: 'Guard Osric', model: 'Knight', mode: 'guard', helm: true, headgear: 'Knight_Helmet', gear: { weapon: ['2H_Sword'], offhand: [] }, cape: '#8c1f1f', at: [50.5, 22], ry: Math.PI / 2, lines: ['Barracks are full. Recruits everywhere.', 'Night watch is the worst. The Well sings at night.', 'Halt. Oh, it is you. Carry on.'] },
  { name: 'Delve the Miner', model: 'Barbarian', tint: 0x9a9080, at: [54, 43], roam: 4, lines: ['We dug too close to the Wells once. Never again.', 'The deep rock glows. Pretty. Dangerous.', 'Gems come from down there, you know. Bring me a radiant one and I will weep.'] },
  { name: 'Miller Odo', model: 'Knight', tint: 0xf0e0c0, at: [15, 50], roam: 5, lines: ['The wind turns the stones, the stones turn the grain.', 'Bread for the whole town, every morning.', 'At night the sails creak like old bones.'] },
  { name: 'Builder Mae', model: 'Barbarian', tint: 0xffc890, at: [44, 50], roam: 4, lines: ['The town keeps growing. So do my blisters.', 'One more house and then I am taking a holiday.', 'Hand me that plank? No? Fine.'] },
  { name: 'Night Watchman Corwin', model: 'Rogue_Hooded', tint: 0xa0a8c0, cape: '#1a1a2a', at: [32, 49.5], roam: 14, lines: ['I keep the lamps lit after dark.', 'The stars look different over the Well.', 'Odd sounds at midnight. Always at midnight.'] },
  { name: 'Ivy', model: 'Rogue', tint: 0xffe0a0, scale: 0.62, speed: 2.4, roam: 10, at: [40, 9], lines: ['Tag, you are it!', 'I can climb the windmill. Almost.', 'Is your sword heavy?'] },
];


// townsfolk with a daily round (original names and lines)
const CROWD_NAMES = ['Abel Thatcher', 'Bryn Cobb', 'Cora Reed', 'Dell Millward', 'Effie Stokes', 'Fitz Oakes', 'Gwen Kettle', 'Hal Underhill', 'Isla Fallow', 'Jem Nettle', 'Kara Ashby', 'Lew Bramble',
  'Maud Hearth', 'Ned Quarry', 'Opal Wicke', 'Pim Larkspur', 'Rhea Dunmore', 'Sam Gristle', 'Tess Ivywood', 'Ugo Pennywhistle', 'Vin Cobb', 'Wynn Reed', 'Ada Stokes', 'Bert Oakes', 'Clem Fallow', 'Dot Kettle'];
const CROWD_LINES = ['Busy day at the Low Market.', 'Have you seen the new houses on Lantern Row?', 'Morning! Or is it afternoon already?', 'My feet ache. Too many errands.', 'The well-water tastes of iron lately.',
  'I am off to the tavern. Purely for medicinal reasons.', 'The Keep doubled the night watch.', 'They say you can hear singing from the Old Well.', 'Prices at the stalls keep going up.', 'Lovely weather for not being in a dungeon.',
  'Mind the cart!', 'If you see my cat, she is called Biscuit.', 'Back home before dark, that is my rule.', 'Hollowmere grows every year.'];
const HUBS = [[17, 19], [41.5, 68], [71, 30], [71, 12], [30, 39.5], [50, 31], [26, 12], [71, 60], [20, 67], [60, 67], [40, 20], [48, 49.5], [8, 22]];
const CROWD_SPECS = ['v_m1', 'v_f1', 'v_m2', 'v_f2', 'v_m3', 'v_f3', 'v_m4', 'v_m5', 'v_f4', 'v_m6', 'v_f5'];
function crowd(L) {
  const homes = L.doors.filter((b) => /home/.test(b.name));
  const work = L.doors.filter((b) => /tavern|market|church|blacksmith/.test(b.name));
  const W = (c) => L.toWorld(...L.nearestFloor(Math.round(c[0]), Math.round(c[1])));
  const n = Settings.quality === 'low' ? 16 : 26;
  const out = [];
  for (let k = 0; k < n; k++) {
    const home = homes[(k * 7) % homes.length];
    const stops = [W(HUBS[k % HUBS.length]), W(HUBS[(k * 5 + 3) % HUBS.length]), W(HUBS[(k * 3 + 7) % HUBS.length]), work[(k * 3) % work.length].door.clone(), home.door.clone()];
    const kid = k % 9 === 4;
    out.push({ name: CROWD_NAMES[k % CROWD_NAMES.length], model: ['Knight', 'Mage', 'Rogue', 'Barbarian', 'Rogue_Hooded'][k % 5], tint: [0xffe0c0, 0xd0d8ff, 0xffd0d0, 0xd0ffd0, 0xfff0b0][k % 5],
      mode: 'routine', at: HUBS[k % HUBS.length], stops, homeDoor: home.door.clone(), speed: kid ? 2.6 : rand(1.6, 2.2), scale: kid ? 0.62 : 1, spec: CROWD_SPECS[k % CROWD_SPECS.length], lines: CROWD_LINES });
  }
  return out;
}

export class Level {
  constructor(scene, kind, floor) {
    this.scene = scene;
    this.kind = kind;
    this.floor = floor;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.rooms = [];
    this.entities = [];
    this.blocked = [];
    this.safe = kind !== 'dungeon';
    resetRealNpcBudget();
    if (kind === 'town') this.genTown();
    else if (kind === 'interior') { const all = townBuildings(); const b = all[floor] || all[4]; b.index = all.indexOf(b); genInterior(this, b); }
    else this.genDungeon();
    this.explored = new Uint8Array(this.w * this.h);
    this.timeU = { value: 0 };
    this.noAO = [];
    this.buildEnv();
    if (kind === 'town') { this.buildTownVisuals(); this.populateTown(); }
    else if (kind === 'interior') { buildInterior(this); this.populateInterior(); }
    else { this.buildDungeonVisuals(); this.addDungeonDetail(); this.populateDungeon(); }
  }

  dispose() {
    // give the graphics card back the textures of everyone who was here (they upload again if needed later)
    const seen = new Set();
    for (const e of this.entities) {
      if (e === G.player || !e.root) continue;
      e.root.traverse((o) => { if (!o.material) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) for (const k in m) { const t = m[k]; if (t && t.isTexture && !seen.has(t)) { seen.add(t); t.dispose(); } } });
    }
    for (const e of this.entities) e.dispose?.();
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.material && o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose();
      if (o.isMesh && o.geometry && o.geometry.userData.baked) o.geometry.dispose(); // frozen corpse meshes are unique to this floor
    });
  }

  add(e) { e.gone = false; this.entities.push(e); this.root.add(e.root); return e; }
  // dead bodies stay on the floor (frozen in their last pose, severed limbs and all); the oldest go once
  // there are too many for the GPU
  keepCorpse(e) {
    const i = this.entities.indexOf(e); if (i >= 0) this.entities.splice(i, 1);
    e.gone = true;
    if (e.ring) e.ring.visible = false;
    e.root.traverse((o) => { if (o.isMesh || o.isSkinnedMesh) o.castShadow = false; });
    (this.corpses = this.corpses || []).push(e);
    if (e.char && e.char.isReal) { e.char.lod = 0; bakeStatic(e.char); } // frozen pose becomes plain static meshes
    G.main?.gore?.track(e.root); // hidden while far away
    // each body is ~20 meshes of its own: keep the newest ones (the blood stays as decals) so memory stays bounded
    const cap = Settings.quality === 'ultra' ? 64 : Settings.quality === 'high' ? 40 : Settings.quality === 'medium' ? 26 : 16;
    const keep = G.main?.gore?.mobile ? Math.min(cap, 10) : cap;
    while (this.corpses.length > keep) {
      const old = this.corpses.shift();
      old.root.parent?.remove(old.root);
      old.root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.userData.baked) o.geometry.dispose(); });
      const gt = G.main?.gore?.tracked; if (gt) { const k = gt.indexOf(old.root); if (k >= 0) gt.splice(k, 1); }
    }
  }
  remove(e) { e.gone = true; const i = this.entities.indexOf(e); if (i >= 0) this.entities.splice(i, 1); this.root.remove(e.root); }

  idx(x, y) { return y * this.w + x; }
  isFloor(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.cells[y * this.w + x] === 1; }
  cellOf(p) { return [Math.floor(p.x / CELL + 0.5), Math.floor(p.z / CELL + 0.5)]; }
  toWorld(x, y) { return new THREE.Vector3(x * CELL, 0, y * CELL); }
  walkable(p) { const [x, y] = this.cellOf(p); return this.isFloor(x, y); }

  alloc(w, h) { this.w = w; this.h = h; this.cells = new Uint8Array(w * h); }
  carve(x0, y0, rw, rh, v = 1) {
    for (let y = y0; y < y0 + rh; y++) for (let x = x0; x < x0 + rw; x++)
      if (x > 0 && y > 0 && x < this.w - 1 && y < this.h - 1) this.cells[this.idx(x, y)] = v;
  }
  center(r) { return [r.x + (r.w >> 1), r.y + (r.h >> 1)]; }

  genDungeon() {
    this.alloc(58, 58);
    const target = randi(9, 13);
    let tries = 0;
    const rooms = [];
    while (rooms.length < target && tries++ < 500) {
      const rw = randi(5, 10), rh = randi(5, 10);
      const r = { x: randi(2, this.w - rw - 3), y: randi(2, this.h - rh - 3), w: rw, h: rh };
      if (rooms.every((o) => r.x - 2 >= o.x + o.w || o.x >= r.x + r.w + 2 || r.y - 2 >= o.y + o.h || o.y >= r.y + r.h + 2)) rooms.push(r);
    }
    const ordered = [rooms.shift()];
    while (rooms.length) {
      const last = this.center(ordered[ordered.length - 1]);
      let bi = 0, bd = 1e9;
      rooms.forEach((r, i) => { const c = this.center(r); const d = Math.hypot(c[0] - last[0], c[1] - last[1]); if (d < bd) { bd = d; bi = i; } });
      ordered.push(rooms.splice(bi, 1)[0]);
    }
    this.rooms = ordered;
    for (const r of this.rooms) this.carve(r.x, r.y, r.w, r.h);
    for (let i = 1; i < this.rooms.length; i++) this.corridor(this.center(this.rooms[i - 1]), this.center(this.rooms[i]));
    for (let i = 0; i < 2; i++) this.corridor(this.center(pick(this.rooms)), this.center(pick(this.rooms)));
    this.startPos = this.toWorld(...this.center(this.rooms[0]));
    this.downPos = this.toWorld(...this.center(this.rooms[this.rooms.length - 1]));
  }
  corridor(a, b) {
    let [x, y] = a;
    const hx = () => { while (x !== b[0]) { this.carve(x, y, 2, 2); x += Math.sign(b[0] - x); } };
    const vy = () => { while (y !== b[1]) { this.carve(x, y, 2, 2); y += Math.sign(b[1] - y); } };
    if (Math.random() < 0.5) { hx(); vy(); } else { vy(); hx(); }
    this.carve(x, y, 2, 2);
  }

  genTown() {
    this.alloc(TOWN_W, TOWN_H);
    this.carve(1, 1, TOWN_W - 2, TOWN_H - 2);
    this.buildings = townBuildings();
    this.blocked = [{ x: 4, y: 23, w: 7, h: 5, type: 'pond' }, { x: 8, y: 54, w: 5, h: 4, type: 'pond', deep: true }, { x: 16, y: 16, w: 2, h: 2, type: 'well' }, { x: 41, y: 70, w: 2, h: 2, type: 'well' }];
    this.buildingObjs = [];
    this.doors = [];
    this.buildings.forEach((b, i) => {
      const o = prop(b.name);
      o.scale.setScalar(b.s);
      o.rotation.y = b.ry;
      o.position.set(b.c[0] * CELL, 0, b.c[1] * CELL);
      o.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(o);
      const x0 = Math.floor(bb.min.x / CELL + 0.5 + 0.25), x1 = Math.floor(bb.max.x / CELL + 0.5 - 0.25);
      const y0 = Math.floor(bb.min.z / CELL + 0.5 + 0.25), y1 = Math.floor(bb.max.z / CELL + 0.5 - 0.25);
      this.carve(x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0);
      b.front = Math.round(bb.max.z / CELL) + 1;
      // the door is on the building's local +z side
      const dx = Math.round(Math.sin(b.ry)), dz = Math.round(Math.cos(b.ry));
      const ext = Math.abs(dx) * (bb.max.x - bb.min.x) / 2 + Math.abs(dz) * (bb.max.z - bb.min.z) / 2;
      b.dir = [dx, dz];
      b.door = new THREE.Vector3(b.c[0] * CELL + dx * (ext + 0.9), 0, b.c[1] * CELL + dz * (ext + 0.9));
      b.index = i;
      if (enterable(b)) this.doors.push(b);
      this.buildingObjs.push(o);
    });
    for (const b of this.blocked) this.carve(b.x, b.y, b.w, b.h, 0);
    // door steps stay walkable
    for (const b of this.doors) { const [cx, cy] = this.cellOf(b.door); this.carve(cx, cy, 1, 1, 1); }
    this.trees = [[3, 9], [30, 10], [11, 31], [22, 31], [31, 21], [3, 31], [20, 11], [13, 11], [31, 30], [9, 20], [34, 12], [46, 20], [34, 30], [24, 36], [8, 36], [46, 40], [31, 46], [39, 33], [2, 37], [15, 38],
      [47, 4], [47, 28], [58, 13], [58, 36], [51, 44], [47, 47], [2, 47], [10, 47], [26, 47], [36, 47], [19, 58], [34, 58], [2, 57],
      [82, 3], [82, 58], [2, 77], [82, 77], [34, 77], [50, 77]];
    for (const [x, y] of this.trees) if (this.isFloor(x, y)) this.cells[this.idx(x, y)] = 0;
    this.startPos = this.toWorld(17, 21);
    this.portalPos = this.toWorld(20, 19);
  }

  nearestFloor(x, y) {
    if (this.isFloor(x, y)) return [x, y];
    for (let r = 1; r < 8; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          if (this.isFloor(x + dx, y + dy)) return [x + dx, y + dy];
        }
    return [x, y];
  }

  lineClear(a, b, radius = 0.45) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return true;
    const steps = Math.ceil(len / 0.4);
    const sx = (-dz / len) * radius, sz = (dx / len) * radius;
    const p = new THREE.Vector3();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = a.x + dx * t, z = a.z + dz * t;
      if (!this.walkable(p.set(x, 0, z)) || !this.walkable(p.set(x + sx, 0, z + sz)) || !this.walkable(p.set(x - sx, 0, z - sz))) return false;
    }
    return true;
  }

  astar(a, b) {
    const W = this.w, N = W * this.h;
    // Path searches are synchronous. Reuse scratch space on this level; the
    // returned waypoints are independent of these buffers.
    if (!this.pathScratch || this.pathScratch.g.length !== N) {
      this.pathScratch = { g: new Float32Array(N), came: new Int32Array(N),
        closed: new Uint8Array(N), nodes: [], scores: [] };
    }
    const { g, came, closed, nodes, scores } = this.pathScratch;
    g.fill(Infinity); came.fill(-1); closed.fill(0);
    const start = a[1] * W + a[0], goal = b[1] * W + b[0];
    let size = 0;
    // Keep the original strict comparisons and left-child-first tie order.
    const push = (i, f) => {
      let c = size++;
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (scores[p] <= f) break;
        nodes[c] = nodes[p]; scores[c] = scores[p]; c = p;
      }
      nodes[c] = i; scores[c] = f;
    };
    const pop = () => {
      const top = nodes[0], last = nodes[--size], f = scores[size];
      if (!size) return top;
      let c = 0;
      for (;;) {
        const l = 2 * c + 1, r = l + 1;
        let m = c, best = f;
        if (l < size && scores[l] < best) { m = l; best = scores[l]; }
        if (r < size && scores[r] < best) { m = r; best = scores[r]; }
        if (m === c) break;
        nodes[c] = nodes[m]; scores[c] = best; c = m;
      }
      nodes[c] = last; scores[c] = f;
      return top;
    };
    const hfn = (i) => { const dx = Math.abs((i % W) - b[0]), dy = Math.abs(((i / W) | 0) - b[1]); return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy); };
    g[start] = 0; push(start, hfn(start));
    let iter = 0;
    while (size && iter++ < 6000) {
      const cur = pop();
      if (cur === goal) break;
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % W, cy = (cur / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (!this.isFloor(nx, ny)) continue;
        if (dx && dy && (!this.isFloor(cx + dx, cy) || !this.isFloor(cx, cy + dy))) continue;
        const ni = ny * W + nx;
        const ng = g[cur] + (dx && dy ? Math.SQRT2 : 1);
        if (ng < g[ni]) { g[ni] = ng; came[ni] = cur; push(ni, ng + hfn(ni)); }
      }
    }
    if (came[goal] === -1 && goal !== start) return [];
    const out = [];
    for (let c = goal; c !== start && c !== -1; c = came[c]) out.push([c % W, (c / W) | 0]);
    return out.reverse();
  }

  findPath(from, to) {
    const [tx, ty] = this.cellOf(to);
    const destOk = this.isFloor(tx, ty);
    const dest = new THREE.Vector3(to.x, 0, to.z);
    if (destOk && this.lineClear(from, to)) return [dest];
    const a = this.nearestFloor(...this.cellOf(from));
    const b = this.nearestFloor(tx, ty);
    if (a[0] === b[0] && a[1] === b[1]) return [destOk ? dest : this.toWorld(...b)];
    const ids = this.astar(a, b);
    if (!ids.length) return [];
    const pts = ids.map(([x, y]) => this.toWorld(x, y));
    if (destOk) pts[pts.length - 1] = dest;
    const out = [];
    let cur = from, i = 0;
    while (i < pts.length) {
      let j = Math.min(pts.length - 1, i + 12);
      while (j > i && !this.lineClear(cur, pts[j])) j--;
      out.push(pts[j]); cur = pts[j]; i = j + 1;
    }
    return out;
  }

  randomFloorIn(r) {
    for (let t = 0; t < 20; t++) {
      const x = randi(r.x + 1, r.x + r.w - 2), y = randi(r.y + 1, r.y + r.h - 2);
      if (this.isFloor(x, y)) return this.toWorld(x, y).add(new THREE.Vector3(rand(-0.5, 0.5), 0, rand(-0.5, 0.5)));
    }
    return this.toWorld(...this.center(r));
  }

  explore(p, radius = 7) {
    const [cx, cy] = this.cellOf(p);
    // Exploration only grows during a level. Revisit the disk when its cell,
    // radius, or backing map changes, not on every stationary frame.
    if (this.explored === this.lastExploreMap && cx === this.lastExploreX &&
        cy === this.lastExploreY && radius === this.lastExploreRadius) return;
    this.lastExploreMap = this.explored;
    this.lastExploreX = cx; this.lastExploreY = cy; this.lastExploreRadius = radius;
    for (let y = cy - radius; y <= cy + radius; y++) for (let x = cx - radius; x <= cx + radius; x++)
      if (x >= 0 && y >= 0 && x < this.w && y < this.h && (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius) this.explored[this.idx(x, y)] = 1;
  }

  // ---------- visuals ----------
  instanced(geo, list) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const im = new THREE.InstancedMesh(geo, m, list.length);
    const mat4 = new THREE.Matrix4();
    list.forEach((it, i) => {
      mat4.compose(it.p, it.q || new THREE.Quaternion(), it.s || new THREE.Vector3(1, 1, 1));
      im.setMatrixAt(i, mat4);
      im.setColorAt(i, new THREE.Color(it.c));
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.receiveShadow = true;
    this.root.add(im);
    return im;
  }

  buildEnv() {
    const theme = Math.floor((this.floor - 1) / 3) % 4;
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.root.add(this.sun, this.sun.target);
    if (this.kind === 'interior') buildInteriorEnv(this);
    else if (this.kind === 'town') {
      this.scene.background = new THREE.Color(0x9fb8d8);
      this.scene.fog = new THREE.Fog(0x9fb8d8, 55, 120);
      this.ambient = new THREE.HemisphereLight(0xd8e4ff, 0x5a6a40, Settings.grit === 'classic' ? 1.4 : 1.1);
      this.sun.color.set(0xffe2b8); this.sun.intensity = Settings.grit === 'classic' ? 2.6 : 2.2;
      this.scene.environmentIntensity = 0.3;
    } else {
      const tint = [0x5a6a90, 0x8a5a4a, 0x4a7a5a, 0x7a4a8a][theme];
      this.scene.background = new THREE.Color(0x030305);
      this.scene.fog = new THREE.Fog(0x040304, 24, 50);
      this.ambient = new THREE.HemisphereLight(tint, 0x2a2a34, Settings.grit === 'classic' ? 1.9 : 1.3);
      this.sun.color.set(tint); this.sun.intensity = Settings.grit === 'classic' ? 1.3 : 0.95;
      this.scene.environmentIntensity = 0.12;
    }
    this.root.add(this.ambient);
  }

  instancedProp(name, list, opts = {}) {
    const src = propMesh(name);
    if (!src || !list.length) return null;
    const m4 = new THREE.Matrix4();
    const srcM = new THREE.Matrix4();
    const noRotation = new THREE.Quaternion();
    const unitScale = new THREE.Vector3(1, 1, 1);
    const tint = new THREE.Color();
    src.updateWorldMatrix(true, false);
    srcM.copy(src.matrixWorld);
    const batches = new Map();
    if (opts.chunkSize && list.length >= 128) {
      // Keep instance buffers local so Three.js can skip distant floor meshes.
      // Shared geometry/materials and all original transforms are preserved.
      for (const it of list) {
        const key = `${Math.floor(it.p.x / opts.chunkSize)},${Math.floor(it.p.z / opts.chunkSize)}`;
        const batch = batches.get(key);
        if (batch) batch.push(it); else batches.set(key, [it]);
      }
    } else batches.set('', list);
    let first = null;
    for (const batch of batches.values()) {
      const im = new THREE.InstancedMesh(src.geometry, opts.material || src.material, batch.length);
      batch.forEach((it, i) => {
        m4.compose(it.p, it.q || noRotation, it.s || unitScale).multiply(srcM);
        im.setMatrixAt(i, m4);
        if (it.c) im.setColorAt(i, tint.set(it.c));
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = opts.cast ?? true;
      im.receiveShadow = true;
      if (opts.chunkSize) im.name = `dungeon-floor:${name}`;
      this.root.add(im);
      first ??= im;
    }
    return first;
  }

  placeProp(name, p, scale = 1, ry = 0) {
    const o = prop(name);
    o.position.copy(p);
    o.scale.setScalar(scale);
    o.rotation.y = ry;
    if (this.kind !== 'dungeon' || /^(pillar|wall|floor)/.test(name)) { if (/^(building_|fence|tent|tree|crate|barrel|wall|floor|pillar|weaponrack|resource_|pallet|well)/.test(name)) weatherize(o, /^building_/.test(name) ? 1 : 0.7); }
    this.root.add(o);
    return o;
  }

  buildDungeonVisuals() {
    const theme = Math.floor((this.floor - 1) / 3) % 4;
    const tint = [0xffffff, 0xffd8c0, 0xd0ffd8, 0xe8d0ff][theme];
    const Y = new THREE.Vector3(0, 1, 0);
    const half = new THREE.Vector3(0.5, 0.5, 0.5);
    const floors = { floor_tile_large: [], floor_dirt_large: [], floor_tile_small_broken_A: [], floor_tile_small_weeds_A: [] };
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (!this.isFloor(x, y)) continue;
      const r = Math.random();
      const p = new THREE.Vector3(x * CELL, 0, y * CELL);
      const q = new THREE.Quaternion().setFromAxisAngle(Y, Math.floor(Math.random() * 4) * Math.PI / 2);
      if (r < 0.74) floors.floor_tile_large.push({ p, q, s: half, c: tint });
      else if (r < 0.84) floors.floor_dirt_large.push({ p, q, s: half, c: tint });
      else if (r < 0.95) floors.floor_tile_small_broken_A.push({ p, q, c: tint });
      else floors.floor_tile_small_weeds_A.push({ p, q, c: tint });
    }
    for (const k in floors) this.instancedProp(k, floors[k], { cast: false, chunkSize: floorChunking ? 12 * CELL : 0 });
    // walls along floor/solid edges
    const walls = { wall: [], wall_cracked: [], wall_broken: [] };
    const low = [];
    const verts = new Map();
    this.northWalls = [];
    const dirs = [[0, -1, 0], [0, 1, Math.PI], [-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2]];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (!this.isFloor(x, y)) continue;
      for (const [dx, dy, ry] of dirs) {
        if (this.isFloor(x + dx, y + dy)) continue;
        const p = new THREE.Vector3(x * CELL + dx * (CELL / 2 + 0.25), 0, y * CELL + dy * (CELL / 2 + 0.25));
        const q = new THREE.Quaternion().setFromAxisAngle(Y, ry);
        const south = dy === 1;
        if (south) low.push({ p, q, s: new THREE.Vector3(0.5, 0.18, 0.5), c: tint });
        else {
          const r = Math.random();
          (r < 0.8 ? walls.wall : r < 0.93 ? walls.wall_cracked : walls.wall_broken).push({ p, q, s: half, c: tint });
          if (dy === -1) this.northWalls.push({ p: p.clone(), x, y });
        }
        // corner vertices
        const ends = dx === 0 ? [[x * CELL - 1, y * CELL + dy], [x * CELL + 1, y * CELL + dy]] : [[x * CELL + dx, y * CELL - 1], [x * CELL + dx, y * CELL + 1]];
        for (const [vx, vz] of ends) {
          const key = vx + ',' + vz;
          const prev = verts.get(key);
          verts.set(key, { x: vx + dx * 0.25, z: vz + dy * 0.25, low: (prev ? prev.low : true) && south });
        }
      }
    }
    for (const k in walls) this.instancedProp(k, walls[k]);
    this.instancedProp('wall', low);
    // which cells are open floor, as the walls were built (gore uses it to stop at the walls)
    this.wallMask = new Uint8Array(this.w * this.h); for (let i = 0; i < this.w * this.h; i++) this.wallMask[i] = this.cells[i] === 1 ? 1 : 0;
    const pillars = [], lowP = [];
    for (const v of verts.values()) (v.low ? lowP : pillars).push({ p: new THREE.Vector3(v.x, 0, v.z), s: new THREE.Vector3(0.38, v.low ? 0.1 : 0.52, 0.38), c: tint });
    this.instancedProp('pillar', pillars);
    this.instancedProp('pillar', lowP);
    // torches on north walls
    this.torches = [];
    this.flames = [];
    const nw = this.northWalls.slice().sort(() => Math.random() - 0.5);
    const used = [];
    for (const w of nw) {
      if (this.torches.length >= 10) break;
      if (used.some((u) => Math.abs(u.x - w.x) + Math.abs(u.y - w.y) < 6)) continue;
      used.push(w);
      const p = w.p.clone().add(new THREE.Vector3(0, 1.3, 0.3));
      const t = this.placeProp('torch_mounted', p, 0.6);
      const l = new THREE.PointLight(0xff9a45, 16, 11, 1.3);
      l.position.copy(p).add(new THREE.Vector3(0, 0.5, 0.6));
      this.root.add(l);
      this.torches.push(l);
      this.flames.push(p.clone().add(new THREE.Vector3(0, 0.45, 0.3)));
    }
    // banners on some north walls
    for (const w of nw.slice(0, 40)) {
      if (Math.random() < 0.18 && !used.some((u) => u.x === w.x && u.y === w.y)) this.placeProp(Math.random() < 0.5 ? 'banner_patternA_red' : 'banner_thin_blue', w.p.clone().add(new THREE.Vector3(0, -0.2, -0.05)), 0.5);
    }
    // room props
    const propSet = [['barrel_large', 0.5], ['barrel_small', 0.7], ['crates_stacked', 0.5], ['box_stacked', 0.35], ['keg', 0.45], ['trunk_large_A', 0.7], ['rubble_half', 0.4], ['table_long_broken', 0.55], ['sword_shield_broken', 0.8], ['shelf_small_candles', 1]];
    for (let i = 1; i < this.rooms.length; i++) {
      const r = this.rooms[i];
      const n = Math.floor(Math.random() * 4) + 1;
      for (let k = 0; k < n; k++) {
        const edge = Math.floor(Math.random() * 4);
        let x, y;
        if (edge === 0) { x = r.x + 1 + Math.floor(Math.random() * (r.w - 2)); y = r.y; }
        else if (edge === 1) { x = r.x + 1 + Math.floor(Math.random() * (r.w - 2)); y = r.y + r.h - 1; }
        else if (edge === 2) { x = r.x; y = r.y + 1 + Math.floor(Math.random() * (r.h - 2)); }
        else { x = r.x + r.w - 1; y = r.y + 1 + Math.floor(Math.random() * (r.h - 2)); }
        if (!this.isFloor(x, y)) continue;
        let solid = 0, door = false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          const inside = nx >= r.x && nx < r.x + r.w && ny >= r.y && ny < r.y + r.h;
          if (!this.isFloor(nx, ny)) solid++; else if (!inside) door = true;
        }
        if (solid !== 1 || door) continue;
        const [name, sc] = pick(propSet);
        this.placeProp(name, this.toWorld(x, y), sc, Math.random() * Math.PI * 2);
        this.cells[this.idx(x, y)] = 2;
      }
      if (r.w >= 8 && r.h >= 8 && Math.random() < 0.6) {
        for (const [px, py] of [[r.x + 2, r.y + 2], [r.x + r.w - 3, r.y + 2], [r.x + 2, r.y + r.h - 3], [r.x + r.w - 3, r.y + r.h - 3]]) {
          if (!this.isFloor(px, py)) continue;
          this.placeProp('pillar_decorated', this.toWorld(px, py), 0.45);
          this.cells[this.idx(px, py)] = 2;
        }
      }
    }
    for (let i = 0; i < 25; i++) {
      const p = this.randomFloorIn(pick(this.rooms));
      this.placeProp(pick(['rubble_half', 'bottle_A_brown', 'coin_stack_medium', 'candle_triple']), p, 0.2 + Math.random() * 0.2, Math.random() * 6);
    }
  }

  addDungeonDetail() {
    const theme = Math.floor((this.floor - 1) / 3) % 4;
    const cellPx = 20;
    const moss = ['rgba(70,110,60,0.35)', 'rgba(120,60,30,0.35)', 'rgba(60,120,70,0.4)', 'rgba(90,60,120,0.35)'][theme];
    const isF = (x, y) => x >= 0 && y >= 0 && x < this.w && y < this.h && this.cells[this.idx(x, y)] > 0;
    const t = grimeTexture(this.w * cellPx, cellPx, isF, this.w, this.h, moss);
    const W = this.w * CELL;
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(W, W), m);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(W / 2 - CELL / 2, 0.025, W / 2 - CELL / 2);
    plane.renderOrder = 1;
    this.root.add(plane);
    this.noAO.push(plane);
    // reflective puddles
    const pm = new THREE.MeshStandardMaterial({ color: 0x1a2430, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    for (let i = 0; i < 14; i++) {
      const r = this.rooms[randi(0, this.rooms.length - 1)];
      const p = this.randomFloorIn(r);
      const pd = new THREE.Mesh(new THREE.CircleGeometry(1, 20), pm);
      pd.rotation.x = -Math.PI / 2; pd.scale.set(rand(0.4, 1.1), rand(0.3, 0.8), 1); pd.rotation.z = rand(0, 3);
      pd.position.set(p.x, 0.03, p.z); pd.renderOrder = 2;
      this.root.add(pd);
      this.noAO.push(pd);
    }
  }

  groundTexture() {
    const S = 2048, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const span = (this.w + 16) * CELL;
    const toPx = (wx) => ((wx + 16) / span) * S;
    g.fillStyle = '#4f7a36'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 16000; i++) {
      const x = Math.random() * S, y = Math.random() * S, r = (Math.random() * 6 + 1) * S / 1024;
      g.fillStyle = `rgba(${40 + Math.random() * 50},${90 + Math.random() * 60},${30 + Math.random() * 30},${0.25 + Math.random() * 0.3})`;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    const path = (pts, w) => {
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (const [col, ww] of [['rgba(110,88,60,0.5)', w * 1.4], ['#8a7050', w], ['rgba(150,125,90,0.6)', w * 0.5]]) {
        g.strokeStyle = col; g.lineWidth = ww;
        g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(toPx(x * CELL), toPx(z * CELL)) : g.moveTo(toPx(x * CELL), toPx(z * CELL)))); g.stroke();
      }
    };
    const pw = (3.2 / span) * S * CELL / 2;
    path([[17, 33], [17, 22], [17, 12]], pw);
    path([[7, 10.5], [12, 12.5], [17, 13], [22, 12.5], [26, 10.5]], pw);
    path([[17, 21], [23, 23], [26.5, 28.5]], pw * 0.8);
    path([[17, 21], [11, 22.5], [8, 22]], pw * 0.8);
    path([[26, 10.5], [33, 11], [40, 11.5], [40, 20], [40, 30], [40, 38]], pw);
    path([[17, 33], [17, 38.5], [30, 39], [40, 38.5]], pw);
    path([[17, 38.5], [8, 39], [4, 39.5]], pw * 0.8);
    path([[40, 20], [33, 20.5], [28.5, 20]], pw * 0.7);
    path([[40, 11.5], [45, 12], [50, 12.5], [54, 12]], pw);
    path([[50, 12.5], [50, 22], [50.5, 31], [50, 38], [50, 46], [48, 49.5]], pw);
    path([[40, 38.5], [44, 41], [46, 46], [48, 49.5]], pw * 0.8);
    path([[4, 49.5], [14, 49.5], [26, 50], [38, 49.5], [48, 49.5], [54, 50]], pw);
    path([[17, 38.5], [17, 49.5]], pw * 0.8);
    // Lantern Row and the Low Market
    path([[54, 12], [61, 12], [71, 12]], pw);
    path([[71, 2], [71, 30], [71, 50], [71, 67]], pw * 1.1);
    path([[50, 31], [60, 31], [71, 31]], pw * 0.8);
    path([[2, 67], [20, 67], [41.5, 67], [60, 67], [82, 67]], pw * 1.1);
    path([[34, 49.5], [34, 58], [34, 67]], pw * 0.8);
    path([[49, 49.5], [49, 58], [49, 67]], pw * 0.8);
    path([[54, 50], [60, 52], [71, 52]], pw * 0.8);
    // farm field
    g.fillStyle = '#6a4e2e'; g.fillRect(toPx(2 * CELL), toPx(33.5 * CELL), toPx(10 * CELL) - toPx(2 * CELL), toPx(37.5 * CELL) - toPx(33.5 * CELL));
    for (let r = 0; r < 9; r++) { g.fillStyle = r % 2 ? '#5a4024' : '#7a9a3a'; g.fillRect(toPx(2.2 * CELL), toPx((33.8 + r * 0.42) * CELL), toPx(9.8 * CELL) - toPx(2.2 * CELL), 5); }
    // cobbled plaza
    const cx = toPx(16.5 * CELL), cz = toPx(16.5 * CELL), pr = (7.5 / span) * S * CELL;
    g.fillStyle = '#5e574e'; g.beginPath(); g.arc(cx, cz, pr, 0, 7); g.fill();
    // concentric rings of cobbles, one muted stone tone each
    const stone = 9 * S / 1024;
    for (let rr = stone * 0.6; rr < pr - 2; rr += stone) {
      const n = Math.max(6, Math.floor((Math.PI * 2 * rr) / (stone * 1.15)));
      const off = Math.random() * 7;
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * Math.PI * 2;
        const l = 105 + Math.random() * 40;
        g.save(); g.translate(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr); g.rotate(a);
        g.fillStyle = `rgb(${l + 10},${l + 4},${l - 6})`;
        g.beginPath(); g.roundRect(-stone * 0.42, -stone * 0.5, stone * 0.84, stone * 0.95, 2.5); g.fill();
        g.fillStyle = 'rgba(255,245,225,0.12)'; g.fillRect(-stone * 0.3, -stone * 0.4, stone * 0.5, stone * 0.25);
        g.strokeStyle = 'rgba(40,34,28,0.6)'; g.lineWidth = 1.5; g.stroke();
        g.restore();
      }
    }
    g.strokeStyle = 'rgba(60,55,50,0.8)'; g.lineWidth = 4; g.beginPath(); g.arc(cx, cz, pr, 0, 7); g.stroke();
    // the Low Market square: flagstones around the second well
    {
      const x0 = toPx(35 * CELL), z0 = toPx(66 * CELL), x1 = toPx(48.5 * CELL), z1 = toPx(76 * CELL), st = 10 * S / 1024;
      g.fillStyle = '#5e574e'; g.fillRect(x0, z0, x1 - x0, z1 - z0);
      for (let zz = z0; zz < z1; zz += st) for (let xx = x0 + ((zz / st) % 2) * st * 0.5; xx < x1; xx += st * 1.3) {
        const l = 100 + Math.random() * 40; g.fillStyle = `rgb(${l + 8},${l + 2},${l - 8})`;
        g.beginPath(); g.roundRect(xx + 1, zz + 1, st * 1.2, st * 0.9, 2); g.fill();
      }
      g.strokeStyle = 'rgba(60,55,50,0.8)'; g.lineWidth = 4; g.strokeRect(x0, z0, x1 - x0, z1 - z0);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    this.groundPx = { data: g.getImageData(0, 0, S, S).data, S, span };
    return { tex: t, span };
  }

  buildTownVisuals() {
    const { tex, span } = this.groundTexture();
    const det = groundDetail();
    const rep = span / 3.2;
    const nrm = det.normal.clone(); nrm.repeat.set(rep, rep); nrm.needsUpdate = true;
    const gmat = addDetail(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, normalMap: nrm, normalScale: new THREE.Vector2(0.9, 0.9) }), det.albedo, rep, 0.5);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(span, span), gmat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(span / 2 - 16, 0, span / 2 - 16);
    ground.receiveShadow = true;
    this.root.add(ground);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), addDetail(new THREE.MeshStandardMaterial({ color: 0x4a7232, roughness: 1 }), det.albedo, 120, 0.45));
    outer.rotation.x = -Math.PI / 2; outer.position.set(this.w, -0.05, this.h); outer.receiveShadow = true;
    this.root.add(outer);
    for (const o of this.buildingObjs) this.root.add(o);
    // warm light spilling from doors and windows after dark
    const gpos = [];
    for (const b of this.buildings) {
      if (/stage|scaffolding|well|bridge|archery|grain|tower_catapult/.test(b.name)) continue;
      const dx = Math.sin(b.ry), dz = Math.cos(b.ry);
      const c = new THREE.Vector3(b.c[0] * CELL, 0, b.c[1] * CELL);
      for (const [off, h] of [[0, 1.2], [-1.1, 2.3], [1.1, 2.3]]) gpos.push(c.x + dx * 2.6 + dz * off, h, c.z + dz * 2.6 - dx * off);
    }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3));
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d');
    const grd = gx.createRadialGradient(32, 32, 0, 32, 32, 32); grd.addColorStop(0, 'rgba(255,220,150,1)'); grd.addColorStop(0.3, 'rgba(255,170,80,0.5)'); grd.addColorStop(1, 'rgba(255,140,40,0)');
    gx.fillStyle = grd; gx.fillRect(0, 0, 64, 64);
    const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace;
    this.windowGlow = new THREE.Points(gg, new THREE.PointsMaterial({ map: gt, size: 2.6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffc070 }));
    this.root.add(this.windowGlow);
    this.noAO.push(this.windowGlow);
    // 3D grass and flowers on green areas only
    const gp = this.groundPx;
    const isGrass = (x, z) => {
      const px = Math.floor(((x + 16) / gp.span) * gp.S), pz = Math.floor(((z + 16) / gp.span) * gp.S);
      if (px < 0 || pz < 0 || px >= gp.S || pz >= gp.S) return false;
      const i = (pz * gp.S + px) * 4, r = gp.data[i], gg = gp.data[i + 1], b = gp.data[i + 2];
      if (!(gg > r * 1.2 && gg > b * 1.3)) return false;
      const [cx, cy] = this.cellOf(new THREE.Vector3(x, 0, z));
      return !(cx >= 0 && cy >= 0 && cx < this.w && cy < this.h) || this.cells[this.idx(cx, cy)] !== 0;
    };
    const area = { x0: -12, z0: -12, x1: (this.w + 5) * CELL, z1: (this.h + 5) * CELL };
    const gf = grassField(Settings.quality === 'low' ? 7000 : 12000, area, isGrass, this.timeU), fl = flowers(800, area, isGrass);
    this.root.add(gf, fl);
    this.noAO.push(gf, fl);
    // town wall
    const W = (this.w - 1) * CELL, H = (this.h - 1) * CELL;
    for (let i = 0; i < Math.ceil(W / 4); i++) {
      const a = i * 4 + 2;
      this.placeProp('wall_straight', new THREE.Vector3(a, 0, -0.6), 2, 0);
      this.placeProp('wall_straight', new THREE.Vector3(a, 0, H + 0.6), 2, 0);
    }
    for (let i = 0; i < Math.ceil(H / 4); i++) {
      const a = i * 4 + 2;
      this.placeProp('wall_straight', new THREE.Vector3(-0.6, 0, a), 2, Math.PI / 2);
      this.placeProp('wall_straight', new THREE.Vector3(W + 0.6, 0, a), 2, Math.PI / 2);
    }
    // ponds (the farm pond and the deep millpond by the watermill)
    this.waters = [];
    for (const pond of this.blocked.filter((b) => b.type === 'pond')) {
      const pcx = (pond.x + (pond.w - 1) / 2) * CELL, pcz = (pond.y + (pond.h - 1) / 2) * CELL;
      const water = new THREE.Mesh(new THREE.CircleGeometry(1, 48), makeWater(pond.deep));
      water.rotation.x = -Math.PI / 2; water.scale.set(pond.w * CELL / 2, pond.h * CELL / 2, 1); water.position.set(pcx, 0.06, pcz);
      tickWater(water);
      this.root.add(water);
      this.waters.push(water);
      this.noAO.push(water);
      const bank = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshStandardMaterial({ color: 0x6b5d45, roughness: 1 }));
      bank.rotation.x = -Math.PI / 2; bank.scale.set(pond.w * CELL / 2 + 0.8, pond.h * CELL / 2 + 0.8, 1); bank.position.set(pcx, 0.03, pcz);
      this.root.add(bank);
      const sx = pond.w * 0.6, sz = pond.h * 0.5;
      for (let i = 0; i < (pond.deep ? 4 : 7); i++) this.placeProp('waterlily_A', new THREE.Vector3(pcx + rand(-sx, sx), 0.07, pcz + rand(-sz, sz)), 6, rand(0, 6));
      for (let i = 0; i < 10; i++) { const a = rand(0, Math.PI * 2); this.placeProp(pick(['waterplant_A', 'rock_single_A', 'rock_single_C']), new THREE.Vector3(pcx + Math.cos(a) * (pond.w + 0.5), 0, pcz + Math.sin(a) * (pond.h + 0.5)), 6, rand(0, 6)); }
      if (pond.deep) {
        // a little wooden jetty reaching out from the north bank, with a glow from the deep water
        const wood = 0x7a5432, dark = 0x4a321c;
        const jx = pcx, z0 = pond.y * CELL - 1.6;
        for (let k = 0; k < 6; k++) { const pl = box(1.5, 0.08, 0.36, k % 2 ? wood : 0x86603a); pl.position.set(jx, 0.32, z0 + k * 0.42); this.root.add(pl); }
        for (const [dx, dz] of [[-0.7, 0], [0.7, 0], [-0.7, 2.1], [0.7, 2.1]]) { const post = cyl(0.07, 0.08, 0.9, dark); post.position.set(jx + dx, 0.2, z0 + dz); this.root.add(post); }
        this.placeProp('barrel', new THREE.Vector3(jx - 1.6, 0, z0 - 0.4), 5, 0.4);
        this.placeProp('bucket_water', new THREE.Vector3(jx + 1.4, 0, z0 - 0.3), 7, 1);
        const glow = new THREE.PointLight(0x4aa8ff, 4, 7, 1.6); glow.position.set(pcx, 0.4, pcz + 0.6); this.root.add(glow);
        this.deepGlow = glow;
      }
    }
    this.water = this.waters[0];
    // well
    { // centre the well model exactly in the middle of the cobbled circle, whatever the model's own origin
      const wl = this.placeProp('building_well_blue', this.toWorld(16.5, 16.5), 5, 0);
      wl.updateMatrixWorld(true);
      const bc = new THREE.Box3().setFromObject(wl).getCenter(new THREE.Vector3()), want = this.toWorld(16.5, 16.5);
      wl.position.x += want.x - bc.x; wl.position.z += want.z - bc.z;
    }
    const glow = new THREE.PointLight(0x66aaff, 6, 6, 1.5); glow.position.copy(this.toWorld(16.5, 16.5)).setY(0.8); this.root.add(glow);
    // trees inside
    for (const [x, y] of this.trees) this.placeProp(pick(['tree_single_A', 'tree_single_B']), this.toWorld(x, y), rand(4.5, 6), rand(0, 6));
    // countryside ring
    const CX = W / 2, CZ = H / 2, outside = (p, m) => p.x < -m || p.z < -m || p.x > W + m || p.z > H + m;
    for (let i = 0, n = 0; i < 400 && n < 80; i++) {
      const a = rand(0, Math.PI * 2), r = rand(0.75, 1.25) * Math.hypot(CX, CZ);
      const p = new THREE.Vector3(CX + Math.cos(a) * r, 0, CZ + Math.sin(a) * r);
      if (!outside(p, 8)) continue;
      n++; this.placeProp(pick(['trees_A_medium', 'trees_B_medium', 'tree_single_A', 'tree_single_B', 'hills_A_trees']), p, rand(6, 9), rand(0, 6));
    }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + rand(-0.2, 0.2); const r = Math.hypot(CX, CZ) + 40; this.placeProp(pick(['mountain_A_grass_trees', 'hills_B_trees']), new THREE.Vector3(CX + Math.cos(a) * r, 0, CZ + Math.sin(a) * r), rand(18, 26), rand(0, 6)); }
    this.placeProp('building_windmill_yellow', new THREE.Vector3(-14, 3, 40), 7, 1);
    // market dressing
    const deco = [['tent', [12, 10], 5], ['crate_A_big', [11, 9], 6], ['sack', [10.5, 10.2], 8], ['barrel', [4, 10], 6], ['wheelbarrow', [3.5, 12], 6], ['resource_lumber', [9, 18.5], 5], ['barrel', [22, 10], 6], ['flag_red', [21, 9.5], 7], ['bucket_water', [14.5, 17], 7], ['crate_A_big', [30, 11], 6], ['sack', [24, 28.5], 8],
      ['resource_lumber', [42, 19.5], 5], ['pallet', [45, 19], 6], ['ladder', [41.5, 13], 5], ['target', [41, 33], 6], ['target', [41, 37], 6], ['bucket_arrows', [42, 35], 7],
      ['crate_open', [33, 41.5], 6], ['crate_long_A', [38, 41.5], 6], ['flag_blue', [26, 41], 7], ['flag_yellow', [30.5, 41], 7], ['sack', [7, 41], 8], ['wheelbarrow', [9.5, 41], 6],
      ['resource_stone', [35, 25], 6], ['barrel', [38.5, 8.5], 6], ['bucket_water', [43, 8.5], 7], ['crate_A_big', [46, 30], 6]];
    deco.push(['weaponrack', [51, 16], 5], ['weaponrack', [51, 20], 5], ['barrel', [51.5, 27], 6], ['crate_B_big', [52, 28.5], 6], ['flag_red', [51, 5], 7], ['flag_red', [57, 5], 7],
      ['resource_stone', [52, 45], 6], ['crate_long_A', [52, 50.5], 6], ['resource_lumber', [43.5, 51], 5], ['pallet', [47.5, 51], 6], ['sack', [12, 51.5], 8], ['sack', [13, 51.2], 8], ['wheelbarrow', [19, 51.5], 6],
      ['barrel', [28, 51.5], 6], ['crate_A_big', [33, 51.5], 6], ['bucket_water', [8.5, 51], 7], ['tent', [26, 46], 5]);
    // Lantern Row clutter: barrels, crates and sacks by the doors, carts in the street
    for (let y = 5; y < 58; y += 4.3) {
      deco.push([pick(['barrel', 'crate_A_small', 'sack', 'crate_B_small', 'bucket_empty']), [69.6, y], 6], [pick(['barrel', 'crate_A_big', 'sack', 'crate_long_B', 'pallet']), [72.4, y + 2.1], 6]);
      if (Math.round(y) % 3 === 0) deco.push(['wheelbarrow', [70.2, y + 1.2], 6]);
    }
    deco.push(['flag_green', [69, 3], 7], ['flag_red', [73, 3], 7], ['resource_lumber', [74, 56], 5], ['crate_long_C', [67.5, 57], 6], ['tree_single_B_cut', [62, 57], 5]);
    // Low Market: a ring of stalls round the well
    const stalls = [[36.5, 67.8, 0], [39.5, 67.8, 0], [44, 67.8, 0], [47, 67.8, 0], [36.5, 74.5, Math.PI], [47, 74.5, Math.PI], [36, 71.2, Math.PI / 2], [47.6, 71.2, -Math.PI / 2]];
    const goods = ['plate_food_A', 'plate_food_B', 'bottle_A_green', 'bottle_B_brown', 'coin_stack_large', 'box_small_decorated', 'plate_stack'];
    stalls.forEach(([x, y, ry], i) => {
      const p = this.toWorld(x, y);
      this.placeProp('tent', p, 4.2, ry);
      const t = this.placeProp(i % 2 ? 'table_medium_tablecloth' : 'table_medium', p.clone().add(new THREE.Vector3(Math.sin(ry) * 0.9, 0, Math.cos(ry) * 0.9)), 0.55, ry + Math.PI / 2);
      for (let k = 0; k < 3; k++) this.placeProp(pick(goods), t.position.clone().add(new THREE.Vector3(rand(-0.5, 0.5), 0.52, rand(-0.25, 0.25))), 0.5, rand(0, 6));
      this.placeProp(pick(['sack', 'crate_A_small', 'barrel']), p.clone().add(new THREE.Vector3(Math.cos(ry) * 1.4, 0, -Math.sin(ry) * 1.4)), 6, rand(0, 6));
      this.cells[this.idx(Math.round(x), Math.round(y))] = 2;
    });
    deco.push(['flag_yellow', [35, 66.2], 7], ['flag_blue', [48.5, 66.2], 7], ['flag_green', [35, 75.8], 7], ['flag_red', [48.5, 75.8], 7], ['wheelbarrow', [50, 68.5], 6], ['crate_long_A', [33, 69], 6],
      ['barrel', [10, 68.2], 6], ['sack', [20, 66], 8], ['crate_open', [56, 68.2], 6], ['resource_stone', [62, 66], 6], ['barrel', [76, 68.2], 6], ['bucket_water', [28.5, 60], 7], ['pallet', [16, 60], 6]);
    const doorCells = new Set();
    for (const b of this.doors) { const [cx, cy] = this.cellOf(b.door); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) doorCells.add((cx + dx) + ',' + (cy + dy)); }
    this.decoObjs = [];
    for (const [n, [x, y], sc] of deco) {
      const cx = Math.round(x), cy = Math.round(y);
      if (doorCells.has(cx + ',' + cy)) continue;
      if (this.cells[this.idx(cx, cy)] === 0) continue; // inside a wall, building or pond
      if (this.decoObjs.some((o) => Math.hypot(o.x - x, o.y - y) < 0.85)) continue; // too close to another prop
      const o = this.placeProp(n, this.toWorld(x, y), sc, rand(0, 6)); this.cells[this.idx(cx, cy)] = 2;
      this.decoObjs.push({ x, y, o });
    }
    // farm fence
    for (let x = 2.5; x < 10; x += 1.5) { this.placeProp('fence_wood_straight', this.toWorld(x, 33.2), 3.2, 0); this.placeProp('fence_wood_straight', this.toWorld(x, 37.8), 3.2, 0); }
    for (let x = 2.4; x < 10; x += 0.9) for (let z = 34; z < 37.6; z += 0.85) { const c = this.placeProp('tree_single_A', this.toWorld(x + rand(-0.1, 0.1), z), rand(0.9, 1.3), rand(0, 6)); c.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.setHex(0xd8c050); } }); }
    for (let y = 33; y <= 38; y++) for (let x = 2; x <= 10; x++) if (this.cells[this.idx(x, y)] === 1) this.cells[this.idx(x, y)] = 2;
    // lamps
    this.lamps = []; this.lampBulbs = [];
    for (const [x, y] of [[14, 12.5], [19, 12.5], [14, 20.5], [19, 20.5], [9, 21], [25, 21], [33, 10], [39, 18], [39, 29], [16, 36.5], [26, 37.5], [36, 37.5], [8, 37.5],
      [48.5, 13], [48.5, 25], [48.5, 37], [10, 48], [24, 48], [36, 48], [47, 48.5],
      [69.5, 9], [72.5, 16], [69.5, 23], [72.5, 29], [69.5, 36], [72.5, 43], [69.5, 49], [72.5, 55], [60, 13.5], [8, 66.4], [20, 67.6], [30, 66.4], [37, 66], [46.5, 66], [55, 67.6], [64, 66.4], [74, 67.6], [37, 76.2], [46.5, 76.2]]) {
      if (this.cells[this.idx(Math.round(x), Math.round(y))] === 0 || this.decoObjs.some((o) => Math.hypot(o.x - x, o.y - y) < 0.9)) continue;
      const p = this.toWorld(x, y);
      const post = cyl(0.07, 0.09, 2.6, 0x262626); post.position.copy(p).setY(1.3); this.root.add(post);
      const cap = cone(0.3, 0.25, 0x262626, 0, 4); cap.position.copy(p).setY(2.95); this.root.add(cap);
      const bulb = sphere(0.18, 0xffcc73, 2.5); bulb.position.copy(p).setY(2.7); bulb.castShadow = false; this.root.add(bulb); this.lampBulbs.push(bulb);
      if (this.lamps.length < 8) { const l = new THREE.PointLight(0xffcc73, 7, 9, 1.5); l.position.copy(p).setY(2.6); this.root.add(l); this.lamps.push(l); }
    }
  }

  // ---------- population ----------
  interact(kind, p, data = {}) { const e = new Interact(kind, data); e.root.position.copy(p); return this.add(e); }

  populateTown() {
    const bf = (n) => this.buildings.find((b) => b.name === n);
    const m = bf('building_market_red'), t = bf('building_tavern_blue'), c = bf('building_church_blue');
    this.interact('merchant', this.toWorld(m.c[0], m.front + 0.3), { name: 'Odessa Thrush, Merchant' });
    this.interact('quest', this.toWorld(t.c[0], t.front + 0.3), { name: QUEST_GIVER });
    this.interact('healer', this.toWorld(c.c[0] - 3, c.c[1] - 1), { name: 'Brother Fennick, Healer' });
    this.interact('pond', this.toWorld(7, 22).add(new THREE.Vector3(0, 0, -0.3)), { name: 'Fishing Pond' });
    this.interact('beastmaster', this.toWorld(25, 21.5), { name: 'Rhosyn, Beastmaster' });
    this.interact('millpond', this.toWorld(10, 52.9), { name: 'Deepwater Millpond - Legendary Fishing' });
    this.interact('well', this.toWorld(16.5, 16.5), { name: 'The Old Well - Enter the Sunken Wells' });
    if (G.portalFloor > 0) this.interact('portal', this.portalPos, { name: `Portal to Floor ${G.portalFloor}` });
    this.interact('blacksmith', this.toWorld(9.6, 15.5), { name: 'Hobb Ironhand, Blacksmith' }).root.rotation.y = Math.PI / 2;
    for (const b of this.doors) {
      const d = this.interact('door', b.door.clone(), { name: `Enter ${buildingTitle(b)}`, bi: b.index });
      d.root.rotation.y = Math.atan2(b.dir[0], b.dir[1]);
    }
    for (const v of [...VILLAGERS, ...crowd(this)]) {
      const e = new Villager(v);
      e.root.position.copy(this.toWorld(...v.at));
      if (v.ry !== undefined) e.root.rotation.y = v.ry;
      this.add(e);
    }
    // props must not sit on top of people or stations
    for (const d of this.decoObjs || []) {
      const w = this.toWorld(d.x, d.y);
      if (this.entities.some((e) => e.kind && e.kind !== 'well' && e.kind !== 'portal' && Math.hypot(e.pos.x - w.x, e.pos.z - w.z) < 1.6)) { d.o.visible = false; d.o.parent && d.o.parent.remove(d.o); this.cells[this.idx(Math.round(d.x), Math.round(d.y))] = 1; }
    }
    for (const e of this.entities) if (e.kind && e.kind !== 'well' && e.kind !== 'portal' && e.kind !== 'door') { const [x, y] = this.cellOf(e.pos); if (this.cells[this.idx(x, y)] !== 1) e.pos.copy(this.toWorld(...this.nearestFloor(x, y))); }
  }

  populateInterior() {
    this.exitPos = this.toWorld(...this.doorCell);
    this.interact('exit', this.exitPos.clone(), { name: `Leave ${this.title}`, bi: this.building.index });
    const st = interiorStation(this);
    if (st) this.interact(st.kind, this.toWorld(...st.at), { name: st.name });
    for (const d of interiorPeople(this)) {
      const e = new Villager(d);
      e.root.position.copy(this.toWorld(...d.at));
      e.root.rotation.y = Math.PI;
      this.add(e);
    }
  }

  populateDungeon() {
    const f = this.floor;
    this.interact('stairs_up', this.startPos.clone().add(new THREE.Vector3(-1.5, 0, -1.5)), { name: f === 1 ? 'Stairs Up to Hollowmere' : `Stairs Up to Floor ${f - 1}` });
    if (f < MAX_FLOOR) this.interact('stairs_down', this.downPos, { name: `Stairs Down to Floor ${f + 1}` });
    const pool = ENEMIES.filter((e) => e.minFloor <= f && (f < 30 || e.minFloor >= f - 45));
    for (let i = 1; i < this.rooms.length; i++) {
      const r = this.rooms[i];
      // bigger hordes: two or three packs a room, more on higher difficulties
      const packs = 2 + (Math.random() < 0.35 + f * 0.03 ? 1 : 0);
      for (let p = 0; p < packs; p++) {
        const t = pick(pool);
        const cnt = Math.round((randi(3, 5) + Math.min(Math.floor(f / 3), 4)) * diff().mobs);
        const elitePack = Math.random() < 0.12;
        for (let j = 0; j < cnt; j++) {
          const e = new Enemy(t, f, elitePack && j === 0, false);
          e.root.position.copy(this.randomFloorIn(r));
          this.add(e);
        }
      }
    }
    if (f % 5 === 0) {
      const fin = f >= MAX_FLOOR;
      const b = fin ? { ...FINAL_BOSS, hp: 260 * 4, dmg: 14 * 1.4, speed: 3.2, xp: 220 * 10 } : { ...BOSSES[(f / 5 - 1) % BOSSES.length], hp: 260, dmg: 14, speed: 3.0, xp: 220 };
      const be = new Enemy(b, f, false, true);
      if (fin) be.root.scale.setScalar(1.35);
      be.root.position.copy(this.downPos).add(new THREE.Vector3(2, 0, 2));
      this.add(be);
    }
    const otherRoom = () => this.rooms[randi(1, this.rooms.length - 1)];
    for (let i = randi(1, 3); i > 0; i--) this.interact('chest', this.randomFloorIn(otherRoom()), { name: 'Old Chest' });
    if (Math.random() < 0.45) this.interact('fish_hole', this.randomFloorIn(otherRoom()), { name: 'Fishing Hole' });
    if (Math.random() < 0.4) this.interact(pick(['shrine_power', 'shrine_speed', 'shrine_wealth']), this.randomFloorIn(otherRoom()), { name: 'Ancient Shrine' });
    const q = G.quest;
    if (q && q.type === 'relic' && !q.done && q.floor === f) {
      const r = this.rooms[randi(Math.floor(this.rooms.length / 2), this.rooms.length - 1)];
      this.interact('relic', this.randomFloorIn(r), { name: 'Brass Lantern' });
    }
  }

  dropLoot(p, f, elite, boss) {
    const D = diff();
    const mf = G.main.magicFind() + D.mf;
    const drops = [];
    if (Math.random() < 0.55 || elite || boss) {
      let g = Math.floor(randi(2, 7) * (1 + f * 0.6) * (1 + G.main.goldFind() / 100) * D.gold);
      if (boss) g *= 6;
      drops.push({ gold: g });
    }
    let n = Math.random() < 0.17 ? 1 : 0;
    if (elite) n = 2;
    if (boss) n = 4;
    if (boss && f >= MAX_FLOOR) { n = 7; for (let i = 0; i < 3; i++) drops.push({ item: generate(f + 2, mf + 200, 3) }); }
    for (let i = 0; i < n; i++) drops.push({ item: generate(f + randi(0, 1), mf + (boss ? 100 : 0), boss && i === 0 ? 2 : elite ? 1 : 0) });
    if (Math.random() < 0.09) drops.push({ potion: Math.random() < 0.65 ? 'hp' : 'mp' });
    // gems: rare from regular monsters, likely from champions, guaranteed from guardians
    const gc = boss ? randi(1, 2) : Math.random() < (elite ? 0.3 : 0.045) ? 1 : 0;
    for (let i = 0; i < gc; i++) drops.push({ item: randomGem(f) });
    for (const d of drops) {
      const l = new Loot(d);
      const tp = p.clone().add(new THREE.Vector3(rand(-1.2, 1.2), 0, rand(-1.2, 1.2)));
      l.root.position.copy(this.walkable(tp) ? tp : p).setY(0);
      this.add(l);
    }
  }
}
