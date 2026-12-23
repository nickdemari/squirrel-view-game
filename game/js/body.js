// The rest of her, seen when she looks round or down: chest, back, haunches and tail, in the same coat as her arms.
// Rest pose in the eye's frame (ahead, left, up); proportions follow src/extras.py, where the body only cast a shadow.
import * as G from './gl.js';
import { gl } from './gl.js';
import { P, W } from './world.js';
import * as S from './surfaces.js';
import { V, M, D, clamp, mix, ss, damp, rng } from './math.js';

const SEG = 11, TL = .0175, CHEST = [-.012, 0, -.052], RUMP = [-.150, 0, -.045], TAIL = [-.168, 0, -.040];
const X0 = V.unit(V.sub(CHEST, RUMP)), Z0 = V.perp([0, 0, 1], X0), REST = M.T(M.cols(X0, V.cross(Z0, X0), Z0));
// centre, radii, hairs, their length, how far they lie back
const PARTS = [[[-.014, 0, -.053], [.027, .0235, .018], 11000, .0085, .95], [[-.078, 0, -.047], [.070, .0275, .0250], 15500, .0098, 1.25], [[-.134, 0, -.049], [.037, .0335, .0285], 9500, .0112, 1.10]];
const SIT = [48, 64, 80, 94, 104, 110, 108, 98, 80, 58, 36], RUN = [30, 28, 22, 15, 8, 3, 0, -2, -3, -3, -2];

export class Body {
  constructor() {
    const g = rng(23), n1 = () => (g() + g() + g() - 1.5) * 1.15, H = { r: [], a: [], b: [], c: [], n: [], k: [], h: [] };
    const hair = (p, q, len, nr, b0, b1, w, hx) => {
      for (const [o, t] of [['a', .33], ['b', .66], ['c', 1]]) H[o].push(q[0] * len * t, q[1] * len * t, q[2] * len * t - .16 * len * t * t);
      H.r.push(...p); H.n.push(nr[0] * 127, nr[1] * 127, nr[2] * 127, 0); H.k.push(b0, b1, w * 255, clamp(nr[2] * 127.5 + 127.5, 0, 255)); H.h.push(hx, g() < .06 ? 1.4 : clamp(.62 * g() + .38 * g()));
    };
    const len = SEG * TL;                                      // the tail first: it alone casts its shadow hair by hair
    for (let i = 0; i < 17000; i++) {
      const s = g() ** .92, x = TAIL[0] - s * len, a = g() * 6.2832, rd = [0, Math.cos(a), Math.sin(a)], r = mix(.0068, .0028, s), z = s * SEG - .5, j = clamp(Math.floor(z), 0, SEG - 1), q = V.unit([-1.0 + n1() * .14, rd[1] * .92 + n1() * .16, rd[2] * .92 + n1() * .16]);
      hair([x, rd[1] * r, TAIL[2] + rd[2] * r], q, (.017 + .016 * Math.sin(Math.PI * clamp(s * .80 + .16))) * (.72 + .36 * g()), rd, 2 + j, 2 + Math.min(j + 1, SEG - 1), 1 - clamp(z - j), -.07);
    }
    this.tailHairs = H.h.length / 2;
    for (const [c, r, n, L, lie] of PARTS) for (let i = 0; i < n; i++) {
      const z = g() * 2 - 1, a = g() * 6.2832, w = Math.sqrt(1 - z * z), d = [w * Math.cos(a), w * Math.sin(a), z], p = [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]], N = V.unit([d[0] / r[0], d[1] / r[1], d[2] / r[2]]);
      if (PARTS.some(([e, f]) => e !== c && ((p[0] - e[0]) / f[0]) ** 2 + ((p[1] - e[1]) / f[1]) ** 2 + ((p[2] - e[2]) / f[2]) ** 2 < .90)) continue;
      const back = [-lie * (1 - N[0] * N[0]), lie * N[0] * N[1], lie * N[0] * N[2]];      // combed back along the skin
      hair(p, V.unit([N[0] * .50 + back[0] + n1() * .2, N[1] * .50 + back[1] + n1() * .2, N[2] * .50 + back[2] + .04 + n1() * .2]), L * (.66 + .5 * g()), N, 0, 0, 1, -.07);
    }
    const f32 = a => new Float32Array(a); this.n = H.h.length / 2;
    this.fur = G.vao({ aPos: [f32(H.r), 3, 0, 1], aTan: [f32(H.a), 3, 0, 1], aDat: [f32(H.b), 3, 0, 1], aC: [f32(H.c), 3, 0, 1], aNrm: [new Int8Array(H.n), 4, true, 1], aB: [new Uint8Array(H.k), 4, 0, 1], aUv: [f32(H.h), 2, 0, 1] });
    const v = [], nr = [], b = [], w = [], f = [], ring = (m, n) => { const o = v.length / 3; for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) { const x = o + i * m + j, y = o + i * m + (j + 1) % m; f.push(x, y, y + m, x, y + m, x + m); } };
    for (const [c, r] of PARTS) { ring(28, 17); for (let i = 0; i <= 16; i++) for (let j = 0; j < 28; j++) { const a = Math.PI * i / 16, e = j / 28 * 6.2832, d = [Math.cos(a), Math.sin(a) * Math.cos(e), Math.sin(a) * Math.sin(e)]; v.push(c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]); const q = V.unit([d[0] / r[0], d[1] / r[1], d[2] / r[2]]); nr.push(q[0] * 127, q[1] * 127, q[2] * 127, 0); b.push(0, 0, 0, 0); w.push(255, 0, 0, 0); } }
    ring(10, SEG * 2 + 1); for (let i = 0; i <= SEG * 2; i++) for (let j = 0; j < 10; j++) { const s = i / SEG / 2, e = j / 10 * 6.2832, r = mix(.0066, .0022, s), z = s * SEG - .5, k = clamp(Math.floor(z), 0, SEG - 1), u = clamp(z - k); v.push(TAIL[0] - s * len, Math.cos(e) * r, TAIL[2] + Math.sin(e) * r); nr.push(0, Math.cos(e) * 127, Math.sin(e) * 127, 0); b.push(2 + k, 2 + Math.min(k + 1, SEG - 1), 0, 0); w.push(255 * (1 - u), 255 * u, 0, 0); }
    this.skin = G.vao({ aPos: [f32(v), 3], aNrm: [new Int8Array(nr), 4, true], aB: [new Uint8Array(b), 4], aC: [new Uint8Array(w), 4] }, G.indexBuffer(new Uint16Array(f)));
    this.u = new Float32Array(18 * 12); this.off = [0, 0]; this.sway = 0; this.lift = 1; this.pts = [];
  }
  set(b, R, t) { for (let r = 0; r < 3; r++) { const k = b * 12 + r * 4; this.u[k] = R[r * 3]; this.u[k + 1] = R[r * 3 + 1]; this.u[k + 2] = R[r * 3 + 2]; this.u[k + 3] = t[r]; } }

  // the back follows whatever she is lying along; the tail trails behind it, or stands up when she sits
  pose(she, dt) {
    const { eye, f, u, r } = she.body, l = V.mul(r, -1), at = (a, b, c) => V.add(eye, V.add(V.add(V.mul(f, a), V.mul(l, b)), V.mul(u, c))), run = she.mode === 'run', h0 = at(...RUMP); let q = h0;
    if (run) for (let i = 0; i < 3; i++) q = V.mad(q, S.grad(q), clamp(.031 - S.field(q), -.02, .02));
    const d = V.sub(q, h0), k = damp(dt, 14); this.off[0] += (clamp(V.dot(d, l), -.05, .05) - this.off[0]) * k; this.off[1] += (clamp(V.dot(d, u), -.06, .06) - this.off[1]) * k;
    const C = at(...CHEST), hop = .006 * Math.sin(she.phase * 6.2832 + 1.2) * she.en * (she.fast || 0); q = at(RUMP[0], this.off[0], RUMP[2] + this.off[1] + hop);
    const x = V.unit(V.sub(C, q)), z = V.perp(u, x), R = M.mul(M.cols(x, V.cross(z, x), z), REST), t = V.sub(C, M.app(R, CHEST)); this.set(0, R, t); this.set(1, R, t);
    if (this.f0 && dt > 0) { const a = Math.asin(clamp(V.dot(V.cross(this.f0, f), u), -1, 1)) / dt; this.sway += (clamp(-a * .10, -.9, .9) - this.sway) * damp(dt, 6); } this.f0 = f;
    this.lift += ((run && she.en < .25 ? 1 : 0) - this.lift) * damp(dt, 3.5); const X = M.col(R, 0), Y = M.col(R, 1), Zz = M.col(R, 2), T = she.t; let p = V.add(M.app(R, TAIL), t); this.pts = [C, q];
    for (let i = 0; i < SEG; i++) {
      const s = (i + 1) / SEG, a = (mix(RUN[i], SIT[i], this.lift) + (run ? 5 * Math.sin(she.phase * 6.2832 - i * .55) * she.en : -10 * s) + 3 * s * Math.sin(T * 1.3 + i * .3)) * D, w = this.sway * s + .10 * s * Math.sin(T * .9 + i * .25) * this.lift, ca = Math.cos(a), dir = V.unit(V.add(V.add(V.mul(X, -ca * Math.cos(w)), V.mul(Zz, Math.sin(a))), V.mul(Y, ca * Math.sin(w))));
      const bx = V.mul(dir, -1), bz = V.perp(V.add(V.mul(Zz, ca), V.mul(X, Math.sin(a))), bx), B = M.cols(bx, V.cross(bz, bx), bz); this.set(2 + i, B, V.sub(p, M.app(B, [TAIL[0] - i * TL, 0, TAIL[2]]))); p = V.mad(p, dir, TL); if (i % 3 === 2) this.pts.push(p);
    }
  }
  seen(cam) { return this.pts.some(p => { const d = V.sub(p, cam.eye); return V.dot(d, cam.fwd) > V.len(d) * .36; }); }
  shadow(pass, share) {
    P.skinS.use({ uPass: pass, uBone: this.u, uSide: 1, uClaw: 0 }); gl.bindVertexArray(this.skin.id); gl.drawElements(gl.TRIANGLES, this.skin.index.n, this.skin.index.type, 0);
    P.furS.use({ uPass: pass, uBone: this.u, uSide: 1, uWide: 4, uNear: 0 }); gl.bindVertexArray(this.fur.id); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 8, Math.round(this.tailHairs * .4 * share));
  }
  draw(share) {
    P.skin.use({ uPass: 0, uBone: this.u, uSide: 1, uClaw: 0, uNear: .022, uSelf: .5 }); gl.bindVertexArray(this.skin.id); gl.drawElements(gl.TRIANGLES, this.skin.index.n, this.skin.index.type, 0);
    P.fur.use({ uPass: 0, uBone: this.u, uSide: 1, uWide: 1.75, uBib: 0, uNear: .026, uSelf: .5 }); gl.bindVertexArray(this.fur.id); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 8, this.n); W.tris += 6 * this.n;
  }
}
