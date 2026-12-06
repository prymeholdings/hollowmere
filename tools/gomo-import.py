#!/usr/bin/env python3 -I
"""Imports Gomo Sounds WAVs (any folder, hash-prefixed upload names are fine) into app/assets/gomo as OGG and rebuilds
manifest.json from whatever OGG files are in that folder. Raw WAVs are never copied into the project.
Music and ambience loops get a baked equal-power crossfade (the tail is blended into the head and cut off), so the
loop point is seamless. Rhythmic loops (footsteps, war drums) are left uncut so their beat is not doubled.
Usage: python3 -I tools/gomo-import.py [--force] <dir-with-wavs> [more dirs...]"""
import os, re, sys, json, subprocess
import numpy as np
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'assets', 'gomo')
os.makedirs(root, exist_ok=True)
pat = re.compile(r'^(?:[0-9a-f]{8}-)?([a-z0-9_]+?_\d\d)\.wav$')
RHYTHMIC = ('footstep', 'war_drum')
def bake_loop(src, out, q):
    SR = 44100
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], check=True, capture_output=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2)
    x = int(min(2.5, len(a) / SR * 0.15) * SR)
    t = np.linspace(0, np.pi / 2, x, dtype=np.float32)[:, None]
    head = a[:x] * np.sin(t) + a[len(a) - x:] * np.cos(t)  # equal-power: start fades in while the tail fades out
    body = np.concatenate([head, a[x:len(a) - x]])
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libvorbis', '-q:a', q, out], input=body.astype(np.float32).tobytes(), check=True)
force = '--force' in sys.argv
n = 0
for d in [x for x in sys.argv[1:] if x != '--force']:
    for f in sorted(os.listdir(d)):
        m = pat.match(f)
        if not m: continue
        name = m.group(1).replace('ashen_knight_', 'player_')
        out = os.path.join(root, name + '.ogg')
        loop = '_loop_' in name
        q = '4' if loop else '3'
        src = os.path.join(d, f)
        if not force and os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(src): continue
        if loop and not any(r in name for r in RHYTHMIC): bake_loop(src, out, q)
        else: subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-c:a', 'libvorbis', '-q:a', q, out], check=True)
        n += 1
events = {}
for f in sorted(os.listdir(root)):
    m = re.match(r'^(.+)_(\d\d)\.ogg$', f)
    if m: events.setdefault(m.group(1), []).append(f[:-4])
json.dump({'events': events}, open(os.path.join(root, 'manifest.json'), 'w'), indent=1, sort_keys=True)
print('encoded', n, 'files;', len(events), 'events:', ', '.join(f'{k}x{len(v)}' for k, v in sorted(events.items())))
