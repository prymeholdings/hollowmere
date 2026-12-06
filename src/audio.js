// Music and sound effects. The canon sounds are the Gomo Sounds pack (see gomo.js and the bindings below); the original
// procedural music and effects generated with the Web Audio API stay as the fallback and for the effects the pack lacks.
import * as GM from './gomo.js';
export const Audio = {
  soundtrack: 'gomo', // 'gomo' = the Hollowmere pack, 'mine' = the owner's own tracks and the generated music
  spell: null,
  ctx: null, master: null, music: null, sfxBus: null, reverb: null,
  vol: { master: 0.8, music: 0.55, sfx: 0.8 },
  track: null, nextBeat: 0, beat: 0, timer: null, intensity: 0,
};

function ctx() {
  if (Audio.ctx) return Audio.ctx;
  const C = new (window.AudioContext || window.webkitAudioContext)();
  Audio.ctx = C;
  Audio.master = C.createGain(); Audio.master.connect(C.destination);
  Audio.music = C.createGain(); Audio.music.connect(Audio.master);
  Audio.sfxBus = C.createGain(); Audio.sfxBus.connect(Audio.master);
  Audio.amb = C.createGain(); Audio.amb.connect(Audio.master);
  GM.bind(C, { sfx: Audio.sfxBus, music: Audio.music, amb: Audio.amb });
  // generated reverb impulse
  const len = C.sampleRate * 3;
  const buf = C.createBuffer(2, len, C.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
  Audio.reverb = C.createConvolver(); Audio.reverb.buffer = buf;
  const rv = C.createGain(); rv.gain.value = 0.35;
  Audio.reverb.connect(rv); rv.connect(Audio.master);
  applyVolumes();
  return C;
}
export function applyVolumes() {
  if (!Audio.ctx) return;
  Audio.master.gain.value = Audio.vol.master;
  Audio.music.gain.value = Audio.vol.music * 0.5;
  Audio.sfxBus.gain.value = Audio.vol.sfx;
  Audio.amb.gain.value = Audio.vol.music * 0.5;
}
export function unlockAudio() { const C = ctx(); if (C.state === 'suspended') C.resume(); if (pendingEl && pendingEl === fileSrc) { pendingEl.play().catch(() => {}); pendingEl = null; } }

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

function voice(t, freq, dur, { type = 'triangle', gain = 0.2, attack = 0.01, release = null, filter = 0, dest, rev = 0.3, detune = 0 } = {}) {
  const C = Audio.ctx;
  const o = C.createOscillator();
  o.type = type; o.frequency.value = freq; o.detune.value = detune;
  const g = C.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (release ?? dur));
  let node = o;
  if (filter) { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; o.connect(f); node = f; }
  node.connect(g);
  g.connect(dest || Audio.music);
  if (rev) { const s = C.createGain(); s.gain.value = rev; g.connect(s); s.connect(Audio.reverb); }
  o.start(t); o.stop(t + (release ?? dur) + 0.05);
}
function noise(t, dur, { gain = 0.2, filter = 800, type = 'lowpass', dest, q = 1 } = {}) {
  const C = Audio.ctx;
  const len = Math.floor(C.sampleRate * dur);
  const buf = C.createBuffer(1, len, C.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = C.createBufferSource(); s.buffer = buf;
  const f = C.createBiquadFilter(); f.type = type; f.frequency.value = filter; f.Q.value = q;
  const g = C.createGain(); g.gain.value = gain;
  s.connect(f); f.connect(g); g.connect(dest || Audio.music);
  s.start(t);
}

// ---------------- music ----------------
const TRACKS = {
  menu: { bpm: 70, chords: [[50, 57, 62, 65], [48, 55, 60, 64], [46, 53, 58, 62], [45, 52, 57, 61]], scale: [62, 64, 65, 67, 69, 72, 74], mood: 'warm' },
  town: { bpm: 84, chords: [[50, 57, 62, 65], [48, 55, 60, 67], [46, 53, 58, 65], [48, 55, 60, 64]], scale: [62, 64, 65, 67, 69, 71, 72, 74, 76], mood: 'warm' },
  dungeon: { bpm: 62, chords: [[45, 52, 57, 60], [46, 53, 58, 61], [45, 52, 57, 60], [43, 50, 55, 58]], scale: [57, 58, 60, 62, 64, 65, 69], mood: 'dark' },
  // new in 0.4: night in town, a track for each depth band, deep and final guardians
  town_night: { bpm: 58, chords: [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 53, 59]], scale: [60, 62, 64, 67, 69, 71, 72, 76], mood: 'night' },
  crypt: { bpm: 66, chords: [[40, 47, 52, 55], [41, 48, 53, 56], [40, 47, 52, 55], [38, 45, 50, 53]], scale: [52, 53, 55, 57, 59, 60, 64], mood: 'dark', drip: true, pulse: true },
  abyss: { bpm: 54, chords: [[38, 45, 50, 53], [36, 43, 48, 51], [34, 41, 46, 50], [33, 40, 45, 48]], scale: [50, 51, 53, 55, 57, 58, 62], mood: 'abyss' },
  ember: { bpm: 88, chords: [[43, 50, 55, 58], [44, 51, 56, 59], [41, 48, 53, 56], [42, 49, 54, 57]], scale: [55, 56, 59, 60, 62, 63, 66, 67], mood: 'tribal' },
  void: { bpm: 50, chords: [[36, 42, 48, 54], [37, 43, 49, 55], [35, 41, 47, 53], [38, 44, 50, 56]], scale: [48, 50, 52, 54, 56, 58, 60], mood: 'void' },
  boss_deep: { bpm: 112, chords: [[40, 47, 52, 55], [41, 48, 53, 57], [36, 43, 48, 52], [39, 46, 51, 54]], scale: [52, 53, 55, 58, 59, 60, 63, 64], mood: 'battle', arp: true },
  final: { bpm: 124, chords: [[38, 45, 50, 53], [34, 41, 46, 50], [36, 43, 48, 52], [37, 44, 49, 52]], scale: [50, 51, 53, 55, 56, 58, 61, 62], mood: 'epic' },
  boss: { bpm: 96, chords: [[45, 52, 57, 60], [46, 53, 58, 62], [41, 48, 53, 57], [44, 51, 56, 59]], scale: [57, 58, 60, 63, 64, 65, 68, 69], mood: 'battle' },
};

// CC0 recorded tracks (generated music is the fallback if one cannot be loaded)
const FILE_TRACKS = { boss: 'assets/music/battle_theme_a.mp3', boss_deep: 'assets/music/battle_theme_a.mp3', final: 'assets/music/battle_theme_a.mp3',
  // supplied by the owner (generated music plays if a file is missing)
  menu: 'assets/music/private/jacobs_prayer.mp3', town: 'assets/music/private/jacobs_prayer.mp3', town_night: 'assets/music/private/chopin_nocturne_72_1.mp3',
  dungeon: 'assets/music/private/forbidden_library.mp3', crypt: 'assets/music/private/forbidden_library.mp3', ember: 'assets/music/private/forbidden_library.mp3',
  abyss: 'assets/music/private/forbidden_library.mp3', void: 'assets/music/private/forbidden_library.mp3' };
const fileBuf = {};
let fileSrc = null;
function stopFile() { if (fileSrc) { try { fileSrc.pause(); } catch (e) { /* already stopped */ } fileSrc = null; } }
// Recorded tracks stream from an <audio> element (no full decode up front: starts at once, uses little memory
// and never stalls a frame), routed through the music bus so the volume slider still applies.
const fileEls = {};
let pendingEl = null;
function playFile(name, url) {
  const C = Audio.ctx;
  stopFile();
  let el = fileEls[url];
  if (!el) {
    el = document.createElement('audio');
    el.src = new URL(url, document.baseURI).href;
    el.loop = true; el.preload = 'auto';
    try { C.createMediaElementSource(el).connect(Audio.music); } catch (e) { /* plays straight to the speakers */ }
    el.addEventListener('error', () => { Audio.fileFailed = name; if (Audio.fileTrack === name) Audio.fileTrack = null; });
    fileEls[url] = el;
  }
  try { el.currentTime = 0; } catch (e) { /* not loaded yet */ }
  fileSrc = el; Audio.fileTrack = name;
  const pr = el.play();
  if (pr && pr.catch) pr.catch(() => { pendingEl = el; }); // autoplay blocked until the first tap
}
// warm the next track so switching floors or entering a dungeon starts instantly
export function preloadMusic(name) { const url = FILE_TRACKS[name]; if (!url || fileEls[url] || !Audio.ctx) return; const el = document.createElement('audio'); el.preload = 'auto'; el.src = new URL(url, document.baseURI).href; el.loop = true; try { Audio.ctx.createMediaElementSource(el).connect(Audio.music); } catch (e) { /* ignore */ } fileEls[url] = el; }

// Gomo pack music for each of the game's tracks. Dungeon floors and the night town keep the owner's own tracks
// (the owner asked for those) with the pack's ambience layered under them; 'lament' only exists in the pack.
const MUSIC_GOMO = { menu: 'main_theme_loop', town: 'bonfire_rest_loop', boss: 'boss_battle_loop', boss_deep: 'boss_battle_loop', final: 'boss_battle_loop', lament: 'lament_loop' };
export function playMusic(name) {
  ctx();
  if (Audio.track === name) return;
  const ev = Audio.soundtrack === 'mine' ? null : MUSIC_GOMO[name];
  if (name === 'lament' && !ev) return;
  if (ev && GM.Gomo.state !== -1) {
    const C = Audio.ctx;
    Audio.track = name; stopFile(); Audio.fileTrack = name; Audio.beat = 0; // fileTrack stops the generated music
    Audio.music.gain.cancelScheduledValues(C.currentTime);
    Audio.music.gain.setValueAtTime(Audio.vol.music * 0.5, C.currentTime);
    GM.whenReady(() => {
      if (Audio.track !== name) return;
      if (!GM.musicStart(ev, 2.5)) { Audio.fileTrack = null; Audio.track = null; if (name !== 'lament') playMusicOwn(name); }
    });
    return;
  }
  playMusicOwn(name);
}
export function refreshMusic() { const t = Audio.track; if (!t) return; Audio.track = null; GM.musicStop(1); playMusic(t); }
function playMusicOwn(name) {
  if (Audio.track === name) return;
  // the same recording under another name (e.g. a new depth band): keep it playing, no restart
  const url = FILE_TRACKS[name];
  if (url && fileSrc && fileSrc === fileEls[url] && !fileSrc.paused) { Audio.track = name; Audio.fileTrack = name; return; }
  Audio.track = name;
  const wasPack = !!GM.Gomo.music;
  GM.musicStop(1.5);
  stopFile(); Audio.fileTrack = null;
  Audio.beat = 0;
  const C = Audio.ctx;
  if (!wasPack) {
    Audio.music.gain.cancelScheduledValues(C.currentTime);
    Audio.music.gain.setValueAtTime(0.0001, C.currentTime);
    Audio.music.gain.linearRampToValueAtTime(Audio.vol.music * 0.5, C.currentTime + 2.5);
  }
  Audio.nextBeat = C.currentTime + 0.2;
  if (FILE_TRACKS[name]) playFile(name, FILE_TRACKS[name]);
  if (!Audio.timer) Audio.timer = setInterval(schedule, 80);
}
// ambience: low loops from the pack under the music, set as [[event, gain], ...]
export function setAmbience(list) { Audio.ambWant = list; if (GM.Gomo.state === -1) return; ctx(); GM.whenReady(() => GM.ambienceSet(Audio.ambWant)); }
export const gplay = (ev, o) => GM.play(ev, o);
export const ghas = (ev) => GM.has(ev);
export { layer, setLayer, dropLayer } from './gomo.js';

function schedule() {
  const C = Audio.ctx;
  const T = TRACKS[Audio.track];
  if (!T || !C) return;
  if (Audio.fileTrack === Audio.track) return; // a recorded track is playing
  const spb = 60 / T.bpm / 2; // eighth notes
  while (Audio.nextBeat < C.currentTime + 0.35) {
    const t = Audio.nextBeat;
    const b = Audio.beat;
    const bar = Math.floor(b / 8);
    const chord = T.chords[bar % T.chords.length];
    const step = b % 8;
    if (T.mood === 'warm') {
      if (step === 0) {
        for (const n of chord) voice(t, midi(n), spb * 8, { type: 'sawtooth', gain: 0.025, attack: 0.6, filter: 900, rev: 0.5, detune: (Math.random() - 0.5) * 12 });
        voice(t, midi(chord[0] - 12), spb * 6, { type: 'sine', gain: 0.12, attack: 0.05, rev: 0.1 });
      }
      // plucked arpeggio
      const arp = [0, 2, 1, 3, 2, 1, 3, 2];
      if (Math.random() < 0.85) voice(t, midi(chord[arp[step]] + 12), spb * 3, { type: 'triangle', gain: 0.06, attack: 0.005, release: spb * 3, rev: 0.4 });
      if (step % 4 === 2 && Math.random() < 0.4) voice(t, midi(T.scale[Math.floor(Math.random() * T.scale.length)] + 12), spb * 4, { type: 'sine', gain: 0.05, attack: 0.02, rev: 0.6 });
    } else if (T.mood === 'dark') {
      if (step === 0 && bar % 2 === 0) {
        voice(t, midi(chord[0] - 12), spb * 16, { type: 'sawtooth', gain: 0.05, attack: 2, filter: 260, rev: 0.4 });
        voice(t, midi(chord[0] - 12), spb * 16, { type: 'sawtooth', gain: 0.05, attack: 2, filter: 260, rev: 0.4, detune: 9 });
        voice(t, midi(chord[2]), spb * 16, { type: 'sine', gain: 0.03, attack: 3, rev: 0.7 });
      }
      if (step === 0 || step === 3) voice(t, midi(chord[0] - 24), 0.4, { type: 'sine', gain: step === 0 ? 0.16 : 0.08, attack: 0.005, release: 0.4, rev: 0 });
      if (Math.random() < 0.12) {
        const n = T.scale[Math.floor(Math.random() * T.scale.length)] + 12;
        voice(t, midi(n), 3, { type: 'sine', gain: 0.05, attack: 0.002, release: 3, rev: 0.8 });
        voice(t, midi(n) * 2.76, 1.5, { type: 'sine', gain: 0.015, attack: 0.002, release: 1.5, rev: 0.8 });
      }
      if (step === 6 && Math.random() < 0.3) noise(t, 1.5, { gain: 0.02, filter: 400, type: 'bandpass' });
      if (T.drip && Math.random() < 0.06) { const f = 1200 + Math.random() * 1600; voice(t, f, 0.12, { type: 'sine', gain: 0.03, attack: 0.001, release: 0.12, rev: 0.9 }); voice(t + 0.05, f * 1.5, 0.08, { type: 'sine', gain: 0.015, attack: 0.001, release: 0.08, rev: 0.9 }); }
      if (T.pulse && step % 4 === 0) voice(t, midi(chord[0] - 24), 0.25, { type: 'sine', gain: 0.1, attack: 0.002, release: 0.25, rev: 0 });
    } else if (T.mood === 'night') {
      // soft pad, a music-box melody and distant crickets
      if (step === 0) for (const n of chord) voice(t, midi(n), spb * 8.5, { type: 'sine', gain: 0.028, attack: 1.2, rev: 0.7, detune: (Math.random() - 0.5) * 8 });
      if (step === 0) voice(t, midi(chord[0] - 12), spb * 8, { type: 'sine', gain: 0.07, attack: 0.4, rev: 0.3 });
      if ((step === 0 || step === 3 || step === 5) && Math.random() < 0.75) { const n = T.scale[(bar * 3 + step) % T.scale.length] + 12; voice(t, midi(n), 1.6, { type: 'sine', gain: 0.045, attack: 0.002, release: 1.6, rev: 0.7 }); voice(t, midi(n) * 3, 0.5, { type: 'sine', gain: 0.008, attack: 0.002, release: 0.5, rev: 0.7 }); }
      if (Math.random() < 0.18) for (let k = 0; k < 3; k++) voice(t + k * 0.05, 4200 + Math.random() * 300, 0.03, { type: 'square', gain: 0.004, attack: 0.001, release: 0.03, filter: 5000, rev: 0.5 });
    } else if (T.mood === 'abyss') {
      // the drowned depths: a huge low drone, a wordless choir and slow water swells
      if (step === 0 && bar % 2 === 0) {
        voice(t, midi(chord[0] - 24), spb * 17, { type: 'sawtooth', gain: 0.06, attack: 3, filter: 180, rev: 0.4 });
        for (const n of chord.slice(1)) for (const dt of [-7, 7]) voice(t, midi(n), spb * 16, { type: 'triangle', gain: 0.016, attack: 2.5, filter: 1400, rev: 0.85, detune: dt });
      }
      if (step === 4 && bar % 2 === 1) noise(t, 3, { gain: 0.025, filter: 300, type: 'lowpass' });
      if (Math.random() < 0.07) { const n = T.scale[Math.floor(Math.random() * T.scale.length)]; voice(t, midi(n), 4, { type: 'sine', gain: 0.04, attack: 0.8, release: 3, rev: 0.9 }); }
    } else if (T.mood === 'tribal') {
      // ember halls: war drums, a growling bass and a snake-charmer lead
      if (step === 0 || step === 3 || step === 6 || (step === 7 && bar % 2)) { voice(t, step === 0 ? 55 : 72, 0.3, { type: 'sine', gain: step === 0 ? 0.32 : 0.2, attack: 0.002, release: 0.3, rev: 0.15 }); noise(t, 0.08, { gain: 0.08, filter: 300 }); }
      if (step === 2 || step === 5) noise(t, 0.06, { gain: 0.07, filter: 3000, type: 'bandpass', q: 3 });
      if (step % 2 === 0) voice(t, midi(chord[0] - 12), spb * 1.8, { type: 'sawtooth', gain: 0.05, attack: 0.01, filter: 420, rev: 0.1 });
      if (step === 0 && bar % 2 === 0) for (const n of chord) voice(t, midi(n), spb * 16, { type: 'sawtooth', gain: 0.018, attack: 1.2, filter: 700, rev: 0.6 });
      if (step % 2 === 1 && Math.random() < 0.45) voice(t, midi(T.scale[(b * 5 + bar) % T.scale.length] + 12), spb * 1.6, { type: 'square', gain: 0.022, attack: 0.02, filter: 1600, rev: 0.4 });
    } else if (T.mood === 'void') {
      // the deepest floors: whole-tone shimmer, a heartbeat and reversed swells
      if (step === 0) for (const n of chord) voice(t, midi(n + 12), spb * 8.5, { type: 'sine', gain: 0.02, attack: spb * 7, release: 0.2, rev: 0.9, detune: (Math.random() - 0.5) * 20 });
      if (step === 0 || step === 1) voice(t, 48, 0.22, { type: 'sine', gain: step === 0 ? 0.2 : 0.13, attack: 0.003, release: 0.22, rev: 0.05 });
      if (Math.random() < 0.09) { const n = T.scale[Math.floor(Math.random() * T.scale.length)] + 24; voice(t, midi(n), 2.5, { type: 'triangle', gain: 0.02, attack: 0.002, release: 2.5, rev: 0.95, detune: 30 }); }
      if (step === 4 && Math.random() < 0.3) noise(t, 2.5, { gain: 0.02, filter: 2200, type: 'bandpass', q: 6 });
    } else if (T.mood === 'epic') {
      // the Hollow King: choir stabs, double-kick drums and a driving ostinato
      if (step === 0) for (const n of chord) for (const dt of [-9, 0, 9]) voice(t, midi(n), spb * 8, { type: 'sawtooth', gain: 0.016, attack: 0.08, filter: 1800, rev: 0.6, detune: dt });
      voice(t, midi(chord[0] - 12), spb * 0.8, { type: 'sawtooth', gain: 0.07, attack: 0.004, filter: 600, rev: 0 });
      voice(t + spb / 2, midi(chord[0] - 12), spb * 0.4, { type: 'sawtooth', gain: 0.05, attack: 0.004, filter: 600, rev: 0 });
      if (step % 2 === 0) { voice(t, 58, 0.28, { type: 'sine', gain: 0.32, attack: 0.002, release: 0.28, rev: 0.05 }); noise(t, 0.06, { gain: 0.1, filter: 180 }); }
      if (step === 2 || step === 6) { noise(t, 0.22, { gain: 0.18, filter: 2400, type: 'bandpass' }); voice(t, 190, 0.15, { type: 'triangle', gain: 0.08, attack: 0.002, release: 0.15 }); }
      voice(t, midi(T.scale[[0, 2, 4, 2, 5, 4, 2, 1][step]] + 12), spb * 0.9, { type: 'square', gain: 0.02, attack: 0.005, filter: 2400, rev: 0.25 });
      if (step === 0 && bar % 4 === 3) noise(t, 1.5, { gain: 0.06, filter: 5000, type: 'highpass' });
    } else {
      if (step === 0) for (const n of chord) voice(t, midi(n), spb * 8, { type: 'sawtooth', gain: 0.03, attack: 0.1, filter: 1200, rev: 0.3 });
      if (T.arp) voice(t, midi(chord[[0, 1, 2, 3, 2, 1, 2, 3][step]] + 12), spb * 0.9, { type: 'square', gain: 0.022, attack: 0.004, filter: 2600, rev: 0.2 });
      voice(t, midi(chord[0] - 12), spb * 0.9, { type: 'sawtooth', gain: 0.06, attack: 0.005, filter: 500, rev: 0 });
      if (step === 0 || step === 3 || step === 6) { voice(t, 60, 0.35, { type: 'sine', gain: 0.35, attack: 0.002, release: 0.35, rev: 0.1 }); noise(t, 0.12, { gain: 0.15, filter: 200 }); }
      if (step === 4) noise(t, 0.2, { gain: 0.15, filter: 2500, type: 'bandpass' });
      if (step % 2 === 1 && Math.random() < 0.5) voice(t, midi(T.scale[(b * 3) % T.scale.length] + 12), spb, { type: 'square', gain: 0.025, attack: 0.005, filter: 2000, rev: 0.3 });
    }
    Audio.nextBeat += spb;
    Audio.beat++;
  }
}

// ---------------- sound effects ----------------
// ---- recorded effects (Kenney sound packs, CC0): small OGG files decoded once, played with a little random
// pitch so repeated hits never sound identical. They are layered with the generated sounds below.
const SAMPLE_FILES = ['hit', 'impact', 'hurt', 'kill', 'big_kill', 'boss', 'coin', 'gem', 'level_up', 'dash', 'shoot', 'land', 'step', 'ui', 'confirm', 'revive', 'downed'];
const samples = {};
let samplesLoading = false;
function loadSamples() {
  if (samplesLoading || !Audio.ctx) return;
  samplesLoading = true;
  for (const n of SAMPLE_FILES) {
    fetch(new URL(`assets/sfx/${n}.ogg`, document.baseURI).href).then((r) => r.arrayBuffer()).then((ab) => Audio.ctx.decodeAudioData(ab)).then((b) => { samples[n] = b; }).catch(() => { /* synthesised sound only */ });
  }
}
const lastPlay = {};
function sample(name, { gain = 0.6, rate = 1, jitter = 0.08, at = 0, rev = 0 } = {}) {
  const b = samples[name]; if (!b || !Audio.ctx) return false;
  const C = Audio.ctx, now = C.currentTime;
  // never stack more than a few of the same sound inside a tiny window (big fights stay clean)
  const k = name; if (lastPlay[k] && now - lastPlay[k] < 0.035) return true; lastPlay[k] = now;
  const src = C.createBufferSource(); src.buffer = b;
  src.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 2 * jitter);
  const g = C.createGain(); g.gain.value = gain;
  src.connect(g); g.connect(Audio.sfxBus);
  if (rev && Audio.reverb) { const r = C.createGain(); r.gain.value = rev; g.connect(r); r.connect(Audio.reverb); }
  src.start(now + at);
  return true;
}
// which recording(s) accompany each generated effect
const LAYERS = {
  hit: [['hit', { gain: 0.55 }]],
  crit: [['impact', { gain: 0.8, rate: 0.9 }], ['hit', { gain: 0.5, rate: 0.8, at: 0.02 }]],
  hurt: [['hurt', { gain: 0.6 }]],
  die: [['kill', { gain: 0.7 }]],
  gib: [['big_kill', { gain: 0.9, rate: 0.9 }]],
  boom: [['impact', { gain: 0.9, rate: 0.6 }], ['big_kill', { gain: 0.5, rate: 0.7 }]],
  gold: [['coin', { gain: 0.5 }]],
  pick: [['gem', { gain: 0.35 }]],
  level: [['level_up', { gain: 0.8 }]],
  legend: [['level_up', { gain: 0.7, rate: 1.2 }], ['gem', { gain: 0.5, at: 0.1 }]],
  blink: [['dash', { gain: 0.7 }]],
  swing: [['dash', { gain: 0.3, rate: 1.5, jitter: 0.15 }]],
  ui: [['ui', { gain: 0.25, jitter: 0.04 }]],
  squelch: [['land', { gain: 0.35, rate: 0.7 }]],
  bonecrack: [['impact', { gain: 0.55, rate: 1.3 }]],
  fire: [['shoot', { gain: 0.45, rate: 0.7 }]],
  zap: [['shoot', { gain: 0.45, rate: 1.4 }]],
  nova: [['impact', { gain: 0.4, rate: 1.1 }]],
  buff: [['confirm', { gain: 0.5 }]],
  heal: [['revive', { gain: 0.5 }]],
  door: [['land', { gain: 0.5, rate: 0.55 }]],
};
// ---- Gomo pack bindings: game sound kind -> pack event (+ options). The generated sound named in fb (or the kind
// itself) still plays when the pack is not available. Add a line here to bind a new event; the pack file just has to exist.
const KIND = {
  ui: { ev: 'click', gain: 0.5, jitter: 0.03 },
  menu: { ev: 'open_menu', gain: 0.6, fb: 'ui' },
  error: { ev: 'error', gain: 0.6, min: 0.25, fb: 'ui' },
  pick: { ev: 'pick_up_item', gain: 0.8 },
  gold: { ev: 'pick_up_item', gain: 0.55, rate: 1.3 },
  level: { ev: 'level_up', gain: 0.9, min: 0.6 },
  felled: { ev: 'enemy_felled', gain: 0.9, fb: 'legend' },
  youdied: { ev: 'you_died', gain: 1, fb: 'die' },
  hurt: { ev: 'player_hurt', gain: 0.85, min: 0.45 },
  pdie: { ev: 'player_die', gain: 1, fb: 'die' },
  drink: { ev: 'player_drink_flask', gain: 0.8, fb: 'heal' },
  dodge: { ev: 'player_dodge_roll', gain: 0.8, fb: 'blink' },
  plight: { ev: 'player_light_attack', gain: 0.65, jitter: 0.05, min: 0.08, fb: 'swing' },
  pheavy: { ev: 'player_heavy_attack', gain: 0.75, jitter: 0.05, min: 0.08, fb: 'swing' },
  heal: { ev: 'healing_miracle_cast', gain: 0.8 },
  bowdraw: { ev: 'longbow_draw', gain: 0.6, fb: 'swing' },
  bowshoot: { ev: 'longbow_shoot', gain: 0.7, fb: 'swing' },
  arrowhit: { ev: 'longbow_arrow_impact', gain: 0.7, fb: 'hit' },
  flesh: { ev: 'longsword_hit_flesh', gain: 0.75, fb: 'hit' },
  armor: { ev: 'longsword_hit_armor', gain: 0.8, fb: 'hit' },
  chest: { ev: 'treasure_chest_open', gain: 0.9, fb: 'pick' },
  kindle: { ev: 'bonfire_kindle', gain: 0.9, fb: 'buff' },
  cathdoor: { ev: 'cathedral_door_open', gain: 0.85, fb: 'door' },
  fog: { ev: 'fog_gate_pass', gain: 0.8, fb: 'door' },
};
// the spell being cast decides how the shared cast / impact sounds are voiced (set from cast() and castNew()):
// element -> fire: fire_sorcery_cast + _explode; dark and poison: dark_sorcery_cast; holy: healing_miracle_cast;
// frost, storm, arcane and physical skills keep the generated sounds.
export function spellCtx(el) { Audio.spell = { el, t: performance.now() }; }
const CAST_KINDS = { fire: 1, zap: 1, nova: 1, buff: 1 };
function spellSound(kind) {
  const sp = Audio.spell; if (!sp) return false;
  const age = performance.now() - sp.t;
  const ev = kind === 'boom' ? (sp.el === 'fire' && age < 3000 ? 'fire_sorcery_explode' : null)
    : CAST_KINDS[kind] && age < 300 ? (sp.el === 'fire' ? 'fire_sorcery_cast' : sp.el === 'dark' || sp.el === 'poison' ? 'dark_sorcery_cast' : sp.el === 'holy' ? 'healing_miracle_cast' : null) : null;
  return ev ? GM.play(ev, { gain: 0.85, jitter: 0.03, min: 0.05 }) : false;
}
export function sfx(kind) {
  if (!Audio.ctx || Audio.ctx.state !== 'running') return;
  if (spellSound(kind)) return;
  const K = KIND[kind];
  if (K && GM.has(K.ev)) { if (GM.play(K.ev, K)) return; if (K.fb) kind = K.fb; }
  else if (K && K.fb) kind = K.fb;
  loadSamples();
  const L = LAYERS[kind]; if (L) for (const [n, o] of L) sample(n, o);
  const t = Audio.ctx.currentTime;
  const D = Audio.sfxBus;
  const v = (f, d, o) => voice(t, f, d, { dest: D, rev: 0.15, ...o });
  switch (kind) {
    case 'hit': noise(t, 0.08, { gain: 0.35, filter: 1800, dest: D }); v(140, 0.1, { type: 'square', gain: 0.08, filter: 600 }); break;
    case 'crit': noise(t, 0.12, { gain: 0.45, filter: 3000, dest: D }); v(90, 0.2, { type: 'square', gain: 0.12, filter: 800 }); break;
    case 'swing': noise(t, 0.15, { gain: 0.12, filter: 3000, type: 'bandpass', dest: D, q: 0.7 }); break;
    case 'hurt': v(160, 0.18, { type: 'sawtooth', gain: 0.12, filter: 700 }); break;
    case 'gold': v(1320, 0.12, { gain: 0.07 }); setTimeout(() => sfx('gold2'), 60); break;
    case 'gold2': v(1760, 0.15, { gain: 0.06 }); break;
    case 'pick': v(520, 0.1, { gain: 0.08 }); v(780, 0.12, { gain: 0.06 }); break;
    case 'fire': noise(t, 0.5, { gain: 0.3, filter: 1100, dest: D }); noise(t + 0.03, 0.4, { gain: 0.15, filter: 3500, type: 'bandpass', dest: D, q: 0.6 }); v(180, 0.35, { type: 'sawtooth', gain: 0.07, filter: 700 }); v(262, 0.3, { type: 'sawtooth', gain: 0.04, filter: 900, detune: 14 }); break;
    case 'boom': noise(t, 0.8, { gain: 0.6, filter: 500, dest: D }); v(55, 0.6, { type: 'sine', gain: 0.4 }); break;
    case 'zap': for (let i = 0; i < 5; i++) voice(t + i * 0.025, 600 + Math.random() * 2200, 0.09, { dest: D, type: 'square', gain: 0.05, filter: 5000, rev: 0.1 }); noise(t, 0.28, { gain: 0.22, filter: 5200, type: 'highpass', dest: D }); v(70, 0.25, { type: 'sine', gain: 0.18 }); break;
    case 'heal': [523, 659, 784, 1046, 1318].forEach((f, i) => { voice(t + i * 0.06, f, 0.7, { dest: D, gain: 0.06, type: 'sine', rev: 0.6 }); voice(t + i * 0.06, f * 2.003, 0.5, { dest: D, gain: 0.02, type: 'sine', rev: 0.7 }); }); break;
    case 'nova': noise(t, 0.7, { gain: 0.3, filter: 6000, type: 'highpass', dest: D }); v(1200, 0.6, { type: 'sine', gain: 0.05 }); v(80, 0.5, { type: 'sine', gain: 0.3 }); [880, 1320, 1760].forEach((f, i) => voice(t + 0.04 * i, f, 0.7, { dest: D, type: 'sine', gain: 0.035, rev: 0.7, detune: i * 7 })); break;
    case 'buff': [392, 494, 587].forEach((f, i) => voice(t + i * 0.08, f, 0.6, { dest: D, gain: 0.07, type: 'square', filter: 1500, rev: 0.4 })); break;
    case 'blink': v(1500, 0.25, { type: 'sine', gain: 0.08 }); v(300, 0.25, { type: 'sine', gain: 0.08 }); break;
    case 'level': [392, 523, 659, 784, 1046].forEach((f, i) => voice(t + i * 0.09, f, 0.8, { dest: D, gain: 0.08, type: 'triangle', rev: 0.6 })); break;
    case 'die': v(110, 0.4, { type: 'sawtooth', gain: 0.1, filter: 400 }); noise(t, 0.3, { gain: 0.15, filter: 600, dest: D }); break;
    case 'splash': noise(t, 0.4, { gain: 0.25, filter: 1200, type: 'bandpass', dest: D }); break;
    case 'squelch': noise(t, 0.16, { gain: 0.3, filter: 700, type: 'lowpass', dest: D }); v(90 + Math.random() * 40, 0.14, { type: 'sine', gain: 0.18 }); break;
    case 'gib': noise(t, 0.5, { gain: 0.5, filter: 450, dest: D }); v(60, 0.35, { type: 'sine', gain: 0.35 }); noise(t + 0.09, 0.2, { gain: 0.25, filter: 800, type: 'lowpass', dest: D }); break;
    case 'bonecrack': noise(t, 0.05, { gain: 0.5, filter: 3500, type: 'highpass', dest: D }); v(220, 0.06, { type: 'square', gain: 0.1, filter: 1200 }); voice(t + 0.05, 160, 0.05, { dest: D, type: 'square', gain: 0.08, filter: 900 }); break;
    case 'grunt': v(95 + Math.random() * 25, 0.22, { type: 'sawtooth', gain: 0.14, filter: 500 }); noise(t, 0.12, { gain: 0.06, filter: 500, dest: D }); break;
    case 'scream': v(420, 0.5, { type: 'sawtooth', gain: 0.09, filter: 1600 }); v(520, 0.45, { type: 'sawtooth', gain: 0.05, filter: 1600 }); break;
    case 'ui': v(880, 0.05, { type: 'sine', gain: 0.04, rev: 0 }); break;
    case 'door': noise(t, 0.5, { gain: 0.2, filter: 300, dest: D }); break;
    case 'legend': [523, 659, 784, 1046, 1318].forEach((f, i) => voice(t + i * 0.05, f, 1.2, { dest: D, gain: 0.07, type: 'sine', rev: 0.8 })); break;
  }
}
// debug handle (tests read the streamed music state)
if (typeof window !== 'undefined') window.__hmAudio = { Audio, els: fileEls, cur: () => fileSrc };
