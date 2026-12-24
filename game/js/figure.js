// Her whole body seen from outside, sculpted once at load: soft solids melted together, meshed, and covered with combed, coloured hair. pose.js moves it.
import * as G from './gl.js';
import { gl } from './gl.js';
import { P, W } from './world.js';
import { J, TL, SEG } from './pose.js';
import { V, M, D, clamp, mix, ss, rng } from './math.js';

const HS = 1.14, HC = [.0570, 0, .0330], EYE = [.0088, .0122, .0058], ER = .0051, NOSE = [.0288, 0, -.0046];      // middle of the head; eye, nose from there
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const ell = (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = Math.sqrt(a * a + b * b + d * d), e = a / r[0], f = b / r[1], g = d / r[2]; return k0 < 1e-6 ? -Math.min(...r) : k0 * (k0 - 1) / Math.sqrt(e * e + f * f + g * g); };
const cap = (x, y, z, a, b, ra, rb) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz)); return Math.hypot(px - ux * t, py - uy * t, pz - uz * t) - ra - (rb - ra) * t; };

// ---------------------------------------------------------------- the solids
function body(x, y, z) {                                       // torso, neck and head in one piece
  const w = Math.abs(y); let d = ell(x, y, z, [-.018, 0, -.003], [.043, .0215, .0255]); d = smin(d, ell(x, y, z, [-.062, 0, -.004], [.046, .0222, .0238]), .020); d = smin(d, ell(x, y, z, [-.104, 0, .001], [.037, .0245, .0270]), .020); d = smin(d, cap(x, y, z, [-.120, 0, .004], [-.143, 0, .0085], .0165, .0085), .014);
  d = smin(d, ell(x, w, z, [-.001, .0140, -.005], [.018, .0110, .0185]), .010); d = smin(d, cap(x, y, z, [.000, 0, .004], [.041, 0, .0245], .0205, .0150), .016); d = smin(d, ell(x, y, z, [.014, 0, -.005], [.018, .0145, .0165]), .014); return x > .02 ? smin(d, head(x - HC[0], y, z - HC[2]), .010) : d;
}
function head(x, y, z) {
  x /= HS; y /= HS; z /= HS; const w = Math.abs(y); let d = ell(x, y, z, [-.0040, 0, .0036], [.0198, .0166, .0158]); d = smin(d, ell(x, w, z, [.0040, .0092, -.0044], [.0120, .0086, .0096]), .007); d = smin(d, cap(x, y, z, [.0080, 0, -.0004], [.0208, 0, -.0044], .0112, .0062), .009); d = smin(d, ell(x, y, z, [.0140, 0, -.0098], [.0086, .0054, .0044]), .005); d = smin(d, ell(x, w, z, [.0190, .0034, -.0062], [.0064, .0042, .0042]), .004); d = smin(d, ell(x, w, z, [.0070, .0104, .0094], [.0080, .0044, .0036]), .005);
  d *= HS; x *= HS; y *= HS; z *= HS; const e = Math.hypot(x - EYE[0], Math.abs(y) - EYE[1] - .0010, z - EYE[2]) - ER * 1.05, h = Math.max(.0024 - Math.abs(-e - d), 0) / .0024; return Math.max(d, -e) + h * h * .0006;      // the socket
}
const jp = (k, s = 1) => [J[k][0], J[k][1] * s, J[k][2]];
function hind(x, y, z) {                                       // the left hind leg down to the ball of the foot
  let d = ell(x, y, z, [-.0985, .0235, -.0105], [.0290, .0142, .0262]); d = smin(d, cap(x, y, z, jp('hip'), jp('knee'), .0180, .0112), .010); d = smin(d, cap(x, y, z, jp('knee'), jp('ankle'), .0104, .0056), .007);
  d = smin(d, cap(x, y, z, jp('ankle'), jp('ball'), .0052, .0050), .004); const q = J.ball; return smin(d, ell(x, y, z, [q[0] + .002, q[1], q[2] + .0004], [.0085, .0066, .0042]), .004);
}

// ---------------------------------------------------------------- solids to meshes (surface nets)
function net(f, lo, hi, h) {
  const n = [0, 1, 2].map(d => Math.ceil((hi[d] - lo[d]) / h) + 1), [nx, ny, nz] = n, g = new Float32Array(nx * ny * nz), B = 4, at = (i, j, k) => (i * ny + j) * nz + k;
  for (let i = 0; i < nx; i += B) for (let j = 0; j < ny; j += B) for (let k = 0; k < nz; k += B) {
    const c = f(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h), all = Math.abs(c) < h * B * 1.6; for (let a = i; a < Math.min(i + B, nx); a++) for (let b = j; b < Math.min(j + B, ny); b++) for (let e = k; e < Math.min(k + B, nz); e++) g[at(a, b, e)] = all ? f(lo[0] + a * h, lo[1] + b * h, lo[2] + e * h) : c;
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), v = [], F = [], st = [ny * nz, nz, 1];
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    let m = 0, s = [0, 0, 0]; for (let a = 0; a < 12; a++) { const ax = a >> 2, u = a & 1, w = a >> 1 & 1, o = [0, 0, 0]; o[(ax + 1) % 3] = u; o[(ax + 2) % 3] = w; const p = at(i + o[0], j + o[1], k + o[2]), A = g[p], C = g[p + st[ax]]; if (A < 0 !== C < 0) { const t = A / (A - C); o[ax] = t; s[0] += o[0]; s[1] += o[1]; s[2] += o[2]; m++; } }
    if (m) { id[at(i, j, k)] = v.length / 3; v.push(lo[0] + (i + s[0] / m) * h, lo[1] + (j + s[1] / m) * h, lo[2] + (k + s[2] / m) * h); }
  }
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) { const p = at(i, j, k), A = g[p]; for (let ax = 0; ax < 3; ax++) { const C = g[p + st[ax]]; if (A < 0 === C < 0) continue; const u = st[(ax + 1) % 3], w = st[(ax + 2) % 3], q = [id[p], id[p - u], id[p - u - w], id[p - w]]; if (q.some(x => x < 0)) continue; A < 0 ? F.push(q[0], q[1], q[2], q[0], q[2], q[3]) : F.push(q[0], q[2], q[1], q[0], q[3], q[2]); } }
  const N = new Float32Array(v.length), e = h * .6; for (let i = 0; i < v.length; i += 3) { const [x, y, z] = [v[i], v[i + 1], v[i + 2]], a = V.unit([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]); N.set(a, i); } return { v, f: F, n: N };
}
function tube(P0, R0, m) { const v = [], n = [], f = []; P0.forEach((p, i) => { const T = V.unit(V.sub(P0[Math.min(i + 1, P0.length - 1)], P0[Math.max(i - 1, 0)])), A = V.perp([0, 1, .01], T), B = V.cross(T, A); for (let j = 0; j < m; j++) { const a = j / m * 6.2832, d = V.add(V.mul(A, Math.cos(a)), V.mul(B, Math.sin(a))); v.push(...V.mad(p, d, R0[i])); n.push(...d); if (i < P0.length - 1) { const o = i * m + j, q = i * m + (j + 1) % m; f.push(o, q, q + m, o, q + m, o + m); } } }); return { v, n: Float32Array.from(n), f }; }
function ball(c, r, a, b) { const v = [], n = [], f = []; for (let i = 0; i <= a; i++) for (let j = 0; j < b; j++) { const t = Math.PI * i / a, q = j / b * 6.2832, d = [Math.cos(t), Math.sin(t) * Math.cos(q), Math.sin(t) * Math.sin(q)]; v.push(c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]); n.push(...V.unit([d[0] / r[0], d[1] / r[1], d[2] / r[2]])); if (i < a) { const o = i * b + j, k = i * b + (j + 1) % b; f.push(o, k, k + b, o, k + b, o + b); } } return { v, n: Float32Array.from(n), f }; }

// ---------------------------------------------------------------- which bones a point hangs on: [bone, bone, share of the first]
const KNOT = [[-.110, 2], [-.056, 1], [-.010, 0], [.022, 3], [.046, 4]];
function spine(p) { const s = p[0] < .006 ? p[0] : .022 + (p[0] - .022) * .85 + (p[2] - .016) * .53 * ss(.006, .022, p[0]); for (let i = 0; i < 4; i++) if (s < KNOT[i + 1][0] || i === 3) { const t = ss(KNOT[i][0], KNOT[i + 1][0], s); return [KNOT[i][1], KNOT[i + 1][1], 1 - t]; } }
function limb(p, s) {                                          // thigh, shin, foot, toes: by whose flesh the point lies on, not by the nearest bone, which in the folded leg is often another
  const o = s > 0 ? 0 : 4, x = p[0], y = p[1] * s, z = p[2], thigh = Math.min(ell(x, y, z, [-.0985, .0235, -.0105], [.0290, .0142, .0262]), cap(x, y, z, jp('hip'), jp('knee'), .0180, .0112)), shin = cap(x, y, z, jp('knee'), jp('ankle'), .0104, .0056), foot = cap(x, y, z, jp('ankle'), jp('ball'), .0052, .0050), f = ss(-.0035, .0035, Math.min(thigh, shin) - foot);
  return f > .001 ? [o + 1, o + 2, 1 - f] : [o, o + 1, 1 - ss(-.0050, .0050, thigh - shin)];
}

// ---------------------------------------------------------------- colours of the coat
const RED = [.158, .050, .0135], DEEP = [.110, .034, .0105], PALE = [.47, .40, .30], GREY = [.150, .082, .044], TUFT = [.0125, .0062, .0042], TAIL = [.108, .031, .0088], FOOT = [.150, .062, .024];
const mixc = (a, b, k) => [0, 1, 2].map(i => mix(a[i], b[i], clamp(k))), pack = c => { const q = c.map(v => Math.round(clamp(Math.sqrt(v)) * 255)); return (q[0] << 16 | q[1] << 8 | q[2]) >>> 0; };

export class Figure {
  constructor() {
    const g = rng(31), n1 = () => (g() + g() + g() - 1.5) * 1.15, eyeAt = s => [HC[0] + EYE[0], s * EYE[1], HC[2] + EYE[2]], nose = V.add(HC, NOSE);
    const H = () => ({ r: [], a: [], b: [], c: [], n: [], k: [], h: [], q: [] }), top = H(), low = H();
    // one hair: root, way it points (not normalised: longer = flatter), length, skin normal, bones, colour, bend towards the ground
    const hair = (o, p, dir, len, nr, w, col, droop = .16, hue = g()) => { const q = V.unit(dir); for (const [k, t] of [['a', .33], ['b', .66], ['c', 1]]) o[k].push(q[0] * len * t, q[1] * len * t, q[2] * len * t - droop * len * t * t); o.r.push(...p); o.n.push(nr[0] * 127, nr[1] * 127, nr[2] * 127, 0); o.k.push(w[0], w[1], w[2] * 255, 128); o.h.push(0, hue); o.q.push(pack(col.map(v => v * (.80 + .42 * g())))); };
    const scatter = (m, count, f) => { const F = m.f, v = m.v, cum = new Float64Array(F.length / 3); let s = 0; for (let i = 0; i < F.length; i += 3) { const a = F[i] * 3, b = F[i + 1] * 3, c = F[i + 2] * 3; s += V.len(V.cross([v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]])); cum[i / 3] = s; } for (let k = 0; k < count; k++) { const x = g() * s; let lo = 0, hi = cum.length - 1; while (lo < hi) { const q = lo + hi >> 1; cum[q] < x ? lo = q + 1 : hi = q; } let u = g(), w = g(); if (u + w > 1) { u = 1 - u; w = 1 - w; } const T = [F[lo * 3] * 3, F[lo * 3 + 1] * 3, F[lo * 3 + 2] * 3], mixv = A => [0, 1, 2].map(d => A[T[0] + d] * (1 - u - w) + A[T[1] + d] * u + A[T[2] + d] * w); f(mixv(v), V.unit(mixv(m.n))); } };
    const meshes = { top: [], low: [], gloss: [] }, tone = (p, n) => { const under = ss(-.10, -.55, n[2] + .25 * ss(.02, .05, p[0])) * ss(.020, .012, Math.abs(p[1])); return under; };

    // torso, neck, head
    const B = net(body, [-.158, -.036, -.036], [.092, .036, .060], .0017), coatOf = (p, n) => {
      const q = V.sub(p, HC), w = [q[0], Math.abs(q[1]), q[2]], inHead = ss(-.020, -.008, q[0] * .9 + q[2] * .35), dn = V.dist(p, nose), de = Math.hypot(w[0] - EYE[0], w[1] - EYE[1], w[2] - EYE[2]), wob = (Math.sin(p[0] * 310 + p[1] * 190) + Math.sin(p[0] * 170 - p[2] * 260)) * .035, low_ = ss(.02, -.42, n[2] + wob + .10 * inHead);
      let c = mixc(RED, DEEP, .75 * ss(.55, 1, n[2]) * (1 - inHead * .6)); c = mixc(c, GREY, .45 * ss(.35, -.05, n[2]) * (1 - inHead)); c = mixc(c, PALE, low_);
      const cheek = ss(.012, .004, Math.hypot(w[0] - .004, w[2] + .0045)) * inHead; c = mixc(c, mixc(GREY, PALE, .22), cheek * .7 * (1 - low_)); const muzzle = ss(.012, .004, dn); c = mixc(c, mixc(GREY, PALE, .35), muzzle * .8 * ss(.2, -.4, n[2])); c = mixc(c, mixc(PALE, RED, .25), ss(.0092, .0070, de) * .75); return { c, inHead, dn, de, low: low_ };
    };
    { const wt = new Float32Array(B.v.length / 3); for (let i = 0; i < wt.length; i++) { const p = B.v.slice(i * 3, i * 3 + 3), n = B.n.subarray(i * 3, i * 3 + 3); wt[i] = coatOf(p, n).low; } meshes.top.push({ ...B, tone: wt, w: p => spine(p) }); }
    scatter(B, 46000, (p, n) => {
      const k = coatOf(p, n); if (k.de < ER * 1.10 || k.dn < .0040) return; if (k.inHead < .5 && p[0] < -.128 && g() < .4) return; const s = Math.sign(p[1]) || 1; if (k.inHead > .5 && Math.hypot(p[0] - J.ear[0], Math.abs(p[1]) - J.ear[1], p[2] - J.ear[2]) < .0055 && g() < .6) return;
      const flow = V.unit(V.lerp([-1, .10 * s * ss(0, .015, Math.abs(p[1])), -.16 * ss(.7, -.2, n[2])], V.sub(p, V.add(nose, [.006, 0, 0])), k.inHead)), ey = V.sub(p, eyeAt(s)), aw = ss(.0125, .0056, k.de); let d = V.add(flow, V.mul(V.unit(ey), aw * .8)); d = V.perp(d, n); const lay = mix(1.25, 1.9, k.inHead);
      let len = mix(mix(.0100, .0118, ss(-.08, -.125, p[0])), mix(.0011, .0052, ss(.004, .032, k.dn)), k.inHead); len *= mix(1, .36, aw) * mix(1, .92, k.low) * (.72 + .42 * g()); if (k.inHead < .5 && k.low > .5 && p[0] > -.01) len *= 1.12;
      hair(top, p, V.add(V.mul(d, lay), [n[0] + n1() * .17, n[1] + n1() * .17, n[2] + n1() * .17]), len, n, spine(p), k.c, .10);
    });
    // whiskers
    for (let i = 0; i < 26; i++) { const s = i & 1 ? 1 : -1, a = i / 26, p = [HC[0] + .0215 + .004 * (g() - .5), s * (.0072 + .001 * g()), HC[2] - .0046 - .004 * g()], w = spine(p); hair(top, p, [.10 - .75 * g(), s * (1.0 + .2 * g()), -.35 + .75 * a], .026 + .020 * g(), [0, s, 0], w, [.012, .008, .006], .16, .10); }
    // eyes and nose
    for (const s of [1, -1]) meshes.gloss.push({ ...ball(eyeAt(s), [ER, ER * .93, ER], 14, 20), w: () => [4, 4, 1], tone: s }); meshes.gloss.push({ ...ball(nose, [.0024, .0031, .0023], 8, 12), w: () => [4, 4, 1], tone: 0 });

    // ears: cupped leaves with long dark tufts
    for (const s of [1, -1]) {
      const b = [J.ear[0] - .001, s * J.ear[1], J.ear[2] - .0045], up = V.unit([-.22, s * .34, 1]), fw = V.perp([.72, s * .70, 0], up), sd = V.cross(up, fw), h = .0205, wide = v => .0084 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(v * 1.06 - .16) / .92, 2.4))) + .0004, at = (u, v) => { const x = u * wide(v), cup = -.0044 * (1 - u * u) * (1 - v * .45); return V.add(V.add(V.mad(b, up, v * h), V.mul(sd, x)), V.mul(fw, cup)); }, bone = [s > 0 ? 16 : 17, 4, 1], root = v => [bone[0], 4, ss(-.05, .22, v)];
      const v = [], nn = [], f = [], tn = [], A = 12, C = 9; for (let side = 0; side < 2; side++) for (let i = 0; i <= A; i++) for (let j = 0; j <= C; j++) { const a = i / A, u = j / C * 2 - 1, p = at(u, a), du = V.sub(at(Math.min(u + .1, 1), a), at(Math.max(u - .1, -1), a)), dv = V.sub(at(u, Math.min(a + .05, 1)), at(u, Math.max(a - .05, 0))), n = V.mul(V.unit(V.cross(du, dv)), (V.dot(V.cross(du, dv), fw) > 0 ? 1 : -1) * (side ? -1 : 1)); v.push(...V.mad(p, n, .0003)); nn.push(...n); tn.push(side ? -.25 : .12); const o = side * (A + 1) * (C + 1) + i * (C + 1) + j; if (i < A && j < C) f.push(o, o + 1, o + C + 2, o, o + C + 2, o + C + 1); }
      meshes.top.push({ v, n: Float32Array.from(nn), f, tone: Float32Array.from(tn), w: (p, i) => root(Math.floor(i % ((A + 1) * (C + 1)) / (C + 1)) / A) });
      for (let i = 0; i < 3600; i++) { const a = g() ** .85, u = (g() * 2 - 1) * .99, back = g() < .56, p = at(u, a), n = V.unit(V.add(V.mul(fw, back ? -1 : 1), V.mul(sd, u * .7 * (back ? 1 : -.4)))); hair(top, p, V.add(V.mul(up, 1.5), V.add(V.mul(n, back ? .75 : .45), [n1() * .18, n1() * .18, 0])), back ? .0046 + .0026 * a : .0040 + .0016 * (1 - a), n, root(a), back ? mixc(RED, TUFT, a * .80) : mixc(mixc(GREY, PALE, .45), RED, .35 + .3 * a), -.02); }
      for (let i = 0; i < 760; i++) { const a = .66 + .30 * Math.sqrt(g()), u = (g() * 2 - 1) * .85, p = at(u, a), n = V.unit(V.mad(V.mul(fw, -1), sd, u)); hair(top, p, V.add(V.add(V.mul(up, 1), V.mul(fw, -.18)), [n1() * .13, n1() * .13 - u * .06, n1() * .05]), (.012 + .013 * g()) * ss(.58, .92, a) + .004, V.unit(V.mad(up, sd, u * .5)), root(1), mixc(TUFT, DEEP, .25 * g()), -.05); }
    }
    // tail: long hair parted to both sides, darker towards the tip
    const L = SEG * TL, TC = [], TR = []; for (let i = 0; i <= SEG * 2; i++) { const s = i / SEG / 2; TC.push([J.tail[0] - s * L, 0, J.tail[2]]); TR.push(mix(.0072, .0022, s) * (1 - .85 * ss(.93, 1, s))); } const seg = x => { const z = (J.tail[0] - x) / TL - .5, k = clamp(Math.floor(z), 0, SEG - 1); return [5 + k, 5 + Math.min(k + 1, SEG - 1), 1 - clamp(z - k)]; };
    { const t = tube(TC, TR, 10); meshes.top.push({ ...t, tone: new Float32Array(t.v.length / 3).fill(-.25), w: p => p[0] > J.tail[0] - .002 ? [5, 2, .6] : seg(p[0]) }); }
    for (let i = 0; i < 24000; i++) { const s = g() ** .90, a = g() * 6.2832, x = J.tail[0] - s * L, rd = V.unit([0, Math.cos(a) * 1.15, Math.sin(a) * .92]), r = mix(.0070, .0022, s), full = Math.sin(Math.PI * clamp(s * .74 + .20)), c = mixc(mixc(TAIL, RED, .5 * (1 - s)), DEEP, .8 * ss(.55, 1, s)); const end = ss(.72, 1, s), tuck = 1 - .72 * end; hair(top, [x - .003 * end * g(), rd[1] * r * tuck, J.tail[2] + rd[2] * r * tuck], [-1.05 - 1.5 * end + n1() * .22, (rd[1] * (1 + .30 * full) + n1() * .20) * tuck, (rd[2] * .82 + n1() * .20) * tuck], (.0150 + .0240 * full) * (1 + .25 * end) * (.62 + .50 * g()), rd, seg(x), mixc(c, TUFT, g() < .12 ? .8 : 0), .06); }
    this.tailFrom = top.h.length / 2 - 24000;

    // hind legs, both sides
    const K = net(hind, [-.136, -.006, -.072], [-.060, .048, .024], .0014), toes = [[-.0050, -.0008, .0140], [-.0024, .0004, .0165], [.0006, .0004, .0165], [.0034, -.0002, .0150], [.0058, -.0014, .0105]];
    for (const s of [1, -1]) {
      const flip = a => { const o = Float32Array.from(a); for (let i = 1; i < o.length; i += 3) o[i] *= s; return o; }, ff = s > 0 ? K.f : K.f.map((_, i, a) => a[i - i % 3 + [0, 2, 1][i % 3]]), kv = Array.from(flip(K.v)), kn = flip(K.n), m = { v: kv, n: kn, f: ff }, inner = p => ss(.0150, .0100, Math.abs(p[1])) * ss(-.012, -.026, p[2]);
      meshes.low.push({ ...m, tone: Float32Array.from({ length: kv.length / 3 }, (_, i) => inner(kv.slice(i * 3, i * 3 + 3)) - .15 * ss(-.045, -.055, kv[i * 3 + 2])), w: p => limb(p, s) });
      scatter(m, 11500, (p, n) => { const q = [p[0], p[1] * s, p[2]], w = limb(p, s), b = w[0] % 4, foot = ss(-.043, -.052, p[2]) * (b > 0 ? 1 : 0), hipward = ss(.030, .012, V.dist(q, J.hip)); let to = b === 0 ? [-.55, 0, -.85] : b === 1 ? V.sub(J.ankle, J.knee) : V.sub(J.tip, J.ankle); to = V.perp(V.unit([to[0], to[1] * s, to[2]]), n); const len = mix(mix(.0088, .0050, b === 1 ? 1 : ss(-.012, -.030, p[2])), .0024, foot) * (.72 + .42 * g()), c = mixc(mixc(mixc(RED, DEEP, .25 * hipward), PALE, inner(p) * .9), FOOT, foot * .9); hair(low, p, V.add(V.mul(to, mix(1.35, 2.2, foot)), [n[0] + n1() * .16, n[1] + n1() * .16, n[2] + n1() * .16]), len, n, w, c, .10); });
      for (const [y, z, l] of toes) {                          // five toes with claws
        const a = V.add(J.ball, [.004 - Math.abs(y) * .35, y * .82, z]), P0 = [0, .35, .7, 1].map(t => [a[0] + l * t, (a[1] + y * .55 * t) * s, a[2] + .0018 * Math.sin(t * 2.6) - .0014 * t]), t = tube(P0, [.0023, .0022, .0020, .0008], 7), o = s > 0 ? 0 : 4; meshes.low.push({ ...t, tone: new Float32Array(t.v.length / 3).fill(-.35), w: () => [o + 3, o + 3, 1] });
        const e = P0[3], d = V.unit(V.sub(P0[3], P0[1])), cl = tube([V.mad(e, d, -.0010), V.add(V.mad(e, d, .0018), [0, 0, .0002]), V.add(V.mad(e, d, .0046), [0, 0, -.0014])], [.00095, .00070, .00008], 6); meshes.low.push({ ...cl, tone: new Float32Array(cl.v.length / 3).fill(-1), w: () => [o + 3, o + 3, 1] });
        for (let i = 0; i < 90; i++) { const u = g() * .82, k = Math.min(2, u / .35 | 0), p = V.lerp(P0[k], P0[k + 1], u / .35 - k), r = [n1() * .3, n1() * .9, .5 + g()], n = V.unit(r); hair(low, V.mad(p, n, .0018), [2.2, n[1] * .8, .5], .0026, n, [o + 3, o + 3, 1], mixc(FOOT, PALE, .15), .05); }
      }
    }
    this.top = this.coat(top); this.low = this.coat(low); this.skin = this.flesh(meshes.top); this.bone = this.flesh(meshes.low); this.gloss = this.flesh(meshes.gloss);
  }
  coat(H) {
    const f = a => new Float32Array(a), id = [new Uint32Array(H.q), 1, 0, 1]; G.attrs({ aId: id }); id.int = true;
    return { n: H.h.length / 2, vao: G.vao({ aPos: [f(H.r), 3, 0, 1], aTan: [f(H.a), 3, 0, 1], aDat: [f(H.b), 3, 0, 1], aC: [f(H.c), 3, 0, 1], aNrm: [new Int8Array(H.n), 4, true, 1], aB: [new Uint8Array(H.k), 4, 0, 1], aUv: [f(H.h), 2, 0, 1], aId: id }) };
  }
  flesh(list) {
    const v = [], n = [], b = [], w = [], f = []; for (const m of list) { const o = v.length / 3, k = m.v.length / 3; for (let i = 0; i < k; i++) { const p = [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]], q = m.w(p, i), t = typeof m.tone === 'number' ? m.tone : m.tone[i]; v.push(...p); n.push(m.n[i * 3] * 127, m.n[i * 3 + 1] * 127, m.n[i * 3 + 2] * 127, clamp(t, -1, 1) * 127); b.push(q[0], q[1], 0, 0); w.push(q[2] * 255, (1 - q[2]) * 255, 0, 0); } for (const i of m.f) f.push(i + o); }
    return G.vao({ aPos: [new Float32Array(v), 3], aNrm: [new Int8Array(n), 4, true], aB: [new Uint8Array(b), 4], aC: [new Uint8Array(w), 4] }, G.indexBuffer(v.length / 3 > 65535 ? new Uint32Array(f) : new Uint16Array(f)));
  }
  shadow(pose, pass) {
    P.skinS.use({ uPass: pass, uSide: 1, uClaw: 0 }); for (const [m, u] of [[this.skin, pose.u], [this.bone, pose.leg]]) { P.skinS.set({ uBone: u }); gl.bindVertexArray(m.id); gl.drawElements(gl.TRIANGLES, m.index.n, m.index.type, 0); }
    P.furS.use({ uPass: pass, uBone: pose.u, uSide: 1, uWide: 4, uNear: 0 }); gl.bindVertexArray(this.top.vao.id); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 8, this.top.n > 0 ? Math.round(this.top.n * .25) : 0);
  }
  draw(pose, share, show) {                                    // show: 1 all of her, 0 gone (the camera has moved up to her eyes)
    if (show <= .01) return; P.hide.use({ uPass: 0, uSide: 1, uClaw: 0, uKind: 0, uShow: show, uLids: pose.lids }); for (const [m, u] of [[this.skin, pose.u], [this.bone, pose.leg]]) { P.hide.set({ uBone: u }); gl.bindVertexArray(m.id); gl.drawElements(gl.TRIANGLES, m.index.n, m.index.type, 0); W.tris += m.index.n / 3; }
    P.hide.set({ uKind: 1, uBone: pose.u }); gl.bindVertexArray(this.gloss.id); gl.drawElements(gl.TRIANGLES, this.gloss.index.n, this.gloss.index.type, 0);
    P.coat.use({ uPass: 0, uSide: 1, uWide: 1.7, uBib: 0, uNear: .02, uSelf: 0, uShow: show }); for (const [m, u] of [[this.top, pose.u], [this.low, pose.leg]]) { P.coat.set({ uBone: u }); gl.bindVertexArray(m.vao.id); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 8, m.n); W.tris += 6 * m.n; W.calls++; }
  }
}
