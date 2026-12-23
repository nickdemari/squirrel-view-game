// What the squirrel can stand on: one smooth distance field for body and balance, and the exact relief under each paw.
import { V, M, clamp, ss, groundZ, trunkAxis, limbAxis, limbR, landAxis, landR, NB } from './math.js';

const K = .055, TAU = Math.PI * 2;
export const S = { sag: 0 };                                   // how far the neighbour's limb hangs under her weight
let O, F, play, gz, nx, ny, logM, logI, soft, bend = p => 0;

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

export function build(oak, floor) {
  O = oak; F = floor; play = floor.play.f; gz = floor.ground_z.f; [nx, ny] = floor.ground_z.shape;
  const full = r => ({ o: r.f, mz: r.shape[0], mt: r.shape[1] });
  soft = { trunk: soften(oak.trunk_r, 8, 8), nb: soften(oak.nb_r, 8, 8), trunkF: full(oak.trunk_r), nbF: full(oak.nb_r) };
  const m = floor.log_M.f;                                     // 4 x 4 row-major
  logM = { r: [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], t: [m[3], m[7], m[11]] };
  const s2 = .72 * .72; logI = M.T(logM.r).map(v => v / s2);
}
export function soil(x, y) {                                   // relief of the dressed ground, else the analytic hills
  const u = (x - play[0]) / play[4], v = (y - play[2]) / play[4];
  if (u < 0 || v < 0 || u > nx - 1.01 || v > ny - 1.01) return groundZ(x, y);
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = i * ny + j;
  return (gz[k] * (1 - b) + gz[k + 1] * b) * (1 - a) + (gz[k + ny] * (1 - b) + gz[k + ny + 1] * b) * a;
}
const nbAt = z => { const c = O.nb_c.f, u = clamp((z + .15) / .006, 0, O.nb_c.shape[0] - 1.01), i = u | 0, a = u - i; return [c[i * 2] * (1 - a) + c[i * 2 + 2] * a, c[i * 2 + 1] * (1 - a) + c[i * 2 + 3] * a]; };
export const sagAt = x => S.sag * clamp((9.95 - x) / 2.9) ** 2;

// ---------------------------------------------------------------- distances to the single bodies
const dGround = p => (p[2] - groundZ(p[0], p[1]) - .010) * .97;
function dTrunk(p) { if (p[0] > 1.2 || p[2] > 8.2) return 9; const c = trunkAxis(p[2]), x = p[0] - c[0], y = p[1] - c[1]; return (Math.hypot(x, y) - polar(soft.trunk, Math.atan2(y, x), (p[2] + .12) / .048)) * .95; }
function dNb(p) { if (p[0] < 9 || p[2] > 8.2) return 9; const c = nbAt(p[2]), x = p[0] - c[0], y = p[1] - c[1]; return (Math.hypot(x, y) - polar(soft.nb, Math.atan2(y, x), (p[2] + .15) / .048)) * .95; }
function dLimb(p) { if (p[2] < 5.4 || p[0] > 5.6) return 9; const s = clamp(p[0], .15, 4.72); return V.dist(p, limbAxis(s)) - limbR(s) - .003; }
function dLand(p) { if (p[2] < 5. || p[0] < 5.6) return 9; const s = clamp(p[0] - 6.55, 0, 3.4), a = landAxis(s); a[2] += sagAt(a[0]); return V.dist(p, a) - landR(s) - .002; }
const toLog = p => M.app(logI, V.sub(p, logM.t)), fromLog = q => V.add(M.app(logM.r, q), logM.t);
function dLog(p) { if (p[2] > 1.2 || Math.abs(p[0] - 1.65) > 2 || Math.abs(p[1] - 1.1) > 2) return 9; const q = toLog(p), s = clamp(q[0] - 6.55, 0, 3.4); return (V.dist(q, landAxis(s)) - landR(s) - .002) * .72; }
const PARTS = [['ground', dGround], ['trunk', dTrunk], ['nb', dNb], ['limb', dLimb], ['land', dLand], ['log', dLog]];

export function field(p) {
  let d = 9;
  for (let i = 0; i < 6; i++) { const e = PARTS[i][1](p), h = Math.max(K - Math.abs(d - e), 0) / K; d = Math.min(d, e) - h * h * K * .25; }
  return d;
}
export function grad(p, e = .012) {
  const g = [field([p[0] + e, p[1], p[2]]) - field([p[0] - e, p[1], p[2]]), field([p[0], p[1] + e, p[2]]) - field([p[0], p[1] - e, p[2]]), field([p[0], p[1], p[2] + e]) - field([p[0], p[1], p[2] - e])];
  return V.unit(g);
}
export function nearest(p) { let b = 9, k = 'ground'; for (const [n, f] of PARTS) { const d = f(p); if (d < b) { b = d; k = n; } } return [k, b]; }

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
export function foot(p, kind) {
  kind = kind || nearest(p)[0];
  if (kind === 'ground') return [[p[0], p[1], soil(p[0], p[1]) + .009], grad([p[0], p[1], groundZ(p[0], p[1]) + .03]), kind];
  if (kind === 'trunk' || kind === 'nb') {
    const z = p[2], c = kind === 'trunk' ? trunkAxis(z) : nbAt(z), th = Math.atan2(p[1] - c[1], p[0] - c[0]), r = polar(kind === 'trunk' ? soft.trunkF : soft.nbF, th, (z + (kind === 'trunk' ? .12 : .15)) / .006);
    return [[c[0] + r * Math.cos(th), c[1] + r * Math.sin(th), z], grad(p), kind];
  }
  if (kind === 'limb') return [...onLimb(O.limb_v, O.limb_s, limbAxis, p, 0), kind];
  if (kind === 'land') { const g = sagAt(p[0]), [q, n] = onLimb(O.land_v, O.land_s, landAxis, [p[0], p[1], p[2] - g], 6.55); q[2] += g; return [q, n, kind]; }
  const [q, n] = onLimb(O.land_v, O.land_s, landAxis, toLog(p), 6.55); return [fromLog(q), V.unit(M.app(logM.r, n)), kind];
}

// ---------------------------------------------------------------- sunlight on her, read from the same maps the picture uses
let sunImg;
export function setSun(img) { sunImg = img; }
export function sunOn(p) {
  const [k, d] = nearest(p); let v;
  const look = (rec, i, j) => { const [a, b] = rec.shape; return rec.raw[clamp(i, 0, a - 1) * b + (j % b + b) % b] / 255; };
  if (k === 'trunk' || k === 'nb') { const c = k === 'trunk' ? trunkAxis(p[2]) : nbAt(p[2]); v = look(O[k + '_sun'], Math.floor(p[2] / .0125), Math.floor((Math.atan2(p[1] - c[1], p[0] - c[0]) / TAU % 1 + 1) % 1 * 192)); }
  else if (k === 'limb' || k === 'land') {
    const x0 = k === 'limb' ? 0 : 6.55, ax = k === 'limb' ? limbAxis : landAxis, s = p[0] - x0, [, N, B] = ringFrame(ax, s), q = V.sub(p, ax(s)), an = Math.atan2(V.dot(q, B), V.dot(q, N)), rec = O[k + '_sun'], sr = O[k + '_s'].f, st = sr[1] - sr[0];
    v = 0; for (const e of [-.35, 0, .35]) v += look(rec, Math.round((s - sr[0]) / st / (k === 'limb' ? 3 : 2)), Math.floor(((an + e) / TAU % 1 + 1) % 1 * rec.shape[1])) / 3;
  } else {
    const h = p[2] - groundZ(p[0], p[1]), sx = .819152 * .891007 / .453990, sy = .573576 * .891007 / .453990, x = p[0] - sx * (h - .022), y = p[1] - sy * (h - .022), i = Math.floor((x + 2.6) / 15.4 * sunImg.w), j = Math.floor((y + 4.3) / 9 * sunImg.h);
    v = i < 0 || j < 0 || i >= sunImg.w || j >= sunImg.h ? .6 : sunImg.d[(j * sunImg.w + i) * 4] / 255;
  }
  return v;
}
