// The afternoon: wake, forage, dodge the hawk, fill the hoard, sleep.
import { V, M, SUN, D, clamp, ss, mix, damp, rng, groundZ, landAxis, limbAxis, NB } from './math.js';
import { gl } from './gl.js';
import * as G from './gl.js';
import { P, W } from './world.js';
import * as Ren from './render.js';
import { R } from './render.js';
import * as Surf from './surfaces.js';
import * as Wood from './wood.js';
import * as Snd from './audio.js';
import { Body } from './body.js';
import { Figure } from './figure.js';

const GOAL = 8, NERVE = 3, START = 3, Z = [0, 0, 1], MOUTH = [.300, 0, 6.565];
const rz = a => M.rot(Z, a), ry = a => M.rot([0, 1, 0], a), rx = a => M.rot([1, 0, 0], a);
const ACORN = `<svg viewBox="0 0 24 28" aria-hidden="true"><path class="n" d="M4.6 12.2h14.8c0 6.700-3.600 11-7.400 14.600-3.800-3.600-7.400-7.900-7.400-14.600z"/><path class="c" d="M3 11.600C3 7.200 7 4.900 11.200 4.700L10.800 1.600l2-.6.4 3.800C17.600 5.100 21 7.400 21 11.600c0 1-.7 1.500-1.600 1.500H4.600C3.700 13.100 3 12.600 3 11.600z"/></svg>`;
const PAW = `<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="16.500" rx="5" ry="4.200"/><ellipse cx="4.900" cy="11.500" rx="1.900" ry="2.800"/><ellipse cx="9.400" cy="6.900" rx="1.900" ry="3"/><ellipse cx="14.600" cy="6.900" rx="1.900" ry="3"/><ellipse cx="19.100" cy="11.500" rx="1.900" ry="2.800"/></svg>`;

function curve(K, t) {                                         // smooth path through [time, point]
  let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const [a, b] = [K[i], K[i + 1]], h = b[0] - a[0], u = clamp((t - a[0]) / h), sl = (p, q) => V.mul(V.sub(q[1], p[1]), 1 / (q[0] - p[0])), m0 = i ? sl(K[i - 1], b) : [0, 0, 0], m1 = i < K.length - 2 ? sl(a, K[i + 2]) : [0, 0, 0], u2 = u * u, u3 = u2 * u;
  return [0, 1, 2].map(d => a[1][d] * (2 * u3 - 3 * u2 + 1) + m0[d] * h * (u3 - 2 * u2 + u) + b[1][d] * (3 * u2 - 2 * u3) + m1[d] * h * (u3 - u2));
}
const swing = (a, b, t) => { const c = clamp(V.dot(a, b), -1, 1), w = Math.acos(c); if (w < 1e-3) return b; const ax = V.cross(a, b); return V.unit(M.app(M.rot(V.len(ax) < 1e-5 ? Z : ax, w * t), a)); };
function camera(eye, F, U, roll = 0) { const back = V.mul(F, -1), x = V.unit(V.cross(U, back)), y = V.cross(back, x), c = Math.cos(roll), s = Math.sin(roll); return { eye, right: V.add(V.mul(x, c), V.mul(y, s)), up: V.sub(V.mul(y, c), V.mul(x, s)), back, fwd: F }; }

export class Game {
  constructor(she, dat, $) {
    she.third = true; this.she = she; this.$ = $; this.floor = dat.floor; this.trunk = new Body(); this.fig = new Figure(); this.lens = 1.42; this.mode = 'title'; this.t = 0; this.sun = 1; this.lid = 0; this.hurt = 0; this.slow = 1; this.runs = 0; this.calm = 1; this.speed = 1; this.sniff = 0; this.items = []; this.stored = 0; this.wt = 20; this.hint = ''; this.msg = ''; this.msgT = 0; this.near = null; this.in_ = 0;
    this.hawk = { st: 'away', t: 0, next: 1e9, on: 0, p: [0, 0, 60], f: [1, 0, 0], u: Z, fold: 0, alert: 0, a: 0, c: [0, 0] };
    const f = dat.floor.ferns_p.f; this.ferns = []; for (let i = 0; i < f.length; i += 3) if (Math.hypot(f[i] - Wood.REGION.x, f[i + 1] - Wood.REGION.y) < Wood.REGION.r + 1) this.ferns.push([f[i], f[i + 1]]);
    try { this.best = JSON.parse(localStorage.getItem('squirrel-view') || '{}'); } catch { this.best = {}; }
  }
  save(o) { Object.assign(this.best, o); try { localStorage.setItem('squirrel-view', JSON.stringify(this.best)); } catch { /* private window */ } }

  // ---------------------------------------------------------------- setting out
  place(seed) {                                                // sixteen acorns: one near the door, two across the gap, four up in other trees, the rest on the ground
    const g = rng(seed), it = [], add = (p, m, k) => it.push({ p, m0: m, m: M.mat4(m, p), s: [Surf.sunOn([p[0], p[1], p[2] + .02]), .85, 0, 0], k, st: 'lie' });
    const branch = (ax, s, k) => { const a = ax(s), [q, n] = Surf.foot([a[0], a[1], a[2] + .1], k); add(V.mad(q, n, .0105), M.mul(rz(g() * 6.28), ry(80 * D)), k); };
    branch(limbAxis, 3.15, 'limb'); branch(landAxis, 1.35, 'land'); branch(landAxis, 2.65, 'land'); const spots = []; let tries = 0;
    const high = Wood.F.tubes.filter(t => !t.old && !t.stem && t.up < .35 && t.len > .9 && t.r0 > .015 && t.c[2] > 1.6 && t.c[2] < 8.5 && Math.hypot(t.c[0], t.c[1]) < 10 && Math.hypot(t.c[0], t.c[1]) > 1.5), taken = [];
    while (taken.length < 4 && tries++ < 900) { const t = high[g() * high.length | 0], a = Wood.at(t.id, t.a + (t.b - t.a) * (.25 + .4 * g())); if (a.r < .012 || Math.abs(a.T[2]) > .6 || taken.some(q => V.dist(q, a.c) < 2.5)) continue; const [q, n] = Surf.foot([a.c[0], a.c[1], a.c[2] + a.r + .03], 'branch', t.id); if (n[2] < .8 || V.dist(q, a.c) > a.r + .02) continue; taken.push(a.c); add(V.mad(q, n, .0105), M.mul(rz(Math.atan2(a.T[1], a.T[0]) + 1.57), ry(80 * D)), 'branch'); } tries = 0;
    while (spots.length < 9 && tries++ < 5000) {
      const far = spots.length > 4, w = far ? 9.5 : 5.5, x = Wood.REGION.x * (far ? .6 : .2) + (g() * 2 - 1) * w, y = (g() * 2 - 1) * w; if (Math.hypot(x, y) < 1 || Math.hypot(x - NB[0], y - NB[1]) < .8 || Math.hypot(x - Wood.REGION.x, y - Wood.REGION.y) > Wood.REGION.r - 3 || Surf.field([x, y, groundZ(x, y) + .12]) < .07 || (!far && Math.hypot(x, y) > 5.5) || spots.some(q => Math.hypot(q[0] - x, q[1] - y) < 1.7)) continue;
      if (this.ferns.some(q => Math.hypot(q[0] - x, q[1] - y) < .2) || Surf.nearest([x, y, groundZ(x, y) + .02])[0] !== 'ground') continue;
      spots.push([x, y]); add([x, y, Surf.soil(x, y) + .0125], M.mul(rz(g() * 6.28), ry(78 * D)), 'ground');
    }
    this.items = it; this.sweep();
  }
  sweep() { const s = this.items.filter(a => a.st === 'lie' && a.k === 'ground').map(a => [a.p[0], a.p[1]]); for (const k of ['litter', 'woodlitter']) W.scatters[k].clear(s, .040); W.redo = true; }
  begin() {
    this.runs++; this.place(this.runs === 1 && !this.best.plays ? 11 : 11 + Math.floor(Math.random() * 1e6)); this.save({ plays: (this.best.plays || 0) + 1 }); this.stored = 0; this.nerve = NERVE; this.time = 0; this.carry = null; this.stats = { leap: 0, dodge: 0 }; this.told = {}; this.she.reset(); Object.assign(this.hawk, { st: 'away', next: 46, on: 0, alert: 0 }); this.sniff = 0; this.pick = null; this.bib = 0; this.sit = null; this.done = 0; this.msgT = 0; this.ui(); this.go('wake');
  }
  go(m, o = {}) { this.mode = m; this.t = 0; this.posed = 0; Object.assign(this, o); if (m === 'enter') { const c = this.cam, she = this.she; this.from = { eye: c.eye, f: c.fwd, u: c.up }; this.pre = null; if (she.third && she.shown > .05) { const e = V.add(she.pose.hj, [0, 0, .02]); this.pre = { ...this.from, t: 0, k: 0 }; this.from = { eye: e, f: V.unit(V.sub(MOUTH, e)), u: Z }; } } if (m === 'exit') this.from = { eye: this.cam.eye, f: this.cam.fwd, u: this.cam.up }; this.$('hud').hidden = m === 'title' || m === 'over'; }

  // draws one frame of every kind of place before the start, so that no pipeline has to be built while she runs
  *warm() {
    this.place(11); const she = this.she, h = this.hawk; let t = 0, i6 = 0;
    for (const [p, f, pitch, hawk, inside] of [[[1.0, .62, .12], [.9, .4, 0], -6, 1, 0], [[2.4, 0, 6.8], [1, 0, 0], -8, 0, 0], [[.4, .28, 2.5], [0, 0, 1], 12, 0, 0], [[8, -1, .12], [-1, .3, 0], -20, 0, 0], [[.7, 0, 6.6], [-1, 0, 0], -4, 0, 0], [[.7, 0, 6.6], [-1, 0, 0], -4, 0, 1], [[2.6, 5.4, .1], [0, 1, 0], 10, 0, 0]]) {
      she.reset(); she.place(p, f, pitch * D); she.peek = i6++ === 4 ? [2.9, -.3] : [0, 0]; const cam = inside ? camera([.158, 0, 6.54], V.unit([-1, -.3, -.4]), Z) : she.view(1 / 60), b = she.body; h.p = V.add(cam.eye, V.mul(cam.fwd, 2.5)); this.cam = cam; W.redo = true; this.trunk.pose(she, 1); const c = W.cache[0], ac = this.items.map(a => ({ ...a })); ac.push({ p: c.p, m: M.mat4(c.m, c.p), s: [1, .5, 0, 1] });
      for (let i = 0; i < 2; i++) Ren.draw(1 / 60, t += 1 / 60, cam, { wind: t, inside, sag: 0, hawk: { p: h.p, on: hawk, f: h.f, fold: 0, parts: hawk ? this.bird() : null }, body: b.eye, part: 1, sun: 1, holeSun: 1, arms: she.L, armsOn: true, trunk: this.trunk, acorns: ac, bodyM: M.mat4(M.cols(b.f, V.mul(b.r, -1), b.u), b.eye), scent: () => { this.sniff = 2; this.scent(cam); this.sniff = 0; } });
      yield;
    }
    this.items = []; R.first = true;
  }

  // ---------------------------------------------------------------- one frame
  frame(dt, wall) {
    if (this.paused) { if ((this.pt = (this.pt || 0) + dt) < .2) return; this.pt = 0; dt = 0; }
    const she = this.she, inp = this.input ? this.input.read(dt) : this.auto || { x: 0, y: 0 }; if (this.auto) Object.assign(inp, this.auto);
    const falling = this.mode === 'play' && she.mode === 'air' && she.air > .07 && she.p[2] - groundZ(she.p[0], she.p[1]) > 1.2, want = !falling ? 1 : this.hawk.st === 'stoop' ? .45 : she.arc && she.arc.T > .5 ? .72 : .9; this.slow += (want - this.slow) * damp(dt, want < this.slow ? 12 : 9);
    const sdt = dt * this.slow; this.t += dt; this.wt += sdt; if (this.mode === 'play' && !this.paused) this.time += dt;
    she.den = this.mode !== 'play' && this.mode !== 'title' && this.mode !== 'over'; let inside = 0, roll = 0, cam;
    const calm = this.calm; R.shutter = .5 * calm; R.lens = 1; R.focus = 0; R.nearFocus = .16; R.focusSpeed = 6; R.stop = .00085; R.exposure = [-.55, .85, 0]; let lid = 0;

    if (this.mode === 'title' || this.mode === 'over') {
      if (this.t < dt * 2 || !this.posed) { this.posed = 1; she.reset(); she.place([2.35, 0, 6.75], [1, .04, 0], -5 * D); W.redo = true; } if (this.t < dt * 2) she.pose.idle = 9; she.step(sdt, { x: 0, y: 0 }); she.gaze(V.unit([1, .5 * Math.sin(wall * .31), -.06])); she.follow(dt, 1); cam = this.portrait(wall); this.lens = 1.42; R.nearFocus = .4;
      lid = this.start ? ss(0, .45, this.start += dt) : ss(1.2, 0, this.t); if (this.start > .6) { this.start = 0; this.begin(); }
    } else if (this.mode === 'play') { cam = this.play(dt, sdt, inp); this.lens += (1.42 - this.lens) * damp(dt, 3.2); R.nearFocus = mix(.16, .45, she.shown || 0); }
    else {
      const o = this['at_' + this.mode](dt, inp); if (this.mode === 'enter' && this.pre) this.lens = mix(1.42, 1, this.pre.k); else if (this.mode !== 'caught') this.lens = 1; cam = camera(o.eye, V.unit(o.f), o.u || Z, o.roll || 0); inside = o.inside ?? ss(.30, .235, o.eye[0]); lid = o.lid || 0; const f = V.unit([cam.fwd[0], cam.fwd[1], cam.fwd[2] * .3]); she.body = { eye: o.eye, f, u: V.perp(Z, f), r: V.cross(f, V.perp(Z, f)) }; if (!(this.mode === 'enter' && this.pre) && this.mode !== 'caught') she.paws(dt); R.shutter *= .7;
    }
    if (!cam) return; R.lens = this.lens; if (this.probe) { cam = this.probe(cam); R.lens = 1.42; } this.cam = cam; this.in_ = inside; const b = she.body;
    if (inside > .5) { R.exposure = [.9, 2.7, .35]; R.nearFocus = .06; R.stop = .0012; if (this.focus) R.focus = this.focus; }
    if (this.mode === 'play' && she.hold > .3 && !she.third) { R.focus = V.dist(cam.eye, she.acorn); R.stop = .0010; }
    this.blinkT = (this.blinkT ?? 4) - dt; if (this.blinkT < 0) this.blinkT = 5 + Math.random() * 7; const bl = this.blinkT < .16 && this.mode !== 'title' && this.mode !== 'over' && this.mode !== 'play' ? Math.sin(this.blinkT / .16 * Math.PI) * .9 : 0;
    this.hurt *= Math.exp(-dt * 1.5); this.lid = Math.max(lid, bl * calm); R.lid = [this.lid, 1, clamp(this.hurt), clamp(this.sniff > 0 ? Math.min(1, this.sniff * 2) : 0)]; const al = clamp(this.hawk.alert); R.fx = [.45, .34 + .5 * al];
    const sun = inside > .5 ? 1 : Surf.sunOn(b.eye); this.sun += (sun - this.sun) * damp(dt, 14); this.sky(dt, sdt);
    const seen = she.third && (this.mode === 'play' || this.mode === 'title' || this.mode === 'over' || (this.mode === 'caught' && this.t < .3) || (this.mode === 'enter' && !!this.pre)), show = this.probe || this.mode === 'title' || this.mode === 'over' ? 1 : this.pre && this.mode === 'enter' ? (she.shown || 0) * (1 - this.pre.k) : she.shown;
    if (!R.skip && !seen) this.trunk.pose(she, dt); const list = []; for (const a of this.items) if (a.st !== 'mouth' && V.dist(a.p, cam.eye) < 14) list.push(a);
    if (seen && this.carry) { const Rh = she.pose.Rh, m = M.mul(Rh, M.mul(rz(1.57), rx(.25))); list.push({ p: V.add(she.pose.mouth, M.app(Rh, [.004, 0, -.004])), m: M.mat4(m, V.add(she.pose.mouth, M.app(Rh, [.004, 0, -.004]))), s: [this.sun, .95, 0, 0] }); }
    if (cam.eye[0] < 2.4 && cam.eye[2] > 5) for (let i = 0; i < START + this.stored; i++) { const c = W.cache[i]; list.push({ p: c.p, m: c.m4 ??= M.mat4(c.m, c.p), s: [1, .5, 0, 1] }); }
    Ren.draw(dt || 1e-4, wall, cam, { wind: this.wt, inside, sag: Surf.S.sag, hawk: { p: this.hawk.p, on: this.hawk.on, f: this.hawk.f, fold: this.hawk.fold, parts: this.hawk.st === 'away' ? null : this.bird() }, body: seen ? she.p : V.mad(b.eye, Z, -.026), part: this.mode === 'play' && she.kind === 'ground' ? 1 : .6, sun: this.sun, holeSun: 1, arms: she.L, armsOn: true, trunk: this.trunk, fig: seen ? this.fig : null, pose: she.pose, show, bib: this.bib || 0, acorns: list, bodyM: M.mat4(M.cols(b.f, V.mul(b.r, -1), b.u), b.eye), scent: this.sniff > 0 ? () => this.scent(cam) : null });
    if (!this.paused) this.hear(dt, cam); this.show(dt);
  }

  // her portrait behind the menu: from the front, a little below her eyes, she on the right where the words are not
  portrait(wall) {
    const she = this.she, P = she.pose, a = (152 + 9 * Math.sin(wall * .11)) * D, e = (3 + 2 * Math.sin(wall * .17)) * D, h = V.perp(she.f, Z), l = V.cross(Z, h), d = V.add(V.mul(V.add(V.mul(h, -Math.cos(a)), V.mul(l, -Math.sin(a))), Math.cos(e)), V.mul(Z, Math.sin(e))), wide = innerWidth > 900 ? 1 : 0, dist = wide ? .50 : .62, fwd = V.mul(d, -1), right = V.unit(V.cross(fwd, Z)), c = V.add(V.lerp(P.C, P.P, .35), V.add(V.mul(right, -.115 * wide), [0, 0, wide ? .012 : -.06]));
    return { eye: V.mad(c, d, dist), fwd, right, up: V.cross(right, fwd), back: d };
  }

  // ---------------------------------------------------------------- running free
  play(dt, sdt, inp) {
    const she = this.she; if (this.pick) { inp.x *= .15; inp.y *= .15; inp.run = false; }
    const flies = she.mode === 'air', free = inp.peer && !this.pick && !flies, stands = she.mode === 'run' && she.v < .12; if (free) she.peer(inp.lx * this.speed, inp.ly * this.speed); else she.turn(inp.lx * this.speed, inp.ly * this.speed);
    if (stands && !this.pick && (!free || Math.hypot(inp.x, inp.y) > .05)) she.face(); else if (!free && !flies) she.ahead(dt);
    const was = she.mode; if (inp.jump) she.jump();
    if (inp.sniff && this.sniff <= 0) { this.sniff = 4.5; Snd.play('sniff', { g: .5 }); this.told.sniff = 1; }
    this.sniff = Math.max(0, this.sniff - dt); she.step(sdt, inp); if (was === 'run' && she.mode === 'air' && she.ev.some(v => v[0] === 'leap')) { this.pick && this.stow(); Snd.play('leap', { g: .7 }); } if (she.mode === 'run' && !this.pick) she.aim(); else she.goal = null;
    const cam = she.view(dt, this.calm), e = she.third ? she.body.eye : cam.eye; let near = null, nd = she.third ? .17 : .19;
    for (const a of this.items) { a.s[2] = 0; if (a.st !== 'lie') continue; const d = V.dist(a.p, e), l = V.unit(V.sub(a.p, e)); a.s[2] = this.sniff > 0 ? .5 * Math.min(1, this.sniff) : d < 1.6 ? .10 * (1 - d / 1.6) * (1 + Math.sin(this.wt * 3)) : 0; if (d < nd && (she.third || V.dot(l, cam.fwd) > -.1)) { nd = d; near = a; } }
    const home = V.dist(e, MOUTH), atDoor = home < .36 && e[0] > .2; this.near = near && !this.carry && !this.pick ? near : null; this.door = atDoor;
    if (this.pick) this.lift(dt, cam); else if (this.near && inp.use) this.grab(this.near); else if (atDoor && (inp.use || (this.carry && home < .27 && inp.y > .2 && V.dot(cam.fwd, V.unit(V.sub(MOUTH, e))) > .5))) this.go('enter');
    this.hunt(dt, sdt, she.third ? { ...cam, eye: e } : cam); return cam;
  }
  grab(a) { this.pick = { a, t: 0, p0: [...a.p], m0: a.m0 }; if (this.she.third) this.she.v = 0; a.st = 'hand'; this.she.acorn = [...a.p]; Snd.play('rustle', { g: .35 }); Snd.play('shell', { g: .4, slot: 1, delay: .22 }); }
  lift(dt) {                                                   // both hands down, up to the nose, a turn, and into the mouth
    const k = this.pick, she = this.she, b = she.body, t = k.t += dt, a = k.a, up = ss(.26, .72, t), eat = ss(1.45, 1.72, t), out = she.third, hold = out ? V.mad(V.mad(she.pose.mouth, b.f, .020), b.u, -.017) : V.mad(V.mad(b.eye, b.f, .0605), b.u, -.0235), mouth = out ? she.pose.mouth : V.mad(V.mad(b.eye, b.u, -.058), b.f, .012), l = V.mul(b.r, -1); if (out) { she.wants = t > .22 && t < 1.74; const d = V.sub(k.p0, she.p), g = V.sub(d, V.mul(she.up, V.dot(d, she.up))); if (t < .4 && V.len(g) > .02) she.f = V.perp(V.lerp(she.f, V.unit(g), damp(dt, 14)), she.up); }
    let p = V.mad(V.lerp(k.p0, hold, up), b.u, .010 * Math.sin(Math.PI * up)); p = V.lerp(p, mouth, eat); const h = M.mul(M.mul(M.cols(b.f, l, b.u), M.mul(rz(-.5 + .7 * ss(.6, 1.0, t)), ry(.66 - .55 * ss(.65, .95, t)))), rz(1.2 * ss(.62, .92, t) + 1.4 * ss(1.0, 1.3, t))); a.m = M.mat4(M.slerp(k.m0, h, up), p); a.p = p; a.s = [this.sun, .95, 0, 0]; this.bib = a.bib = out ? 0 : (.18 + .62 * this.sun) * up;
    she.acorn = p; she.hold = ss(.02, .24, t) * (1 - ss(1.55, 1.80, t)); she.twirl = t > .55 ? t - .45 : 0; const aim = mix(Math.max(-52, Math.min(-14, she.pitch / D)), -19, ss(.2, .7, t)); she.pitch += (aim * D - she.pitch) * damp(dt, 7);
    if (t > .7 && !k.a1) { k.a1 = 1; Snd.play('shell', { g: .35, slot: 3 }); } if (t > 1.05 && !k.a2) { k.a2 = 1; Snd.play('shell', { g: .3, slot: 4 }); } if (t > 1.85) this.stow();
  }
  stow() { const a = this.pick.a; a.st = 'mouth'; a.bib = 0; this.bib = 0; this.carry = a; this.pick = null; this.she.hold = 0; this.she.twirl = 0; this.she.wants = false; W.redo = true; this.ui(); }

  // ---------------------------------------------------------------- the hollow: small scripted walks in the film's own steps
  at_wake() {
    const t = this.t, f = V.unit(V.lerp([1, .30, -.02], [1, -.02, .02], ss(1.1, 2.2, t))); this.she.hold = 0;
    if (t > 2.6) this.go('den'); return { eye: [.045, .046, 6.499 + .0012 * Math.sin(t * 5.6)], f, roll: (1 - ss(1.0, 2.1, t)) * .42, lid: t < .5 ? 1 : 1 - .52 * ss(.5, .85, t) + .5 * ss(1.0, 1.15, t) * (1 - ss(1.3, 1.45, t)) - .48 * ss(1.35, 1.7, t) };
  }
  at_den(dt, inp) {                                            // resting inside, looking out; safe from everything
    const s = this.sit ??= { y: 0, p: 0, e: [.045, .046, 6.499] }, want = [.112, .008, 6.548]; s.y -= inp.lx * this.speed; s.p = clamp(s.p - inp.ly * this.speed, -.85, 1.2); s.e = V.lerp(s.e, want, damp(dt, 3)); this.hunt(dt, dt, this.cam || { eye: s.e, fwd: [1, 0, 0] });
    if (this.t > .35 && (inp.use || inp.y > .4 || inp.jump)) { this.sit = null; this.go('exit'); } this.focus = 0;
    const j = Math.sin(this.wt * 5.3); return { eye: [s.e[0], s.e[1], s.e[2] + .0010 * j], f: [Math.cos(s.y) * Math.cos(s.p), Math.sin(s.y) * Math.cos(s.p), Math.sin(s.p)], inside: 1 };
  }
  at_exit() {
    const t = this.t, end = limbAxis(.60), K = [[0, this.from.eye], [.28, [.150, .004, 6.560]], [.52, [.215, -.003, 6.567]], [.72, [.272, -.005, 6.570]], [.92, [.330, .000, 6.580]], [1.30, [end[0], end[1], end[2] + .155]]]; if (t > .3 && !this.br) { this.br = 1; Snd.play('rustle', { g: .22 }); }
    const f = swing(this.from.f, V.unit([1, .02, -.10 - .10 * ss(.6, 1.1, t)]), ss(0, .45, t));
    if (t > 1.30) { this.br = 0; const she = this.she; she.place([.60, 0, end[2] + .14], [1, .02, 0], -9 * D); she.den = false; she.airK = 0; she.boom = null; she.emerge = true; she.aimAt(V.unit([1, .02, -.14])); this.mode = 'play'; this.t = 0; W.redo = true; } return { eye: curve(K, Math.min(t, 1.3)), f };
  }
  at_enter(dt) {
    if (this.pre) { const q = this.pre; q.t += dt; q.k = ss(0, .30, q.t); if (q.t >= .30) { this.pre = null; this.t = 0; } else return { eye: V.lerp(q.eye, this.from.eye, q.k), f: swing(q.f, this.from.f, q.k), u: V.unit(V.lerp(q.u, Z, q.k)), inside: 0 }; }
    const t = this.t, K = [[0, this.from.eye], [.26, [.345, .020, 6.590]], [.46, [.290, .000, 6.574]], [.62, [.240, -.004, 6.567]], [.84, [.180, .000, 6.552]], [1.05, [.160, 0, 6.540]]], pile = this.slot(); if (t > .35 && !this.br) { this.br = 1; Snd.play('rustle', { g: .25 }); }
    const f = t < .5 ? swing(this.from.f, V.unit([-1, -.06, -.10]), ss(0, .34, t)) : swing(V.unit([-1, -.06, -.10]), V.unit(V.sub(pile, [.16, 0, 6.54])), ss(.5, .95, t)), u = V.unit(V.lerp(this.from.u, Z, ss(0, .4, t)));
    if (t > 1.05) { this.br = 0; if (this.carry) this.go('stash'); else this.go('turn', { from: { eye: K[5][1], f, u: Z } }); } return { eye: curve(K, Math.min(t, 1.05)), f, u };
  }
  slot() { return W.cache[Math.min(START + this.stored, W.cache.length - 1)].p; }
  at_stash() {
    const t = this.t, she = this.she, c = W.cache[Math.min(START + this.stored, W.cache.length - 1)], eye = [.158, 0, 6.538 + .001 * Math.sin(this.wt * 5)], bf = V.unit(V.add(V.sub(c.p, [.16, 0, 6.54]), [0, 0, .055])), a = this.carry, hd = V.mad(V.mad(eye, bf, .052), Z, -.036), k = ss(.45, .95, t), f = V.unit(V.sub(c.p, [.16, 0, 6.54]));
    if (a) { a.st = 'hand'; a.p = V.lerp(V.mad(hd, Z, -.03 * (1 - ss(0, .3, t))), c.p, k); a.m = M.mat4(M.mul(M.mul(rz(.42 * (1 - k)), rx(.34 * (1 - k))), c.m), a.p); a.s = [1, .8, 0, 1]; she.acorn = a.p; she.hold = ss(0, .25, t) * (1 - ss(1.0, 1.25, t)); }
    this.focus = .11; if (t > .93 && a) { this.items.splice(this.items.indexOf(a), 1); this.carry = null; this.stored++; [0, .055, .11, .145, .23].forEach((d, i) => Snd.play('shell', { g: [.8, .34, .44, .2, .25][i], slot: 6 + i, delay: d })); this.ui(); if (this.stored === 1) this.hawk.next = Math.min(this.hawk.next, this.time + 16); }
    if (t > 1.35) { this.focus = 0; she.hold = 0; this.go('turn', { from: { eye, f, u: Z } }); } return { eye, f, inside: 1 };
  }
  at_turn() {                                                  // round again, face to the light
    const t = this.t, won = this.stored >= GOAL; if (t > .62) { this.sit = { y: 0, p: 0, e: [.112, .008, 6.548] }; this.go(won ? 'sleep' : 'den'); } const side = V.unit([.1, 1, .02]), f = t < .3 ? swing(this.from.f, side, ss(0, .3, t)) : swing(side, [1, 0, 0], ss(.28, .6, t)); return { eye: V.lerp(this.from.eye, [.112, .008, 6.548], ss(0, .6, t)), f, roll: .1 * Math.sin(Math.min(t / .6, 1) * Math.PI), inside: 1 };
  }
  at_sleep() {
    const t = this.t, e = V.lerp([.112, .008, 6.548], [.056, .040, 6.507], ss(1.2, 2.6, t)); if (t > 5.0 && !this.done) { this.done = 1; this.finish(true); }
    return { eye: [e[0], e[1], e[2] + .001 * Math.sin(t * 5)], f: [1, -.05 + .10 * ss(2, 3, t), .02], roll: .28 * ss(2.4, 3.4, t), inside: 1, lid: .55 * ss(2.6, 2.9, t) - .25 * ss(3.0, 3.3, t) + .70 * ss(3.7, 4.6, t) };
  }
  at_caught(dt) {
    const t = this.t; if (t > 1.5) { if (this.nerve <= 0) { if (!this.done) { this.done = 1; this.finish(false); } } else { this.sit = null; this.she.reset(); this.go('wake'); this.t = .4; } } const c = this.from; return { eye: V.mad(c.eye, c.f, .02 * Math.min(t, .2)), f: c.f, u: c.u, inside: 0, lid: ss(.05, .20, t) };
  }

  // ---------------------------------------------------------------- the hawk
  hidden(e) {                                                  // fronds overhead, a log or stem close above, or the hollow
    if (this.mode !== 'play') return 1; const S = Surf.S; let r = 0; const g = e[2] - groundZ(e[0], e[1]); if (g < .26) { let n = 0; for (const f of this.ferns) { const x = f[0] - e[0], y = f[1] - e[1]; if (x * x + y * y < .085) n++; } if (n >= 3) return 1; }
    for (const h of [.10, .20, .32]) { const q = V.mad(e, V.unit([SUN[0] * .4, SUN[1] * .4, 1]), h); S.keep = -1; S.skip = .055; if (Surf.field(q, 1) < .008) r = .9; S.skip = 0; if (r) return r; } return 0;
  }
  hunt(dt, sdt, cam) {
    const h = this.hawk, she = this.she, e = cam.eye, safe = this.mode !== 'play'; h.t += dt; she.wary = h.st === 'away' || h.st === 'leave' ? 0 : 1;
    if (this.mode === 'over') return; if (h.st === 'away') { if (this.time > h.next && !safe && she.mode === 'run') { h.st = 'warn'; h.t = 0; h.a = Math.random() * 6.28; h.c = [e[0], e[1]]; Snd.play('jay', { g: .9, pan: Math.random() - .5, bus: 'far' }); if (!this.told.hawk) this.say('A jay screams. Hide under ferns, or hold still.', 6); } return; }
    const cov = this.hidden(e), still = she.v < .07 && she.mode === 'run' && !this.pick, seen = safe ? 0 : (1 - cov) * (still ? .10 : she.mode === 'air' ? 1.1 : .35 + .55 * Math.min(she.v, 2.8)) * (e[2] > 5 ? .7 : 1); this.cov = safe ? 1 : cov; this.still = still;
    const H = 5.2, sx = SUN[0] / SUN[2] * H, sy = SUN[1] / SUN[2] * H, k = damp(dt, .9); h.c = [h.c[0] + (e[0] - h.c[0]) * k, h.c[1] + (e[1] - h.c[1]) * k]; const old = h.p; let p;
    if (h.st === 'warn' || h.st === 'hunt') {
      const r = h.st === 'warn' ? mix(26, 3.4, ss(.6, 3.6, h.t)) : 1.1 + 2.1 * Math.abs(Math.sin(h.t * .55)); h.a += sdt * (h.st === 'warn' ? .5 : 1.15); p = [h.c[0] + sx + r * Math.cos(h.a), h.c[1] + sy + r * Math.sin(h.a), Math.max(groundZ(e[0], e[1]), e[2] - .5) + H + .2 * Math.sin(h.t * 1.7)]; h.on += ((h.st === 'warn' ? ss(1.5, 3.4, h.t) : 1) - h.on) * damp(dt, 4); h.fold += (0 - h.fold) * damp(dt, 3);
      if (h.st === 'warn' && h.t > 3.8) { h.st = 'hunt'; h.t = 0; h.len = 8 + Math.random() * 3; Snd.play('hawk', { g: .8, pan: .2, bus: 'far' }); }
      if (h.st === 'hunt') { h.alert = clamp(h.alert + (seen > .12 ? seen * dt / (this.stored < 2 ? 2.4 : 1.85) : -dt * .30), 0, 1); if (h.alert >= 1) { h.st = 'stoop'; h.t = 0; h.p0 = p; Snd.play('stoop', { g: 1 }); Snd.play('hawk', { g: 1, bus: 'far' }); this.say('It has seen you. Leap!', 1.4); } else if (h.t > h.len) { h.st = 'leave'; h.t = 0; h.v = V.unit([Math.cos(h.a + 1.57), Math.sin(h.a + 1.57), .15]); if (h.alert < .02 || !this.told.hawk) this.told.hawk = 1; } }
    } else if (h.st === 'stoop') {
      const T = 1.35, u = clamp(h.t / T); p = V.lerp(h.p0, V.mad(e, Z, .05), u * u * (1.6 - .6 * u)); h.fold = Math.min(1, h.fold + dt * 5); if (safe || (h.t > .5 && cov >= .9)) { this.miss(p); }
      else if (she.mode === 'air' && h.t > T - .45 && h.t < T + .02) h.dodge = 1; if (h.st === 'stoop' && u >= 1) h.dodge ? this.miss(p) : this.caught();
    } else { h.v = V.unit(V.add(h.v, [0, 0, dt * .5])); p = V.mad(h.p, h.v, dt * 9); h.on *= Math.exp(-dt * 1.5); h.alert = Math.max(0, h.alert - dt); h.fold += (0 - h.fold) * damp(dt, 3); if (h.t > 5) { h.st = 'away'; h.on = 0; h.alert = 0; h.next = this.time + mix(34, 17, clamp(this.stored / 7)) * (.8 + .5 * Math.random()); } }
    const v = V.sub(p, old), l = V.len(v); if (l > 1e-5 && l < 4) h.f = V.unit(V.lerp(h.f, V.mul(v, 1 / l), damp(dt, 7))); h.p = p;
  }
  miss(p) { const h = this.hawk; h.st = 'leave'; h.t = 0; h.dodge = 0; h.v = V.unit([h.f[0], h.f[1], .25]); h.p = p; this.stats.dodge++; Snd.play('wings', { g: 1 }); this.say(this.mode === 'play' ? 'Missed you.' : 'Safe.', 1.6); this.she.lean = .1; }
  caught() {
    const h = this.hawk, c = this.cam; h.st = 'leave'; h.t = 0; h.v = [.5, .5, .5]; h.alert = 0; h.dodge = 0; this.nerve--; this.hurt = 1; Snd.play('wings', { g: 1 }); Snd.play('land_ground', { g: .9 }); this.from = { eye: c.eye, f: c.fwd, u: c.up };
    const a = this.carry || (this.pick && this.pick.a); if (a) { let x = this.she.p[0], y = this.she.p[1]; { const c = Wood.REGION, dx = x - c.x, dy = y - c.y, l = Math.hypot(dx, dy); if (l > c.r - .6) { x = c.x + dx / l * (c.r - .6); y = c.y + dy / l * (c.r - .6); } } for (const c of [[0, 0], NB, ...Wood.F.trees.filter(t => t.i >= 0 && !t.old).map(t => t.p)]) { const dx = x - c[0], dy = y - c[1], l = Math.hypot(dx, dy); const k = c.length > 2 ? .5 : .85; if (l < k) { const n = l > .02 ? [dx / l, dy / l] : [1, 0]; x = c[0] + n[0] * k; y = c[1] + n[1] * k; } } const q = [x, y, Surf.soil(x, y) + .0125]; a.st = 'lie'; a.p = q; a.m0 = M.mul(rz(1), ry(78 * D)); a.m = M.mat4(a.m0, q); a.s = [Surf.sunOn(V.add(q, [0, 0, .02])), .85, 0, 0]; a.k = 'ground'; this.sweep(); } this.carry = null; this.pick = null; this.she.hold = 0; this.done = 0; this.ui(); this.go('caught', { from: this.from });
    if (this.nerve > 0) this.say(a ? 'You tore free, but dropped the acorn.' : 'You tore free.', 3.5);
  }
  bird() {                                                     // body and four wing parts, as in src/extras.py
    const h = this.hawk, f = h.f, bank = h.st === 'hunt' ? 22 * D : h.st === 'warn' ? 12 * D : 0, l0 = V.unit(V.cross(Z, f)), u0 = V.cross(f, l0), l = V.add(V.mul(l0, Math.cos(bank)), V.mul(u0, Math.sin(bank))), Rm = M.cols(f, l, V.cross(f, l)), env = h.st === 'leave' ? 1 : h.st === 'warn' ? .8 * ss(.3, .9, Math.sin(h.t * 1.3)) : .7 * ss(.80, .98, Math.sin(this.wt * .9)), w = 6.283 * 4.7 * this.wt, a1 = (6 + 27 * env * Math.sin(w)) * D * (1 - h.fold) + .42 * h.fold, a2 = (-2 + 24 * env * Math.sin(w - 1.25)) * D * (1 - h.fold) - .62 * h.fold, sw = 13 * D * env * clamp(Math.cos(w)) + .78 * h.fold, out = [{ k: 'b', m: M.mat4(Rm, h.p) }], S0 = [.045, .034, .012], W0 = [.092, .262, .016];
    for (const s of [1, -1]) {
      const Sj = [S0[0], S0[1] * s, S0[2]], Wj = [W0[0], W0[1] * s, W0[2]], Qa = M.mul(rx(s * a1), rz(-s * sw * .5)), Qh = M.mul(rx(s * a2), rz(-s * sw)), ta = V.sub(Sj, M.app(Qa, Sj)), th = V.sub(Wj, M.app(Qh, Wj)), A = M.mul(Rm, Qa), pa = V.add(h.p, M.app(Rm, ta)), B = M.mul(A, Qh), pb = V.add(pa, M.app(A, th)), F = m => [m[0], m[1] * s, m[2], m[3], m[4] * s, m[5], m[6], m[7] * s, m[8]];
      out.push({ k: 'a', m: M.mat4(F(A), pa) }, { k: 'h', m: M.mat4(F(B), pb) });
    }
    return out;
  }
  sky() {}

  // ---------------------------------------------------------------- scent, sound, words
  scent(cam) {
    const n = this.she.third && this.she.shown > .3 ? this.she.pose.mouth : V.mad(V.mad(cam.eye, cam.fwd, .22), cam.up, -.05), l = Math.min(1, this.sniff, (4.5 - this.sniff) * 2), T = this.carry ? [[[.42, 0, 6.58], [.62, .85, .16]]] : this.items.filter(a => a.st === 'lie').sort((a, b) => V.dist(a.p, cam.eye) - V.dist(b.p, cam.eye)).slice(0, 3).map(a => [a.p, [1.15, .42, .06]]);
    P.scent.use({ uPass: 0 }); G.noArray(); T.forEach(([p, c], i) => { P.scent.set({ uFrom: n, uTo: p, uLife: [l, i], uTint: V.mul(c, this.carry ? 1.1 : [1.2, .7, .45][i]) }); gl.drawArrays(gl.POINTS, 0, Math.round(clamp(V.dist(p, n) * 130, 50, 420))); });
  }
  hear(dt, cam) {
    const she = this.she, h = this.hawk, pan = p => clamp(V.dot(V.unit(V.sub(p, cam.eye)), cam.right) * .7, -.8, .8);
    for (const e of she.ev) {
      if (e[0] === 'step' && this.mode === 'play') { const v = clamp(.25 + e[2] * .32), g = e[1] === 'ground' ? .34 : .42, n = e[1] === 'ground' ? 'crunch' : (e[1] === 'limb' || e[1] === 'land' || e[1] === 'log' || e[1] === 'branch') && Math.random() < (e[1] === 'branch' ? .35 : .6) ? 'moss' : 'claws', r = .92 + Math.random() * .18; Snd.play(n, { g: g * v, pan: -.25 * e[3], rate: r }); if (e[2] > .9) Snd.play(n, { g: g * v * .6, pan: .15 * e[3], rate: r * .94, delay: .06 + Math.random() * .03 }); }
      if (e[0] === 'land') { const s = clamp(.35 + e[2] * .16, .3, 1); if (e[1] === 'ground') Snd.play('land_ground', { g: s }); else { Snd.play('land_branch', { g: s }); if (e[1] === 'land' || (e[1] === 'branch' && she.hand < .03)) Snd.play('creak', { g: .28 }); if (e[1] === 'branch' || e[1] === 'stem') Snd.play('rustle', { g: .16 }); } if (e[6]) { this.stats.leap++; if (!this.told.leap) { this.told.leap = 1; this.say('Clean landing.', 1.8); } } if (e[2] > 6) { this.hurt = Math.max(this.hurt, .25); } }
    }
    she.ev.length = 0; const sp = this.mode === 'play' ? she.v : 0, air = she.mode === 'air' && this.mode === 'play', danger = h.st === 'hunt' || h.st === 'stoop' ? 1 : h.st === 'warn' ? ss(0, 1.5, h.t) : 0;
    this.beatT = (this.beatT || 0) - dt; const rate = h.st === 'stoop' ? .26 : danger ? mix(.62, .32, h.alert) : air ? .75 : 9; if (this.beatT > rate) this.beatT = rate; if (this.beatT <= 0) { this.beatT = rate; if (danger || air) Snd.play('heart', { g: .35 + .6 * Math.max(h.alert, air ? .3 : 0) }); }
    this.brT = (this.brT || 0) - dt; if (this.brT <= 0 && this.mode !== 'title') { const ex = clamp(sp / 2.6), c = this.brk = ((this.brk || 0) + 1) % 2; this.brT = mix(.62, .15, ex); Snd.play('breath', { g: mix(.05, .16, ex) * (this.mode === 'over' ? 0 : 1), slot: c ? (ex > .4 ? 1 : 5) : (ex > .4 ? 0 : 4) }); }
    if (h.st === 'hunt' && !h.wing) { h.wing = 1; Snd.play('wings', { g: .5, pan: pan(h.p), bus: 'far' }); } if (h.st === 'away') h.wing = 0;
    Snd.mix(dt, { all: this.paused ? .25 : 1, wind: .50 * (1 - .35 * danger), birds: .55 * (1 - danger) ** 2, rush: air ? .34 + .10 * V.len(she.vel) * .3 : .05 * sp * sp * .5, drone: .55 * danger, inside: this.in_, slow: this.slow });
  }
  say(s, sec = 3) { this.msg = s; this.msgT = sec; }
  show(dt) {
    const $ = this.$, h = this.hawk; this.msgT -= dt; let s = '', K = this.input && this.input.touch ? { use: 'Use', sniff: 'Sniff', leap: 'Leap' } : this.input && this.input.pad ? { use: 'X', sniff: 'Y', leap: 'A' } : { use: 'E', sniff: 'Q', leap: 'Space' };
    if (this.input && this.input.loose) s = 'Click to take the mouse'; else if (this.msgT > 0) s = this.msg; else if (this.mode === 'den' && this.t > .5) s = `${K.use}  Go out`; else if (this.mode === 'play') {
      if (this.near) s = `${K.use}  Pick up`; else if (this.door && V.dot(this.cam.fwd, V.unit(V.sub(MOUTH, this.cam.eye))) > .1) s = `${K.use}  ${this.carry ? 'Stash the acorn' : 'Go in'}`; else if (h.st === 'hunt' || h.st === 'warn') s = ''; else if (this.she.goal && !this.told.leap && this.time > 3) s = `${K.leap}  Leap to the ring`; else if (this.carry && this.stored < 1) s = `Bring it home. ${K.sniff}  Smell the way`; else if (!this.carry && this.stored < 1 && !this.pick && this.time > 2 && this.time < 40) s = this.time < 12 && this.she.kind === 'limb' ? 'There is an acorn further out on this limb' : this.time > 8 && !this.told.sniff ? `${K.sniff}  Smell for acorns` : '';
    }
    if (s !== this.hint) { this.hint = s; const e = $('hint'); e.textContent = ''; const m = s.match(/^(.*?)(\S+)  (.*)$/); if (m) { e.append(m[1]); const k = document.createElement('kbd'); k.textContent = m[2]; e.append(k, m[3]); } else e.textContent = s; e.classList.toggle('on', !!s); }
    { const g = this.mode === 'play' && !this.paused && this.she.goal, e = $('ring'), q = g && Ren.screen(g.ring, this.cam); e.classList.toggle('on', !!q); if (q) { const r = clamp(q[2] * innerWidth * .5 * .11, 11, 34); e.style.transform = `translate(${((q[0] * .5 + .5) * innerWidth).toFixed(1)}px,${((.5 - q[1] * .5) * innerHeight).toFixed(1)}px)`; e.style.setProperty('--r', r.toFixed(1) + 'px'); } }
    const on = h.st === 'warn' || h.st === 'hunt' || h.st === 'stoop', e = $('eyes'), a = h.st === 'stoop' ? 1 : h.alert; e.classList.toggle('on', on && this.mode !== 'over'); e.style.setProperty('--a', a.toFixed(2)); const st = !on ? '' : h.st === 'warn' ? 'A hawk is coming' : h.st === 'stoop' ? 'Leap!' : this.cov >= .9 ? 'Hidden' : this.still ? 'Holding still' : a > .5 ? 'It sees you' : 'In the open'; if (st !== this.st) { this.st = st; $('alert').textContent = st; } e.classList.toggle('hid', this.cov >= .9 || (this.still && a < .5));
  }
  ui() { const $ = this.$; $('hoard').innerHTML = Array.from({ length: GOAL }, (_, i) => `<span class="${i < this.stored ? 'in' : i === this.stored && this.carry ? 'got' : ''}">${ACORN}</span>`).join(''); $('hoard').setAttribute('aria-label', `${this.stored} of ${GOAL} acorns in the hollow${this.carry ? ', one in your mouth' : ''}`); $('nerve').innerHTML = Array.from({ length: NERVE }, (_, i) => `<span class="${i < this.nerve ? 'in' : ''}">${PAW}</span>`).join(''); $('nerve').setAttribute('aria-label', `${this.nerve} of ${NERVE} escapes left`); }
  finish(won) {
    Object.assign(this.hawk, { st: 'away', on: 0, alert: 0, next: 1e9 }); const t = Math.round(this.time), was = this.best.time; if (won && (!was || t < was)) this.save({ time: t }); this.go('over'); this.onEnd?.({ won, time: t, best: this.best.time, first: won && (!was || t < was), stored: this.stored, goal: GOAL, ...this.stats });
  }
}
