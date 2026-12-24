// What the squirrel can stand on: one smooth distance field for body and balance, and the exact relief under each paw.
import { V, M, SUN, clamp, mix, ss, groundZ, trunkAxis, limbAxis, limbR, landAxis, landR, NB } from './math.js';
import * as Wood from './wood.js';

const K = .055, TAU = Math.PI * 2;
export const S = { sag: 0, keep: -1, skip: 0 };                // sag: how far the neighbour's limb hangs under her weight; keep, skip: while she runs on tube `keep`, shoots thinner than `skip` do not trip her
let O, F, play, gz, nx, ny, logM, logI, soft, shaft;
export const relief = {};                                      // bark relief of the two old oaks, without their girth: lent to every other tree

function soften(rec, fz, ft) {                                 // mean radius over patches a paw wide
  const [nz, nt] = rec.shape, a = rec.f, mz = Math.ceil(nz / fz), mt = nt / ft, o = new Float32Array(mz * mt);
  for (let i = 0; i < mz; i++) for (let j = 0; j < mt; j++) {
    let s = 0, n = 0;
    for (let u = -fz; u < fz * 2; u += 2) for (let w = -ft; w < ft * 2; w++) { const z = i * fz + u; if (z < 0 || z >= nz) continue; s += a[z * nt + (j * ft + w + nt) % nt]; n++; }
    o[i * mt + j] = s / n;
  }
  return { o, mz, mt };
}
const polar = (t, th, z) => {                                  // bilinear on (z row, angle)
  const u = ((th / TAU) % 1 + 1) % 1 * t.mt, v = clamp(z, 0, t.mz - 1.001), i = v | 0, j = u | 0, a = v - i, b = u - j, j1 = (j + 1) % t.mt, k = i * t.mt, l = (i + 1) * t.mt;
  return (t.o[k + j % t.mt] * (1 - b) + t.o[k + j1] * b) * (1 - a) + (t.o[l + j % t.mt] * (1 - b) + t.o[l + j1] * b) * a;
};

export function build(oak, floor, trees, light) {
  O = oak; F = floor; shaft = light.shaft; Wood.build(trees, oak); play = floor.play.f; gz = floor.ground_z.f; [nx, ny] = floor.ground_z.shape;
  const full = r => ({ o: r.f, mz: r.shape[0], mt: r.shape[1] });
  soft = { trunk: soften(oak.trunk_r, 8, 8), nb: soften(oak.nb_r, 8, 8), trunkF: full(oak.trunk_r), nbF: full(oak.nb_r) };
  for (const k of ['trunk', 'nb']) { const [nz, nt] = oak[k + '_r'].shape, a = oak[k + '_r'].f, o = new Float32Array(nz * nt); for (let i = 0; i < nz; i++) for (let j = 0; j < nt; j++) o[i * nt + j] = a[i * nt + j] - polar(soft[k], j / nt * TAU, i / 8); relief[k] = { o, nz, nt }; }
  const m = floor.log_M.f;                                     // 4 x 4 row-major
  logM = { r: [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], t: [m[3], m[7], m[11]] };
  const s2 = .72 * .72; logI = M.T(logM.r).map(v => v / s2);
}
export function soil(x, y) {                                   // relief of the dressed ground, else the analytic hills
  const u = (x - play[0]) / play[4], v = (y - play[2]) / play[4];
  if (u < 0 || v < 0 || u > nx - 1.01 || v > ny - 1.01) { const a = play[0] + 6 + ((x - play[0]) % 1 + 1) % 1, b = play[2] + 1 + ((y - play[2]) % 1 + 1) % 1; return soil(a, b) - groundZ(a, b) + groundZ(x, y); }      // the relief repeats every metre
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = i * ny + j;
  return (gz[k] * (1 - b) + gz[k + 1] * b) * (1 - a) + (gz[k + ny] * (1 - b) + gz[k + ny + 1] * b) * a;
}
const nbAt = z => { const c = O.nb_c.f, u = clamp((z + .15) / .006, 0, O.nb_c.shape[0] - 1.01), i = u | 0, a = u - i; return [c[i * 2] * (1 - a) + c[i * 2 + 2] * a, c[i * 2 + 1] * (1 - a) + c[i * 2 + 3] * a]; };
export const sagAt = x => S.sag * clamp((9.95 - x) / 2.9) ** 2;

// ---------------------------------------------------------------- distances to the single bodies
const dGround = p => (p[2] - groundZ(p[0], p[1]) - .010) * .97;
const join = z => ss(Wood.JOIN - .03, Wood.JOIN + .02, z);     // from here the crown's own stem carries on
function dTrunk(p) { if (p[0] > 1.2 || p[2] > Wood.JOIN + .02) return 9; const c = trunkAxis(p[2]), x = p[0] - c[0], y = p[1] - c[1]; return (Math.hypot(x, y) - polar(soft.trunk, Math.atan2(y, x), (p[2] + .12) / .048)) * .95; }
function dNb(p) { if (p[0] < 9 || p[2] > Wood.JOIN + .02) return 9; const c = nbAt(p[2]), x = p[0] - c[0], y = p[1] - c[1]; return (Math.hypot(x, y) - polar(soft.nb, Math.atan2(y, x), (p[2] + .15) / .048)) * .95; }
function dLimb(p) { if (p[2] < 5.4 || p[0] > 5.6) return 9; const s = clamp(p[0], .15, 4.72); return V.dist(p, limbAxis(s)) - limbR(s) - .003; }
function dLand(p) { if (p[2] < 5. || p[0] < 5.6) return 9; const s = clamp(p[0] - 6.55, 0, 3.4), a = landAxis(s); a[2] += sagAt(a[0]); return V.dist(p, a) - landR(s) - .002; }
const toLog = p => M.app(logI, V.sub(p, logM.t)), fromLog = q => V.add(M.app(logM.r, q), logM.t);
function dLog(p) { if (p[2] > 1.2 || Math.abs(p[0] - 1.65) > 2 || Math.abs(p[1] - 1.1) > 2) return 9; const q = toLog(p), s = clamp(q[0] - 6.55, 0, 3.4); return (V.dist(q, landAxis(s)) - landR(s) - .002) * .72; }
const PARTS = [['ground', dGround], ['trunk', dTrunk], ['nb', dNb], ['limb', dLimb], ['land', dLand], ['log', dLog]];

// d: smooth distance to everything solid. slot: which of the remembered neighbourhoods to use (0 her body, 1 paws and looks ahead, 2 arcs)
export function field(p, slot = 0) {
  let d = 9; const q = Wood.scan(p, slot), T = Wood.F.tubes, old = PARTS_D; for (let i = 0; i < 6; i++) old[i] = PARTS[i][1](p);
  for (let i = 0; i < q.n; i++) { const t = T[q.t[i]]; let e = q.d[i]; if (S.skip > 0 && q.t[i] !== S.keep && Wood.F.c[(q.x[i] | 0) * 4 + 3] < S.skip) continue; if (t.hero) { const k = join(p[2]); if (k <= 0) continue; if (k < 1) { const j = t.hero === 'trunk' ? 1 : 2; old[j] = mix(old[j], e, k); continue; } if (t.hero === 'trunk') old[1] = 9; else old[2] = 9; } const w = Math.min(K, .010 + t.r0 * .8), h = Math.max(w - Math.abs(d - e), 0) / w; d = Math.min(d, e) - h * h * w * .25; }
  for (let i = 0; i < 6; i++) { const e = old[i], h = Math.max(K - Math.abs(d - e), 0) / K; d = Math.min(d, e) - h * h * K * .25; }
  return Math.min(d, 9);
}
// the same without the ground: what the camera must not run into
export function wood(p, slot = 3) {
  let d = 9; for (let i = 1; i < 6; i++) d = Math.min(d, PARTS[i][1](p)); const q = Wood.scan(p, slot); for (let i = 0; i < q.n; i++) { const t = Wood.F.tubes[q.t[i]]; if (Wood.F.c[(q.x[i] | 0) * 4 + 3] < S.skip || (t.hero && p[2] < Wood.JOIN)) continue; d = Math.min(d, q.d[i]); } return d;
}
const PARTS_D = new Float64Array(6);
export function grad(p, e = .012, slot = 0) {
  const g = [field([p[0] + e, p[1], p[2]], slot) - field([p[0] - e, p[1], p[2]], slot), field([p[0], p[1] + e, p[2]], slot) - field([p[0], p[1] - e, p[2]], slot), field([p[0], p[1], p[2] + e], slot) - field([p[0], p[1], p[2] - e], slot)];
  return V.unit(g);
}
// the single body closest to p: [kind, distance, tube]
export function nearest(p, slot = 0) {
  let b = 9, k = 'ground', t = -1; const high = p[2] > Wood.JOIN; for (const [n, f] of PARTS) { const d = f(p); if (d < b && !(high && (n === 'trunk' || n === 'nb'))) { b = d; k = n; } }
  const q = Wood.scan(p, slot); for (let i = 0; i < q.n; i++) { const u = Wood.F.tubes[q.t[i]]; if (q.d[i] < b && !(u.hero && !high)) { b = q.d[i]; k = u.stem ? 'stem' : 'branch'; t = q.t[i]; } } return [k, b, t];
}
// which body she is running on: the closest, unless another lies better in the way she wants to go
export function choose(p, dir, kind, tube) {
  let [k, b, t] = nearest(p); const q = Wood.scan(p, 0), dist = b; let best = t >= 0 && t === tube ? 1e9 : b * 8 - (k === kind && t === tube ? .15 : 0) - (t >= 0 || k === 'limb' || k === 'land' || k === 'log' ? 0 : .30); if (t >= 0) best = 1e9;
  for (let i = 0; i < q.n; i++) { const id = q.t[i], u = Wood.F.tubes[id]; if (q.d[i] > dist + .035 || (u.hero && p[2] < Wood.JOIN)) continue; const a = Wood.at(id, q.x[i]), al = V.dot(a.T, dir), s = q.d[i] * 8 - .35 * Math.abs(al) - (id === tube ? .15 : 0) + (a.end && al > 0 ? .4 : 0) + (a.start && al < 0 ? .3 : 0); if (s < best) { best = s; k = u.stem ? 'stem' : 'branch'; t = id; } }
  return [k, t];
}
// the upright stem she is about to brush on the ground: [distance, level direction away from it, radius]
export function stemBy(p) {
  let d = .16, c = null, r = 0; const a = dTrunk(p), b = dNb(p), q = Wood.scan(p, 0); if (a < d) { d = a; c = trunkAxis(p[2]); r = .3; } if (b < d) { d = b; c = nbAt(p[2]); r = .25; }
  for (let i = 0; i < q.n; i++) { const t = Wood.F.tubes[q.t[i]]; if (t.stem && !t.hero && q.d[i] < d) { const m = Wood.at(q.t[i], q.x[i]); d = q.d[i]; c = m.c; r = m.r; } }
  return c && [d, V.unit([p[0] - c[0], p[1] - c[1], 0]), r];
}
// the line a branch or stem follows under p: centre, radius, direction, which way is out, how level it lies, whether it ends here
export function line(p, kind, tube) {
  let c, r, T, end = 0;
  if (tube >= 0) { const x = Wood.closest(tube, p), a = Wood.at(tube, x); c = a.c; r = a.r; T = a.T; end = a.end ? 1 : 0; }
  else if (kind === 'limb') { const s = clamp(p[0], .2, 4.55); c = limbAxis(s); r = limbR(s); T = V.unit(V.sub(limbAxis(s + .02), limbAxis(s - .02))); end = s >= 4.54 ? 1 : 0; }
  else if (kind === 'land') { const s = clamp(p[0] - 6.55, .15, 3.4), ax = q => { const a = landAxis(q); a[2] += sagAt(a[0]); return a; }; c = ax(s); r = landR(s); T = V.unit(V.sub(ax(s + .02), ax(s - .02))); end = s <= .16 ? -1 : 0; }
  else if (kind === 'log') { const q = toLog(p), s = clamp(q[0] - 6.55, .1, 3.35); c = fromLog(landAxis(s)); r = landR(s) * .72; T = V.unit(M.app(logM.r, V.sub(landAxis(s + .02), landAxis(s - .02)))); }
  else return null;
  const v = V.sub(p, c), out = V.perp(v, T); return { c, r, T, out, end, lie: Math.sqrt(Math.max(0, 1 - T[2] * T[2])) };
}
// keeps her in the wood: slides her along its edge
export function bound(p, from = p) { const { x, y } = Wood.REGION, r = Math.max(Wood.REGION.r, from === p ? 0 : Math.hypot(from[0] - x, from[1] - y)), dx = p[0] - x, dy = p[1] - y, l = Math.hypot(dx, dy); if (l <= r) return false; p[0] = x + dx / l * r; p[1] = y + dy / l * r; return true; }

// ---------------------------------------------------------------- the exact place where a paw comes down near p: point, normal
const frames = {};
function ringFrame(ax, s) {                                    // same parallel frame as the limb meshes (up = +z)
  const a = ax(s - .01), b = ax(s + .01), T = V.unit(V.sub(b, a)), N = V.perp([0, 0, 1], T); return [T, N, V.cross(T, N)];
}
function onLimb(rec, sr, ax, p, x0) {
  const s = clamp(p[0] - x0, sr.f[0], sr.f[sr.f.length - 1] - .001), c = ax(s), [, N, B] = ringFrame(ax, s), v = V.sub(p, c), an = Math.atan2(V.dot(v, B), V.dot(v, N)), n = V.unit(V.add(V.mul(N, Math.cos(an)), V.mul(B, Math.sin(an))));
  const [ns, na] = rec.shape, st = (sr.f[1] - sr.f[0]), i = clamp(Math.round((s - sr.f[0]) / st), 0, ns - 1), j = ((an / TAU % 1 + 1) % 1) * na, f = rec.f; let r = 0;
  for (const dj of [0, 1]) for (const di of [-1, 0, 1]) { const q = (clamp(i + di, 0, ns - 1) * na + (Math.floor(j) + dj) % na) * 3, w = [f[q] - c[0], f[q + 1] - c[1], f[q + 2] - c[2]]; r = Math.max(r, V.dot(w, n)); }
  return [V.mad([p[0], c[1], c[2]], n, r), n];
}
export function rough(t, a, s, r) {                            // relief of borrowed bark at angle a (turns), s metres along
  const R = relief[t.hero || 'nb'], u = ((a + t.u0) % 1 + 1) % 1 * R.nt, L = 1291; let v = ((s + t.v0) / .006) % (2 * L); if (v > L) v = 2 * L - v; v = Math.min(v, R.nz - 1.001); const i = v | 0, j = u | 0, x = v - i, y = u - j, j0 = j % R.nt, j1 = (j + 1) % R.nt, k = i * R.nt, l = k + R.nt, o = R.o;
  return ((o[k + j0] * (1 - y) + o[k + j1] * y) * (1 - x) + (o[l + j0] * (1 - y) + o[l + j1] * y) * x) * t.amp * clamp(r / .17);
}
function onTube(p, id) { const t = Wood.F.tubes[id], x = Wood.closest(id, p), a = Wood.at(id, x), v = V.sub(p, a.c), an = Math.atan2(V.dot(v, a.B), V.dot(v, a.N)), n = V.unit(V.add(V.mul(a.N, Math.cos(an)), V.mul(a.B, Math.sin(an)))); return [V.mad(a.c, n, a.r + rough(t, an / TAU, a.s, a.r)), n]; }
export function foot(p, kind, tube = -1) {
  if (!kind) { const q = nearest(p, 1); kind = q[0]; tube = q[2]; }
  if (kind === 'stem' || kind === 'branch') { if (tube < 0) tube = nearest(p, 1)[2]; if (tube < 0) return foot(p, 'ground'); return [...onTube(p, tube), kind]; }
  if (kind === 'ground') return [[p[0], p[1], soil(p[0], p[1]) + .009], grad([p[0], p[1], groundZ(p[0], p[1]) + .03], .012, 1), kind];
  if (kind === 'trunk' || kind === 'nb') {
    const z = p[2], c = kind === 'trunk' ? trunkAxis(z) : nbAt(z), th = Math.atan2(p[1] - c[1], p[0] - c[0]), r = polar(kind === 'trunk' ? soft.trunkF : soft.nbF, th, (z + (kind === 'trunk' ? .12 : .15)) / .006);
    return [[c[0] + r * Math.cos(th), c[1] + r * Math.sin(th), z], grad(p, .012, 1), kind];
  }
  if (kind === 'limb') return [...onLimb(O.limb_v, O.limb_s, limbAxis, p, 0), kind];
  if (kind === 'land') { const g = sagAt(p[0]), [q, n] = onLimb(O.land_v, O.land_s, landAxis, [p[0], p[1], p[2] - g], 6.55); q[2] += g; return [q, n, kind]; }
  const [q, n] = onLimb(O.land_v, O.land_s, landAxis, toLog(p), 6.55); return [fromLog(q), V.unit(M.app(logM.r, n)), kind];
}

// ---------------------------------------------------------------- sunlight on her, read from the same maps the picture uses
let sunImg;
export function setSun(img) { sunImg = img; }
const SR = V.unit(V.cross([0, 0, 1], SUN)), SU = V.cross(SUN, SR);
export function farSun(p) {                                    // coarse shadow of the wide wood, as in the shader
  const d = V.sub(p, [4, .5, 9]), n = shaft.shape[1], u = (V.dot(d, SR) / 104 + .5) * n, v = (-V.dot(d, SU) / 104 + .5) * n, z = 170 - V.dot(d, SUN); let s = 0;
  for (let i = 0; i < 4; i++) { const a = Math.floor(u + (i & 1) - .5), b = Math.floor(v + (i >> 1) - .5); s += a < 0 || b < 0 || a >= n || b >= n ? 1 : ss(-.4, .9, shaft.raw[b * n + a] / 255 * 160 + 90 - z + 1.6); } return s / 4;
}
export function sunOn(p) {
  const [k] = nearest(p, 1); let v; if (k === 'stem' || k === 'branch' || p[0] < play[0] || p[0] > play[1] || p[1] < play[2] || p[1] > play[3]) return farSun(p);
  const look = (rec, i, j) => { const [a, b] = rec.shape; return rec.raw[clamp(i, 0, a - 1) * b + (j % b + b) % b] / 255; };
  if (k === 'trunk' || k === 'nb') { const c = k === 'trunk' ? trunkAxis(p[2]) : nbAt(p[2]); v = look(O[k + '_sun'], Math.floor(p[2] / .0125), Math.floor((Math.atan2(p[1] - c[1], p[0] - c[0]) / TAU % 1 + 1) % 1 * 192)); }
  else if (k === 'limb' || k === 'land') {
    const x0 = k === 'limb' ? 0 : 6.55, ax = k === 'limb' ? limbAxis : landAxis, s = p[0] - x0, [, N, B] = ringFrame(ax, s), q = V.sub(p, ax(s)), an = Math.atan2(V.dot(q, B), V.dot(q, N)), rec = O[k + '_sun'], sr = O[k + '_s'].f, st = sr[1] - sr[0];
    v = 0; for (const e of [-.35, 0, .35]) v += look(rec, Math.round((s - sr[0]) / st / (k === 'limb' ? 3 : 2)), Math.floor(((an + e) / TAU % 1 + 1) % 1 * rec.shape[1])) / 3;
  } else {
    const h = p[2] - groundZ(p[0], p[1]), sx = .819152 * .891007 / .453990, sy = .573576 * .891007 / .453990, x = p[0] - sx * (h - .022), y = p[1] - sy * (h - .022), i = Math.floor((x + 2.6) / 15.4 * sunImg.w), j = Math.floor((y + 4.3) / 9 * sunImg.h);
    v = i < 0 || j < 0 || i >= sunImg.w || j >= sunImg.h ? farSun(p) : sunImg.d[(j * sunImg.w + i) * 4] / 255;
  }
  return v;
}
