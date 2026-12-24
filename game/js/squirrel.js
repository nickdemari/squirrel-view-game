// Her body: runs on any surface, leaps to whatever she looks at, and sets each forepaw where the bark or soil really is.
import { V, M, D, clamp, ss, mix, damp, HOLE, SUN, groundZ, limbAxis } from './math.js';
import * as S from './surfaces.js';
import * as Wood from './wood.js';
import { Paw, fingers, scapula, elbow } from './paw.js';
import { Pose } from './pose.js';

const Z = [0, 0, 1], G = 9.81, TALL = .042, STEEP = 84 * D, HIGH = 76 * D, BOOM = .50;   // TALL: her middle above the bark
const wob = (t, f, s) => (Math.sin(t * f * 6.28 + s) + Math.sin(t * f * 9.7 + s * 2.3) + Math.sin(t * f * 4.1 + s * 5.1)) / 2.2;
const aer = (a, e) => [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
const minrot = (a, b, v) => M.app(M.arc(a, b), v);
function swing(a, b, k) {                                      // turns direction a towards b by the share k of the angle between them
  const c = clamp(V.dot(a, b), -1, 1), an = Math.acos(c); if (an < 1e-4) return b; let x = V.cross(a, b); if (V.len(x) < 1e-3) x = Math.abs(a[0]) < .8 ? V.cross(a, [1, 0, 0]) : V.cross(a, [0, 1, 0]); return V.unit(M.app(M.rot(x, an * k), a));
}

export class Squirrel {
  constructor(A) {
    this.third = false;                                        // seen from behind (true) or through her own eyes
    this.pose = new Pose(); this.L = [new Paw(A, 1), new Paw(A, -1)]; this.arms = [{}, {}]; this.ev = [];        // events for sound and game
    this.reset();
  }
  reset() {
    this.p = [...limbAxis(.62)]; this.p[2] += .10; this.up = [0, 0, 1]; this.f = [1, 0, 0]; this.pitch = -6 * D; this.v = 0; this.vel = [0, 0, 0]; this.mode = 'run'; this.air = 0; this.kind = 'limb'; this.tube = -1; this.hand = .08;
    this.phase = 0; this.en = 0; this.roll = 0; this.lean = 0; this.t = 0; this.crouch = 0; this.dip = 0; this.sagV = 0; this.peek = [0, 0]; this.hold = 0; this.still = 0; this.landT = 9; this.edge = 0; this.wish = 0; this.fromTree = -1; this.arc = null; this.goal = null;
    this.foot = [0, 1].map(() => ({ st: 'swing', q: 0, p: [...this.p], n: [0, 0, 1], a: [...this.p], an: [0, 0, 1], k: 'limb' })); this.body = { eye: [...this.p], f: this.f, u: this.up, r: V.cross(this.f, this.up) }; this.dirM = null; this.aimed = false; this.wants = false; this.wary = 0; this.F0 = null; this.U = [0, 0, 1]; S.S.sag = 0;
    this.az = this.saz = 0; this.el = this.sel = -.2; this.boom = null; this.hand1 = 1; this.climbs = 1; this.go = null;
  }
  place(p, f, pitch = 0) {
    this.p = [...p]; for (let i = 0; i < 12; i++) { const g = S.grad(this.p); this.p = V.mad(this.p, g, TALL - S.field(this.p)); this.up = g; } this.f = V.perp(f, this.up); this.pitch = pitch; this.peek = [0, 0]; this.F0 = null; this.v = 0; this.mode = 'run'; this.arc = null; this.wish = 0; this.dirM = null; this.vel = [0, 0, 0]; this.foot.forEach(q => { q.st = 'swing'; q.q = 1; }); this.on(this.p); if (this.third) { this.boom = null; this.pose.reset(); this.gaze(V.add(V.mul(this.f, Math.cos(pitch)), V.mul(this.up, Math.sin(pitch)))); }
  }
  tree() { return this.tube >= 0 ? Wood.F.tubes[this.tube].tree : this.kind === 'limb' || this.kind === 'trunk' ? Wood.F.home : this.kind === 'land' || this.kind === 'nb' ? Wood.F.next : -1; }      // which tree she is on, -1 for none
  on(p) { const q = S.nearest(p); this.kind = q[0]; this.tube = q[2]; }

  // ---------------------------------------------------------------- looking
  // f and pitch: the way she runs and how far she looks off the bark; peek: her head turned away from that. The picture's own up (this.U) stays level with the world
  // whatever her body clings to, and the mouse always moves the view as seen in the picture.
  // From behind, the camera's direction is a thing of its own: az, el; saz, sel: the direction she is steered by, which stays put while the player only looks round.
  gaze(F) { this.az = this.saz = Math.atan2(F[1], F[0]); this.el = this.sel = clamp(Math.asin(clamp(F[2], -1, 1)), -HIGH, HIGH); }
  steer() { return aer(this.saz, this.sel); }
  look() { if (this.third) return aer(this.az, this.el); const f = this.f, u = this.up, r = V.cross(f, u), y = this.peek[0], p = this.pitch + this.peek[1]; return V.unit(V.add(V.mul(V.add(V.mul(f, Math.cos(y)), V.mul(r, -Math.sin(y))), Math.cos(p)), V.mul(u, Math.sin(p)))); }
  most() { return mix(89.9 * D, STEEP, ss(.6, .95, Math.abs(this.up[2]))); }      // how far she may look off the bark: not quite overhead when upright, straight out when she clings to a stem
  aimAt(F) { if (this.third) return this.gaze(F); const s = clamp(V.dot(F, this.up), -1, 1), m = this.most(); if (Math.abs(s) < .999998) this.f = V.perp(F, this.up); this.pitch = clamp(Math.asin(s), -m, m); this.peek = [0, 0]; }      // faces a direction of the world without moving the picture
  swung(F, dx, dy) { const U = V.perp(this.U, F), r = V.cross(F, U); return V.unit(M.app(M.rot(r, -dy), M.app(M.rot(U, -dx), F))); }
  turn(dx, dy) {
    this.lean = clamp(this.lean + dx * .10, -.035, .035); if (!dx && !dy) return; if (this.third) { this.saz -= dx; this.az -= dx; this.sel = clamp(this.sel - dy, -HIGH, HIGH); this.el = clamp(this.el - dy, -HIGH, HIGH); return; } const q = this.peek, L = this.look(), F = this.swung(L, dx, dy); if (!q[0] && !q[1]) return this.aimAt(F); this.peek = [0, 0]; this.aimAt(minrot(L, F, this.look())); this.peek = q;      // her head is still on its way back: the way she runs turns with the picture
  }
  // free look: the head turns on its own, all the way round, and the body keeps its way
  peer(dx, dy) { if (!dx && !dy) return; if (this.third) { this.az -= dx; this.el = clamp(this.el - dy, -HIGH, HIGH); return; } const F = this.swung(this.look(), dx, dy), s = clamp(V.dot(F, this.up), -1, 1), m = this.most(); if (Math.abs(s) < .999998) this.peek[0] = Math.atan2(-V.dot(F, V.cross(this.f, this.up)), V.dot(F, this.f)); this.peek[1] = clamp(Math.asin(s), -m, m) - this.pitch; }
  face() { if (this.third) { this.saz = this.az; this.sel = this.el; return; } const q = this.peek; if (q[0] || q[1]) this.aimAt(this.look()); }      // the body turns to where she looks
  ahead(dt) { if (this.third) { const k = Math.exp(-dt * 7), d = Math.atan2(Math.sin(this.az - this.saz), Math.cos(this.az - this.saz)); this.az = this.saz + d * k; this.el = this.sel + (this.el - this.sel) * k; return; } const q = this.peek, k = Math.exp(-dt * 10); q[0] = Math.abs(q[0]) < .002 ? 0 : q[0] * k; q[1] = Math.abs(q[1]) < .002 ? 0 : q[1] * k; }      // the head comes back to the way she runs
  level(F, dt) {                                               // carries the picture's up along with the view and rolls it gently back to the horizon; straight up or down a stem the bark is below
    if (!this.F0 || V.dot(this.F0, F) < .3) this.U = null; const s = Math.sqrt(Math.max(0, 1 - F[2] * F[2])), k = ss(.12, .40, s), want = V.add(V.mul(s > .02 ? V.perp(Z, F) : [0, 0, 0], k), V.mul(V.perp(V.mad(this.up, F, 1e-4), F), 1 - k)), T = V.len(want) > .05 ? V.unit(want) : this.U || V.perp(this.up, F);
    if (!this.U) this.U = T; else { const U = V.perp(minrot(this.F0, F, this.U), F), an = Math.atan2(V.dot(V.cross(U, T), F), V.dot(U, T)); this.U = V.unit(M.app(M.rot(F, an * damp(dt, 7)), U)); } this.F0 = F;
  }

  // Stick x, y as seen in the picture -> a direction along the bark. Away from the camera is ahead; facing a wall she clings to, ahead is up it.
  way(x, y) {
    const n = this.up, G0 = this.steer(), U = V.perp(Z, G0), R = V.cross(G0, U), c = V.dot(G0, n), wall = Math.abs(n[2]) < .62; let a = V.sub(G0, V.mul(n, c));
    if (wall) { const u = V.sub(U, V.mul(n, V.dot(U, n))); if (V.dot(a, u) >= 0) a = V.lerp(a, u, ss(.45, .85, Math.abs(c))); else { const lim = this.climbs ? .52 : .68; this.climbs = Math.abs(c) > lim ? 1 : 0; if (this.climbs) a = u; } }
    if (V.len(a) < 1e-3) a = this.f; a = V.perp(a, n); let r = V.cross(a, n); const s = V.dot(r, R); if (Math.abs(s) > .04) this.hand1 = Math.sign(s); r = V.mul(r, this.hand1); const d = V.add(V.mul(a, y), V.mul(r, x)); return V.len(d) > 1e-6 ? V.unit(d) : a;
  }

  // ---------------------------------------------------------------- leaping
  // Where a leap would land now: the hold nearest to the middle of the view (more forgiving up and down than sideways) that she can reach through clear air.
  aim() {
    const was = this.goal; this.goal = null; if (this.mode !== 'run') return null; const F = this.look(), me = V.mad(this.p, this.up, .026), e = this.third && this.cam ? this.cam.eye : me, ox = e[0] - me[0], oy = e[1] - me[1], oz = e[2] - me[2], p0 = V.mad(this.p, this.up, .010), vm = 6.6 + .32 * Math.min(this.v, 3.4), R = vm * vm / G + .9, c = Wood.F.c, list = [], U = V.perp(Math.abs(V.dot(this.U, F)) < .98 ? this.U : this.up, F), H = V.cross(F, U);
    for (const tr of Wood.F.trees) {
      if (V.dist(tr.c, me) - tr.rad > R) continue;
      for (const t of tr.tubes) {
        if (t.old ? t.old === this.kind : t.id === this.tube) continue; const w = [t.c[0] - e[0], t.c[1] - e[1], t.c[2] - e[2]], l = V.len(w); if (V.dist(t.c, me) - t.rad > R) continue; if (l > t.rad && Math.acos(clamp(V.dot(w, F) / l, -1, 1)) - Math.asin(Math.min(1, t.rad / l)) > .50) continue;
        let best = 1, bx = -1; for (let i = t.a; i <= t.b; i += 2) { const o = i * 4, x = c[o] - e[0], y = c[o + 1] - e[1], z = c[o + 2] - e[2], q = x * F[0] + y * F[1] + z * F[2], r = c[o + 3]; if (q < .3 || r < .0105) continue; const X = x + ox, Y = y + oy, H1 = z + oz, far = Math.sqrt(X * X + Y * Y + H1 * H1); if (far > R || G * (H1 + r + far) > vm * vm * .96 || X * F[0] + Y * F[1] + H1 * F[2] < .25) continue; const h = x * H[0] + y * H[1] + z * H[2], w = (x * U[0] + y * U[1] + z * U[2]) * .7, off = Math.atan2(Math.max(0, Math.sqrt(h * h + w * w) - r), q); if (off > .35) continue; const an = off + .022 * q + .05 * ss(.022, .010, r) - (was && was.id === t.id ? .045 : 0); if (an < best) { best = an; bx = i; } }
        if (bx >= 0) list.push([best, t, bx]);
      }
    }
    list.sort((x, y) => x[0] - y[0]); for (let i = 0; i < Math.min(list.length, 7); i++) { const g = this.reach(list[i][1], list[i][2], p0, vm); if (g) return this.goal = g; } return null;
  }
  reach(t, x, p0, vm) {                                        // the arc to a place on a stem's side or a branch's top; slides along it if that place is too far
    for (let k = 0; k < 9; k++) {
      const y = x + (k + 1 >> 1) * (k & 1 ? -1 : 1) * (t.up > .6 ? 7 : 4); if (y < t.a || y > t.b || (t.up > .6 && k && !(k & 1))) continue; const a = Wood.at(t.id, y); if (a.r < .0105) continue; const top = Math.abs(a.T[2]) < .8 && a.r < .13, d = V.sub(p0, a.c), h = V.sub(d, V.mul(a.T, V.dot(d, a.T)));
      let n = top ? V.unit(V.mad(V.perp(Z, a.T), V.unit([h[0], h[1], 0]), .22)) : V.unit(h), q = V.mad(a.c, n, a.r + TALL); const q0 = q; for (let i = 0; i < 3; i++) q = V.mad(q, n, TALL - S.field(q, 2)); if (V.dist(q, q0) > .06 || Math.hypot(q[0] - Wood.REGION.x, q[1] - Wood.REGION.y) > Wood.REGION.r - .2) continue; let best = 1e9, bT = 0, bw;
      const dx = q[0] - p0[0], dy = q[1] - p0[1], dz = q[2] - p0[2]; if (dx * dx + dy * dy + dz * dz < .16) continue;
      for (let T = .16; T < 1.2; T += .03) { const w = [dx / T, dy / T, dz / T + .5 * G * T], sp = V.len(w), end = [w[0], w[1], w[2] - G * T]; if (sp > vm || V.dot(w, this.up) < .15 || (top ? end[2] > -.35 : V.dot(end, n) > -.2)) continue; const cost = sp * sp * .05 + T * 2.4; if (cost < best) { best = cost; bT = T; bw = w; } }
      if (!bw) continue; let free = true;
      for (let i = 1; i < 22 && free; i++) { const u = bT * i / 22, r = [p0[0] + bw[0] * u, p0[1] + bw[1] * u, p0[2] + bw[2] * u - .5 * G * u * u]; if (V.dist(r, p0) < .15 || V.dist(r, q) < .17) continue; if (S.field(r, 2) < .018) free = false; }
      if (!free) continue; const kind = t.old || (t.stem ? 'stem' : 'branch'); return { id: t.id, tube: t.old ? -1 : t.id, kind, q, n, w: bw, T: bT, ring: S.foot(V.mad(q, n, -TALL), kind, t.old ? -1 : t.id)[0], r: a.r };
    }
    return null;
  }
  jump() {
    if (this.mode !== 'run') { this.wish = .18; return false; } let F = this.look(); const g = this.aim(); if (this.third && V.dot(F, this.up) < -.3 && Math.abs(this.up[2]) < .62) F = this.way(0, 1); this.wish = 0; this.from = this.kind; this.fromTube = this.tube; this.fromTree = this.tree(); this.top = this.p[2]; this.p = V.mad(this.p, this.up, .010); this.mode = 'air'; this.air = 0; this.goal = null; this.aimed = !!g; this.ev.push(['leap', this.kind]);
    if (g) { this.arc = { ...g, p: [...this.p] }; this.vel = [...g.w]; }
    else {                                                     // nothing to hold on to ahead: a plain leap the way she looks
      const level = Math.max(0, this.up[2]), v = V.add(V.add(V.mul(V.unit([F[0], F[1], Math.max(F[2], -.35)]), 2.4 + .55 * Math.min(this.v, 3.4)), V.mul(this.up, 1)), [0, 0, 1.7 * level]), out = V.dot(v, this.up); this.arc = null; this.vel = out < .9 ? V.mad(v, this.up, .9 - out) : v;
    }
    if (!this.third) this.aimAt(F); return true;
  }
  land(n, hit) {
    const t = V.mad(this.vel, n, -V.dot(this.vel, n)), l = V.len(t); this.mode = 'run'; this.arc = null; this.aimed = false; this.v = Math.min(l * .7, 2.4); this.dirM = l > .05 ? V.unit(t) : null; this.dip = clamp(hit * .010, .008, .026); this.landT = 0;
    const now = this.tree(); this.ev.push(['land', this.kind, hit, [...this.p], this.from, this.top - this.p[2], now >= 0 && this.fromTree >= 0 && now !== this.fromTree]); if (this.kind === 'land') this.sagV = -.055 * 6.28 * 3.1 * clamp(hit / 3); this.foot.forEach(q => { q.st = 'swing'; q.q = .8; });
  }

  // ---------------------------------------------------------------- moving
  // inp: { x right, y ahead, run, sneak }
  step(dt, inp) {
    this.t += dt; const n = Math.max(1, Math.ceil(dt * 240 - 1e-6)), h = dt / n; for (let i = 0; i < n; i++) this.sub(h, this.third && this.mode === 'run' ? this.lead(h, inp) : inp); if (this.wish > 0) { if (this.mode === 'run' && this.landT > .03) this.jump(); else this.wish -= dt; }
    this.landT += dt; this.edge *= Math.exp(-dt * 3); this.dip *= Math.exp(-dt * 8); this.lean *= Math.exp(-dt * 5); this.crouch += ((inp.charge ? 1 : 0) - this.crouch) * damp(dt, 12); this.still = this.mode === 'run' && this.v < .06 ? this.still + dt : 0;
  }
  // From behind: works out where the stick points, turns her body that way and hands it on as ahead and aside. Along a thin branch she takes the branch.
  lead(dt, inp) {
    const m = Math.hypot(inp.x, inp.y), n = this.up; this.pitch = 0; if (m < .05) { this.go = null; return inp; } let d = this.way(inp.x, inp.y);
    if (this.kind !== 'ground' && this.hand < .13) { const L = S.line(this.p, this.kind, this.tube); if (L) { const al = V.dot(d, L.T); if (Math.abs(al) > .60) d = V.perp(V.mul(L.T, Math.sign(al)), n); } }
    this.go = d; const c = clamp(V.dot(this.f, d), -1, 1), a = Math.acos(c); if (a > 1e-4) { let x = V.cross(this.f, d); if (V.dot(x, x) < 1e-6) x = n; this.f = V.perp(M.app(M.rot(x, Math.min(a, a * damp(dt, 13) + dt * 2)), this.f), n); }
    return { ...inp, x: V.dot(d, V.cross(this.f, n)) * m, y: V.dot(d, this.f) * m, all: 1 };
  }
  sub(dt, inp) {
    const want = clamp(Math.hypot(inp.x, inp.y));
    if (this.mode === 'run') {
      const u = this.up, r = V.cross(this.f, u), wood = this.kind !== 'ground', L = wood ? S.line(this.p, this.kind, this.tube) : null, thin = L ? 1 - ss(.10, .17, L.r) : 0, wall = wood ? 1 - Math.abs(u[2]) : 0, p0 = this.p; this.hand = L ? L.r : wood ? .25 : 1;
      const goal = (inp.sneak ? .35 : inp.run ? 3.4 : 1.55) * want * (inp.y < -.3 && !inp.all ? .7 : 1) * mix(1, .84, Math.max(thin, wall)); this.v += (goal - this.v) * damp(dt, goal > this.v ? 7 : this.landT < .5 && !want ? 34 : 11); if (this.v < .002 && !want) this.v = 0;
      const out = wall > .5 ? ss(72 * D, 86 * D, this.pitch) : 0, ahead = out > 0 ? V.perp(V.lerp(this.f, V.perp(Z, u), out), u) : this.f, right = out > 0 ? V.cross(ahead, u) : r, dir = V.perp(want > .05 ? V.add(V.mul(ahead, inp.y), V.mul(right, inp.x)) : this.dirM || this.f, u); let go = V.mul(dir, this.v), p = p0, nu = u;
      if (L && thin > 0) {                                     // a thin branch: along it at full speed and balanced on top, or freely round it
        const side = V.cross(L.out, L.T), al = V.dot(dir, L.T), la = V.dot(dir, side), rho = L.r + TALL, run = ss(.35, .75, Math.abs(al)); let a = this.v * Math.sign(al) * Math.min(1, Math.abs(al) / .8), l = clamp(this.v * la, -3.4 * rho, 3.4 * rho) * (1 - run); a *= ss(.08, .38, Math.abs(al));
        if (L.lie > .5) { const N = V.perp(Z, L.T), an = Math.atan2(V.dot(L.out, V.cross(L.T, N)), V.dot(L.out, N)), to = -Math.sign(la) * ss(.15, .7, Math.abs(la)) * .75; l += (an - to) * 3.5 * run * ss(2.4, 1.9, Math.abs(an)) * clamp(this.v / .8) * rho; }
        if (L.end && L.end * a > 0) { a = 0; this.v *= Math.exp(-dt * 20); this.edge = 1; } go = V.lerp(go, V.add(V.mul(L.T, a), V.mul(side, l)), thin);
      }
      if (!wood && this.v > .05) {                             // on the ground: straight at a tree she climbs it, past it she slips round it
        const b = S.stemBy(p0); if (b) { const into = -V.dot(dir, b[1]); if (into < (b[2] > .15 ? .62 : .87)) { const k = ss(.13, .075, b[0]); if (into > 0) go = V.mul(V.unit(V.mad(go, b[1], into * this.v * k)), this.v); go = V.mad(go, b[1], ss(.085, .05, b[0]) * this.v * .6); } }
      }
      if (this.v > 0 || this.landT < .3 || this.kind === 'land') {
        p = V.mad(p0, go, dt); if (S.bound(p, p0)) { this.edge = 1; if (wood && this.kind !== 'log') { p = p0; this.v *= Math.exp(-dt * 30); } } let g = u; S.S.keep = this.tube; S.S.skip = this.tube >= 0 ? Math.min(.016, .75 * this.hand) : 0; const give = thin > .5 && this.landT > .2 ? .006 : .03; for (let i = 0; i < 2; i++) { g = S.grad(p); p = V.mad(p, g, clamp(TALL - S.field(p), -give, give)); } S.S.skip = 0; [this.kind, this.tube] = S.choose(p, dir, this.kind, this.tube); nu = g; if (S.nearest(p)[1] > .12) { this.p = p; this.mode = 'air'; this.air = .2; this.arc = null; this.vel = [...go]; this.from = this.kind; this.fromTube = this.fromTree = -1; this.top = p[2]; return; }
        const sp = V.len(go); if (sp > .02 && thin < .9) { const ah = V.mad(p, go, (.05 + sp * .035) / sp), ga = S.grad(V.mad(ah, S.grad(ah, .012, 1), TALL - S.field(ah, 1)), .012, 1); nu = V.unit(V.add(g, V.mul(ga, .9 * (1 - thin)))); }      // looks a little ahead, so that corners are rounded by the neck, not snapped
        if (sp > .02) this.dirM = V.mul(go, 1 / sp);
        if (L && thin > .5 && this.kind !== 'ground') { const M1 = S.line(p, this.kind, this.tube); if (M1 && V.dot(M1.T, L.T) > .8) this.f = minrot(L.T, M1.T, this.f); }      // a bending branch takes her round with it
      }
      const fresh = this.landT < .5 && !this.third, F = fresh && this.look(), n2 = swing(u, nu, damp(dt, fresh ? 8 : 10 + this.v * 3)); this.f = V.perp(minrot(u, n2, this.f), n2); if (this.dirM) this.dirM = V.perp(minrot(u, n2, this.dirM), n2); this.up = n2; if (fresh) { this.aimAt(F); if (this.pitch < -16 * D) this.pitch += (-16 * D - this.pitch) * damp(dt, 6); }      // just landed: she goes on looking the same way and only lifts her nose off the bark
      this.p = p; this.vel = V.mul(V.sub(p, p0), 1 / dt);
      const fast = ss(.8, 2.1, this.v), stride = mix(.135, mix(.30, .50, ss(1.4, 3.2, this.v)), fast); this.fast = fast; this.stride = stride; this.phase += V.dist(p, p0) / stride; this.en += (clamp(this.v / 1.2) - this.en) * damp(dt, 10);
    } else if (this.mode === 'air') {
      this.air += dt; const A = this.arc, F = this.look(), u0 = this.up; this.up = swing(this.up, Z, damp(dt, 6)); if (this.third) { this.f = V.perp(minrot(u0, this.up, this.f), this.up); const l = Math.hypot(this.vel[0], this.vel[1]); if (l > .5) this.f = V.perp(swing(this.f, V.perp([this.vel[0] / l, this.vel[1] / l, 0], this.up), damp(dt, 9)), this.up); } else this.aimAt(F); this.en += (0 - this.en) * damp(dt, 8);      // she looks where she likes while her body rights itself
      if (A) {
        const t = Math.min(this.air, A.T); this.p = [A.p[0] + A.w[0] * t, A.p[1] + A.w[1] * t, A.p[2] + A.w[2] * t - .5 * G * t * t]; this.vel = [A.w[0], A.w[1], A.w[2] - G * t];
        if (t >= A.T) { this.p = [...A.q]; this.kind = A.kind; this.tube = A.tube; this.land(A.n, Math.max(.3, -V.dot(this.vel, A.n))); }
      } else {
        this.vel[2] -= G * dt; const h = V.unit([F[0], F[1], 1e-6]), s = [h[1], -h[0], 0], v0 = Math.hypot(this.vel[0], this.vel[1]), a = V.add(V.mul(h, inp.y * 4.5 * dt), V.mul(s, inp.x * 4.5 * dt)); this.vel[0] += a[0]; this.vel[1] += a[1]; const v1 = Math.hypot(this.vel[0], this.vel[1]), top = Math.max(v0, 2.4); if (v1 > top) { this.vel[0] *= top / v1; this.vel[1] *= top / v1; }
        const was = this.p; this.p = V.mad(was, this.vel, dt); if (S.bound(this.p, was)) this.edge = 1; const d = S.field(this.p);
        if (this.air > .14 && d < .24) { const g = S.grad(this.p), q = S.nearest(this.p); if (q[0] !== 'ground' && (q[0] !== this.from || q[2] !== this.fromTube || V.dot(F, g) < .3)) { const vn = V.dot(this.vel, g); this.vel = V.mad(this.vel, g, -26 * (1 - d / .24) * dt - Math.max(0, vn) * Math.min(1, 9 * dt)); } }      // she grabs for bark that passes close by
        if (this.air > .10 && d < .046) { const g = S.grad(this.p), hit = -V.dot(this.vel, g); if (hit > .1 || d < .02) { this.on(this.p); this.land(g, hit); } }
      }
    }
    // the neighbour's thin limb gives way and swings back
    const on = this.kind === 'land' && this.mode === 'run', rest = on ? -.012 * clamp((9.6 - this.p[0]) / 3) : 0, w = 19.5; this.sagV += ((rest - S.S.sag) * w * w - this.sagV * 7.2) * dt; S.S.sag += this.sagV * dt;
  }

  // where the eye is and how it looks; also moves the paws
  view(dt, calm = 1) {
    if (this.third) return this.follow(dt, calm);
    const u = this.up, f = this.f, r = V.cross(f, u), en = this.en, ph = this.phase * Math.PI * 2, fast = this.fast || 0;
    const bob = (-mix(.0022, .0085, fast) * Math.cos(ph - .8) * en - .018 * this.crouch - this.dip * Math.sin(clamp(this.landT * 9, 0, 3.14)) + .0009 * Math.sin(this.t * 5.6) * (1 - en)) * calm, h = mix(.026, .031, fast) + bob;
    let eye = V.mad(V.mad(V.mad(this.p, u, h), f, .012 + .010 * en), r, .003 * Math.sin(ph / 2) * en * calm);
    const L = this.look(); this.level(L, dt); const nod = (.7 * Math.sin(ph - .3) * en * fast + .10 * wob(this.t, 1.3, 3)) * D * calm - (this.landT < 1 ? 2.5 * Math.exp(-this.landT * 11) * Math.sin(this.landT * 50) * D * calm : 0), yaw = (.15 * wob(this.t, 1.1, 5) + .16 * en * wob(this.t, 11, 6)) * D * calm;
    this.roll += ((this.lean * 1.1 + .5 * D * en * Math.sin(ph / 2) * calm) - this.roll) * damp(dt, 14);
    const F = this.swung(L, -yaw, -nod), back = V.mul(F, -1), x0 = V.unit(V.cross(this.U, back)), y0 = V.cross(back, x0), c = Math.cos(this.roll), s = Math.sin(this.roll);
    this.cam = { eye, right: V.add(V.mul(x0, c), V.mul(y0, s)), up: V.sub(V.mul(y0, c), V.mul(x0, s)), back, fwd: F };
    this.body = { eye, f, u, r }; this.paws(dt); return this.cam;
  }

  // The camera behind her: hangs on a short boom from a point just off her back, never enters wood or soil, and closes up to her eyes where there is no room.
  follow(dt, calm = 1) {
    const F = this.look(), n = this.up, u = this.up, f = this.f, first = !this.boom, B = this.boom ??= { p: [...this.p], n: [...n], d: 0 }, k = (r) => first ? 1 : damp(dt, r);
    B.n = V.unit(V.lerp(B.n, n, k(5))); const lag = this.mode === 'air' ? 22 : 16; B.p = V.lerp(B.p, this.p, k(lag)); const U = V.perp(Z, F), R = V.cross(F, U), over = ss(-.3, .4, V.dot(B.n, U)), near = V.mad(V.mad(B.p, B.n, .044), U, .022 * over); let want = BOOM, clear = 0;
    const head = V.mad(near, U, .022 * over), dir = V.unit(V.add(V.mul(F, -1), V.mul(U, .10))); S.S.keep = -1; S.S.skip = .020; for (let t = .02; t <= want + .001; t += .02) { const q = V.mad(head, dir, t), low = q[2] - groundZ(q[0], q[1]); if (S.wood(q, 3) < .032 || low < -.12) break; clear = t; } 
    want = clear < .13 ? 0 : clear; B.d += (want - B.d) * (first ? (this.emerge ? 0 : 1) : damp(dt, want < B.d ? 9 : 3)); let eye = V.mad(head, dir, B.d); if (B.d > clear) { const w = S.wood(eye, 3); if (w < -.06) { B.d = Math.min(B.d, clear); eye = V.mad(head, dir, B.d); } else if (w < .022) { const e = .008, q = [0, 1, 2].map(i => { const a = [...eye], b = [...eye]; a[i] += e; b[i] -= e; return S.wood(a, 3) - S.wood(b, 3); }); if (V.len(q) > 1e-5) eye = V.mad(eye, V.unit(q), .022 - w); } }      // slides round a stem while it closes in
     S.S.skip = 0; const g = groundZ(eye[0], eye[1]) + .055; if (eye[2] < g) eye[2] += (g - eye[2]);
    this.emerge = false; this.shown = ss(.10, .22, B.d); this.F0 = F; this.U = U; this.lean *= Math.exp(-dt * 5); const back = V.mul(F, -1); this.cam = { eye, right: R, up: U, back, fwd: F };
    this.pose.trunk(this, dt); const C = this.pose.C; this.body = { eye: V.mad(V.mad(C, f, -.002), u, .044), f, u, r: V.cross(f, u) }; this.paws(dt); this.pose.rest(this, dt); return this.cam;
  }

  paws(dt) {
    const { eye, f, u, r } = this.body, l = V.mul(r, -1), run = this.mode === 'run' && !this.den, fast = this.fast || 0, duty = mix(.62, .33, fast), moving = this.en > .04 && run, H = this.hold, back = this.dirM ? V.dot(this.dirM, f) : 1;
    for (let k = 0; k < 2; k++) {
      const sd = k ? -1 : 1, ft = this.foot[k], off = k ? mix(.5, .10, fast) : 0, ph = ((this.phase - off) % 1 + 1) % 1, lat = mix(.019, .023, fast) * sd, reach = mix(.075, .112, fast); let P;
      const spot = d => { const m = V.mul(this.dirM || f, 1), q = V.mad(V.mad(V.mad(eye, f, .030), m, d * (back < -.3 ? .4 : 1)), l, lat); return S.foot(V.mad(q, u, -.055), this.kind === 'ground' || this.kind === 'log' ? undefined : this.kind, this.tube); };
      const plant = q => { ft.p = q[0]; ft.n = q[1]; ft.k = q[2]; };
      if (run && !moving) {                                    // standing: both paws rest a little ahead of the chin
        if (ft.st !== 'rest') { ft.a = [...(ft.w || ft.p)]; ft.an = ft.n; ft.st = 'rest'; ft.q = 0; plant(spot(.036 + .010 * k)); }
        else if (V.dist(V.mad(V.mad(eye, f, .066), u, -.055), ft.p) > .045 && ft.q >= 1) { ft.a = [...ft.p]; ft.an = ft.n; ft.q = 0; plant(spot(.036 + .010 * k)); }
        ft.q = Math.min(1, ft.q + dt / .13);
      } else if (run) {
        if (ph < duty) { if (ft.st !== 'stance') { ft.st = 'stance'; ft.q = 1; plant(spot(reach - .040)); if (this.v > .1) this.ev.push(['step', ft.k, this.v, sd, ft.p]); } }
        else { if (ft.st !== 'swing') { ft.st = 'swing'; ft.a = [...ft.p]; ft.an = ft.n; } ft.q = (ph - duty) / (1 - duty); plant(spot(reach - .040 + (1 - ph) * this.stride * .9)); }
      }
      const q = clamp(ft.q), sw = ft.st === 'stance' ? 1 : q, e = ss(0, .88, sw), n = V.unit(V.lerp(ft.an, ft.n, e)), arc = Math.min(mix(.014, .040, fast), .3 * V.dist(ft.a, ft.p) + .003) * Math.sin(Math.PI * sw ** .8) ** 1.2 * (sw < 1 ? 1 : 0);
      let w = V.mad(ft.st === 'stance' ? ft.p : V.lerp(ft.a, ft.p, e), n, .0042 + arc); const d0 = V.unit(V.add(V.perp(f, n), V.mul(l, -.10 * sd)));
      const pt = sw < 1 ? (-38 * Math.exp(-(((sw - .12) / .13) ** 2)) + 20 * Math.exp(-(((sw - .74) / .17) ** 2))) * D : 0; let x = V.unit(V.add(V.mul(d0, Math.cos(pt)), V.mul(n, Math.sin(pt)))), z = V.unit(V.sub(V.mul(n, Math.cos(pt)), V.mul(d0, Math.sin(pt))));
      let fw = sw >= 1 ? { [ft.k !== 'ground' && this.hand < .1 ? 'hook' : 'press']: 1 } : { press: ss(.9, 1, sw), tuck: ss(.02, .22, sw) * (1 - ss(.38, .62, sw)), reach: ss(.40, .66, sw) * (1 - ss(.92, 1, sw)), relax: .02 + ss(0, .08, sw) * (1 - ss(.1, .25, sw)) };
      const B = (a, b, c) => V.add(eye, V.add(V.add(V.mul(f, a), V.mul(l, b * sd)), V.mul(u, c))), dir = (a, b, c) => V.unit(V.add(V.add(V.mul(f, a), V.mul(l, b * sd)), V.mul(u, c)));
      const blend = (o, k2) => { w = V.lerp(w, o.w, k2); x = V.unit(V.lerp(x, o.x, k2)); z = V.unit(V.lerp(z, o.z, k2)); const g = {}; for (const a in fw) g[a] = fw[a] * (1 - k2); for (const a in o.F) g[a] = (g[a] || 0) + o.F[a] * k2; fw = g; };
      this.airK = this.airK || 0; if (!k) this.airK += ((run || this.den ? 0 : 1) - this.airK) * damp(dt, run ? 16 : 14);
      if (this.airK > .01) { const r2 = clamp(ss(.08, .30, this.air) * (1 - .18 * ss(.34, .5, this.air))), j = .0025 * wob(this.t, .9, 20 + sd); blend({ w: B(.030 + .066 * r2 + j + (sd > 0 ? .006 : 0), .021 + .011 * r2, -.058 + .024 * r2 + j), x: dir(.95, .10, .20), z: dir(-.18, .16, .95), F: { tuck: 1 - r2 + .01, reach: r2 } }, this.airK); if (!run) ft.w = w; }
      const up = this.third ? this.pose.sit * (1 - H) : 0; if (up > .01) blend({ w: B(.036, .0115, -.060), x: dir(.50, -.30, -.62), z: dir(.80, .10, .55), F: { relax: .6, tuck: .4 } }, ss(.25, .85, up));      // sitting up: forepaws folded on her chest
      if (this.den) blend({ w: B(.020, .020, -.066), x: dir(.8, 0, -.5), z: dir(.4, 0, .9), F: { tuck: 1 } }, 1);
      // both hands on the acorn: x and z of the hand as in the film
      if (H > .001) {
        const ac = this.acorn, s = f, hx = V.unit(V.add(V.add(V.mul(s, .60), V.mul(u, .64)), V.mul(l, -.16 * sd))), hz = V.unit(V.add(V.add(V.mul(l, .93 * sd), V.mul(s, -.30)), V.mul(u, .12))), wg = this.twirl ? Math.exp(-(((this.twirl - (k ? .42 : .28)) / .085) ** 2)) + Math.exp(-(((this.twirl - (k ? 1.15 : .98)) / .085) ** 2)) : 0;
        blend({ w: V.mad(V.mad(V.mad(ac, l, sd * (.0137 + .0085 * wg * .55)), hx, -.0085 + .004 * wg), hz, .0018), x: hx, z: hz, F: { grip: 1.01 - .55 * wg, reach: .4 * wg } }, H);
      }
      if (this.over && this.over[k]) blend(this.over[k], this.over[k].k);
      // shoulders sit below and behind the eye; a paw never outruns the arm
      let sh = V.add(V.add(V.add(eye, V.mul(f, .002)), V.mul(l, .018 * sd)), V.mul(u, -.044)), dw = V.sub(w, sh), dn = V.len(dw); if (dn > .108) w = V.mad(w, dw, ((.108 + .020 * (1 - Math.exp(-(dn - .108) / .020))) / dn - 1) * (1 - H));
      sh = scapula(sh, w, f, u, (1 - H) * (this.third ? .22 : 1)); if (this.third) sh = V.mad(sh, l, -.0030 * sd); const pole = V.add(V.add(V.mul(f, -.4), V.mul(l, .5 * sd)), V.mul(u, -1)), A = this.arms[k]; const fg = fingers(fw);
      A.w = w; A.x = x; A.z = V.unit(V.sub(z, V.mul(x, V.dot(x, z)))); A.e = elbow(sh, w, pole); A.h = sh; A.F = fg.F; A.S = fg.S; if (run) ft.w = w; this.L[k].pose(A);
    }
  }
}
