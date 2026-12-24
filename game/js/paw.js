// Forelimbs: bones, finger poses and arm solving ported from src/pawpose.py; skin and coat are bent on the graphics card.
import * as G from './gl.js';
import { gl } from './gl.js';
import { P, W } from './world.js';
import { V, M, D, clamp, ss, mix } from './math.js';

const UPPER = .042, FORE = .050;
const FLEX = { land: [[-4, 14, 12], [-4, 14, 12], [-4, 14, 12], [-4, 14, 12]], press: [[-10, 22, 20], [-10, 22, 20], [-10, 22, 20], [-10, 22, 20]], reach: [[-14, 6, 6], [-16, 5, 5], [-15, 6, 5], [-12, 8, 6]], tuck: [[30, 42, 26], [30, 42, 26], [30, 42, 26], [30, 42, 26]], relax: [[12, 24, 16], [12, 24, 16], [12, 24, 16], [12, 24, 16]], grip: [[34, 40, 34], [40, 44, 34], [40, 44, 34], [34, 40, 32]], hook: [[4, 30, 34], [4, 30, 34], [4, 30, 34], [4, 30, 34]] };
const SPLAY = { land: [5, 1.5, -2, -7], press: [7, 2, -3, -9], reach: [11, 3, -4, -14], tuck: [-4, -1, 1, 5], relax: [0, 0, 0, 0], grip: [3, 1, -1, -4], hook: [4, 1, -2, -6] };
export function fingers(w) {                                   // weighted mixture of named finger poses
  let s = 1e-9; for (const k in w) s += w[k];
  const F = Array.from({ length: 4 }, () => [0, 0, 0]), S = [0, 0, 0, 0];
  for (const k in w) { const q = w[k] / s * D; for (let i = 0; i < 4; i++) { S[i] += SPLAY[k][i] * q; for (let j = 0; j < 3; j++) F[i][j] += FLEX[k][i][j] * q; } }
  return { F, S };
}
export function scapula(S, w, f, u, k = 1) {
  const d0 = V.dist(w, S), q = clamp((.090 - d0) / .060), e = k * q * q * (3 - 2 * q), T = V.mad(V.mad(S, u, .024 * e), f, -.032 * e), d = V.sub(w, T), L = V.len(d);
  return V.mad(T, d, .020 * (1 - Math.exp(-Math.max(L - .070, 0) / .035)) / (L + 1e-9));
}
export function elbow(S, w, pole) {
  const d = V.sub(w, S), L = V.len(d), k = Math.max(1, L / (.965 * (UPPER + FORE))), U = UPPER * k, F = FORE * k, L2 = Math.min(Math.max(L, Math.abs(U - F) + 1e-4), U + F - 1e-4), u = V.mul(d, 1 / (L + 1e-9)), a = (U * U - F * F + L2 * L2) / (2 * L2), h = Math.sqrt(Math.max(U * U - a * a, 0));
  return V.mad(V.mad(S, u, a), V.unit(V.mad(pole, u, -V.dot(pole, u))), h);
}
const stretch = (x, k) => { const m = M.I(); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 3 + j] += (k - 1) * x[i] * x[j]; return m; };

export class Paw {
  constructor(A, side) {
    this.side = side; const f = (k, i) => { const a = A[k].f; return [a[i * 3], a[i * 3 + 1] * side, a[i * 3 + 2]]; };
    this.H = Array.from({ length: 18 }, (_, i) => f('H', i)); this.T = Array.from({ length: 18 }, (_, i) => f('T', i)); this.par = Array.from(A.par.raw, v => v - 1); this.u = new Float32Array(18 * 12);
  }
  // p: { w wrist, x forward along the hand, z back of the hand, e elbow, h shoulder, F, S }
  pose(p) {
    const y = V.unit(V.cross(p.z, p.x)), R = M.cols(p.x, y, V.cross(p.x, y)), A = [], t = [], x0 = V.sub(this.T[0], this.H[0]), x7 = V.sub(this.T[17], this.H[17]), l0 = V.len(x0), l7 = V.len(x7), u0 = V.mul(x0, 1 / l0), u7 = V.mul(x7, 1 / l7), we = V.sub(p.w, p.e);
    const Q = M.mul(M.arc(M.app(R, u0), V.unit(we)), R); A[0] = M.mul(Q, stretch(u0, V.len(we) / l0)); t[0] = V.sub(p.w, M.app(A[0], this.T[0]));
    const eh = V.sub(p.h, p.e), Q7 = M.mul(M.arc(M.app(Q, u7), V.unit(eh)), Q); A[17] = M.mul(Q7, stretch(u7, V.len(eh) / l7)); t[17] = V.sub(p.e, M.app(A[17], this.H[17]));
    for (let i = 0; i < 4; i++) {
      A[1 + i] = R; t[1 + i] = p.w;
      for (let j = 0; j < 3; j++) {
        const b = 5 + 3 * i + j, q = this.par[b], d = V.sub(this.T[b], this.H[b]); let L = M.rot(V.cross([0, 0, 1], d), p.F[i][j]); if (!j) L = M.mul(M.rot([0, 0, 1], p.S[i] * this.side), L);
        A[b] = M.mul(A[q], L); t[b] = V.sub(V.add(M.app(A[q], this.H[b]), t[q]), M.app(A[b], this.H[b]));
      }
    }
    for (let b = 0; b < 18; b++) for (let r = 0; r < 3; r++) { const k = b * 12 + r * 4; this.u[k] = A[b][r * 3]; this.u[k + 1] = A[b][r * 3 + 1]; this.u[k + 2] = A[b][r * 3 + 2]; this.u[k + 3] = t[b][r]; }
  }
}

let skin, claw, fur, nHair;
export function build(A) {
  const nrm = (v, f, w) => { const n = new Float32Array(v.length); for (let i = 0; i < f.length; i += 3) { const [a, b, c] = [f[i] * 3, f[i + 1] * 3, f[i + 2] * 3], N = V.cross([v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]]); for (const k of [a, b, c]) { n[k] += N[0]; n[k + 1] += N[1]; n[k + 2] += N[2]; } } const m = v.length / 3, o = new Int8Array(m * 4); for (let i = 0; i < m; i++) { const l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1; for (let d = 0; d < 3; d++) o[i * 4 + d] = n[i * 3 + d] / l * 127; o[i * 4 + 3] = w ? w[i] / 2 : 0; } return o; };
  skin = G.vao({ aPos: [A.v.f, 3], aNrm: [nrm(A.v.f, A.f.raw), 4, true], aB: [A.wi.raw, 4], aC: [A.ww.raw, 4] }, G.indexBuffer(A.f.raw));
  const n = A.cb.raw.length, B = new Uint8Array(n * 4), C = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { B[i * 4] = A.cb.raw[i]; C[i * 4] = 255; }
  claw = G.vao({ aPos: [A.cv.f, 3], aNrm: [nrm(A.cv.f, A.cf.raw, A.cc.raw), 4, true], aB: [B, 4], aC: [C, 4] }, G.indexBuffer(A.cf.raw));
  const m = nHair = A.h_x.raw.length, o = A.h_o, od = o.f, h = [0, 1, 2].map(k => { const a = new Float32Array(m * 3); for (let i = 0; i < m; i++) for (let d = 0; d < 3; d++) a[i * 3 + d] = od[i * 9 + k * 3 + d]; return a; });
  const N = new Int8Array(m * 4), hb = new Uint8Array(m * 4), hu = new Float32Array(m * 2), hn = A.h_n.raw, b = A.h_b.raw, x = A.h_x.f;
  for (let i = 0; i < m; i++) { N.set([hn[i * 3], hn[i * 3 + 1], hn[i * 3 + 2], 0], i * 4); hb.set([b[i * 3], b[i * 3 + 1], b[i * 3 + 2], A.h_z.raw[i]], i * 4); hu[i * 2] = x[i]; hu[i * 2 + 1] = A.h_h.raw[i] / 170; }
  fur = G.vao({ aPos: [A.h_r.f, 3, 0, 1], aTan: [h[0], 3, 0, 1], aDat: [h[1], 3, 0, 1], aC: [h[2], 3, 0, 1], aNrm: [N, 4, true, 1], aB: [hb, 4, 0, 1], aUv: [hu, 2, 0, 1] });
}
export function shadow(L, pass) {
  P.skinS.use({ uPass: pass, uClaw: 0 });
  for (const p of L) { P.skinS.set({ uBone: p.u, uSide: p.side }); gl.bindVertexArray(skin.id); gl.drawElements(gl.TRIANGLES, skin.index.n, skin.index.type, 0); }
}
export function draw(L, share, bib, red = 0) {
  for (const p of L) {
    P.skin.use({ uPass: 0, uBone: p.u, uSide: p.side, uClaw: 0, uNear: .030, uSelf: 0 }); gl.bindVertexArray(skin.id); gl.drawElements(gl.TRIANGLES, skin.index.n, skin.index.type, 0);
    P.skin.set({ uClaw: 1 }); gl.bindVertexArray(claw.id); gl.drawElements(gl.TRIANGLES, claw.index.n, claw.index.type, 0);
    P.fur.use({ uPass: 0, uBone: p.u, uSide: p.side, uWide: Math.sqrt(1 / share), uBib: bib, uNear: .030, uSelf: 0, uRed: red }); gl.bindVertexArray(fur.id); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 8, Math.round(nHair * share)); W.tris += 6 * nHair * share;
  }
}
