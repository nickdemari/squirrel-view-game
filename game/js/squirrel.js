// Her body: runs on any surface, leaps, and sets each forepaw where the bark or soil really is.
import { V, M, D, clamp, ss, mix, damp, HOLE, SUN, groundZ, landAxis, limbAxis, limbR } from './math.js';
import * as S from './surfaces.js';
import { Paw, fingers, scapula, elbow } from './paw.js';

const Z = [0, 0, 1], G = 9.81;
const minrot = (a, b, v) => M.app(M.arc(a, b), v);
const wob = (t, f, s) => (Math.sin(t * f * 6.28 + s) + Math.sin(t * f * 9.7 + s * 2.3) + Math.sin(t * f * 4.1 + s * 5.1)) / 2.2;

export class Squirrel {
  constructor(A) {
    this.L = [new Paw(A, 1), new Paw(A, -1)]; this.arms = [{}, {}]; this.ev = [];        // events for sound and game
    this.reset();
  }
  reset() {
    this.p = [...limbAxis(.62)]; this.p[2] += .10; this.up = [0, 0, 1]; this.f = [1, 0, 0]; this.yawV = 0; this.pitch = -6 * D; this.v = 0; this.vel = [0, 0, 0]; this.mode = 'run'; this.air = 0; this.kind = 'limb';
    this.phase = 0; this.en = 0; this.bob = 0; this.roll = 0; this.lean = 0; this.t = 0; this.crouch = 0; this.dip = 0; this.sagV = 0; this.slow = 1; this.peek = [0, 0]; this.hold = 0; this.still = 0; this.side = 0; this.landT = 9;
    this.foot = [0, 1].map(() => ({ st: 'swing', q: 0, p: [...this.p], n: [0, 0, 1], a: [...this.p], an: [0, 0, 1], k: 'limb' })); this.body = { eye: [...this.p], f: this.f, u: this.up, r: V.cross(this.f, this.up) }; this.charge = 0; this.rail = null; this.dirM = null; this.aimed = false; S.S.sag = 0;
  }
  place(p, f, pitch = 0) { this.p = [...p]; for (let i = 0; i < 12; i++) { const g = S.grad(this.p); this.p = V.mad(this.p, g, .042 - S.field(this.p)); this.up = g; } this.f = V.perp(f, this.up); this.pitch = pitch; this.peek = [0, 0]; this.v = 0; this.mode = 'run'; this.vel = [0, 0, 0]; this.foot.forEach(q => { q.st = 'swing'; q.q = 1; }); this.kind = S.nearest(this.p)[0]; this.rail = null; const k = this.onRail(this.p, this.kind); if (k) this.board(this.p, k); }

  turn(dx, dy) { this.f = V.unit(M.app(M.rot(this.up, -dx), this.f)); this.pitch = clamp(this.pitch - dy, -80 * D, 84 * D); this.lean = clamp(this.lean + dx * .35, -.14, .14); }
  // free look: the head turns on its own, all the way round, and the body keeps its way
  peer(dx, dy) { const q = this.peek; q[0] = Math.atan2(Math.sin(q[0] - dx), Math.cos(q[0] - dx)); q[1] = clamp(this.pitch + q[1] - dy, -84 * D, 84 * D) - this.pitch; }
  face() { const q = this.peek; if (q[0] || q[1]) { this.f = V.perp(M.app(M.rot(this.up, q[0]), this.f), this.up); this.pitch += q[1]; this.peek = [0, 0]; } }      // the body turns to where she looks
  ahead(dt) { const q = this.peek, k = Math.exp(-dt * 10); q[0] = Math.abs(q[0]) < .002 ? 0 : q[0] * k; q[1] = Math.abs(q[1]) < .002 ? 0 : q[1] * k; }      // the head comes back to the way she runs

  jump() {
    if (this.mode !== 'run') return false;
    const f = this.f, dir = V.unit(V.add(V.mul(f, Math.cos(this.pitch)), V.mul(this.up, Math.sin(this.pitch)))), wall = this.kind === 'trunk' || this.kind === 'nb' ? 1 - Math.abs(this.up[2]) : 0;
    const sp = 2.35 + Math.min(this.v, 2.7) * .52;
    let v = V.mul(V.unit([dir[0], dir[1], Math.max(dir[2], -.25)]), sp); v = V.add(v, V.mul(this.up, 1.35 * (.35 + .65 * wall))); v[2] += 1.75 * (1 - wall * .55);
    v = this.assist(v); this.vel = v; this.mode = 'air'; this.air = 0; this.p = V.mad(this.p, this.up, .012); this.rail = null; this.ev.push(['leap', this.kind]); this.from = this.kind; this.top = this.p[2]; return true;
  }
  assist(v) {                                                  // solves the arc to the branch she is plainly aiming for
    let best = 1e9, bv = null; const h = V.unit([v[0], v[1], 0]), tgt = []; this.aimed = false;
    if (this.p[2] > 4.5) { if (this.p[0] < 7) for (let s = .25; s < 2.2; s += .15) tgt.push(V.add(landAxis(s), [0, 0, .05])); if (this.p[0] > 5.5) for (let s = 4.5; s > 3; s -= .15) tgt.push(V.add(limbAxis(s), [0, 0, .085])); }
    for (const q of tgt) {
      const d = V.sub(q, this.p), l = Math.hypot(d[0], d[1]); if (l < .7 || l > 3.6 || (d[0] * h[0] + d[1] * h[1]) / l < .90) continue;
      const T = clamp(l / 3.4, .34, .74), w = [d[0] / T, d[1] / T, d[2] / T + .5 * G * T], c = V.dist(w, v) + Math.abs(l - 2.2) * .3; if (V.len(w) < 6.6 && c < best) { best = c; bv = w; }
    }
    if (!bv || best > 4.6) return v; this.aimed = true; return bv;
  }

  // a branch too thin to stand on anywhere but its top: place along it, angle round it
  onRail(p, kind) {
    if (kind !== 'limb' && kind !== 'land') return null; const limb = kind === 'limb', s = limb ? p[0] : p[0] - 6.55;
    return limb ? (s > .50 ? kind : null) : (s < 3.02 ? kind : null);
  }
  axis(kind, s) {
    const ax = q => kind === 'limb' ? limbAxis(q) : (a => (a[2] += S.sagAt(a[0]), a))(landAxis(q)), c = ax(s), T = V.unit(V.sub(ax(s + .02), ax(s - .02))), N = V.perp(Z, T); return { c, T, N, B: V.cross(T, N) };
  }

  // inp: { x right, y ahead, run, sneak }
  step(dt, inp) {
    this.t += dt; const n = Math.max(1, Math.ceil(dt * 240 - 1e-6)), h = dt / n; for (let i = 0; i < n; i++) this.sub(h, inp);
    this.landT += dt; this.edge = (this.edge || 0) * Math.exp(-dt * 3); this.dip *= Math.exp(-dt * 8); this.lean *= Math.exp(-dt * 5); this.crouch += ((inp.charge ? 1 : 0) - this.crouch) * damp(dt, 12); this.still = this.mode === 'run' && this.v < .06 ? this.still + dt : 0;
  }
  sub(dt, inp) {
    const want = clamp(Math.hypot(inp.x, inp.y));
    if (this.mode === 'run') {
      const r = V.cross(this.f, this.up), m = want > .05 ? V.unit(V.add(V.mul(this.f, inp.y), V.mul(r, inp.x))) : this.dirM || this.f, thin = !!this.rail, wall = this.kind === 'trunk' || this.kind === 'nb' ? 1 - Math.abs(this.up[2]) : 0;
      const top = (inp.sneak ? .32 : inp.run ? 2.7 : 1.25) * want * (inp.y < -.3 ? .6 : 1), goal = top * (thin ? .82 : 1) * mix(1, .84, wall); this.v += (goal - this.v) * damp(dt, goal > this.v ? 7 : 11);
      let p, nu; const p0 = this.p;
      if (thin) {
        const R0 = this.rail, limb = R0.k === 'limb', x0 = limb ? 0 : 6.55, A = this.axis(R0.k, R0.s), along = V.dot(m, A.T), out = V.add(V.mul(A.N, Math.cos(R0.a)), V.mul(A.B, Math.sin(R0.a))), side = V.cross(out, A.T), lat = -V.dot(m, side);
        const go = want > .05 || this.v > .05 ? along : 0; let s = R0.s + go * this.v * dt * A.T[0]; const lo = limb ? .2 : .15, hi = limb ? 4.55 : 3.4; if (s < lo || s > hi) { s = clamp(s, lo, hi); this.v *= Math.exp(-dt * 30); this.edge = 1; }
        const A1 = this.axis(R0.k, s), aim = want > .05 ? clamp(lat * 1.1, -.88, .88) * (1 - .55 * Math.abs(along)) : 0; R0.a += (aim - R0.a) * damp(dt, 5.5); R0.s = s;
        nu = V.add(V.mul(A1.N, Math.cos(R0.a)), V.mul(A1.B, Math.sin(R0.a))); p = V.mad(A1.c, nu, .06 + (limb ? limbR(s) : .03)); for (let i = 0; i < 2; i++) p = V.mad(p, nu, .042 - S.field(p));
        this.f = minrot(A.T, A1.T, this.f); this.dirM = V.perp(minrot(A.T, A1.T, V.mad(V.mul(A.T, along || 1e-3), side, -lat * .15)), nu);
        if (Math.abs(along) > .35 && want > .05 && inp.y > .3) { const g = V.dot(this.f, A1.T), e = V.mul(A1.T, Math.sign(g)); if (Math.abs(g) > .55) this.f = V.unit(V.lerp(this.f, V.perp(e, nu), damp(dt, .9 * this.v))); }      // the branch leads her a little
        this.kind = R0.k; if (!this.onRail(p, R0.k)) this.rail = null;
      } else {
        const dir = V.perp(m, this.up); this.dirM = dir; p = V.mad(p0, dir, this.v * dt); const pl = [-2.25, 12.45, -3.95, 4.35];
        for (let i = 0; i < 2; i++) { const e = p[i]; p[i] = clamp(e, pl[i * 2], pl[i * 2 + 1]); if (e !== p[i]) this.edge = 1; } if (p[2] > 7.15) { p[2] = 7.15; this.edge = 1; }
        let g = this.up; for (let i = 0; i < 2; i++) { g = S.grad(p); p = V.mad(p, g, clamp(.042 - S.field(p), -.03, .03)); }
        this.kind = S.nearest(p)[0];
        // look a little ahead for the surface to come, so that corners are rounded by the neck, not snapped
        const ah = V.mad(p, dir, .05 + this.v * .035), ga = S.grad(V.mad(ah, S.grad(ah), .042 - S.field(ah))); nu = V.unit(V.add(g, V.mul(ga, .9)));
        const k = this.onRail(p, this.kind); if (k) this.board(p, k);
      }
      nu = V.unit(V.lerp(this.up, nu, damp(dt, 10 + this.v * 3))); this.f = V.perp(minrot(this.up, nu, this.f), nu); this.up = nu; this.p = p; this.vel = V.mul(V.sub(p, p0), 1 / dt);
      const fast = ss(.7, 1.9, this.v), stride = mix(.135, mix(.30, .43, ss(1.4, 2.6, this.v)), fast); this.fast = fast; this.stride = stride; this.phase += V.dist(p, p0) / stride; this.en += (clamp(this.v / 1.2) - this.en) * damp(dt, 10);
    } else if (this.mode === 'air') {
      this.air += dt; this.vel[2] -= G * dt; if (this.air > .12 && !this.aimed) { const r = V.cross(this.f, this.up); this.vel = V.mad(V.mad(this.vel, this.f, inp.y * dt * 1.2), r, inp.x * dt * 1.6); }
      const p0 = this.p; this.p = V.mad(p0, this.vel, dt); const nu = V.unit(V.lerp(this.up, V.unit([this.up[0] * .2, this.up[1] * .2, 1]), damp(dt, 5))); this.f = V.perp(minrot(this.up, nu, this.f), nu); this.up = nu; this.en += (0 - this.en) * damp(dt, 8);
      for (let i = 0; i < 2; i++) this.p[i] = clamp(this.p[i], [-2.25, -3.95][i], [12.45, 4.35][i]);
      const d = S.field(this.p); if (this.air > .10 && d < .046) {
        const g = S.grad(this.p), hit = -V.dot(this.vel, g); if (hit > .15 || d < .02) {
          this.kind = S.nearest(this.p)[0]; this.mode = 'run'; this.v = Math.min(V.len(V.mad(this.vel, g, hit)) * .55, 1.6); this.dirM = V.perp(this.vel, g); this.dip = clamp(hit * .010, .008, .030); this.landT = 0; this.ev.push(['land', this.kind, hit, [...this.p], this.from, this.top - this.p[2]]);
          if (this.kind === 'land') this.sagV = -.055 * 6.28 * 3.1 * clamp(hit / 3); this.foot.forEach(q => { q.st = 'swing'; q.q = .8; }); const k = this.onRail(this.p, this.kind); if (k) this.board(this.p, k);
        }
      }
    }
    // the neighbour's thin limb gives way and swings back
    const on = this.kind === 'land' && this.mode === 'run', rest = on ? -.012 * clamp((9.6 - this.p[0]) / 3) : 0, w = 19.5; this.sagV += ((rest - S.S.sag) * w * w - this.sagV * 7.2) * dt; S.S.sag += this.sagV * dt;
  }
  board(p, k) {
    const s = clamp(p[0] - (k === 'limb' ? 0 : 6.55), k === 'limb' ? .2 : .15, k === 'limb' ? 4.55 : 3.4), A = this.axis(k, s), v = V.sub(p, A.c); this.rail = { k, s, a: Math.atan2(V.dot(v, A.B), V.dot(v, A.N)) };
  }

  // where the eye is and how it looks; also moves the paws
  view(dt, calm = 1) {
    const f = this.f, u = this.up, r = V.cross(f, u), en = this.en, ph = this.phase * Math.PI * 2, air = this.mode === 'air', a = air ? ss(.05, .3, this.air) : 0, fast = this.fast || 0;
    const bob = (-mix(.0030, .0135, fast) * Math.cos(ph - .8) * en - .018 * this.crouch - this.dip * Math.sin(clamp(this.landT * 9, 0, 3.14)) + .0009 * Math.sin(this.t * 5.6) * (1 - en)) * calm, h = mix(.026, .031, fast) + bob;
    let eye = V.mad(V.mad(V.mad(this.p, u, h), f, .012 + .010 * en), r, .004 * Math.sin(ph / 2) * en * calm);
    const pit = this.pitch + (1.3 * Math.sin(ph - .3) * en * fast + .10 * wob(this.t, 1.3, 3)) * D * calm - a * 5 * D - (this.landT < 1 ? 4 * Math.exp(-this.landT * 11) * Math.sin(this.landT * 50) * D * calm : 0) + this.peek[1], yaw = this.peek[0] + (.15 * wob(this.t, 1.1, 5) + .22 * en * wob(this.t, 11, 6)) * D * calm;
    this.roll += ((this.lean * 1.1 + .9 * D * en * Math.sin(ph / 2) * calm) - this.roll) * damp(dt, 14);
    const fy = V.add(V.mul(f, Math.cos(yaw)), V.mul(r, -Math.sin(yaw))), F = V.unit(V.add(V.mul(fy, Math.cos(pit)), V.mul(u, Math.sin(pit)))), back = V.mul(F, -1), x0 = V.unit(V.cross(u, back)), y0 = V.cross(back, x0), c = Math.cos(this.roll), s = Math.sin(this.roll);
    this.cam = { eye, right: V.add(V.mul(x0, c), V.mul(y0, s)), up: V.sub(V.mul(y0, c), V.mul(x0, s)), back, fwd: F };
    this.body = { eye, f, u, r }; this.paws(dt); return this.cam;
  }

  paws(dt) {
    const { eye, f, u, r } = this.body, l = V.mul(r, -1), run = this.mode === 'run' && !this.den, fast = this.fast || 0, duty = mix(.62, .33, fast), moving = this.en > .04 && run, H = this.hold, back = this.dirM ? V.dot(this.dirM, f) : 1;
    for (let k = 0; k < 2; k++) {
      const sd = k ? -1 : 1, ft = this.foot[k], off = k ? mix(.5, .10, fast) : 0, ph = ((this.phase - off) % 1 + 1) % 1, lat = mix(.019, .023, fast) * sd, reach = mix(.075, .112, fast); let P;
      const spot = d => { const m = V.mul(this.dirM || f, 1), q = V.mad(V.mad(V.mad(eye, f, .030), m, d * (back < -.3 ? .4 : 1)), l, lat); return S.foot(V.mad(q, u, -.055), this.kind === 'ground' || this.kind === 'log' ? undefined : this.kind); };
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
      let fw = sw >= 1 ? { [ft.k === 'land' || this.kind === 'limb' ? 'hook' : 'press']: 1 } : { press: ss(.9, 1, sw), tuck: ss(.02, .22, sw) * (1 - ss(.38, .62, sw)), reach: ss(.40, .66, sw) * (1 - ss(.92, 1, sw)), relax: .02 + ss(0, .08, sw) * (1 - ss(.1, .25, sw)) };
      const B = (a, b, c) => V.add(eye, V.add(V.add(V.mul(f, a), V.mul(l, b * sd)), V.mul(u, c))), dir = (a, b, c) => V.unit(V.add(V.add(V.mul(f, a), V.mul(l, b * sd)), V.mul(u, c)));
      const blend = (o, k2) => { w = V.lerp(w, o.w, k2); x = V.unit(V.lerp(x, o.x, k2)); z = V.unit(V.lerp(z, o.z, k2)); const g = {}; for (const a in fw) g[a] = fw[a] * (1 - k2); for (const a in o.F) g[a] = (g[a] || 0) + o.F[a] * k2; fw = g; };
      this.airK = this.airK || 0; if (!k) this.airK += ((run || this.den ? 0 : 1) - this.airK) * damp(dt, run ? 16 : 14);
      if (this.airK > .01) { const r2 = clamp(ss(.08, .30, this.air) * (1 - .18 * ss(.34, .5, this.air))), j = .0025 * wob(this.t, .9, 20 + sd); blend({ w: B(.030 + .066 * r2 + j + (sd > 0 ? .006 : 0), .021 + .011 * r2, -.058 + .024 * r2 + j), x: dir(.95, .10, .20), z: dir(-.18, .16, .95), F: { tuck: 1 - r2 + .01, reach: r2 } }, this.airK); if (!run) ft.w = w; }
      if (this.den) blend({ w: B(.020, .020, -.066), x: dir(.8, 0, -.5), z: dir(.4, 0, .9), F: { tuck: 1 } }, 1);
      // both hands on the acorn: x and z of the hand as in the film
      if (H > .001) {
        const ac = this.acorn, s = f, hx = V.unit(V.add(V.add(V.mul(s, .60), V.mul(u, .64)), V.mul(l, -.16 * sd))), hz = V.unit(V.add(V.add(V.mul(l, .93 * sd), V.mul(s, -.30)), V.mul(u, .12))), wg = this.twirl ? Math.exp(-(((this.twirl - (k ? .42 : .28)) / .085) ** 2)) + Math.exp(-(((this.twirl - (k ? 1.15 : .98)) / .085) ** 2)) : 0;
        blend({ w: V.mad(V.mad(V.mad(ac, l, sd * (.0137 + .0085 * wg * .55)), hx, -.0085 + .004 * wg), hz, .0018), x: hx, z: hz, F: { grip: 1.01 - .55 * wg, reach: .4 * wg } }, H);
      }
      if (this.over && this.over[k]) blend(this.over[k], this.over[k].k);
      // shoulders sit below and behind the eye; a paw never outruns the arm
      let sh = V.add(V.add(V.add(eye, V.mul(f, .002)), V.mul(l, .018 * sd)), V.mul(u, -.044)), dw = V.sub(w, sh), dn = V.len(dw); if (dn > .108) w = V.mad(w, dw, ((.108 + .020 * (1 - Math.exp(-(dn - .108) / .020))) / dn - 1) * (1 - H));
      sh = scapula(sh, w, f, u, 1 - H); const pole = V.add(V.add(V.mul(f, -.4), V.mul(l, .5 * sd)), V.mul(u, -1)), A = this.arms[k]; const fg = fingers(fw);
      A.w = w; A.x = x; A.z = V.unit(V.sub(z, V.mul(x, V.dot(x, z)))); A.e = elbow(sh, w, pole); A.h = sh; A.F = fg.F; A.S = fg.S; if (run) ft.w = w; this.L[k].pose(A);
    }
  }
}
