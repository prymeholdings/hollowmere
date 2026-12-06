// Gomo Sounds "Dark Fantasy Soulslike SFX Pack" (gomosounds.com): the game's canon music, ambience and effects.
// Everything is found by file name. app/assets/gomo/manifest.json lists each event and its variants
// (name_01, name_02 ...); dropping more files in and running tools/gomo-import.py is all a new sound needs.
// This module only plays sounds. Which game event uses which pack event lives in the bindings in audio.js.
let C = null;
const bus = { sfx: null, music: null, amb: null };
const events = {};           // event name -> [variant base names]
const bufs = new Map();      // variant -> AudioBuffer
const loading = new Map();   // variant -> Promise
let state = 0;               // 0 = not started, 1 = loading manifest, 2 = ready, -1 = unavailable
const waiting = [];
export const Gomo = { get ready() { return state === 2; }, get state() { return state; }, events, loops: {}, music: null, musicEv: null };

const url = (f) => new URL(`assets/gomo/${f}`, document.baseURI).href;
export const has = (ev) => !!(events[ev] && events[ev].length);

export function bind(ctx, buses) {
  C = ctx; Object.assign(bus, buses);
  if (state) return;
  state = 1;
  fetch(url('manifest.json')).then((r) => (r.ok ? r.json() : Promise.reject(new Error('no manifest')))).then((m) => {
    Object.assign(events, m.events || {});
    state = 2;
    for (const f of waiting.splice(0)) f();
    preloadSfx();
  }).catch(() => { state = -1; waiting.length = 0; });
}
export function whenReady(f) { if (state === 2) f(); else if (state === 1) waiting.push(f); }

function decode(v) {
  if (bufs.has(v)) return Promise.resolve(bufs.get(v));
  if (loading.has(v)) return loading.get(v);
  const p = fetch(url(v + '.ogg')).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing')))).then((ab) => C.decodeAudioData(ab)).then((b) => { bufs.set(v, b); loading.delete(v); return b; })
    .catch(() => { loading.delete(v); bufs.set(v, null); return null; });
  loading.set(v, p);
  return p;
}
// short effects are decoded a little at a time once the game is idle (loops and music load when they are needed)
function preloadSfx() {
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const list = [];
  for (const [ev, vs] of Object.entries(events)) { if (/_loop$/.test(ev)) continue; for (const v of vs.slice(0, coarse ? 2 : 3)) list.push(v); }
  let i = 0;
  const next = () => { if (i >= list.length || !C) return; decode(list[i++]).then(() => setTimeout(next, 90)); };
  setTimeout(next, 3500);
}
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
const lastVar = {};
function variant(ev) {
  const vs = events[ev]; if (!vs || !vs.length) return null;
  if (vs.length === 1) return vs[0];
  let v; do { v = rnd(vs); } while (v === lastVar[ev]);  // never the same variant twice running
  lastVar[ev] = v; return v;
}
const stamp = {};
// one-shot. opts: gain, rate, jitter (random pitch), dist + ref (volume falls off with distance), at (delay seconds),
// min (ignore repeats inside this many seconds), dest ('sfx' | 'music' | 'amb')
export function play(ev, o = {}) {
  if (state !== 2 || !C || C.state !== 'running') return false;
  const v = variant(ev); if (!v) return false;
  const now = C.currentTime;
  (Gomo.log || (Gomo.log = [])).push(ev); if (Gomo.log.length > 80) Gomo.log.shift(); // debug trail for tests
  const min = o.min ?? 0.04;
  if (stamp[ev] && now - stamp[ev] < min) return true;
  let g = o.gain ?? 1;
  if (o.dist != null) { const ref = o.ref || 12; if (o.dist > ref * 1.6) return true; g *= Math.max(0, 1 - o.dist / (ref * 1.6)) ** 1.5; if (g < 0.01) return true; }
  const b = bufs.get(v);
  if (!b) { if (!bufs.has(v)) decode(v); return false; }  // first use: decode now, it plays from the next time
  stamp[ev] = now;
  const s = C.createBufferSource(); s.buffer = b;
  s.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() - 0.5) * 2 * (o.jitter ?? 0.04));
  const gn = C.createGain(); gn.gain.value = g;
  s.connect(gn); gn.connect(bus[o.dest || 'sfx']);
  s.onended = () => { try { gn.disconnect(); } catch (e) { /* gone */ } };
  s.start(now + (o.at || 0));
  return true;
}
export function duration(ev) { const v = events[ev]?.[0]; const b = v && bufs.get(v); return b ? b.duration : 0; }

// ---- loops: AudioBufferSourceNode.loop, so the repeat is gapless (the importer baked a crossfade into music and
// ambience loops, so the join is seamless as well)
function makeLoop(ev, dest, gain, rate = 1) {
  const L = { ev, gain: 0, target: 0, node: null, src: null, dead: false, rate };
  const v = variant(ev); if (!v) return null;
  decode(v).then((b) => {
    if (!b || L.dead || !C) return;
    const s = C.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = L.rate;
    const g = C.createGain(); g.gain.value = 0;
    s.connect(g); g.connect(bus[dest]);
    s.start(0, Math.random() * b.duration * 0.9);
    L.src = s; L.node = g;
    fadeTo(L, L.target, 0.05);
  });
  L.target = gain;
  return L;
}
export function fadeTo(L, v, sec = 1.5) {
  if (!L) return;
  L.target = v;
  if (!L.node || !C) return;
  const t = C.currentTime;
  L.node.gain.cancelScheduledValues(t);
  L.node.gain.setValueAtTime(L.node.gain.value, t);
  L.node.gain.linearRampToValueAtTime(v, t + Math.max(0.03, sec));
}
export function setRate(L, r) { if (L && L.src) L.src.playbackRate.value = r; else if (L) L.rate = r; }
function killLoop(L, sec) {
  if (!L) return;
  fadeTo(L, 0, sec); L.dead = true;
  setTimeout(() => { try { L.src?.stop(); L.node?.disconnect(); } catch (e) { /* gone */ } }, sec * 1000 + 200);
}

// ---- music: one looping track at a time, crossfaded
export function musicStart(ev, sec = 2.5, gain = 1) {
  if (state !== 2 || !has(ev)) return false;
  if (Gomo.musicEv === ev) return true;
  musicStop(sec);
  const L = makeLoop(ev, 'music', gain);
  if (!L) return false;
  Gomo.music = L; Gomo.musicEv = ev; fadeTo(L, gain, sec);
  return true;
}
export function musicStop(sec = 1.5) { if (Gomo.music) killLoop(Gomo.music, sec); Gomo.music = null; Gomo.musicEv = null; }

// ---- ambience: any number of low-volume loops on their own bus, set as a list of [event, gain]
export function ambienceSet(list, sec = 3) {
  if (state !== 2) return;
  const want = new Map(list.filter(([ev]) => has(ev)));
  for (const [ev, L] of Object.entries(Gomo.loops)) if (ev.startsWith('amb:') && !want.has(ev.slice(4))) { killLoop(L, sec); delete Gomo.loops[ev]; }
  for (const [ev, g] of want) {
    const k = 'amb:' + ev;
    if (Gomo.loops[k]) fadeTo(Gomo.loops[k], g, sec);
    else { const L = makeLoop(ev, 'amb', g); if (L) { Gomo.loops[k] = L; } }
  }
}
// a named looping layer you steer every frame (footsteps, drums, a fire): start once, then setLayer(name, gain, rate)
export function layer(name, ev, dest = 'sfx') {
  if (Gomo.loops[name] || state !== 2 || !has(ev)) return Gomo.loops[name] || null;
  const L = makeLoop(ev, dest, 0); if (L) Gomo.loops[name] = L; return L;
}
export function setLayer(name, gain, rate, sec = 0.15) {
  const L = Gomo.loops[name]; if (!L) return;
  if (Math.abs(gain - L.target) > 0.01) fadeTo(L, gain, sec);
  if (rate != null && L.src) L.src.playbackRate.value = rate;
}
export function dropLayer(name, sec = 0.5) { const L = Gomo.loops[name]; if (L) { killLoop(L, sec); delete Gomo.loops[name]; } }
export function stopAllLayers(sec = 0.5) { for (const k of Object.keys(Gomo.loops)) { killLoop(Gomo.loops[k], sec); delete Gomo.loops[k]; } }
if (typeof window !== 'undefined') window.__gomo = { Gomo, events, bufs };
