// Small vector maths on plain arrays, plus the analytic shapes of the wood (same formulas as src/geo_consts.py and src/world.py).
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], mad: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]), dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  unit(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1e-12; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  perp(v, n) { const d = V.dot(v, n); return V.unit([v[0] - n[0] * d, v[1] - n[1] * d, v[2] - n[2] * d]); },
};
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export const D = Math.PI / 180;
export const damp = (dt, rate) => 1 - Math.exp(-dt * rate);
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// 3x3 matrices, row-major [r0c0, r0c1, r0c2, r1c0, ...]
export const M = {
  I: () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
  cols: (x, y, z) => [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]],
  col: (m, i) => [m[i], m[3 + i], m[6 + i]],
  mul(a, b) { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return o; },
  app: (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]],
  T: m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]],
  rot(ax, a) {
    const [x, y, z] = V.unit(ax), c = Math.cos(a), s = Math.sin(a), C = 1 - c;
    return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
  },
  arc(a, b) { const c = V.cross(a, b), k = V.len(c); return k > 1e-6 ? M.rot(c, Math.atan2(k, V.dot(a, b))) : M.I(); },
  mat4(m, p, s = 1) { return new Float32Array([m[0] * s, m[3] * s, m[6] * s, 0, m[1] * s, m[4] * s, m[7] * s, 0, m[2] * s, m[5] * s, m[8] * s, 0, p[0], p[1], p[2], 1]); },
  quat(x, y, z, w) { return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; },
  toQuat(m) {
    const t = m[0] + m[4] + m[8]; let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; }
    else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; }
    else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; }
    else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s]; }
    const l = Math.hypot(...q) * (q[3] < 0 ? -1 : 1); return q.map(v => v / l);
  },
  slerp(a, b, t) {                                               // between two rotation matrices
    const r = M.mul(b, M.T(a)), c = clamp((r[0] + r[4] + r[8] - 1) / 2, -1, 1), an = Math.acos(c);
    if (an < 1e-4) return b;
    const ax = [r[7] - r[5], r[2] - r[6], r[3] - r[1]];
    return M.mul(M.rot(V.len(ax) < 1e-6 ? [0, 0, 1] : ax, an * t), a);
  },
};

export const SUN = (() => { const az = 35 * D, el = 27 * D; return [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)]; })();
export const HOLE = { z: 6.56, ry: .050, rz: .060 };
export const NB = [10.22, -.12];
export function groundZ(x, y) {
  const d = Math.hypot(x, y);
  let z = .034 * Math.sin(x * 1.7 + .8) * Math.cos(y * 1.3 - .4) + .022 * Math.sin(x * 3.1 - y * 2.3 + 1.1) + .011 * Math.sin(x * 6.3 + y * 5.1);
  z = z * clamp(d / 1.2) + .075 * Math.exp(-Math.max(d - .38, 0) / .34);
  const far = clamp((d - 6) / 20), h = clamp((d - 45) / 130);
  return z + far * (.55 * Math.sin(x * .13 + 1) * Math.cos(y * .11) + .35 * Math.sin(x * .05 - y * .07)) + 15 * h * h * (3 - 2 * h) * (1 + .35 * Math.sin(Math.atan2(y, x) * 3 + 1));
}
export const trunkAxis = z => [.030 * Math.sin(z * .55 + .4) - .030 * Math.sin(.55 * 6.56 + .4), .035 * Math.sin(z * .42 + 2) - .035 * Math.sin(.42 * 6.56 + 2)];
export function limbAxis(s) {
  return [s, .10 * Math.sin(s * 1.15 + .2) * ss(.2, 1.6, s) + .02 * Math.sin(s * 3.7), 6.395 + .070 * s + .055 * Math.sin(s * 1.55 - .6) * ss(.2, 1.4, s) + .012 * Math.sin(s * 5.1)];
}
export function limbR(s) {
  let r = .084 * Math.pow(Math.max(1 - s / 5.35, 0), .72) + .030 * Math.exp(-(((s - .24) / .10) ** 2));
  for (const [k, a] of [[1.15, .010], [2.05, .008], [2.95, .009], [3.75, .006]]) r += a * Math.exp(-(((s - k) / .05) ** 2));
  return Math.max(r, .007);
}
export const landAxis = s => [6.55 + s, -.10 + .16 * Math.sin(s * .9 + .3) + .015 * Math.sin(s * 4.3), 6.02 + .10 * s + .03 * Math.sin(s * 2.2)];
export const landR = s => .010 + .050 * Math.pow(Math.max(s, 0) / 3.4, .7);
