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
const DT = 1 / 60;
const steer = (q, she, k = .18) => {                          // mouse movement that brings the way to q into the middle of the picture, looking a little down
  const { V } = SV, t = V.perp(V.sub(q, she.body.eye), she.up); if (she.third) { const G = V.unit(V.sub(V.mul(t, .87), V.mul(she.up, .38))), w = a => Math.atan2(Math.sin(a), Math.cos(a)), m = v => Math.max(-.14, Math.min(.14, v)); return { lx: m(w(she.saz - Math.atan2(G[1], G[0])) * k * 1.4), ly: m((she.sel - Math.asin(G[2])) * k * 1.4) }; } const F = V.unit(V.mad(t, she.up, -.12)), L = she.look(), U = V.perp(she.U, L), r = V.cross(L, U), m = v => Math.max(-.12, Math.min(.12, v * k)); return { lx: m(Math.atan2(V.dot(F, r), V.dot(F, L))), ly: m(-Math.asin(Math.max(-1, Math.min(1, V.dot(F, U))))) };
};
const ang = (v, she) => { const { V } = SV, r = V.cross(she.f, she.up); return Math.atan2(V.dot(v, r), V.dot(v, she.f)); };
export function go(q, { near = .12, run = true, max = 16, stop = null, jump = false } = {}) {
  const { she, game, V } = SV; let t = 0, best = 1e9, stuck = 0, jumped = false;
  while (t < max) {
    if (jump && !jumped && she.third && she.v > .8 && V.dist(she.body.eye, q) < 3.4) { she.aimAt(V.unit(V.sub(q, she.cam.eye))); }
    const e = she.body.eye, d = V.dist(e, q), a = she.third ? (() => { const w = she.way(0, 1), t = V.perp(V.sub(q, e), she.up); return Math.acos(Math.max(-1, Math.min(1, V.dot(w, t)))); })() : ang(V.sub(q, e), she); if (d < near) { game.auto = null; return 'there ' + t.toFixed(1); } if (stop && stop()) { game.auto = null; return 'stopped ' + t.toFixed(1); } if (game.mode !== 'play') { game.auto = null; return game.mode + ' ' + t.toFixed(1); }
    if (q[2] < 1 && (she.kind === 'branch' || she.kind === 'stem') && she.mode === 'run') { game.auto = null; down(); t += 1; best = 1e9; stuck = 0; continue; }
    if (d < best - .01) { best = d; stuck = 0; } else if ((stuck += DT) > 2.2) { game.auto = null; return `stuck at ${e.map(v => v.toFixed(2))} ${she.kind} d ${d.toFixed(2)}`; }
    game.auto = { x: 0, y: Math.abs(a) > 1.2 ? .1 : 1, run: run && d > .7 && Math.abs(a) < .6, ...steer(q, she), jump: jump && !jumped && Math.abs(a) < .1 && she.v > .8 ? (jumped = true) : 0, use: 0, sniff: 0 }; SV.shot(DT); t += DT;
  }
  game.auto = null; return 'time out';
}
export function down() {                                       // out of any tree: looks steeply down where there is nothing to hold on to, and lets go
  const { she, V } = SV; let n = 0; while (she.kind !== 'ground' && n++ < 8 && SV.game.mode === 'play') { let F = null; for (let i = 0; i < 16; i++) { const y = i * 2.4 + n, e = -.55 - .06 * i; she.aimAt([Math.cos(y) * Math.cos(e), Math.sin(y) * Math.cos(e), Math.sin(e)]); if (!she.aim()) { F = 1; break; } } if (!F) { SV.game.auto = { x: 0, y: 1, run: true, lx: .05, ly: 0 }; SV.shot(DT, 25); SV.game.auto = null; continue; } press('jump'); wait(() => she.mode === 'run', 4); } return she.kind === 'ground' ? 'down' : 'still up';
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
  if (a.p[2] < 1) { if (SV.she.body.eye[2] > 1) log.push('drop ' + go([Math.min(3.2, Math.max(.9, a.p[0])), 0, 6.7], { near: .25, max: 5 }) + ' ' + down()); }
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
    const e = SV.she.body.eye, L = g.items.filter(a => a.st === 'lie' && !a.skip && a.k !== 'branch').sort((a, b) => SV.V.dist(a.p, e) - SV.V.dist(b.p, e)); if (!L.length) break; const a = L[0], before = g.stored, r = fetchAcorn(a); log.push(`${a.k} ${a.p.map(v => v.toFixed(1))}: ${r.join(', ')}`); if (g.stored === before && !g.carry && g.mode === 'play') a.skip = 1;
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
export function sprint(n = 150, from = [1.5, -1.5, .12]) {
  const { gl } = SV.G, b = new Uint8Array(4), T = []; SV.run = false; SV.she.place(from, [1, .1, 0], -5 * Math.PI / 180); SV.shot(DT, 5); for (let i = 0; i < n; i++) { SV.game.auto = { x: 0, y: 1, run: true, lx: .02 * Math.sin(i * .05), ly: 0 }; const t = performance.now(); SV.shot(DT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); T.push(performance.now() - t); if (T[i] > 40) (window.slowF ??= []).push([i, Math.round(T[i])]); } SV.game.auto = null; T.sort((x, y) => x - y); return { mean: +(T.reduce((a, x) => a + x) / n).toFixed(1), p95: +T[n * .95 | 0].toFixed(1), worst: +T[n - 1].toFixed(1), at: SV.R.w + 'x' + SV.R.h };
}
// up the nearest tree and on from tree to tree by the ring alone, as a player would: look about, take the best ring, leap
export function hop(leaps = 12, from = [-3.4, 5.2, .1]) {
  const { she, V, Wood, game } = SV, log = [], been = new Set(), settle = () => { if (she.third) for (let i = 0; i < 5; i++) she.follow(.2); }; she.reset(); she.den = false; game.mode = 'play'; she.place(from, [.5, .6, 0], 0); let n = 0, tries = 0, view = 0;
  while (n < leaps && tries++ < leaps * 14) {
    let best = null; for (let i = 0; i < 48; i++) { const y = i * 2.4, e = -.5 + 1.4 * ((i * .618) % 1), F = [Math.cos(y) * Math.cos(e), Math.sin(y) * Math.cos(e), Math.sin(e)]; she.aimAt(F); if (V.dot(she.look(), F) < .97) continue; settle(); const g = she.aim(); if (!g) continue; const t = g.tube >= 0 ? Wood.F.tubes[g.tube].tree : -9, s = (been.has(t) ? 0 : 3) + (t !== she.tree() ? 1 : 0) + Math.min(g.q[2], 6) * .1; if (!best || s > best[0]) best = [s, F, g, t]; }
    if (best && best[3] !== she.tree()) { she.aimAt(best[1]); settle(); SV.shot(DT, 4); const g = she.goal, F0 = she.cam.fwd; if (!g) continue; press('jump'); const F1 = she.cam.fwd; view = Math.max(view, Math.acos(Math.min(1, V.dot(F0, F1))) * 57.3); const t = wait(() => she.mode === 'run', 4); log.push(`${Wood.F.trees.find(q => q.i === best[3])?.k || g.kind} ${she.p.map(v => v.toFixed(1))} in ${t} s, ${(V.dist(she.p, g.q) * 100).toFixed(0)} cm off`); been.add(best[3]); n++; SV.shot(DT, 20); }
    else { game.auto = { x: 0, y: 1, run: true, lx: .06 * Math.sin(tries), ly: 0 }; const u = she.up; she.aimAt(V.unit(V.add(V.perp(Math.abs(u[2]) < .7 ? [0, 0, 1] : she.f, u), V.mul(u, -.1)))); SV.shot(DT, 40); game.auto = null; }
  }
  return { leaps: n, trees: been.size, view: +view.toFixed(1), log };
}
// every acorn up in the other trees, over many afternoons: can she stand by it, pick it up, and bring one home?
export function treeAcorns(n = 20) {
  const g = SV.game, { she, V, Wood } = SV, bad = []; let all = 0, got = 0, home1 = ''; quick(true); g.hawk.st = 'away'; g.hawk.next = 1e9; g.stored = 0; g.done = 0;
  for (let i = 0; i < n; i++) {
    g.place(100 + i * 7919); for (const a of g.items.filter(q => q.k === 'branch')) {
      all++; g.mode = 'play'; g.carry = null; g.pick = null; she.reset(); she.den = false; const id = Wood.F.tubes.reduce((b, t) => { if (t.old || t.stem || V.dist(t.c, a.p) > t.rad + .1) return b; const x = Wood.closest(t.id, a.p), q = Wood.at(t.id, x), d = V.dist(q.c, a.p) - q.r; return d < b[0] ? [d, t.id, x] : b; }, [9])[1];
      if (id === undefined) { bad.push('no branch under it'); continue; } const t = Wood.F.tubes[id], x = Wood.closest(id, a.p), back = Math.max(t.a + 1, x - 8), q = Wood.at(id, back); she.place([q.c[0], q.c[1], q.c[2] + q.r + .05], V.sub(a.p, q.c), -.2); she.tube = id; g.hawk.st = 'away'; g.hawk.next = 1e9; game(8); go(a.p, { near: .12, run: false, max: 3, stop: () => g.near === a }); if (g.near !== a) { bad.push(`${i}: not in reach, ${V.dist(she.body.eye, a.p).toFixed(2)} m off, ${she.kind} r ${q.r.toFixed(3)}`); continue; }
      press('use'); wait(() => !g.pick, 4); if (g.carry === a) got++; else bad.push(i + ': not picked up'); if (g.carry && !home1) { const s = g.stored; const r = [down(), ...home()]; wait(() => g.stored > s, 8); home1 = r.join(', ') + ' stored ' + (g.stored - s); wait(() => g.mode === 'den', 6); }
    }
  }
  quick(false); return { all, got, home1, bad: bad.slice(0, 8) };
}
const game = n => SV.shot(DT, n);
// the seven hardest places for a camera behind her
export const SPOTS = {
  ground: [[2.4, -1.6, .12], [1, .3, -.18], 'run'], idle: [[4, 1.8, .12], [.6, .8, -.2]], fern: null, stemOut: [[-2.7, 5.4, 2.6], [.9, .1, .05]], stemUp: [[-2.7, 5.4, 2.6], [-.3, .3, .9]], foot: [[-2.55, 5.0, .1], [-.35, .5, .9]], twig: null, under: [[2.5, 0, 6.8], [1, .1, -.1], 'under'], limb: [[1.6, 0, 6.8], [1, 0, -.2], 'run'],
};
export function spot(name) {
  const { she, V, Wood, game: g } = SV; let [p, F, how] = SPOTS[name] || []; if (name === 'fern') { const c = g.floor.cover.f; p = [c[6], c[7], .12]; F = [1, .2, -.15]; } if (name === 'twig') { const t = Wood.F.tubes.filter(t => t.tree === 189 && !t.stem && t.up < .5 && t.len > 1.5).sort((a, b) => b.len - a.len)[0], a = Wood.at(t.id, t.a + 30); p = [a.c[0], a.c[1], a.c[2] + a.r + .05]; F = V.add(a.T, [0, 0, -.2]); }
  she.reset(); she.den = false; g.mode = 'play'; g.hawk.st = 'away'; g.hawk.next = 1e9; she.place(p, V.perp(F, [0, 0, 1]), 0); if (how === 'under') { for (let i = 0; i < 300 && she.up[2] > -.95; i++) she.sub(1 / 240, { x: 1, y: 0 }); }
  she.aimAt(V.unit(F)); she.boom = null; SV.R.first = true; SV.run = false; g.auto = { x: 0, y: 0, lx: 0, ly: 0, ...(how === 'run' ? { y: 1, run: true } : {}) }; SV.shot(DT, how === 'run' ? 32 : 40); return { kind: she.kind, up: she.up.map(v => +v.toFixed(2)), boom: +(she.boom?.d || 0).toFixed(2), ring: g.she.goal?.kind || null };
}
// looks at her from any side: yaw 0 = from behind, 180 = face to face
export function studio(yaw = 0, pitch = 10, dist = .45, aim = [-.03, 0, .01], n = 1) {
  const { game: g, she, V } = SV, D = Math.PI / 180; g.probe = () => { const P = she.pose, Z = [0, 0, 1], h = V.perp(she.f, Z), l = V.cross(Z, h), c = V.add(P.C, V.add(V.add(V.mul(h, aim[0]), V.mul(l, aim[1])), V.mul(Z, aim[2]))), a = yaw * D, e = pitch * D, d = V.add(V.mul(V.add(V.mul(h, -Math.cos(a)), V.mul(l, Math.sin(a))), Math.cos(e)), V.mul(Z, Math.sin(e))), eye = V.mad(c, d, dist), fwd = V.mul(d, -1), right = V.unit(V.cross(fwd, Z)); return { eye, fwd, right, up: V.cross(right, fwd), back: d }; };
  SV.R.first = true; SV.run = false; SV.shot(n > 1 ? DT : 1e-4, n); SV.R.lens = 1.42; return true;
}
export function normal() { delete SV.game.probe; }
// a sheet of small pictures over the page: f(i) sets up and draws picture i
export function sheet(n, f, cols = 4, size = 420) {
  let c = document.getElementById('sheet'); if (!c) { c = document.createElement('canvas'); c.id = 'sheet'; c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;background:#111;z-index:99'; document.body.append(c); } c.hidden = false; c.style.display = '';
  const v = document.getElementById('view'), w = size, h = Math.round(size * v.height / v.width); c.width = w * cols; c.height = h * Math.ceil(n / cols); const x = c.getContext('2d'); x.font = '600 13px sans-serif'; x.fillStyle = '#fff'; for (let i = 0; i < n; i++) { const t = f(i); x.drawImage(v, (i % cols) * w, (i / cols | 0) * h, w, h); if (t) x.fillText(String(t), (i % cols) * w + 8, (i / cols | 0) * h + 18); } return true;
}
export function unsheet() { const c = document.getElementById('sheet'); if (c) c.style.display = 'none'; }
// one running stride seen from the side, eight moments of it
export function gait(run = true, at = [6.5, 1.2, .12], F = [1, .12, -.1], yaw = 90) {
  spot('idle'); const { she, game: g } = SV; she.place(at, F, 0); she.boom = null; g.auto = { x: 0, y: 1, run, lx: 0, ly: 0 }; delete g.probe; SV.shot(DT, 45); let k = 0; const p0 = Math.ceil(she.phase); while (she.phase < p0) SV.shot(1 / 240);
  sheet(8, i => { const to = p0 + i / 8; let q = 0; while (she.phase < to && q++ < 200) SV.shot(1 / 480); studio(yaw, 6, .40, [-.03, 0, .01]); const t = 'phase ' + (she.phase % 1).toFixed(2); delete g.probe; k++; return t; }); g.auto = null;
}
// one stride along the limb, large
export function stride(run, yaw = -90, n = 6, at = [run ? .9 : 1.2, 0, 6.8], F = [1, 0, 0], dist = .36, pitch = 6) {
  spot('idle'); const { she, game: g } = SV; she.place(at, F, 0); she.boom = null; g.auto = { x: 0, y: 1, run, lx: 0, ly: 0 }; delete g.probe; SV.shot(DT, run ? 26 : 40); const p0 = Math.ceil(she.phase); while (she.phase < p0) SV.shot(1 / 240);
  sheet(n, i => { const to = p0 + i / n; let q = 0; while (she.phase < to && q++ < 300) SV.shot(1 / 480); studio(yaw, pitch, dist, [-.03, 0, 0]); const t = 'phase ' + (she.phase % 1).toFixed(2); delete g.probe; return t; }, 3, 640); g.auto = null; return 1;
}
// a leap across the old gap, a climb and a rest, large
export function acts() {
  const { she, V, game: g } = SV; spot('idle'); she.place([4.35, -.05, 6.8], [1, 0, 0], 0); she.aimAt(V.unit([1, 0, -.15])); g.auto = { x: 0, y: 0, lx: 0, ly: 0 }; SV.shot(DT, 10); g.auto.jump = 1; SV.shot(DT); g.auto.jump = 0; const T = she.arc ? she.arc.T : .6;
  sheet(9, i => { if (i < 5) { let q = 0; while (she.mode === 'air' && she.air < T * (.12 + .21 * i) && q++ < 200) SV.shot(1 / 240); studio(-90, 5, .42, [-.02, 0, 0]); delete g.probe; return 'air ' + (she.air / T).toFixed(2); }
    if (i === 5) { SV.shot(DT, 60); studio(-120, 8, .42, [-.02, 0, .02]); delete g.probe; return 'landed ' + she.kind; } if (i === 6) { she.place([-2.6, 5.35, 1.4], [0, 0, 1], 0); g.auto = { x: 0, y: 1, run: true, lx: 0, ly: 0 }; SV.shot(DT, 24); studio(70, 0, .45, [0, 0, 0]); delete g.probe; return 'climb'; }
    if (i === 7) { she.place([4, 1.8, .12], [.6, .8, 0], 0); g.auto = { x: 0, y: 0, lx: 0, ly: 0 }; SV.shot(DT, 330); studio(140, 6, .40, [0, 0, .03]); delete g.probe; return 'sitting ' + she.pose.sit.toFixed(2); } studio(0, 12, .50, [0, 0, .05]); delete g.probe; return 'from behind'; }, 3, 640); g.auto = null; return 1;
}
// picking up, carrying, going in and coming out, in pictures
export function errand() {
  const { she, V, game: g } = SV; spot('idle'); delete g.probe; g.carry = null; g.pick = null; const a = g.items.find(q => q.k === 'ground' && q.st === 'lie'), side = V.unit([1, .4, 0]); she.place(V.add(V.mad(a.p, side, -.17), [0, 0, .06]), side, -.2); g.auto = { x: 0, y: 0, lx: 0, ly: 0 }; SV.shot(DT, 12); go(a.p, { near: .10, run: false, max: 2, stop: () => g.near === a }); g.auto = { x: 0, y: 0, lx: 0, ly: 0, use: 1 }; SV.shot(DT); g.auto.use = 0; const T = [.20, .45, .8, 1.3, 1.62];
  sheet(9, i => { if (i < 5) { let q = 0; while (g.pick && g.pick.t < T[i] && q++ < 200) SV.shot(DT); studio(118, 8, .36, [.03, 0, .02]); delete g.probe; return 'pick up ' + T[i]; } if (i === 5) { SV.shot(DT, 30); g.auto = { x: 0, y: 1, run: false, lx: 0, ly: 0 }; SV.shot(DT, 20); studio(125, 8, .34, [.03, 0, .02]); delete g.probe; return 'carrying ' + !!g.carry; }
    if (i === 6) { she.place([.62, 0, 6.8], [-1, 0, 0], 0); she.aimAt(V.unit([-1, 0, -.15])); g.auto = { x: 0, y: 0, lx: 0, ly: 0 }; SV.shot(DT, 20); return 'at the door ' + g.door; } if (i === 7) { press('use'); SV.shot(DT, 8); return g.mode + ' closing in'; } wait(() => g.mode === 'den', 6); SV.shot(DT, 20); press('use'); wait(() => g.mode === 'play', 4); SV.shot(DT, 26); return 'out again'; }, 3, 640); g.auto = null; return JSON.stringify([g.mode, g.stored]);
}
// the view while the player pans from along a trunk to straight out and back, and how she comes out of the hollow
export function pan(at = [-2.7, 5.4, 2.6]) {
  const { she, V, game: g } = SV; spot('stemOut'); she.place(at, [0, 0, 1], 0); const n = she.up, side = V.cross([0, 0, 1], n), a0 = Math.atan2(side[1], side[0]), a1 = Math.atan2(n[1], n[0]), d = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); she.az = she.saz = a0 - d * .4; she.el = she.sel = -.08; SV.shot(DT, 40); let lens = [9, 0], step = 0, was = null; const N = 90;
  sheet(12, i => { for (let k = 0; k < 15; k++) { const f = i < 6 ? 1 : -1; she.az = she.saz += d * 1.4 / N * f; SV.shot(DT); lens = [Math.min(lens[0], SV.R.lens), Math.max(lens[1], SV.R.lens)]; if (was) step = Math.max(step, V.dist(was, she.cam.eye)); was = she.cam.eye; } return 'boom ' + she.boom.d.toFixed(2) + ' shown ' + she.shown.toFixed(2) + ' ring ' + (she.goal ? she.goal.kind : '-'); }, 4, 480); return JSON.stringify({ lens, step: +(step * 100).toFixed(1) });
}
export function out() {
  const { she, game: g } = SV; g.go('den'); g.sit = null; SV.shot(DT, 50); press('use'); let i0 = 0; return sheet(12, i => { if (i === 0) { while (g.mode === 'exit' && g.t < .9) SV.shot(DT); return g.mode + ' ' + g.t.toFixed(2); } if (i < 9) { SV.shot(DT, i < 3 ? 10 : 9); return g.mode + ' ' + g.t.toFixed(2) + ' boom ' + (she.boom ? she.boom.d.toFixed(2) : '-') + ' lens ' + SV.R.lens.toFixed(2); } if (i === 9) { SV.shot(DT, 40); g.caught(); SV.shot(DT); } else SV.shot(DT, 5); return g.mode + ' ' + g.t.toFixed(2) + ' lens ' + SV.R.lens.toFixed(2); }, 4, 480);
}
