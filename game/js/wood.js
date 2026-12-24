// Every stem and branch she can climb, recovered from the tree meshes: centre lines, radii and frames, and quick questions about them.
// Nothing here draws. The bark drawn close by (world.js) and the paws (surfaces.js) read the same numbers.
import { V, clamp, mix, ss, trunkAxis, limbAxis, limbR, landAxis, landR, NB } from './math.js';

export const REGION = { x: 4.5, y: .8, r: 16.5 };              // the wood she can roam
export const STEP = .04, THIN = .008, JOIN = 7.5;              // node spacing; where a twig gets too thin; height at which the baked bark of the two old oaks ends
const KINDS = ['oakA', 'oakB', 'oakC', 'under', 'under2'], CELL = .4, GROUP = 4;
// c: x y z r per node; f: normal of the frame, place along the tube; tubes: runs of nodes
export const F = { n: 0, c: new Float32Array(0), f: new Float32Array(0), tubes: [], trees: [], climb: new Map(), home: -2, next: -3 };

// ---------------------------------------------------------------- meshes back to centre lines
function lines(v, f) {                                         // every tube is a run of rings; its first face tells how many corners a ring has
  const n = v.length / 3, p = new Int32Array(n).map((_, i) => i), find = a => { while (p[a] !== a) a = p[a] = p[p[a]]; return a; }, first = new Map(), out = [];
  for (let i = 0; i < f.length; i += 3) { const a = find(f[i]), b = find(f[i + 1]), c = find(f[i + 2]), m = Math.min(a, b, c); p[a] = p[b] = p[c] = m; }
  for (let i = 0; i < f.length; i += 3) { const c = find(f[i]); if (!first.has(c)) first.set(c, f[i + 2] - f[i] - 1); }
  for (let i = 0; i < n;) {
    const id = find(i); let e = i; while (e < n && find(e) === id) e++; const m = first.get(id), c = [], r = [];
    if (m > 2) {
      for (let q = i; q + m <= e; q += m) { const a = [0, 0, 0]; let s = 0; for (let j = 0; j < m; j++) for (let d = 0; d < 3; d++) a[d] += v[(q + j) * 3 + d] / m; for (let j = 0; j < m; j++) s += Math.hypot(v[(q + j) * 3] - a[0], v[(q + j) * 3 + 1] - a[1], v[(q + j) * 3 + 2] - a[2]) / m; c.push(a); r.push(s); }
      out.push({ c, r, a: i, m, n0: V.sub([v[i * 3], v[i * 3 + 1], v[i * 3 + 2]], c[0]) });
    }
    i = e;
  }
  return out;
}
const mean = (rec, z, z0) => { const [nz, nt] = rec.shape, r = clamp(Math.round((z - z0) / .006), 0, nz - 1); let s = 0; for (let j = 0; j < nt; j += 8) s += rec.f[r * nt + j]; return s / Math.ceil(nt / 8); };
export const skeletons = T => Object.fromEntries(KINDS.map(k => [k, lines(T[k + '_hi_v'].f, T[k + '_hi_f'].raw)]));

const spline = (P, i, t, k) => { const a = P[Math.max(i - 1, 0)][k], b = P[i][k], c = P[i + 1][k], d = P[Math.min(i + 2, P.length - 1)][k]; return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); };
function put(out, C, R, n0, o) {                               // resamples one centre line at even steps with a frame that does not twist
  const len = [0]; for (let i = 1; i < C.length; i++) len.push(len[i - 1] + V.dist(C[i], C[i - 1])); const L = len[len.length - 1], n = Math.max(2, Math.round(L / STEP) + 1), P = []; let i = 0;
  for (let k = 0; k < n; k++) { const s = L * k / (n - 1); while (i < C.length - 2 && len[i + 1] < s) i++; const t = clamp((s - len[i]) / (len[i + 1] - len[i] || 1)); P.push([spline(C, i, t, 0), spline(C, i, t, 1), spline(C, i, t, 2), mix(R[i], R[i + 1], t)]); }
  let N = null, s = 0; const a = out.n;
  for (let k = 0; k < n; k++) {
    const T = V.unit(V.sub(P[Math.min(k + 1, n - 1)], P[Math.max(k - 1, 0)])); N = V.perp(N || (Math.abs(V.dot(V.unit(n0), T)) < .95 ? n0 : Math.abs(T[2]) < .9 ? [0, 0, 1] : [1, 0, 0]), T); if (k) s += V.dist(P[k], P[k - 1]);
    out.c.push(...P[k]); out.f.push(...N, s); out.n++;
  }
  const mid = P[n >> 1], T = V.unit(V.sub(P[n - 1], P[0])), t = { id: out.tubes.length, a, b: out.n - 1, len: s, r0: P[0][3], c: [mid[0], mid[1], mid[2]], rad: 0, up: Math.abs(T[2]), ...o };
  for (const q of P) t.rad = Math.max(t.rad, V.dist(q, mid) + q[3]); out.tubes.push(t); return t;
}

export function build(T, oak) {
  const S = skeletons(T), kind = T.tree_kind.raw, Mx = T.tree_M.f, fl = T.tree_flag.raw, out = { n: 0, c: [], f: [], tubes: [] }; F.trees = []; F.climb.clear(); F.skel = S;
  for (let i = 0; i < kind.length; i++) {
    const k = KINDS[kind[i]]; if (!k) continue; const m = Mx.subarray(i * 12, i * 12 + 12), sc = Math.hypot(m[0], m[4], m[8]), crown = !!fl[i * 3], nb = k === 'oakB' && !crown && Math.hypot(m[3] - NB[0], m[7] - NB[1]) < .1;
    if (Math.hypot(m[3] - REGION.x, m[7] - REGION.y) > REGION.r + (k[0] === 'o' ? 4.5 : 2)) continue;
    const at = a => [m[0] * a[0] + m[1] * a[1] + m[2] * a[2] + m[3], m[4] * a[0] + m[5] * a[1] + m[6] * a[2] + m[7], m[8] * a[0] + m[9] * a[1] + m[10] * a[2] + m[11]], dir = a => [m[0] * a[0] + m[1] * a[1] + m[2] * a[2], m[4] * a[0] + m[5] * a[1] + m[6] * a[2], m[8] * a[0] + m[9] * a[1] + m[10] * a[2]];
    const tree = { i, k, p: [m[3], m[7], m[11]], sc, tubes: [], old: crown ? 'trunk' : nb ? 'nb' : null };
    S[k].forEach((u, q) => {
      let e = 0; while (e < u.r.length && u.r[e] * sc >= THIN) e++; if (e < 2) return; let C = u.c.slice(0, e).map(at), R = u.r.slice(0, e).map(r => r * sc), n0 = dir(u.n0); const stem = q === 0;
      if (stem && tree.old) [C, R] = crown ? homeStem(C, R, mean(oak.trunk_r, JOIN, -.12)) : nbStem(C, R, oak), n0 = [1, 0, 0];
      const h = stem ? tree.old : null, id = out.tubes.length; tree.tubes.push(put(out, C, R, n0, { tree: i, stem, old: null, amp: k[0] === 'o' ? 1 : .35, hero: h, u0: h ? 0 : id * .618 % 1, v0: h ? C[0][2] + (crown ? .12 : .15) : id * 1.37 % 7 }));
    });
    let c = [0, 0, 0]; for (const t of tree.tubes) c = V.mad(c, t.c, 1 / tree.tubes.length); tree.c = c; tree.rad = Math.max(...tree.tubes.map(t => V.dist(t.c, c) + t.rad)); F.trees.push(tree); F.climb.set(i, tree); if (crown) F.home = i; if (nb) F.next = i;
  }
  // the parts with their own baked bark: known here only as places to leap to
  const old = { i: -1, tubes: [], old: 'all' }, line = (ax, rr, s0, s1, kindName) => { const C = [], R = []; for (let s = s0; s <= s1 + 1e-6; s += .05) { C.push(ax(s)); R.push(rr(s)); } old.tubes.push(put(out, C, R, [0, 0, 1], { tree: -1, stem: kindName === 'trunk' || kindName === 'nb', old: kindName, amp: 0, hero: null })); };
  line(limbAxis, limbR, .35, 4.5, 'limb'); line(landAxis, landR, .2, 3.35, 'land');
  line(z => [...trunkAxis(z), z], z => mean(oak.trunk_r, z, -.12), .25, JOIN, 'trunk'); line(z => { const c = oak.nb_c.f, r = clamp(Math.round((z + .15) / .006), 0, oak.nb_c.shape[0] - 1); return [c[r * 2], c[r * 2 + 1], z]; }, z => mean(oak.nb_r, z, -.15), .25, JOIN, 'nb');
  old.c = [5, 0, 4]; old.rad = 9; F.trees.push(old);
  F.n = out.n; F.c = Float32Array.from(out.c); F.f = Float32Array.from(out.f); F.tubes = out.tubes; F.of = new Int32Array(F.n); for (const t of F.tubes) F.of.fill(t.id, t.a, t.b + 1); index(); return F;
}
// the crown on the hollow trunk (src/stage.py, crown): its foot is led out of the trunk over a metre and a half
function homeStem(C, R, foot) {
  const j = C.findIndex(c => c[2] >= 1.6 + .98 * 7.3), z1 = C[j][2], at = (z, k) => { let i = 0; while (i < C.length - 2 && C[i + 1][2] < z) i++; const t = clamp((z - C[i][2]) / (C[i + 1][2] - C[i][2])); return k < 3 ? mix(C[i][k], C[i + 1][k], t) : mix(R[i], R[i + 1], t); }, c = [], r = [];
  for (let z = JOIN - .02; z < z1 - .05; z += .05) { const t = ss(7.5, z1 - .05, z), a = trunkAxis(z); c.push([mix(a[0], at(z, 0), t), mix(a[1], at(z, 1), t), z]); r.push(mix(foot, mix(.270 - .0065 * z, at(z, 3), t), ss(JOIN, JOIN + .8, z))); }
  return [c.concat(C.slice(j)), r.concat(R.slice(j))];
}
function nbStem(C, R, oak) {                                   // the neighbour: baked bark below the join, its own mesh above
  const c = [], r = []; for (let i = 0; i < C.length - 1; i++) for (let k = 0; k < 6; k++) { const t = k / 6, z = mix(C[i][2], C[i + 1][2], t); if (z < JOIN - .02) continue; c.push([mix(C[i][0], C[i + 1][0], t), mix(C[i][1], C[i + 1][1], t), z]); r.push(mix(R[i], R[i + 1], t)); }
  const q = oak.nb_c.f, l = oak.nb_c.shape[0] - 1; for (let i = 0; i < c.length; i++) { const k = 1 - ss(JOIN, JOIN + .9, c[i][2]); if (k > 0) { c[i][0] = mix(c[i][0], q[l * 2], k); c[i][1] = mix(c[i][1], q[l * 2 + 1], k); } } return [c, r];
}

// ---------------------------------------------------------------- a grid of short pieces, so that only what is near is ever looked at
const G = { nx: 0, ny: 0, nz: 0, o: null, l: null, x0: 0, y0: 0, z0: -.6 };
function index() {
  G.x0 = REGION.x - REGION.r - 2; G.y0 = REGION.y - REGION.r - 2; G.nx = G.ny = Math.ceil((REGION.r + 2) * 2 / CELL); G.nz = Math.ceil(21 / CELL); const N = G.nx * G.ny * G.nz, cnt = new Uint32Array(N + 1), c = F.c;
  const cells = (g, b, f) => { let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let i = g; i <= Math.min(g + GROUP, b); i++) { const x = c[i * 4], y = c[i * 4 + 1], z = c[i * 4 + 2], r = c[i * 4 + 3]; x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); }
    const q = (v, o, n) => clamp(Math.floor((v - o) / CELL), 0, n - 1); if (x1 < G.x0 || y1 < G.y0 || x0 > G.x0 + G.nx * CELL || y0 > G.y0 + G.ny * CELL) return; for (let i = q(x0, G.x0, G.nx); i <= q(x1, G.x0, G.nx); i++) for (let j = q(y0, G.y0, G.ny); j <= q(y1, G.y0, G.ny); j++) for (let k = q(z0, G.z0, G.nz); k <= q(z1, G.z0, G.nz); k++) f((i * G.ny + j) * G.nz + k); };
  const each = f => { for (const t of F.tubes) if (!t.old) for (let g = t.a; g < t.b; g += GROUP) cells(g, t.b, q => f(q, g)); };
  each(q => cnt[q + 1]++); for (let i = 0; i < N; i++) cnt[i + 1] += cnt[i]; const l = new Int32Array(cnt[N]), w = cnt.slice(); each((q, g) => { l[w[q]++] = g; }); G.o = cnt; G.l = l; mark = new Int32Array(F.n); stamp = 0; for (const s of slots) s.r = -1;
}
const slots = [0, 1, 2, 3].map(() => ({ q: [0, 0, 0], r: -1, l: new Int32Array(4096), n: 0 })); let mark = new Int32Array(0), stamp = 0;
export const REACH = .30;                                      // distances beyond this are only known to be larger
function gather(p, s) {
  const dx = p[0] - s.q[0], dy = p[1] - s.q[1], dz = p[2] - s.q[2]; if (s.r > 0 && dx * dx + dy * dy + dz * dz < .0144) return s; s.q[0] = p[0]; s.q[1] = p[1]; s.q[2] = p[2]; s.r = 1; s.n = 0; stamp++;
  const R = REACH + .13, q = (v, o, n) => clamp(Math.floor((v - o) / CELL), 0, n - 1), x0 = q(p[0] - R, G.x0, G.nx), x1 = q(p[0] + R, G.x0, G.nx), y0 = q(p[1] - R, G.y0, G.ny), y1 = q(p[1] + R, G.y0, G.ny), z0 = q(p[2] - R, G.z0, G.nz), z1 = q(p[2] + R, G.z0, G.nz);
  for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (let k = z0; k <= z1; k++) { const c = (i * G.ny + j) * G.nz + k; for (let a = G.o[c]; a < G.o[c + 1]; a++) { const g = G.l[a]; if (mark[g] !== stamp && s.n < s.l.length) { mark[g] = stamp; s.l[s.n++] = g; } } }
  s.l.subarray(0, s.n).sort(); return s;
}
// all tubes near p: Q.t ids, Q.d distances to the bark, Q.x places (node number with a fraction)
export const Q = { n: 0, t: new Int32Array(256), d: new Float64Array(256), x: new Float64Array(256) };
export function scan(p, slot = 0) {
  const s = gather(p, slots[slot]), c = F.c, px = p[0], py = p[1], pz = p[2]; Q.n = 0; let cur = -1, bd = 9, bx = 0;
  for (let k = 0; k < s.n; k++) {
    const g = s.l[k], id = F.of[g], b = Math.min(g + GROUP, F.tubes[id].b); if (id !== cur) { if (cur >= 0 && bd < REACH && Q.n < 256) { Q.t[Q.n] = cur; Q.d[Q.n] = bd; Q.x[Q.n++] = bx; } cur = id; bd = 9; }
    for (let i = g; i < b; i++) {
      const o = i * 4, ax = c[o], ay = c[o + 1], az = c[o + 2], ux = c[o + 4] - ax, uy = c[o + 5] - ay, uz = c[o + 6] - az; let t = ((px - ax) * ux + (py - ay) * uy + (pz - az) * uz) / (ux * ux + uy * uy + uz * uz + 1e-12); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const x = px - ax - ux * t, y = py - ay - uy * t, z = pz - az - uz * t, d = Math.sqrt(x * x + y * y + z * z) - c[o + 3] - (c[o + 7] - c[o + 3]) * t; if (d < bd) { bd = d; bx = i + t; }
    }
  }
  if (cur >= 0 && bd < REACH && Q.n < 256) { Q.t[Q.n] = cur; Q.d[Q.n] = bd; Q.x[Q.n++] = bx; } return Q;
}
export function closest(id, p, x0 = -1) {                      // place on one tube nearest to p; near x0 if given
  const t = F.tubes[id], c = F.c, a = x0 < 0 ? t.a : Math.max(t.a, Math.floor(x0) - 12), b = x0 < 0 ? t.b : Math.min(t.b, Math.ceil(x0) + 12); let bd = 1e9, bx = a;
  for (let i = a; i < b; i++) { const o = i * 4, u = [c[o + 4] - c[o], c[o + 5] - c[o + 1], c[o + 6] - c[o + 2]], w = [p[0] - c[o], p[1] - c[o + 1], p[2] - c[o + 2]], k = clamp(V.dot(w, u) / (V.dot(u, u) + 1e-12)), d = V.len(V.mad(w, u, -k)) - c[o + 3]; if (d < bd) { bd = d; bx = i + k; } }
  return bx;
}
export function at(id, x) {                                    // centre, radius, direction, frame at a place on a tube
  const t = F.tubes[id], i = clamp(Math.floor(x), t.a, t.b - 1), k = clamp(x - i), c = F.c, f = F.f, g = (j, d) => c[clamp(j, t.a, t.b) * 4 + d], o = i * 4, C = [mix(c[o], c[o + 4], k), mix(c[o + 1], c[o + 5], k), mix(c[o + 2], c[o + 6], k)];
  const T = V.unit([0, 1, 2].map(d => mix(g(i + 1, d) - g(i - 1, d), g(i + 2, d) - g(i, d), k))), N = V.perp([mix(f[o], f[o + 4], k), mix(f[o + 1], f[o + 5], k), mix(f[o + 2], f[o + 6], k)], T); return { c: C, r: mix(c[o + 3], c[o + 7], k), T, N, B: V.cross(T, N), s: mix(f[o + 3], f[o + 7], k), end: x >= t.b - .3, start: x <= t.a + .3 };
}
