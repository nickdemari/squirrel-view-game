// How her whole body moves when she is seen from outside: spine, neck, head, ears, tail and hind legs. No drawing here; figure.js puts flesh and fur on these bones.
import { V, M, D, clamp, mix, ss, damp } from './math.js';
import * as S from './surfaces.js';

const Z = [0, 0, 1], TAU = Math.PI * 2, wrap = x => (x % 1 + 1) % 1;
export const TL = .0168, SEG = 11;
// joints of the resting body: x ahead, y left, z up, the origin between her shoulders
export const J = { chest: [0, 0, 0], mid: [-.056, 0, 0], pelvis: [-.106, 0, .001], neck: [.006, 0, .008], head: [.038, 0, .024], tail: [-.140, 0, .009], ear: [.0480, .0122, .0498], hip: [-.104, .0185, -.003], knee: [-.079, .0285, -.0275], ankle: [-.117, .0265, -.0495], ball: [-.0865, .0265, -.0610], tip: [-.0690, .0265, -.0620] };
const len = (a, b) => V.dist(J[a], J[b]), THIGH = len('hip', 'knee'), SHIN = len('knee', 'ankle'), FOOT = len('ankle', 'ball'), NECK = V.unit(V.sub(J.head, J.neck));
// tail segments as angles in her upright plane: 0 straight back, 90 up, more leans over her back
const T_RUN = [26, 24, 18, 12, 7, 3, 1, 0, 0, 2, 4], T_IDLE = [22, 34, 40, 38, 28, 14, 2, -6, -8, -2, 8], T_SIT = [16, 48, 78, 96, 102, 98, 88, 70, 48, 26, 10], T_AIR = [18, 16, 12, 10, 8, 6, 6, 6, 4, 2, 0];
const stretch = (x, k) => { const m = M.I(); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 3 + j] += (k - 1) * x[i] * x[j]; return m; };
const frame = (x, up) => { const X = V.unit(x), Y = V.unit(V.cross(up, X)); return M.cols(X, Y, V.cross(X, Y)); };
const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export class Pose {
  constructor() { this.u = new Float32Array(18 * 12); this.leg = new Float32Array(18 * 12); this.reset(); }
  reset() { this.sit = 0; this.idle = 0; this.fly = 0; this.yaw = 0; this.nod = 0; this.t = 0; this.arch = 0; this.off = [0, 0]; this.first = true; this.ear = 0; this.twitch = [0, 0]; this.lids = 0; this.blinkT = 2; this.ta = T_IDLE.map(a => a * D); this.tw = T_IDLE.map(() => 0); this.va = T_IDLE.map(() => 0); this.vw = T_IDLE.map(() => 0); this.f0 = null; this.foot = [0, 1].map(() => ({ st: '', q: 1, p: null, n: Z, a: null, an: Z, lift: .15 })); }
  put(u, b, R, j, w) { const t = V.sub(w, M.app(R, j)); for (let r = 0; r < 3; r++) { const k = b * 12 + r * 4; u[k] = R[r * 3]; u[k + 1] = R[r * 3 + 1]; u[k + 2] = R[r * 3 + 2]; u[k + 3] = t[r]; } }

  // she: the walker. Sets where her shoulders are (this.C) before the forepaws are placed.
  trunk(she, dt) {
    const n = she.up, h = she.f, first = this.first, k = r => first ? 1 : damp(dt, r), run = she.mode === 'run', level = ss(.72, .9, n[2]), fast = she.fast || 0, en = run ? she.en : 0, ph = she.phase; this.t += dt;
    const holds = !!she.wants, rest = run && en < .06 && !holds; this.idle = rest ? this.idle + dt : 0; const sit = level * (holds ? 1 : rest && this.idle > 3.2 && !she.wary ? 1 : 0); this.sit += (sit - this.sit) * k(holds ? 9 : sit ? 3.4 : 11); this.fly += ((run ? 0 : 1) - this.fly) * k(run ? 15 : 9);
    const g = wrap(ph) * TAU, bound = en * fast, arch = (Math.cos(g - .42 * TAU) * bound * .9 + .10 * Math.sin(g * 2) * en * (1 - fast) + .18 * (1 - en)) * (1 - this.fly) - this.fly * mix(.85, -.25, this.near(she)); this.arch += (arch - this.arch) * k(30);
    const hop = (.016 * Math.max(0, Math.cos(g - .88 * TAU)) + .006 * Math.max(0, Math.cos(g - .40 * TAU))) * bound - she.dip * .8 * Math.sin(clamp(she.landT * 9, 0, 3.14)), tilt = Math.sin(g - .60 * TAU) * .16 * bound, breath = .0007 * Math.sin(this.t * (en > .3 ? 14 : 6)), low = run ? mix(-.004, .008, en) - .004 * (1 - level) : .010;
    // which way she lies: along the surface, or along her flight
    let ax = h; if (this.fly > .01) { const v = V.unit(she.vel), up = clamp(V.dot(v, Z), -.55 + .75 * this.near(she), .70), fl = V.unit(V.add(V.mul(V.unit([h[0], h[1], 1e-6 + h[2] * .2]), Math.sqrt(1 - up * up)), V.mul(Z, up * .85))); ax = V.unit(V.lerp(h, fl, this.fly)); }
    let C = V.add(she.p, V.add(V.mul(h, .012), V.mul(n, low + hop + breath + .022 * tilt))), P = V.mad(C, ax, -(.106 - .014 * this.arch));
    if (run) {                                                 // her hindquarters follow the bark behind her
      let q = V.mad(V.mad(she.p, h, -.094), n, .004); const q0 = q; for (let i = 0; i < 2; i++) q = V.mad(q, S.grad(q, .012, 1), clamp(mix(.043, .050, en) - S.field(q, 1), -.03, .03)); const d = V.sub(q, q0), l = V.cross(n, h), kk = k(16); this.off[0] += (clamp(V.dot(d, l), -.05, .05) - this.off[0]) * kk; this.off[1] += (clamp(V.dot(d, n), -.06, .06) - this.off[1]) * kk;
      P = V.add(P, V.add(V.mul(l, this.off[0] * (1 - this.fly)), V.mul(n, (this.off[1] + hop * .5 - .030 * tilt) * (1 - this.fly))));
    }
    if (this.sit > .002) { const s = this.sit, Ps = V.add(she.p, V.add(V.mul(h, -.050), V.mul(n, -.004))), lean = mix(1.08, .96, she.hold || 0), Cs = V.add(Ps, V.mul(V.add(V.mul(h, Math.cos(lean)), V.mul(n, Math.sin(lean))), .087)); P = V.lerp(P, Ps, s); C = V.lerp(C, Cs, s); }
    const x = V.unit(V.sub(C, P)), y = V.unit(V.cross(n, x)), z = V.cross(x, y), bend = a => M.app(M.rot(y, -a), x), mid = V.mad(V.lerp(C, P, .5), z, this.arch * .019 + this.sit * .009);
    this.R = { chest: frame(bend(-this.arch * .46 - this.sit * .40), z), mid: frame(x, z), pelvis: frame(bend(this.arch * .74 + this.sit * .22), z) }; this.C = C; this.P = P; this.Mid = mid; this.n = n; this.h = h; this.l = V.cross(n, h); this.x = x; this.side = y; this.first = false;
  }
  near(she) { return she.arc ? ss(.55, .95, she.air / she.arc.T) : ss(.25, .7, she.air); }      // 1 when the landing comes up: she gathers herself for it

  rest(she, dt) {                                              // everything that hangs on the spine, once the forepaws know where they are
    const { R, C, P, n, h } = this, u = this.u, k = r => damp(dt, r), run = she.mode === 'run', fast = she.fast || 0, en = run ? she.en : 0, wary = she.wary || 0;
    const fat = (R0, k) => { const o = [...R0]; for (const i of [1, 2, 4, 5, 7, 8]) o[i] *= 1 + k * this.sit; return o; }; this.put(u, 0, fat(R.chest, .07), J.chest, C); this.put(u, 1, fat(R.mid, .24), J.mid, this.Mid); this.put(u, 2, fat(R.pelvis, .20), J.pelvis, P);
    // neck and head: she looks where the player looks, as far as a neck goes; at the acorn while she handles it
    const F = she.hold > .02 && she.acorn ? V.unit(V.sub(she.acorn, V.mad(V.mad(C, h, .035), n, .045))) : she.look(), lv = V.unit(V.lerp(n, Z, .75 * ss(-.2, .5, n[2]))), hx = V.perp(h, lv), hy = V.cross(lv, hx), a = Math.atan2(V.dot(F, hy), V.dot(F, hx)), away = ss(2.2, 1.7, Math.abs(a)), keep = 1 - .55 * en, yaw = clamp(a, -1.15, 1.15) * away * keep, nod = clamp(Math.asin(clamp(V.dot(F, lv), -1, 1)), -.75, .75) * mix(.35, .75, 1 - en) * away - .06;
    this.yaw += (yaw - this.yaw) * k(9); this.nod += (nod - this.nod) * k(9); const nk = V.add(J.neck, [0, 0, 0]), nj = V.add(C, M.app(R.chest, nk)), nd0 = M.app(R.chest, NECK), nd = V.unit(V.add(V.lerp(nd0, V.unit(V.add(V.mul(h, .80), V.mul(n, .60))), this.sit * .9), V.mul(hy, Math.sin(this.yaw) * .28))), Rn = M.mul(frame(nd, V.perp(M.col(R.chest, 2), nd)), M.T(frame(NECK, Z))); this.put(u, 3, Rn, J.neck, nj);
    const hj = V.mad(nj, nd, V.dist(J.head, J.neck)), hd = V.add(V.mul(V.add(V.mul(hx, Math.cos(this.yaw)), V.mul(hy, Math.sin(this.yaw))), Math.cos(this.nod)), V.mul(lv, Math.sin(this.nod))), Rh = frame(hd, V.unit(V.mad(lv, hy, this.yaw * .10))); this.put(u, 4, Rh, J.head, hj); this.Rh = Rh; this.hj = hj;
    this.mouth = V.add(hj, M.app(Rh, [.0400, 0, -.0045])); this.face = V.add(hj, M.app(Rh, [.018, 0, .008]));
    // ears: up and turning when she listens, flat when she runs flat out or is hunted
    this.ear += (clamp(Math.max(ss(1.8, 3.0, she.v) * en, wary * .75, this.fly * .8)) - this.ear) * k(8); for (const i of [0, 1]) { if (Math.random() < dt * .35) this.twitch[i] = 1; this.twitch[i] *= Math.exp(-dt * 11); const s = i ? -1 : 1, Q = M.mul(Rh, M.mul(M.rot([0, 1, 0], -this.ear * 1.05 - .05), M.mul(M.rot([1, 0, 0], -s * (.10 + this.ear * .25)), M.rot([0, 0, 1], s * (.35 * this.twitch[i] - .15 * this.ear))))), j = [J.ear[0], s * J.ear[1], J.ear[2]]; this.put(u, 16 + i, Q, j, V.add(hj, M.app(Rh, V.sub(j, J.head)))); }
    this.blinkT -= dt; if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 4; this.lids = this.blinkT < .13 ? Math.sin(this.blinkT / .13 * Math.PI) : 0;
    // tail: a chain of springs towards the shape of the moment, softer and later towards its tip
    const g = wrap(she.phase) * TAU, q = V.unit(V.sub(P, C)), base = M.app(R.pelvis, V.sub(J.tail, J.pelvis)); let p = V.add(P, base); const bk = V.mul(h, -1); let turn = 0; if (this.f0 && dt > 0) turn = clamp(Math.asin(clamp(V.dot(V.cross(this.f0, h), n), -1, 1)) / dt, -9, 9); this.f0 = h;
    const slope = Math.asin(clamp(V.dot(q, n), -1, 1)), aside = .55 * (1 - en) * (1 - this.fly) * (1 - .35 * this.sit);
    for (let i = 0; i < SEG; i++) {
      const s = (i + 1) / SEG, calm = 1 - en, want = (mix(mix(T_RUN[i], T_IDLE[i], calm * (1 - this.sit)), T_SIT[i], this.sit) * (1 - this.fly) + T_AIR[i] * this.fly) * D + slope * (1 - s) * .5 * en + (7 * Math.sin(g - i * .55 + .6) * en * fast + 2.5 * Math.sin(this.t * 1.3 - i * .35) * calm) * D * s - this.fly * clamp(she.vel[2] * .16, -.5, .35) * s;
      const w = -turn * .055 * s + aside * ss(0, .6, s) + (.10 * Math.sin(this.t * .9 - i * .3) * calm + .10 * Math.sin(g * .5 - i * .4) * en * (1 - fast)) * s, om = mix(26, 13, s), h2 = Math.min(dt, .03);
      this.va[i] += ((want - this.ta[i]) * om * om - this.va[i] * om * 1.15) * h2; this.ta[i] += this.va[i] * h2; this.vw[i] += ((w - this.tw[i]) * om * om - this.vw[i] * om * 1.15) * h2; this.tw[i] += this.vw[i] * h2;
      const c = Math.cos(this.ta[i]), sn = Math.sin(this.ta[i]), cw = Math.cos(this.tw[i]), sw = Math.sin(this.tw[i]); let dir = V.unit(V.add(V.add(V.mul(bk, c * cw), V.mul(n, sn)), V.mul(this.l, c * sw + sn * sw * .5)));
      const e = V.mad(p, dir, TL), sk = S.field(e, 1); if (sk < .016) dir = V.unit(V.mad(dir, S.grad(e, .012, 1), (.016 - sk) / TL)); const X = V.mul(dir, -1), up = V.perp(V.add(V.mul(n, c), V.mul(bk, -sn)), X), B = M.cols(X, V.cross(up, X), up); this.put(u, 5 + i, B, [J.tail[0] - i * TL, 0, J.tail[2]], p); p = V.mad(p, dir, TL);
    }
    this.end = p; this.legs(she, dt);
  }

  // hind legs: feet set down where the bark is, in time with the forepaws: crosswise at a walk, together and ahead of them at a bound
  legs(she, dt) {
    const { R, P, n, h, l } = this, run = she.mode === 'run' && this.fly < .5, fast = she.fast || 0, moving = run && she.en > .05, duty = mix(.62, .30, fast), stride = she.stride || .14;
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, ft = this.foot[i], hip = V.add(P, M.app(R.pelvis, V.sub([J.hip[0], s * J.hip[1], J.hip[2]], J.pelvis))), ph = wrap(she.phase - mix(i ? .06 : .56, .43 + i * .055, fast)), dir = she.dirM && she.en > .1 ? she.dirM : h, wide = mix(.024, .028, fast) + .006 * this.sit;
      const spot = d => { const q = V.mad(V.mad(V.mad(V.mad(P, h, .012), dir, d), l, s * wide), n, -.034); return S.foot(q, she.kind === 'ground' || she.kind === 'log' ? undefined : she.kind, she.tube); }, plant = q => { ft.p = q[0]; ft.n = q[1]; };
      const travel = Math.min(stride * duty, .125), home = mix(.012, .040, this.sit); if (!ft.p) { plant(spot(home)); ft.a = ft.p; ft.an = ft.n; }
      if (moving) {
        if (ph >= duty) ft.early = 0; if (ph < duty && !ft.early) { if (ft.st === 'stance' && V.dot(V.sub(ft.p, hip), dir) < 0 && V.dist(hip, ft.p) > (THIGH + SHIN) * 1.04 + FOOT * .55) { ft.early = 1; ft.st = 'swing'; ft.from = ph; ft.a = [...ft.p]; ft.an = ft.n; } else if (ft.st !== 'stance') { plant(spot(travel * .52)); ft.st = 'stance'; ft.q = 1; } ft.lift = mix(.18, 1.05, ss(.25, 1, ph / duty)) * mix(.6, 1, fast) + .1; }
        if (ph >= duty || ft.early) { if (ft.st !== 'swing') { ft.st = 'swing'; ft.from = ph; ft.a = [...ft.p]; ft.an = ft.n; } ft.q = clamp((ph - ft.from) / (1 - ft.from)); plant(spot(travel * .52 + (1 - ph) * stride * .92)); ft.lift = mix(1.15, .25, ss(.3, .95, ft.q)); }
      } else if (run) { const w = spot(home); if (ft.st !== 'rest') { ft.a = [...ft.p]; ft.an = ft.n; ft.st = 'rest'; ft.q = 0; plant(w); } else if (V.dist(w[0], ft.p) > .032 && ft.q >= 1) { ft.a = [...ft.p]; ft.an = ft.n; ft.q = 0; plant(w); } ft.q = Math.min(1, ft.q + dt / .14); ft.lift += (.12 - ft.lift) * damp(dt, 12); }
      else ft.st = 'air';
      const e = ft.st === 'stance' ? 1 : ss(0, .92, ft.q), nf = V.unit(V.lerp(ft.an, ft.n, e)), up = ft.st === 'stance' ? 0 : Math.min(mix(.014, .030, fast), .32 * V.dist(ft.a, ft.p) + .002) * Math.sin(Math.PI * ft.q); let c = V.mad(ft.st === 'stance' ? ft.p : V.lerp(ft.a, ft.p, e), nf, .0045 + up), toe = V.perp(V.mad(h, l, s * .16), nf), nn = nf, lift = ft.lift;
      const air = she.mode === 'run' ? ss(.45, 1, this.fly) : this.fly;
      if (air > .01) {                                    // in the air: kicked out behind, then drawn in under her for the landing
        const q = this.near(she), x = this.x, z = M.col(R.pelvis, 2), back = V.add(hip, V.add(V.add(V.mul(x, -.086), V.mul(z, -.020)), V.mul(l, s * .006))), under = V.add(hip, V.add(V.add(V.mul(x, .034), V.mul(z, -.052)), V.mul(l, s * .010))), a = V.lerp(back, under, q), td = V.unit(V.lerp(V.mad(V.mul(x, -.9), z, -.35), V.mad(x, z, .15), q)); c = V.lerp(c, a, air); toe = V.unit(V.lerp(toe, td, air)); nn = V.perp(V.lerp(nf, z, air), toe); lift = mix(lift, .25, air); if (!run) { ft.p = c; ft.a = c; ft.n = ft.an = n; }
      }
      // heel up as far as the leg needs, then thigh and shin
      let A; for (let j = 0; j < 7; j++) { A = V.mad(V.mad(c, toe, -FOOT * Math.cos(lift)), nn, FOOT * Math.sin(lift)); if (V.dist(hip, A) < (THIGH + SHIN) * .985 || lift > 1.45) break; lift += .16; } const reach = THIGH + SHIN, d0 = V.dist(hip, A); if (d0 > reach * 1.08) { const pull = V.mul(V.unit(V.sub(hip, A)), d0 - reach * 1.08); A = V.add(A, pull); c = V.add(c, pull); ft.drag = d0 - reach * 1.08; } else ft.drag = 0;
      const d = V.sub(A, hip), L = V.len(d), kk = Math.max(1, L / (reach * .985)), a1 = THIGH * kk, a2 = SHIN * kk, L2 = clamp(L, Math.abs(a1 - a2) + 1e-4, a1 + a2 - 1e-4), w = V.mul(d, 1 / (L + 1e-9)), m = (a1 * a1 - a2 * a2 + L2 * L2) / (2 * L2), hh = Math.sqrt(Math.max(0, a1 * a1 - m * m)), pole = V.add(V.add(V.mul(this.x, 1), V.mul(l, s * .34)), V.mul(M.col(R.pelvis, 2), -.55)), K = V.mad(V.mad(hip, w, m), V.unit(V.mad(pole, w, -V.dot(pole, w))), hh);
      this.bone(i * 4, 'hip', 'knee', hip, K, V.mad(this.l, this.x, .1), s); this.bone(i * 4 + 1, 'knee', 'ankle', K, A, this.l, s); this.bone(i * 4 + 2, 'ankle', 'ball', A, c, V.cross(nn, toe), s); this.bone(i * 4 + 3, 'ball', 'tip', c, V.mad(c, toe, len('ball', 'tip')), V.cross(nn, toe), s); ft.K = K; ft.A = A; ft.c = c; ft.hip = hip;
    }
  }
  bone(b, from, to, p, q, left, s) {                           // turns and stretches one resting bone onto the line p-q; left: her left, which keeps it from rolling
    const j0 = [J[from][0], J[from][1] * s, J[from][2]], j1 = [J[to][0], J[to][1] * s, J[to][2]], a = V.sub(j1, j0), d = V.sub(q, p), la = V.len(a), ld = V.len(d), fr = (x, y) => { const X = V.unit(x), Y = V.perp(y, X); return M.cols(X, Y, V.cross(X, Y)); }, Q = M.mul(M.mul(fr(d, left), M.T(fr(a, [0, 1, 0]))), stretch(V.mul(a, 1 / la), ld / la)); this.put(this.leg, b, Q, j0, p);
  }
}
