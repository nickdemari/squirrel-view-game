// The film's synthesised sounds, played by what happens: one-shots cut from strips, four loops, a wooden wall when she is inside.
import * as A from './assets.js';
import { clamp, damp } from './math.js';

const SLOT = { claws: [10, .25], moss: [8, .25], crunch: [10, .5], shell: [12, .2], rustle: [4, .8], breath: [8, .5] };
const NAMES = ['birds', 'breath', 'claws', 'creak', 'crunch', 'drone', 'hawk', 'heart', 'jay', 'land_branch', 'land_ground', 'leap', 'moss', 'rush', 'rustle', 'shell', 'sniff', 'stoop', 'wind', 'wings'];
let ctx, master, near, far, wall, buf = {}, loops = {}, off = {}, last = {}, live = false;
export const vol = { v: 1 };

export async function load() {
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  try { ctx = new C({ latencyHint: 'interactive' }); } catch { return; }
  await Promise.all(NAMES.map(async n => {
    const d = await A.sound(n); try { buf[n] = await ctx.decodeAudioData(d); } catch { return; }
    const x = buf[n].getChannelData(0); let i = 0; const e = Math.min(x.length, ctx.sampleRate * .07); while (i < e && Math.abs(x[i]) < .015) i++; off[n] = i < e ? Math.max(0, i / ctx.sampleRate - .002) : 0;      // the encoder's own delay
  }));
  const gain = (to, v = 1) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 8; lim.attack.value = .003; lim.release.value = .16; lim.connect(ctx.destination);
  master = gain(lim, 0); near = gain(master); wall = ctx.createBiquadFilter(); wall.type = 'lowpass'; wall.frequency.value = 18000; wall.Q.value = .4; wall.connect(master); far = gain(wall);
  for (const [n, to] of [['wind', far], ['birds', far], ['rush', near], ['drone', near]]) if (buf[n]) loops[n] = { g: gain(to, 0), n };
}
export function start() {
  if (!ctx) return; ctx.resume(); if (live) return; live = true;
  for (const k in loops) { const s = ctx.createBufferSource(), b = buf[k]; s.buffer = b; s.loop = true; s.loopStart = Math.min(.05, b.duration / 10); s.loopEnd = b.duration - .05; s.connect(loops[k].g); s.start(0, k === 'birds' ? Math.random() * 20 : 0); loops[k].s = s; }
}
export function hush(on) { if (ctx && live) on ? ctx.suspend() : ctx.resume(); }
export function play(n, { g = 1, pan = 0, rate = 1, slot = -1, bus = 'near', delay = 0 } = {}) {
  if (!live || !buf[n] || g < .004) return; const s = ctx.createBufferSource(), a = ctx.createGain(), p = ctx.createStereoPanner(), S = SLOT[n]; s.buffer = buf[n]; s.playbackRate.value = rate; a.gain.value = g; p.pan.value = clamp(pan, -1, 1); s.connect(a); a.connect(p); p.connect(bus === 'far' ? far : near);
  const t = ctx.currentTime + delay; if (S) { let k = slot; if (k < 0) { do k = Math.random() * S[0] | 0; while (k === last[n]); last[n] = k; } s.start(t, off[n] + k * S[1], S[1] - .012); } else s.start(t, off[n] || 0);
  return s;
}
const set = (p, v, dt, r = 8) => { p.value += (v - p.value) * damp(dt, r); };
// m: wind, birds, rush, drone levels; inside 0..1; slow 1 = normal time
export function mix(dt, m) {
  if (!live) return; set(master.gain, vol.v * m.all, dt, 5); for (const k of ['wind', 'birds', 'rush', 'drone']) if (loops[k]) set(loops[k].g.gain, m[k], dt, k === 'birds' ? 2 : 7);
  set(wall.frequency, 18000 * Math.pow(.045, Math.max(m.inside, (1 - m.slow) * .75)), dt, 9); if (loops.rush?.s) set(loops.rush.s.playbackRate, .55 + .45 * m.slow, dt); if (loops.wind?.s) set(loops.wind.s.playbackRate, .6 + .4 * m.slow, dt);
}
