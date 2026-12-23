// node leap.mjs   Runs the squirrel's body without any picture: every plain leap across the gap must land, at any frame rate.
import fs from 'node:fs';
globalThis.WebGL2RenderingContext = class {};
const root = new URL('../../', import.meta.url), { V } = await import(new URL('js/math.js', root)), S = await import(new URL('js/surfaces.js', root)), { Squirrel } = await import(new URL('js/squirrel.js', root));
const T = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, u32: Uint32Array, f32: Float32Array };
const read = n => { const o = {}; for (const e of JSON.parse(fs.readFileSync(new URL(`assets/${n}.json`, root)))) { const u = Uint8Array.from(Buffer.from(e.d, 'base64')), raw = new T[e.t](u.buffer), m = e.lo ? e.lo.length : 0; o[e.n] = { raw, shape: e.s, f: e.t === 'f32' ? raw : Float32Array.from(raw, (v, i) => m ? e.lo[i % m] + e.k[i % m] * v : v) }; } return o; };
S.build(read('oak'), read('floor')); const paw = read('paw'), she = new Squirrel(paw), D = Math.PI / 180;
let n = 0, ok = 0; const miss = [], spread = {};
for (const way of [1, -1]) for (const s0 of way > 0 ? [4.0, 4.2, 4.4, 4.55] : [.15, .4, .7]) for (const yaw of [-12, -6, 0, 6, 12]) for (const run of [0, 1]) for (const fps of [30, 60, 120]) {
  she.reset(); const x = way > 0 ? s0 - (run ? .9 : .4) : 6.55 + s0 + (run ? .9 : .4); she.place(way > 0 ? [x, 0, 6.8] : [x, 0, 6.35], [way, 0, 0], -8 * D);
  const dt = 1 / fps, inp = { x: 0, y: 1, run: !!run }; let t = 0; while (way * (she.p[0] - (way > 0 ? s0 : 6.55 + s0)) < -.01 && t < 4) { she.step(dt, inp); t += dt; }
  she.turn(yaw * D, 0); const up = she.up[2]; she.jump(); t = 0; while (she.mode === 'air' && t < 3) { she.step(dt, { x: 0, y: 0 }); t += dt; }
  n++; const good = she.kind === (way > 0 ? 'land' : 'limb') && she.p[2] > 5.5; if (good) ok++; else miss.push(`${way > 0 ? 'out' : 'back'} s ${s0} yaw ${yaw} run ${run} fps ${fps} -> ${she.kind} ${she.p.map(v => v.toFixed(2))}`);
  const k = [way, s0, yaw, run]; (spread[k] ??= []).push(she.p[0]); if (up < .85) miss.push('tilted before the leap ' + k + ' up ' + up.toFixed(2));
}
console.log(`leaps ${ok} of ${n} land; widest difference between frame rates ${(Math.max(...Object.values(spread).map(a => Math.max(...a) - Math.min(...a))) * 100).toFixed(1)} cm`); console.log(miss.slice(0, 14).join('\n'));
// a long run over everything: she must never leave the surface or turn over in one step
let worst = 0, off = 0; const R = (() => { let s = 7; return () => (s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 >>> 0, s / 4294967296); })(); she.reset(); let look = 0;
for (let i = 0; i < 60 * 240; i++) { if (i % 50 === 0) look = (R() - .5) * 3; if (i % 400 === 0 && she.mode === 'run') she.jump(); she.turn(look / 60, 0); const u = she.up; she.step(1 / 60, { x: 0, y: 1, run: i % 900 > 300 }); worst = Math.max(worst, Math.acos(Math.min(1, V.dot(u, she.up))) / D); if (she.mode === 'run') off = Math.max(off, Math.abs(S.field(she.p) - .042)); if (she.p.some(v => !isFinite(v))) { console.log('lost at', i); break; } }
console.log(`four minutes at random: turns at most ${worst.toFixed(1)} deg a frame, strays at most ${(off * 1000).toFixed(1)} mm from the surface`);
