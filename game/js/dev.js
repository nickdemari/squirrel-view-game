// Loaded by hand while working on the game: finds the first GL error of a frame and measures how long the card needs.
export function trace() {
  const { gl } = SV.G, seen = new Set(), P = WebGL2RenderingContext.prototype, o = {};
  for (const k of Object.getOwnPropertyNames(P)) { const d = Object.getOwnPropertyDescriptor(P, k); if (typeof d.value !== 'function' || k === 'getError') continue; o[k] = d.value; P[k] = function (...a) { const r = o[k].apply(this, a), e = gl.getError(); if (e && seen.size < 6) seen.add(k + ' ' + e + ' ' + a.map(x => typeof x === 'object' ? '#' : x).join(',') + ' ' + new Error().stack.split('\n').slice(2, 4).map(s => s.trim().replace(/http.*js\//, '')).join(' < ')); return r; }; }
  SV.shot(1 / 60, 3); for (const k in o) P[k] = o[k]; return [...seen];
}
export function time(n = 12) { const { gl } = SV.G, b = new Uint8Array(4); const w = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); }; SV.run = false; SV.shot(); w(); const t = performance.now(); for (let i = 0; i < n; i++) SV.shot(); const c = performance.now(); w(); const e = performance.now(); SV.run = true; return { frame: +((e - t) / n).toFixed(1), cpu: +((c - t) / n).toFixed(1), tris: SV.W.tris / 1e6, calls: SV.W.calls, res: SV.R.w + 'x' + SV.R.h }; }
export function at(p, f, pitch = 0, n = 30) { SV.she.place(p, f, pitch * Math.PI / 180); SV.R.first = true; SV.run = false; SV.shot(1 / 60, n); }

// Drives her without a hand on the keys: list of [seconds, input, look dx per s, look dy per s, jump?]; returns a log line every `every` seconds.
export function drive(steps, every = .25, dt = 1 / 60) {
  const { she, game, V, Surf } = SV, log = []; SV.run = false; let t = 0, n = 0, turn = 0;
  for (const [sec, inp, dx = 0, dy = 0, jump] of steps) {
    if (jump) she.jump();
    for (let s = 0; s < sec; s += dt) {
      game.auto = { x: 0, y: 0, run: false, ...inp }; she.turn(dx * dt, dy * dt); const b0 = she.cam && she.cam.back; SV.shot(dt); t += dt; const a = she.cam; if (b0) turn = Math.max(turn, Math.acos(Math.min(1, V.dot(b0, a.back))) * 57.3);
      if (t >= n * every) { n++; const f = she.arms.map(q => { const c = V.sub(q.w, a.eye); return [V.dot(c, a.right), V.dot(c, a.up), V.dot(c, a.fwd)].map(v => +(v * 100).toFixed(1)).join(','); }); log.push(`${t.toFixed(2)} ${she.mode} ${she.kind} p ${she.p.map(v => v.toFixed(2)).join(' ')} up ${she.up.map(v => v.toFixed(2)).join(' ')} v ${she.v.toFixed(2)} d ${(Surf.field(she.p) * 100).toFixed(1)} turn ${turn.toFixed(1)} paws ${f.join(' | ')}`); turn = 0; }
    }
  }
  game.auto = null; return log.join('\n');
}
// An autopilot that plays by the rules, through the same input as a player. go: run to a point; returns why it stopped.
const DT = 1 / 60, ang = (v, she) => { const { V } = SV, r = V.cross(she.f, she.up); return Math.atan2(V.dot(v, r), V.dot(v, she.f)); };
export function go(q, { near = .12, run = true, max = 9, stop = null, jump = false } = {}) {
  const { she, game, V } = SV; let t = 0, best = 1e9, stuck = 0, jumped = false;
  while (t < max) {
    const e = she.body.eye, d = V.dist(e, q), a = ang(V.sub(q, e), she); if (d < near) { game.auto = null; return 'there ' + t.toFixed(1); } if (stop && stop()) { game.auto = null; return 'stopped ' + t.toFixed(1); } if (game.mode !== 'play') { game.auto = null; return game.mode + ' ' + t.toFixed(1); }
    if (d < best - .01) { best = d; stuck = 0; } else if ((stuck += DT) > 2.2) { game.auto = null; return `stuck at ${e.map(v => v.toFixed(2))} ${she.kind} d ${d.toFixed(2)}`; }
    game.auto = { x: 0, y: Math.abs(a) > 1.2 ? .1 : 1, run: run && d > .7 && Math.abs(a) < .6, lx: Math.max(-.12, Math.min(.12, a * .18)), ly: (she.pitch + .12) * .05, jump: jump && !jumped && Math.abs(a) < .1 && she.v > .8 ? (jumped = true) : 0, use: 0, sniff: 0 }; SV.shot(DT); t += DT;
  }
  game.auto = null; return 'time out';
}
export function press(k) { const { game } = SV; game.auto = { x: 0, y: 0, lx: 0, ly: 0, [k]: 1 }; SV.shot(DT); game.auto = null; }
export function wait(f, max = 12) { let t = 0; while (!f() && t < max) { SV.shot(DT); t += DT; } return t.toFixed(1); }
export function home() {                                       // from anywhere up the oak and in at the door
  const { she } = SV, log = []; const e = she.body.eye;
  if (e[2] < 1.5) { log.push(go([.50, .40, .12], { near: .25 }), go([.30, .24, 3.2], { near: .3 }), go([.24, .24, 6.25], { near: .22 })); }
  else if (she.kind === 'land' || she.kind === 'nb') { log.push(go([6.75, -.05, 6.12], { near: .2 }), go([3.6, 0, 6.8], { near: .3, jump: true, max: 5 })); }
  log.push(go([.34, .01, 6.57], { near: .02, run: false, max: 7 })); return log;
}
export function begin() { const g = SV.game; g.input.onPause = () => {}; document.getElementById('play').click(); SV.run = false; wait(() => g.mode === 'den'); SV.shot(DT, 40); press('use'); wait(() => g.mode === 'play'); }
export function fetchAcorn(a, how = {}) {                      // one whole trip: there, pick up, home, stash, out again
  const g = SV.game, log = []; if (g.mode !== 'play') return ['not free: ' + g.mode];
  if (a.p[2] < 1) { if (SV.she.body.eye[2] > 3) { const { she, V } = SV, d = V.sub(a.p, she.p), l = Math.hypot(d[0], d[1]); log.push('drop ' + go([Math.min(3.2, Math.max(.9, a.p[0])), 0, 6.7], { near: .25, max: 5 })); const f = V.perp([d[0] || .1, a.p[1] > 0 ? 1.5 : -1.5, 0], she.up); she.f = f; SV.shot(DT, 2); press('jump'); log.push('fell ' + wait(() => she.mode === 'run')); } }
  else if (a.k === 'land' && SV.she.body.eye[0] < 5) { log.push(go([4.35, 0, 6.8], { near: .16 })); const she = SV.she; she.f = SV.V.perp([1, 0, 0], she.up); SV.shot(DT, 2); press('jump'); log.push('leap ' + wait(() => she.mode === 'run') + ' ' + she.kind); }
  log.push(go(a.p, { near: .13, stop: () => g.near === a })); if (g.near !== a) return log; press('use'); wait(() => !g.pick); log.push(...home()); const s = g.stored; wait(() => g.stored > s || g.mode === 'play', 6); wait(() => g.mode === 'den' || g.mode === 'sleep', 6); log.push(g.mode + ' ' + g.stored + ' at ' + g.time.toFixed(0) + ' s'); if (g.mode === 'den') { SV.shot(DT, 30); press('use'); wait(() => g.mode === 'play'); } return log;
}
export function quick(on) { SV.R.skip = on; if (!on) SV.R.first = true; }
// plays on to the end, with or without the hawk
export function campaign(hawk = true, trips = 20) {
  const g = SV.game, log = []; quick(true); let n = 0; const seen = {}, hunt = Object.getPrototypeOf(g).hunt; g.hunt = (a, b, c) => { if (!hawk) return; const s0 = g.hawk.st; hunt.call(g, a, b, c); if (g.hawk.st !== s0) seen[g.hawk.st] = (seen[g.hawk.st] || 0) + 1; };
  while (n++ < trips && g.mode !== 'over' && g.mode !== 'sleep') {
    if (g.mode !== 'play') { wait(() => g.mode === 'play' || g.mode === 'den' || g.mode === 'over', 8); if (g.mode === 'den') { SV.shot(DT, 30); press('use'); wait(() => g.mode === 'play', 4); } if (g.mode === 'over') break; }
    if (g.carry) { log.push('carry home ' + home().join(', ')); wait(() => g.mode === 'den' || g.mode === 'sleep', 6); continue; }
    const e = SV.she.body.eye, L = g.items.filter(a => a.st === 'lie' && !a.skip).sort((a, b) => SV.V.dist(a.p, e) - SV.V.dist(b.p, e)); if (!L.length) break; const a = L[0], before = g.stored, r = fetchAcorn(a); log.push(`${a.k} ${a.p.map(v => v.toFixed(1))}: ${r.join(', ')}`); if (g.stored === before && !g.carry && g.mode === 'play') a.skip = 1;
  }
  wait(() => g.mode === 'over', 9); quick(false); return JSON.stringify({ mode: g.mode, stored: g.stored, nerve: g.nerve, time: g.time.toFixed(0), stats: g.stats, hawk: seen, log }, null, 1);
}
export function big(w = 2560, h = 1440) { const c = document.getElementById('view'); SV.run = false; const s = SV.shot, { game, Ren } = SV; c.width = w; c.height = h; Ren.resize(w, h); const { gl } = SV.G, b = new Uint8Array(4), sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); }; let t = 500; const f = n => { for (let i = 0; i < n; i++) { t += 1 / 60; game.frame(1 / 60, t); } }; f(3); sync(); const a = performance.now(); f(12); sync(); return +((performance.now() - a) / 12).toFixed(1); }

// the hawk's rules, one by one, without a picture
export function hawkTests() {
  const g = SV.game, { she, V } = SV, out = {}, D = Math.PI / 180; quick(true); delete g.hunt; g.mode = 'play';
  const run = (name, p, inp, each) => { g.mode = 'play'; g.nerve = 3; g.carry = null; g.pick = null; she.reset(); she.den = false; she.place(p, [1, 0, 0], 0); const h = g.hawk; Object.assign(h, { st: 'warn', t: 0, a: 1, c: [p[0], p[1]], alert: 0, on: 0, dodge: 0, fold: 0 }); g.stats.dodge = 0; let peak = 0, n = 0, end = ''; const seen = [h.st]; while (n++ < 60 * 30 && g.mode === 'play') { g.auto = { x: 0, y: 0, lx: 0, ly: 0, ...inp }; each?.(h, g.auto); SV.shot(DT); if (h.st !== seen[seen.length - 1]) seen.push(h.st); if (h.st === 'hunt') peak = Math.max(peak, h.alert); if (h.st === 'away') break; } g.auto = null; (out[name] ??= []).push({ peak: +peak.toFixed(2), seen: seen.join('>'), mode: g.mode, dodge: g.stats.dodge }); };
  for (const [i, q] of g.floor.cover ? Array.from({ length: 6 }, (_, i) => [i, [g.floor.cover.f[i * 6], g.floor.cover.f[i * 6 + 1], .12]]) : []) run('under a fern', q, {});
  for (const q of [[2, -1.5, .12], [5, 2, .12], [8, -2, .12], [2.4, 0, 6.8]]) run('still in the open', q, {});
  for (const q of [[2, -1.5, .12], [5, 2, .12], [8, -2, .12]]) run('sprinting in circles', q, { y: 1, run: true, lx: .03 });
  for (const at of [.1, .35, .6, .8, 1.0, 1.2]) { let done = 0; run('leap ' + at + ' s into the stoop', [5, 2, .12], { y: 1, run: true, lx: .03 }, (h, a) => { if (h.st === 'stoop' && h.t >= at && !done) { done = 1; a.jump = 1; } }); }
  quick(false); return out;
}
// many different afternoons without the hawk: can every acorn be fetched?
export function seeds(n = 30) {
  const g = SV.game, bad = []; let won = 0, slow = 0; quick(true); for (let i = 0; i < n; i++) { g.go('title'); g.runs = 5 + i; const R = Math.random; Math.random = () => (i * .61803 + .137) % 1; g.begin(); Math.random = R; wait(() => g.mode === 'den', 6); SV.shot(DT, 30); press('use'); wait(() => g.mode === 'play', 4); const r = JSON.parse(campaign(false)); quick(true); if (r.stored === 8) won++; else bad.push([i, r.stored]); slow = Math.max(slow, +r.time); for (const l of r.log) if (/stuck|time out/.test(l)) bad.push(i + ' ' + l); } quick(false); delete g.hunt; return { won, of: n, slowest: slow, bad: bad.slice(0, 8), badN: bad.length };
}
// average and worst frame while she sprints about, the card fully synchronised
export function sprint(n = 150) {
  const { gl } = SV.G, b = new Uint8Array(4), T = []; SV.run = false; SV.she.place([1.5, -1.5, .12], [1, .1, 0], -5 * Math.PI / 180); SV.shot(DT, 5); for (let i = 0; i < n; i++) { SV.game.auto = { x: 0, y: 1, run: true, lx: .02 * Math.sin(i * .05), ly: 0 }; const t = performance.now(); SV.shot(DT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); T.push(performance.now() - t); if (T[i] > 40) (window.slowF ??= []).push([i, Math.round(T[i])]); } SV.game.auto = null; T.sort((x, y) => x - y); return { mean: +(T.reduce((a, x) => a + x) / n).toFixed(1), p95: +T[n * .95 | 0].toFixed(1), worst: +T[n - 1].toFixed(1), at: SV.R.w + 'x' + SV.R.h };
}
