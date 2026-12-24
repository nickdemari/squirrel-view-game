// Everything that stands in the wood, as draw lists. Heavy repetition is pulled from tables by instance number.
import * as G from './gl.js';
import { gl } from './gl.js';
import * as X from './shaders.js';
import { V, M, SUN, clamp, ss, rng, groundZ, trunkAxis, NB, D } from './math.js';
import * as Wood from './wood.js';
import { relief } from './surfaces.js';

export const P = {};                                           // programs
export const W = { scatters: {}, Q: 1 };
const P2 = Math.PI * 2;

export function programs() {
  const p = (n, v, f, d) => P[n] = new G.Program(n, v, f, d);
  p('litter', X.litterVS, X.litterFS); p('litterS', X.litterVS, X.cutFS);
  p('herb', X.herbVS, X.herbFS); p('herbS', X.herbVS, X.solidFS);
  p('crown', X.crownVS, X.crownFS); p('wood', X.woodVS, X.woodFS);
  p('bark', X.barkVS, X.barkFS); p('barkS', X.barkVS, X.solidFS); p('tube', X.tubeVS, X.tubeFS);
  p('ground', X.groundVS, X.groundFS);
  p('shroom', X.propVS, X.shroomFS); p('acorn', X.propVS, X.acornFS); p('hawk', X.propVS, X.hawkFS); p('propS', X.propVS, X.solidFS);
  p('den', X.denVS, X.denFS); p('skin', X.skinVS, X.skinFS); p('skinS', X.skinVS, X.solidFS); p('fur', X.furVS, X.furFS); p('furS', X.furVS, X.solidFS); p('coat', X.coatVS, X.coatFS); p('hide', X.skinVS, X.hideFS);
  p('sky', X.skyVS, X.skyFS); p('dust', X.dustVS, X.dustFS); p('scent', X.scentVS, X.scentFS);
}

// ---------------------------------------------------------------- small mesh helpers
const oct = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / s, b = y / s; if (z < 0) { const c = (1 - Math.abs(b)) * (a >= 0 ? 1 : -1); b = (1 - Math.abs(a)) * (b >= 0 ? 1 : -1); a = c; } return [a, b]; };
function normals(v, f) {
  const n = new Float32Array(v.length);
  for (let i = 0; i < f.length; i += 3) {
    const a = f[i] * 3, b = f[i + 1] * 3, c = f[i + 2] * 3, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  return n;
}
function pack8(n, w) {                                         // normals (and one more value) as signed bytes
  const m = n.length / 3, o = new Int8Array(m * 4);
  for (let i = 0; i < m; i++) { const l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1; o[i * 4] = n[i * 3] / l * 127; o[i * 4 + 1] = n[i * 3 + 1] / l * 127; o[i * 4 + 2] = n[i * 3 + 2] / l * 127; o[i * 4 + 3] = w ? w[i] * 127 : 0; }
  return o;
}
function table(texels) {                                       // RGBA32F, 4096 wide
  const n = texels.length / 4, h = Math.ceil(n / 4096), a = new Float32Array(4096 * h * 4); a.set(texels);
  return G.texture('rgba32f', 4096, h, a, { linear: false });
}
function variants(list) {                                      // [{v, n, uv, c}] of equal length
  const N = list[0].v.length / 3, o = new Float32Array(list.length * N * 8); let k = 0;
  for (const m of list) for (let i = 0; i < N; i++) { const e = oct(m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2]); o[k++] = m.v[i * 3]; o[k++] = m.v[i * 3 + 1]; o[k++] = m.v[i * 3 + 2]; o[k++] = m.c[i]; o[k++] = e[0]; o[k++] = e[1]; o[k++] = m.uv[i * 2]; o[k++] = m.uv[i * 2 + 1]; }
  return { tex: table(o), N };
}
const gridIdx = (n, m) => { const o = []; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j; o.push(a, a + 1, a + m + 2, a, a + m + 2, a + m + 1); } return new Uint16Array(o); };
const quadIdx = n => { const o = new (n * 4 > 65535 ? Uint32Array : Uint16Array)(n * 6); for (let i = 0; i < n; i++) o.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6); return o; };

// ---------------------------------------------------------------- scattered things
const NOBEND = [0, 1, 1, 0];
class Scatter {
  constructor(name, { p, q, s, i, sun }, lods, opt = {}) {
    this.name = name; this.lods = lods; this.opt = opt; const n = this.n = s.length; this.p = p;
    const t = new Float32Array(n * 8);
    for (let k = 0; k < n; k++) {
      let x = q[k * 4], y = q[k * 4 + 1], z = q[k * 4 + 2], w = q[k * 4 + 3]; const l = Math.hypot(x, y, z, w) * (w < 0 ? -1 : 1);
      t.set([p[k * 3], p[k * 3 + 1], p[k * 3 + 2], s[k], x / l * .99999, y / l * .99999, z / l * .99999, i[k] + (sun ? .002 + sun[k] * .99 : 0)], k * 8);
    }
    if (opt.clears) { this.sc = s; this.ax = new Float32Array(n * 2); for (let k = 0; k < n; k++) { const x = t[k * 8 + 4], y = t[k * 8 + 5], z = t[k * 8 + 6]; this.ax[k * 2] = 1 - 2 * (y * y + z * z); this.ax[k * 2 + 1] = 2 * (x * y + z * Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z))); } }
    this.tex = table(t); this.cells = [];
    for (let k = 0; k < n;) {                                  // runs of neighbours: a square metre each (or slices of a stem)
      const cx = Math.floor(p[k * 3]), cy = Math.floor(p[k * 3 + 1]); let e = k, zl = 1e9, zh = -1e9;
      while (e < n && Math.floor(p[e * 3]) === cx && Math.floor(p[e * 3 + 1]) === cy) { zl = Math.min(zl, p[e * 3 + 2]); zh = Math.max(zh, p[e * 3 + 2]); e++; }
      const h = (zh - zl) / 2 + .1; this.cells.push({ a: k, b: e, c: [cx + .5, cy + .5, zl + h], r: Math.hypot(.72, h), tall: h > .8 }); k = e;
    }
    this.iota = Uint32Array.from({ length: n }, (_, k) => k);
    this.sets = {};
  }
  clear(spots, r) {                                            // spots: [[x, y], ...]; nothing of this kind may cover them
    const w = new Float32Array(4), put = (i, sc) => { w.set([this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2], sc]); gl.texSubImage2D(gl.TEXTURE_2D, 0, i % 2048 * 2, i / 2048 | 0, 1, 1, gl.RGBA, gl.FLOAT, w); };
    gl.activeTexture(gl.TEXTURE31); gl.bindTexture(gl.TEXTURE_2D, this.tex.id); for (const [i, sc] of this.gone || []) put(i, sc); this.gone = [];
    for (const [x, y] of spots) for (const c of this.cells) { if (Math.hypot(c.c[0] - x, c.c[1] - y) > 1.2) continue; for (let i = c.a; i < c.b; i++) { const a = this.ax, s = this.sc[i]; let dx = x - this.p[i * 3], dy = y - this.p[i * 3 + 1]; const t = clamp(dx * a[i * 2] + dy * a[i * 2 + 1], -.1 * s, s); dx -= a[i * 2] * t; dy -= a[i * 2 + 1] * t; if (dx * dx + dy * dy < r * r) { this.gone.push([i, s]); put(i, 0); } } }
  }
  list(view) {                                                 // id buffers of one view: per level of detail
    return this.sets[view] ??= this.lods.map(l => {
      const a = new Uint32Array(Math.min(this.n, 160000)), buf = G.buffer(a, gl.DYNAMIC_DRAW);
      const at = { ...(l.attrs || {}), aId: [{ buf, type: gl.UNSIGNED_INT, bpe: 4 }, 1, 0, 1] };
      at.aId.buf = buf; at.aId.type = gl.UNSIGNED_INT; at.aId.bpe = 4; at.aId.int = true;
      return { a, buf, n: 0, vao: G.vao(at, l.index) };
    });
  }
  select(view, eye, fwd, far, near = 1, force = -1) {
    const L = this.list(view), R = this.lods.map(l => l.r * near), nl = R.length, p = this.p, thin = this.opt.thin, room = (l, n) => l.n + n <= l.a.length; for (const l of L) l.n = 0;
    for (const c of this.cells) {
      const dx = c.c[0] - eye[0], dy = c.c[1] - eye[1], dz = c.c[2] - eye[2], d = Math.hypot(dx, dy, dz); if (d - c.r > far) continue;
      if (fwd && d > c.r) { const cs = (dx * fwd[0] + dy * fwd[1] + dz * fwd[2]) / d, an = Math.acos(clamp(cs, -1, 1)) - Math.asin(c.r / d); if (an > W.cone) continue; }
      const end = thin && d > thin[1] ? c.a + Math.ceil((c.b - c.a) * Math.max(thin[0], 1 - (1 - thin[0]) * (d - thin[1]) / (thin[2] - thin[1]))) : c.b;      // whole leaves drop out one by one with distance, never all at once
      if (force >= 0) { if (d + c.r <= far) { const l = L[force]; if (!room(l, end - c.a)) continue; l.a.set(this.iota.subarray(c.a, end), l.n); l.n += end - c.a; continue; } }
      else { let k = 0; while (k < nl && d - c.r > R[k]) k++; if (k >= nl) continue; if (!c.tall && d + c.r <= Math.min(R[k], far)) { const l = L[k]; if (!room(l, end - c.a)) continue; l.a.set(this.iota.subarray(c.a, end), l.n); l.n += end - c.a; continue; } }
      for (let i = c.a; i < end; i++) {
        const x = p[i * 3] - eye[0], y = p[i * 3 + 1] - eye[1], z = p[i * 3 + 2] - eye[2], e = Math.sqrt(x * x + y * y + z * z); if (e > far) continue;
        let k = 0; if (force >= 0) k = force; else { while (k < nl && e > R[k]) k++; if (k >= nl) continue; }
        const l = L[k]; if (l.n < l.a.length) l.a[l.n++] = i;
      }
    }
    for (const l of L) if (l.n) { gl.bindBuffer(gl.ARRAY_BUFFER, l.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.a, 0, l.n); }
  }
  draw(view, prog) {
    const L = this.sets[view]; if (!L) return;
    G.bind('t0', this.tex); prog.set(this.opt.u || {}); if (prog.u.uBend) prog.set({ uBend: this.opt.bend || NOBEND });
    for (let k = 0; k < L.length; k++) {
      const s = L[k], l = this.lods[k]; if (!s.n) continue;
      if (l.mesh) { G.bind('t1', l.mesh.tex); prog.set({ uN: l.mesh.N, uLod: k }); }
      gl.bindVertexArray(s.vao.id); gl.drawElementsInstanced(gl.TRIANGLES, l.index.n, l.index.type, 0, s.n); W.tris += l.index.n / 3 * s.n; W.calls++;
    }
  }
}
const inst = (F, n, sun) => ({ p: F[n + '_p'].f, q: F[n + '_q'].f, s: F[n + '_s'].f, i: F[n + '_i'].raw, sun: sun ? F[n + '_sun'].f.map(v => v / 255) : null });

// The dressed ground laid out again all through the wood she can roam: pieces of five by three metres, moved by whole metres because the relief repeats every metre.
const inWood = (x, y, e) => Math.hypot(x - Wood.REGION.x, y - Wood.REGION.y) < Wood.REGION.r + e;
function layout(pl) {
  const g = rng(77), bad = (i, j) => { const x = pl[0] + i + .5, y = pl[2] + j + .5; return Math.hypot(x, y) < 1.3 || Math.hypot(x - NB[0], y - NB[1]) < 1.3 || (Math.abs(x - 1.65) < 2 && Math.abs(y - 1.1) < 1.6); }, out = [], piece = new Map();
  for (let i = -22; i < 38; i++) for (let j = -20; j < 30; j++) {
    if ((i >= 0 && i < 15 && j >= 0 && j < 9) || !inWood(pl[0] + i + .5, pl[2] + j + .5, 3.6)) continue; const k = Math.floor(i / 5) + ',' + Math.floor(j / 3); if (!piece.has(k)) piece.set(k, [g() * 11 | 0, g() * 7 | 0]);
    let [a, b] = piece.get(k); a += (i % 5 + 5) % 5; b += (j % 3 + 3) % 3; for (let n = 0; n < 40 && bad(a, b); n++) { a = g() * 15 | 0; b = g() * 9 | 0; } out.push({ i, j, a, b });
  }
  return out;
}
function spread(F, name, plan, keep) {                         // table of things standing on the original ground and on every copy
  const pl = F.play.f, P = F[name + '_p'].f, Q = F[name + '_q'].f, S = F[name + '_s'].f, I = F[name + '_i'].raw, tile = new Map(), g = rng(5), cells = new Map(), n = S.length;
  for (let k = 0; k < n; k++) { const c = Math.floor(P[k * 3] - pl[0]) + ',' + Math.floor(P[k * 3 + 1] - pl[2]); (tile.get(c) || tile.set(c, []).get(c)).push(k); }
  const add = (k, dx, dy) => { const x = P[k * 3] + dx, y = P[k * 3 + 1] + dy, c = Math.floor(x) * 1000 + Math.floor(y); (cells.get(c) || cells.set(c, []).get(c)).push([k, x, y, dx || dy ? P[k * 3 + 2] + groundZ(x, y) - groundZ(P[k * 3], P[k * 3 + 1]) : P[k * 3 + 2]]); };
  if (keep) for (let k = 0; k < n; k++) add(k, 0, 0); const stems = Wood.F.trees.filter(t => t.i >= 0 && !t.old).map(t => [t.p[0], t.p[1], Wood.F.tubes[t.tubes[0].id].r0 * .9]);
  for (const t of plan) for (const k of tile.get(t.a + ',' + t.b) || []) { const x = P[k * 3] + t.i - t.a, y = P[k * 3 + 1] + t.j - t.b; if (x < pl[1] && x > pl[0] && y > pl[2] && y < pl[3]) continue; if (stems.some(s => Math.abs(s[0] - x) < .5 && Math.hypot(s[0] - x, s[1] - y) < s[2])) continue; add(k, t.i - t.a, t.j - t.b); }
  let m = 0; for (const c of cells.values()) m += c.length; const o = { p: new Float32Array(m * 3), q: new Float32Array(m * 4), s: new Float32Array(m), i: new Uint8Array(m) }; let w = 0;
  for (const c of cells.values()) { for (let i = c.length - 1; i > 0; i--) { const j = g() * (i + 1) | 0; [c[i], c[j]] = [c[j], c[i]]; } for (const [k, x, y, z] of c) { o.p[w * 3] = x; o.p[w * 3 + 1] = y; o.p[w * 3 + 2] = z; for (let d = 0; d < 4; d++) o.q[w * 4 + d] = Q[k * 4 + d]; o.s[w] = S[k]; o.i[w++] = I[k]; } }
  return o;
}

// ---------------------------------------------------------------- leaves on the ground: the film's 27 curled shapes at three levels
function leafMesh(par, hull, rows, cols) {
  const [cell, fold, curl, roll, twist, wave, p1, p2, tint] = par, N = (rows + 1) * (cols + 1), v = new Float32Array(N * 3), uv = new Float32Array(N * 2), c = new Float32Array(N).fill(tint); let k = 0;
  const H = x => { if (x < 0) return .034; const u = (x + .02) / 1.055 * 32, i = Math.min(u | 0, 31); return hull[i] + (hull[i + 1] - hull[i]) * (u - i); };
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++, k++) {
    const x = -.125 + 1.16 * i / rows, s = j / cols * 2 - 1, y = s * H(x), w = wave * ss(-.02, .12, x);
    const z = fold * Math.abs(y) + w * Math.sin(9 * x + p1) * Math.abs(s) ** 1.5 * Math.sign(s) + w * .8 * Math.cos(13 * x + p2) * s * s;
    const kr = Math.abs(roll) < 1e-3 ? 1e-3 : roll * 4, th = y * roll * 4, y2 = Math.sin(th) / kr - z * Math.sin(th), z2 = (1 - Math.cos(th)) / kr + z * Math.cos(th), a = twist * (x - .3), y3 = y2 * Math.cos(a) - z2 * Math.sin(a), z3 = y2 * Math.sin(a) + z2 * Math.cos(a), kc = Math.abs(curl) > 1e-3 ? curl : 1e-3, ph = x * kc;
    v.set([Math.sin(ph) / kc - z3 * Math.sin(ph), y3, (1 - Math.cos(ph)) / kc + z3 * Math.cos(ph)], k * 3);
    uv.set([(cell % 4 + clamp((x + .14) / 1.18, .002, .998)) / 4, (Math.floor(cell / 4) + clamp((y + .36) / .72, .002, .998)) / 2], k * 2);
  }
  return { v, uv, c, n: normals(v, gridIdx(rows, cols)) };
}

export function buildFloor(F) {
  const lp = F.litter_params, hull = F.leaf_hull.f, pars = Array.from({ length: lp.shape[0] }, (_, i) => Array.from(lp.f.subarray(i * 9, i * 9 + 9)));
  const lod = (r, a, b) => ({ r, mesh: variants(pars.map(q => leafMesh(q, hull, a, b))), index: G.indexBuffer(gridIdx(a, b)) });
  W.leafLods = [lod(.55, 16, 6), lod(2.2, 7, 4), lod(60, 3, 2)];
  W.scatters.litter = new Scatter('litter', spread(F, 'litter', [], true), W.leafLods, { u: { uFall: 0 }, clears: true, thin: [.3, 5, 13] });
  const pl = F.play.f, plan = layout(pl); W.scatters.woodlitter = new Scatter('woodlitter', spread(F, 'litter', plan, false), W.leafLods, { u: { uFall: 0 }, clears: true, thin: [.3, 5, 13] });
  // leaves beyond the wood she can roam: thinner and larger with distance
  const g = rng(41), p = [], q = [], s = [], id = [], pick = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26];
  for (let cx = -24; cx < 34; cx++) for (let cy = -28; cy < 30; cy++) {
    const ex = Math.hypot(cx + .5 - Wood.REGION.x, cy + .5 - Wood.REGION.y) - Wood.REGION.r - 3; if (ex < -1 || ex > 8) continue; const n = Math.round(ex < 3 ? 90 : 45);
    for (let k = 0; k < n; k++) { const x = cx + g(), y = cy + g(), a = g() * P2 / 2, tx = (g() - .5) * .4, ty = (g() - .5) * .4; if (inWood(x, y, 2.6)) continue; p.push(x, y, groundZ(x, y) + .004 + g() * .02); q.push(tx, ty, Math.sin(a), Math.cos(a)); s.push((.075 + .05 * g()) * (ex < 3 ? 1.45 : 1.8)); id.push(pick[g() * pick.length | 0]); }
  }
  W.scatters.farlitter = new Scatter('farlitter', { p: new Float32Array(p), q: new Float32Array(q), s, i: id }, [{ ...W.leafLods[2], r: 26 }], { u: { uFall: 0 } });

  const quad = (key, uvw = true, soften = 0) => {
    const vr = F[key + '_v'], [nv, n] = vr.shape, v = vr.f, c = F[key + '_c'].raw, u = F[key + '_uv']?.raw, L = [];
    for (let k = 0; k < nv; k++) {
      const m = { v: v.subarray(k * n * 3, (k + 1) * n * 3), n: new Float32Array(n * 3), uv: new Float32Array(n * 2), c: new Float32Array(n) };
      for (let i = 0; i < n; i += 4) {
        const a = i * 3, A = [0, 1, 2].map(d => m.v[a + 6 + d] - m.v[a + d]), B = [0, 1, 2].map(d => m.v[a + 9 + d] - m.v[a + 3 + d]), N = V.unit(V.cross(A, B)); N[2] += soften * (N[2] >= 0 ? 1 : -1);
        for (let j = 0; j < 4; j++) { m.n.set(N, (i + j) * 3); m.c[i + j] = c[k * n + i + j] / 127; if (u) { m.uv[(i + j) * 2] = u[(k * n + i + j) * 2] / 255; m.uv[(i + j) * 2 + 1] = u[(k * n + i + j) * 2 + 1] / 255; } else m.uv[(i + j) * 2 + 1] = m.uv[(i + j) * 2] = .5; }
      }
      L.push(m);
    }
    return { mesh: variants(L), index: G.indexBuffer(quadIdx(n / 4)) };
  };
  const mossU = { uA: [.020, .040, .006], uB: [.172, .232, .040], uM: [.34, 1.4, .6, .35], uKind: 0, uSway: 0, uLay: .6 };
  W.moss = [{ r: .32, ...quad('moss0', true, .5) }, { r: 1.25, ...quad('moss1', true, .7) }, { r: 5.5, ...quad('moss2', true, .9) }];
  W.scatters.gmoss = new Scatter('gmoss', spread(F, 'gmoss', plan, true), W.moss, { u: mossU, thin: [.4, 1.8, 5.5] }); W.mossU = mossU;
  const fernU = { uA: [.050, .115, .014], uB: [.075, .150, .018], uM: [.42, 1.45, .6, .15], uKind: 1, uSway: .10, uLay: 1.6 };
  W.scatters.ferns = new Scatter('ferns', inst(F, 'ferns'), [{ r: 1.7, ...quad('fern0', false, .3) }, { r: 6, ...quad('fern1', false, .3) }, { r: 36, ...quad('fern2', false, .3) }], { u: fernU });
  W.scatters.sorrel = new Scatter('sorrel', spread(F, 'sorrel', plan, true), [{ r: 1.3, ...quad('sorrel0', true, .3) }, { r: 9, ...quad('sorrel1', true, .3) }], { u: { uA: [.050, .125, .016], uB: [.115, .225, .030], uM: [.46, 1.55, .42, .35], uKind: 2, uSway: .8, uLay: 1. } });
  W.scatters.grass = new Scatter('grass', spread(F, 'grass', plan, true), [{ r: 9, ...quad('grass') }], { u: { uA: [.045, .085, .014], uB: [.150, .185, .040], uM: [.36, 1.5, .42, .35], uKind: 4, uSway: 1.2, uLay: 1.2 } });
  W.scatters.sticks = new Scatter('sticks', spread(F, 'sticks', plan, true), [{ r: 5, ...quad('stick') }], { u: { uA: [.1, .1, .1], uB: [.1, .1, .1], uM: [0, 0, .85, .3], uKind: 3, uSway: 0, uLay: 0 } });

  // mushrooms
  const sh = F.shrooms.f, kinds = [['my0', 0, 0], ['my1', 0, 1], ['my2', 0, 2], ['my3', 0, 3], ['bo', 1, 0], ['am', 2, 0]]; W.shrooms = [];
  for (const [key, a, b] of kinds) {
    const o = { p: [], q: [], s: [], i: [], sun: [] }, rows = [];
    for (let k = 0; k < sh.length; k += 9) if (sh[k] === a && sh[k + 1] === b) rows.push(Array.from(sh.subarray(k, k + 9)));
    rows.sort((x, y) => Math.floor(x[2]) - Math.floor(y[2]) || Math.floor(x[3]) - Math.floor(y[3]));
    for (const r of rows) { const m = M.mul(M.rot([0, 0, 1], r[6]), M.mul(M.rot([0, 1, 0], r[8]), M.rot([1, 0, 0], r[7]))); o.p.push(r[2], r[3], r[4]); o.q.push(...M.toQuat(m)); o.s.push(r[5]); o.i.push(0); o.sun.push(a === 0 ? 0 : (a === 1 ? .070 : .076) * r[5] / .1); }
    if (!rows.length) continue; o.p = new Float32Array(o.p); o.q = new Float32Array(o.q);
    const v = F[`x_${key}_v`].f, f = F[`x_${key}_f`].raw, n = v.length / 3, dat = new Uint8Array(n * 4), c = F[`x_${key}_c`].raw, u = F[`x_${key}_u`].raw, m = F[`x_${key}_m`].raw;
    for (let i = 0; i < n; i++) dat.set([c[i], m[i], u[i], 0], i * 4);
    W.shrooms.push(new Scatter('shroom_' + key, o, [{ r: 11, index: G.indexBuffer(f), attrs: G.attrs({ aPos: [v, 3], aNrm: [pack8(normals(v, f)), 4, true], aDat: [dat, 4, true] }) }], { u: { uInst: 1 } }));
  }
  // acorn
  const v = F.acorn_v.f, f = F.acorn_f.raw, n = v.length / 3, dat = new Uint8Array(n * 4), c = F.acorn_c.raw, m = F.acorn_m.raw;
  for (let i = 0; i < n; i++) dat.set([c[i], m[i] ? 255 : 0, 0, 0], i * 4);
  W.acorn = G.vao({ aPos: [v, 3], aNrm: [pack8(normals(v, f)), 4, true], aDat: [dat, 4, true], aUv: [F.acorn_uv.f, 2] }, G.indexBuffer(f));

  // ground: dressed part in square-metre tiles, two levels; hills around it
  const gz = F.ground_z.f, [nx, ny] = F.ground_z.shape, st = pl[4], N = nx * ny, gv = new Float32Array(N * 3), gn = new Float32Array(N * 3), gd = new Uint8Array(N * 4), gm = F.ground_moss.raw;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const k = i * ny + j, a = gz[Math.min(i + 1, nx - 1) * ny + j] - gz[Math.max(i - 1, 0) * ny + j], b = gz[i * ny + Math.min(j + 1, ny - 1)] - gz[i * ny + Math.max(j - 1, 0)];
    gv.set([pl[0] + i * st, pl[2] + j * st, gz[k]], k * 3); gn.set([-a, -b, 2 * st], k * 3); gd[k * 4] = gm[k];
  }
  const idx = [], T = 50, tiles = [];
  for (let ti = 0; ti * T < nx - 1; ti++) for (let tj = 0; tj * T < ny - 1; tj++) {
    const t = { c: [pl[0] + (ti + .5) * T * st, pl[2] + (tj + .5) * T * st, 0], r: [] };
    for (const h of [1, 5]) {
      const a0 = idx.length, e = (q, m) => Math.min(q, m - 1);
      for (let i = ti * T; i < Math.min((ti + 1) * T, nx - 1); i += h) for (let j = tj * T; j < Math.min((tj + 1) * T, ny - 1); j += h) { const i1 = e(i + h, nx), j1 = e(j + h, ny), a = i * ny + j, b = i1 * ny + j, c1 = i1 * ny + j1, d = i * ny + j1; idx.push(a, b, c1, a, c1, d); }
      t.r.push([a0, idx.length - a0]);
    }
    tiles.push(t);
  }
  // the same tiles again, moved by whole metres, all through the wood she can roam: the relief repeats every metre
  const more = plan.map(t => { const q = tiles[t.a * 9 + t.b], c = [pl[0] + t.i + .5, pl[2] + t.j + .5, 0]; c[2] = groundZ(c[0], c[1]); return { c, r: q.r, off: [t.i - t.a, t.j - t.b] }; });
  tiles.splice(0, tiles.length, ...tiles.filter(t => t.c[0] < pl[1]), ...more);
  W.ground = { vao: G.vao({ aPos: [gv, 3], aNrm: [pack8(gn), 4, true], aDat: [gd, 4, true] }, G.indexBuffer(new Uint32Array(idx))), tiles };
  const fv = [], fi = [], R = 90, A = 160;
  for (let i = 0; i <= R; i++) for (let j = 0; j < A; j++) {
    const r = .3 + 62 * (i / R) ** 1.7, a = j / A * P2, x = 5.1 + r * Math.cos(a), y = .2 + r * Math.sin(a), e = Wood.REGION.r + 3 - Math.hypot(x - Wood.REGION.x, y - Wood.REGION.y); fv.push(x, y, groundZ(x, y) - .012 - .10 * ss(.1, .5, e));
    if (i < R) { const k = i * A + j, k1 = i * A + (j + 1) % A; fi.push(k, k + A, k1 + A, k, k1 + A, k1); }
  }
  const fva = new Float32Array(fv), fia = new Uint32Array(fi);
  W.far = G.vao({ aPos: [fva, 3], aNrm: [pack8(normals(fva, fia)), 4, true] }, G.indexBuffer(fia));
}

// ---------------------------------------------------------------- the two oaks: stems, limbs, moss on them
function skin(name, pos, nr, na, uvOf, dat, step) {            // grid of rings -> vertex buffers with the seam closed
  const n = nr * (na + 1), v = new Float32Array(n * 3), N = new Float32Array(n * 3), T = new Float32Array(n * 3), uv = new Float32Array(n * 2), d = new Uint8Array(n * 4), at = (i, j) => pos[Math.max(0, Math.min(nr - 1, i))][(j + na) % na];
  for (let i = 0; i < nr; i++) for (let j = 0; j <= na; j++) {
    const k = i * (na + 1) + j, a = at(i, j + 1), b = at(i, j - 1), c = at(i + 1, j), e = at(i - 1, j), t = V.sub(a, b), s = V.sub(c, e);
    v.set(at(i, j), k * 3); T.set(t, k * 3); N.set(V.cross(t, s), k * 3); uv.set(uvOf(i, j), k * 2); d.set(dat(i, j % na), k * 4);
  }
  const at2 = G.attrs({ aPos: [v, 3], aNrm: [pack8(N), 4, true], aTan: [pack8(T), 4, true], aUv: [uv, 2], aDat: [d, 4, true] }), C = 96, chunks = [], ind = [];
  for (const h of step) { const o = []; for (let i = 0; i < C; i += h) for (let j = 0; j < na; j += h) { const a = i * (na + 1) + j, b = a + h, c = a + h * (na + 1), e = c + h; o.push(a, b, e, a, e, c); } ind.push(G.indexBuffer(new Uint32Array(o))); }
  for (let i = 0; i < nr - 1; i += C) {
    const i0 = Math.min(i, nr - 1 - C), a = at(i0, 0), b = at(i0 + C, na >> 1), c = V.mul(V.add(a, b), .5);
    chunks.push({ c, r: V.dist(a, b) / 2 + .05, vaos: ind.map(x => G.vao(at2, x, i0 * (na + 1))) });
  }
  return { name, chunks, ind };
}
export function buildOaks(O) {
  W.skins = [];
  const grid = (rec, sc) => (i, n, j, m) => { const [a, b] = rec.shape; return rec.raw[Math.min(a - 1, Math.max(0, i * a / n | 0)) * b + (j * b / m | 0)]; };
  for (const k of ['trunk', 'nb']) {
    const R = O[k + '_r'], [full, nt] = R.shape, r = R.f, z0 = k === 'trunk' ? -.12 : -.15, nz = Math.min(full, Math.round((Wood.JOIN - z0) / .006) + 1), pos = [], mo = O[k + '_moss'].raw, su = O[k + '_sun'], sk = O[k + '_sky'], [sz, st] = su.shape, c = O.nb_c.f;
    for (let i = 0; i < nz; i++) { const z = z0 + i * .006, a = k === 'trunk' ? trunkAxis(z) : [c[i * 2], c[i * 2 + 1]], q = []; for (let j = 0; j < nt; j++) { const t = j / nt * P2, w = r[i * nt + j]; q.push([a[0] + w * Math.cos(t), a[1] + w * Math.sin(t), z]); } pos.push(q); }
    const bil = (rec, i, j) => { const u = clamp((z0 + i * .006) / .0125 - .5, 0, sz - 1.01), v = j / nt * st - .5 + st, a = u | 0, b = v | 0, x = u - a, y = v - b, f = (p, q) => rec.raw[p * st + q % st]; return (f(a, b) * (1 - y) + f(a, b + 1) * y) * (1 - x) + (f(a + 1, b) * (1 - y) + f(a + 1, b + 1) * y) * x; };
    const s = skin(k, pos, nz, nt, (i, j) => [j / nt * 2 + (k === 'nb' ? .37 : 0), (z0 + i * .006) / 1.75 + (k === 'nb' ? .21 : 0)], (i, j) => [mo[i * nt + j], bil(su, i, j), bil(sk, i, j), 0], [1, 2, 4]);
    s.u = { uK: [1, k === 'trunk' ? 1 : 0, 0], uBend: [0, 1, 1, 0] }; W.skins.push(s);
  }
  for (const k of ['limb', 'land']) {
    const R = O[k + '_v'], [ns, na] = R.shape, v = R.f, mo = O[k + '_moss'].raw, uy = O[k + '_uvy'].f, pos = [], su = grid(O[k + '_sun']), sk = grid(O[k + '_sky']);
    for (let i = 0; i < ns; i++) { const q = []; for (let j = 0; j < na; j++) { const e = (i * na + j) * 3; q.push([v[e], v[e + 1], v[e + 2]]); } pos.push(q); }
    const s = skin(k, pos, ns, na, (i, j) => [j / na, uy[i]], (i, j) => [mo[i * na + j], su(i, ns, j, na), sk(i, ns, j, na), 0], [1, 2]);
    s.u = { uK: [.55, 0, 0], uBend: [0, 1, 1, 0] }; W.skins.push(s); if (k === 'land') W.land = s;
  }
  for (const k of ['moss_limb', 'moss_land', 'moss_trunk']) W.scatters[k] = new Scatter(k, inst(O, k, true), W.moss, { u: { ...W.mossU, uLay: .3 }, on: k.slice(5) });
}

// ---------------------------------------------------------------- the wood around
const KINDS = ['oakA', 'oakB', 'oakC', 'under', 'under2', 'br0', 'br1', 'br2', 'sp0', 'sp1', 'sp2', 'sp3', 'sp4', 'sp5'];
export function buildTrees(T, leafsun) {
  const leaf = [], tr = [], kinds = T.tree_kind.raw, Mx = T.tree_M.f, fl = T.tree_flag.raw; let base = 0, sun = 0; W.kinds = [];
  KINDS.forEach((k, ki) => {
    const p = T[k + '_p'].f, ax = T[k + '_ax'].raw, nr = T[k + '_nr'].raw, sz = T[k + '_sz'].f, tc = T[k + '_tc'].raw, n = sz.length;
    for (let i = 0; i < n; i++) leaf.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], sz[i], ax[i * 2] / 127.5 - 1, ax[i * 2 + 1] / 127.5 - 1, nr[i * 2] + nr[i * 2 + 1] / 256, tc[i]);
    const wood = q => { if (!T[`${k}_${q}_v`]) return null; const v = T[`${k}_${q}_v`].f, f = T[`${k}_${q}_f`].raw, girth = q === 'hi' && Wood.F.skel[k] ? new Float32Array(v.length / 3) : null; if (girth) for (const u of Wood.F.skel[k]) u.r.forEach((r, i) => girth.fill(Math.min(1, r * 8), u.a + i * u.m, u.a + (i + 1) * u.m)); return [v, pack8(normals(v, f), girth), T[`${k}_${q}_uv`].f, G.indexBuffer(f)]; };
    W.kinds.push({ k, base, n, trees: [], hi: wood('hi'), lo: wood('lo'), top: k[0] === 'o' ? 9 : 0 }); base += n;
  });
  for (let i = 0; i < kinds.length; i++) {
    const K = W.kinds[kinds[i]], m = Mx.subarray(i * 12, i * 12 + 12), pos = [m[3], m[7], m[11]], wood = fl[i * 3 + 1], hero = K.k === 'oakB' && Math.hypot(pos[0] - NB[0], pos[1] - NB[1]) < .1 && !fl[i * 3], sc = Math.hypot(m[0], m[4], m[8]);
    const wind = Wood.F.climb.has(i) ? .0002 : wood ? .020 : K.k[0] === 'o' ? .0035 : .012;
    tr.push(...m, sun, i, (i * 7.13) % 97 + .5, hero ? -wind : wind); sun += K.n;
    const r = K.k[0] === 'o' ? 8.5 * sc : K.k[0] === 'u' ? 3.4 * sc : K.k[0] === 'b' ? 1.2 * sc : .35 * sc, dir = K.k[0] === 'o' ? 9.5 * sc : K.k[0] === 'u' ? 2.8 * sc : K.k[0] === 'b' ? 1.0 * sc : .2;
    K.trees.push({ i, pos, c: [pos[0] + m[2] / sc * dir, pos[1] + m[6] / sc * dir, pos[2] + m[10] / sc * dir], r, crown: fl[i * 3], m }); if (fl[i * 3 + 2]) (W.landTrees ??= []).push(K.trees[K.trees.length - 1]);
    if (!K.top) { let t = 0; const v = K.hi[0]; for (let q = 2; q < Math.min(v.length, 12000); q += 3) t = Math.max(t, v[q]); K.top = t; }
  }
  W.leafTab = table(new Float32Array(leaf)); W.treeTab = G.texture('rgba32f', 4, tr.length / 16, new Float32Array(tr), { linear: false });
  const ls = leafsun.leaf_sun.raw, h = Math.ceil(ls.length / 4096), a = new Uint8Array(4096 * h); a.set(ls); W.leafSun = G.texture('r8', 4096, h, a, { linear: false });
  W.stemTab = G.texture('r8', 256, T.stem_sun.shape[0], T.stem_sun.raw, { linear: false });
  // lists of trees by kind and level
  const mk = (K, lv, wood) => { const a = new Uint32Array(K.trees.length), buf = G.buffer(a, gl.DYNAMIC_DRAW), id = [{}, 1, 0, 1]; id.buf = buf; id.type = gl.UNSIGNED_INT; id.bpe = 4; id.int = true; return { a, buf, n: 0, vao: G.vao(wood ? { aPos: [wood[0], 3], aNrm: [wood[1], 4, true], aUv: [wood[2], 2], aId: id } : { aId: id }, wood && wood[3]) }; };
  for (const K of W.kinds) { K.L = [0, 1, 2].map(l => mk(K, l, null)); K.WL = [mk(K, 0, K.hi), K.lo ? mk(K, 1, K.lo) : null]; }
  const cv = T.crown_v.f, cf = T.crown_f.raw, C = W.kinds[1].trees.find(t => t.crown), cm = C.m, cg = new Float32Array(cv.length / 3), cs = Math.hypot(cm[0], cm[4], cm[8]);
  for (let i = 0; i < cg.length; i++) { const x = cv[i * 3], y = cv[i * 3 + 1], z = cv[i * 3 + 2], q = Wood.scan([cm[0] * x + cm[1] * y + cm[2] * z + cm[3], cm[4] * x + cm[5] * y + cm[6] * z + cm[7], cm[8] * x + cm[9] * y + cm[10] * z + cm[11]]); for (let j = 0; j < q.n; j++) if (Math.abs(q.d[j]) < .006 || (Wood.F.tubes[q.t[j]].hero && q.d[j] < .02)) cg[i] = Math.max(cg[i], Math.min(1, Wood.F.c[(q.x[j] | 0) * 4 + 3] / cs * 8)); }
  const id = [new Uint32Array([C.i]), 1, 0, 1]; id.int = true; G.attrs({ aId: id }); id.int = true;
  W.crownWood = { vao: G.vao({ aPos: [cv, 3], aNrm: [pack8(normals(cv, cf), cg), 4, true], aUv: [T.crown_uv.f, 2], aId: id }, G.indexBuffer(cf)), n: cf.length };
}

// ---------------------------------------------------------------- bark close by, for every stem and branch she can climb
const RUN = 24, GRIDS = [[24, 10], [48, 20], [96, 36], [96, 84], [160, 176]];                 // nodes in one piece; rows and columns
export function buildTubes() {
  const F = Wood.F, n = new Float32Array(F.n * 8), rows = 1292, cols = 336, rl = new Float32Array(rows * cols * 2), rec = [], T = W.tubes = { list: [], sets: [] };
  for (let i = 0; i < F.n; i++) { n.set(F.c.subarray(i * 4, i * 4 + 4), i * 8); n.set(F.f.subarray(i * 4, i * 4 + 4), i * 8 + 4); } W.tNode = table(n);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { rl[(i * cols + j) * 2] = relief.nb.o[Math.min(i, relief.nb.nz - 1) * cols + j]; rl[(i * cols + j) * 2 + 1] = relief.trunk.o[Math.min(i, relief.trunk.nz - 1) * cols + j]; } W.tRel = G.texture('rg16f', cols, rows, rl, { wrap: 's' });
  for (const tr of F.trees) {
    if (tr.i < 0) continue; const o = { c: tr.c, r: tr.rad, tubes: [] }, seed = Math.abs(Math.sin(((tr.i * 7.13) % 97 + .5) * 3.1) * 43758.5453) % 1, top = W.kinds.find(k => k.k === tr.k).top;
    for (const t of tr.tubes) {
      const q = { c: t.c, r: t.rad, p: [] }, z0 = F.c[t.a * 4 + 2]; for (let a = t.a; a < t.b; a += RUN) {
        const b = Math.min(a + RUN, t.b), A = F.c.subarray(a * 4, a * 4 + 4), B = F.c.subarray(b * 4, b * 4 + 4), M1 = F.c.subarray((a + b >> 1) * 4), id = rec.length / 16, r = Math.max(A[3], B[3], M1[3]); let rad = 0; for (let i = a; i <= b; i++) rad = Math.max(rad, Math.hypot(F.c[i * 4] - M1[0], F.c[i * 4 + 1] - M1[1], F.c[i * 4 + 2] - M1[2]) + F.c[i * 4 + 3]);
        const uv = t.hero === 'trunk' ? [2, 0, 1 / 1.75, z0 / 1.75] : t.hero === 'nb' ? [2, .37, 1 / 1.75, z0 / 1.75 + .21] : [t.stem ? 2 : 1, t.u0, 1 / 1.6, t.v0]; rec.push(a, b, t.a, t.b, t.u0, t.v0, t.amp, t.hero === 'trunk' ? 1 : 0, ...uv, tr.i, .78 + .36 * seed, t.stem ? 1 : 0, clamp((M1[2] - tr.p[2]) / tr.sc / top, 0, .999));
        q.p.push({ id, c: [M1[0], M1[1], M1[2]], rad: rad + .02, r });
      }
      o.tubes.push(q);
    }
    T.list.push(o);
  }
  W.tChunk = table(new Float32Array(rec)); const N = rec.length / 16;
  T.sets = GRIDS.map(([r, c]) => { const a = new Uint32Array(Math.min(N, 3000)), buf = G.buffer(a, gl.DYNAMIC_DRAW), id = [{}, 1, 0, 1]; id.buf = buf; id.type = gl.UNSIGNED_INT; id.bpe = 4; id.int = true; const ix = []; for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) { const k = i * (c + 1) + j; ix.push(k, k + 1, k + c + 2, k, k + c + 2, k + c + 1); } return { r, c, a, buf, n: 0, vao: G.vao({ aId: id }, G.indexBuffer(new Uint16Array(ix))) }; });
}
function selectTubes(eye, fwd) {
  const T = W.tubes, off = (c, r) => { const dx = c[0] - eye[0], dy = c[1] - eye[1], dz = c[2] - eye[2], l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l > r && Math.acos(clamp((dx * fwd[0] + dy * fwd[1] + dz * fwd[2]) / l, -1, 1)) - Math.asin(r / l) > W.cone) return 1e9; return l - r; }; for (const s of T.sets) s.n = 0;
  for (const t of T.list) { if (off(t.c, t.r) > 8) continue; for (const q of t.tubes) { if (off(q.c, q.r) > 8) continue; for (const p of q.p) { const d = off(p.c, p.rad); if (d > (p.r > .06 ? 8 : 4.6)) continue; const e = Math.max(.0045, .011 * Math.max(d, 0)) / W.Q, need = 6.283 * p.r / e; let k = 0; while (k < 4 && (T.sets[k].c < need || .96 / T.sets[k].r > e * 3)) k++; const s = T.sets[k]; if (s.n < s.a.length) s.a[s.n++] = p.id; } } }
  for (const s of T.sets) if (s.n) { gl.bindBuffer(gl.ARRAY_BUFFER, s.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.a, 0, s.n); }
}
function drawTubes() {
  P.tube.use({ uPass: 0, uK: [.8, 0, 0] }); G.bind('t0', W.tNode); G.bind('t1', W.tChunk); G.bind('t3', W.stemTab); G.bind('tRel', W.tRel);
  for (const s of W.tubes.sets) if (s.n) { gl.uniform2i(P.tube.u.uGrid[0], s.r, s.c); gl.bindVertexArray(s.vao.id); gl.drawElementsInstanced(gl.TRIANGLES, s.vao.index.n, s.vao.index.type, 0, s.n); W.tris += s.vao.index.n / 3 * s.n; W.calls++; }
}
// level: [largest distance to the crown's edge, rows, columns, share of the leaves, growth]
const LOD = { o: [[4.5, 2, 1, 1, 1], [15, 1, 1, .5, 1.22], [99, 1, 1, .19, 1.75]], u: [[4, 2, 1, 1, 1], [12, 1, 1, 1, 1], [99, 1, 1, .4, 1.5]], b: [[1.6, 5, 2, 1, 1], [5, 2, 1, 1, 1], [99, 1, 1, .7, 1.15]], s: [[2.5, 6, 2, 1, 1], [6, 2, 1, 1, 1], [99, 1, 1, 1, 1]] };

export function sag(v) {                                       // the neighbour's limb, its moss and its shoots hang together
  const b = [Math.sign(v) || 1, 9.95, 2.9, Math.abs(v)]; W.land.u.uBend = b; W.scatters.moss_land.opt.bend = b;
  if (Math.abs(v - (W.sagWas || 0)) < 2e-5) return; W.sagWas = v; gl.activeTexture(gl.TEXTURE31); gl.bindTexture(gl.TEXTURE_2D, W.treeTab.id);
  for (const t of W.landTrees) { const k = clamp((9.95 - t.pos[0]) / 2.9) ** 2; gl.texSubImage2D(gl.TEXTURE_2D, 0, 2, t.i, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array([t.m[8], t.m[9], t.m[10], t.m[11] + v * k])); }
}
export function select(eye, fwd) {
  const q = W.Q; W.cone = 66 * D;
  for (const K of W.kinds) {
    const lod = LOD[K.k[0]]; for (const l of K.L) l.n = 0; for (const l of K.WL) if (l) l.n = 0;
    for (const t of K.trees) {
      const d = V.sub(t.c, eye), l = V.len(d); if (l > t.r) { const an = Math.acos(clamp(V.dot(d, fwd) / l, -1, 1)) - Math.asin(t.r / l); if (an > W.cone) continue; }
      const e = Math.max(l - t.r, 0); let k = 0; while (k < 2 && e > lod[k][0] * q) k++;
      const L = K.L[k]; L.a[L.n++] = t.i; if (t.crown) continue; const w = K.WL[1] && Math.hypot(t.pos[0] - eye[0], t.pos[1] - eye[1]) > (K.k[0] === 'o' ? 16 : K.k[0] === 'u' ? 7 : 6) * q ? K.WL[1] : K.WL[0]; w.a[w.n++] = t.i;
    }
    for (const l of [...K.L, ...K.WL]) if (l && l.n) { gl.bindBuffer(gl.ARRAY_BUFFER, l.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.a, 0, l.n); }
  }
  selectTubes(eye, fwd); const S = W.scatters, up = eye[2] - groundZ(eye[0], eye[1]);
  S.litter.select('eye', eye, fwd, 60, q); S.woodlitter.select('eye', eye, fwd, 24, q); S.farlitter.select('eye', eye, fwd, 26);
  S.gmoss.select('eye', eye, fwd, Math.max(5.5, up > 1.5 ? 9 : 0), q); S.ferns.select('eye', eye, fwd, 34, q); S.sorrel.select('eye', eye, fwd, 9, q); S.grass.select('eye', eye, fwd, 9); S.sticks.select('eye', eye, fwd, 5 * q);
  for (const k of ['moss_limb', 'moss_land', 'moss_trunk']) S[k].select('eye', eye, fwd, 5.5, q);
  for (const s of W.shrooms) s.select('eye', eye, fwd, 11);
}
export function selectShadow(view, c, r) {
  const S = W.scatters, n = view === 's0';
  S.litter.select(view, c, null, r, 1, n ? 1 : 2); S.woodlitter.select(view, c, null, r, 1, n ? 1 : 2); S.ferns.select(view, c, null, n ? r : r + .3, 1, n ? 0 : 1); S.sorrel.select(view, c, null, r, 1, n ? 0 : 1); S.grass.select(view, c, null, r, 1, 0); if (n) S.sticks.select(view, c, null, r, 1, 0);
  if (n) for (const k of ['moss_limb', 'moss_land', 'moss_trunk']) S[k].select(view, c, null, .5, 1, 1);
  for (const s of W.shrooms) s.select(view, c, null, r, 1, 0);
}

function skinsDraw(prog, pass, eye, fwd, far) {
  for (const s of W.skins) {
    prog.set(s.u);
    for (const c of s.chunks) {
      const d = V.sub(c.c, eye), l = V.len(d), e = Math.max(l - c.r, 0); if (e > far) continue;
      if (fwd && l > c.r && Math.acos(clamp(V.dot(d, fwd) / l, -1, 1)) - Math.asin(c.r / l) > W.cone) continue;
      const k = Math.min(s.ind.length - 1, e < .9 * W.Q ? 0 : e < 3 * W.Q ? 1 : 2); gl.bindVertexArray(c.vaos[k].id); gl.drawElements(gl.TRIANGLES, s.ind[k].n, s.ind[k].type, 0); W.tris += s.ind[k].n / 3; W.calls++;
    }
  }
}
const I4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function drawLog(prog) {                                // the fallen branch is the neighbour's limb once more
  const m = W.logM; prog.set({ uM: m, uK: [.55, 0, 0], uBend: NOBEND });
  for (const c of W.land.chunks) { const x = W.land.ind[0]; gl.bindVertexArray(c.vaos[0].id); gl.drawElements(gl.TRIANGLES, x.n, x.type, 0); W.tris += x.n / 3; }
  prog.set({ uM: I4 });
}
export function drawShadow(view, pass, c, r) {
  const S = W.scatters, u = { uPass: pass }; gl.disable(gl.CULL_FACE);
  P.litterS.use(u); S.litter.draw(view, P.litterS); S.woodlitter.draw(view, P.litterS);
  P.herbS.use(u); for (const k of ['ferns', 'sorrel', 'grass', 'sticks', 'moss_limb', 'moss_land', 'moss_trunk']) S[k].draw(view, P.herbS);
  P.propS.use(u); for (const s of W.shrooms) s.draw(view, P.propS);
  P.barkS.use(u).set({ uM: I4 }); drawLog(P.barkS);
}
export function drawWorld(eye, fwd, inside) {
  const a2c = v => v ? gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE) : gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE), S = W.scatters, Z = { uPass: 0 };
  P.bark.use(Z).set({ uM: I4 }); skinsDraw(P.bark, 0, eye, fwd, 60); if (eye[2] < 3 || !inside) drawLog(P.bark);
  if (!inside) drawTubes();
  P.herb.use(Z); for (const k of ['moss_limb', 'moss_land', 'moss_trunk', 'gmoss', 'ferns', 'sorrel', 'grass', 'sticks']) S[k].draw('eye', P.herb);
  P.shroom.use(Z); for (const s of W.shrooms) s.draw('eye', P.shroom);
  G.bind('t0', W.treeTab); G.bind('t1', W.leafTab); G.bind('t2', W.leafSun); G.bind('t3', W.stemTab);
  P.wood.use(Z); for (const K of W.kinds) { P.wood.set({ uTop: K.top, uFine: K.k[0] === 'b' || K.k[0] === 's' ? 1 : 0 }); for (const l of K.WL) if (l && l.n) { gl.bindVertexArray(l.vao.id); gl.drawElementsInstanced(gl.TRIANGLES, l.vao.index.n, l.vao.index.type, 0, l.n); W.tris += l.vao.index.n / 3 * l.n; W.calls++; } }
  P.wood.set({ uTop: 9, uFine: 0 }); gl.bindVertexArray(W.crownWood.vao.id); gl.drawElementsInstanced(gl.TRIANGLES, W.crownWood.n, W.crownWood.vao.index.type, 0, 1);
  a2c(true);
  P.crown.use(Z); for (const K of W.kinds) { const lod = LOD[K.k[0]]; K.L.forEach((l, k) => { if (!l.n) return; const [, r, c, sh, gr] = lod[k], n = Math.round(K.n * sh) * r * c * 6; P.crown.set({ uBase: K.base, uGrid1: 0, uGrow: gr }); gl.uniform2i(P.crown.u.uGrid[0], r, c); gl.bindVertexArray(l.vao.id); gl.drawArraysInstanced(gl.TRIANGLES, 0, n, l.n); W.tris += n / 3 * l.n; W.calls++; }); }
  if (!inside) { P.litter.use(Z); S.litter.draw('eye', P.litter); S.woodlitter.draw('eye', P.litter); S.farlitter.draw('eye', P.litter); if (W.fall) W.fall.draw(P.litter); }
  a2c(false);
  P.ground.use(Z).set({ uFar: 0 }); const NO = [0, 0]; gl.bindVertexArray(W.ground.vao.id);
  for (const t of W.ground.tiles) { const d = V.sub(t.c, eye), l = V.len(d); if (l > .8 && Math.acos(clamp(V.dot(d, fwd) / l, -1, 1)) - Math.asin(Math.min(.8 / l, 1)) > W.cone) continue; const q = t.r[l < 2.2 ? 0 : 1]; P.ground.set({ uTile: t.off || NO }); gl.drawElements(gl.TRIANGLES, q[1], gl.UNSIGNED_INT, q[0] * 4); W.tris += q[1] / 3; W.calls++; }
  P.ground.set({ uFar: 1, uTile: NO }); gl.bindVertexArray(W.far.id); gl.drawElements(gl.TRIANGLES, W.far.index.n, gl.UNSIGNED_INT, 0);
}

// ---------------------------------------------------------------- leaves in the air
export class Falling {
  constructor(n = 54) {
    const g = rng(9); this.n = n; this.L = Array.from({ length: n }, () => ({ o: [g() * 9, g() * 9, g() * 6], v: [-.12 + (g() - .5) * .3, -.08 + (g() - .5) * .3, -.55 - g() * .5], ph: [g() * 6.28, g() * 6.28], w: 2.2 + 3 * g(), sp: (g() - .5) * 6, am: .05 + .08 * g(), E: g() * 6.28, s: .055 + .045 * g(), k: 5 + (g() * 22 | 0) }));
    this.d = new Float32Array(4096 * 4); this.tex = G.texture('rgba32f', 4096, 1, this.d, { linear: false });
    const id = [Uint32Array.from({ length: n }, (_, i) => i), 1, 0, 1]; id.int = true; G.attrs({ aId: id }); id.int = true; this.vao = G.vao({ aId: id }, W.leafLods[1].index);
  }
  update(t, eye) {
    this.L.forEach((l, i) => {
      const th = l.w * t, wr = (a, c, s) => c + ((a - c + s / 2) % s + s) % s - s / 2, p = [wr(l.o[0] + l.v[0] * t, eye[0], 9), wr(l.o[1] + l.v[1] * t, eye[1], 9), wr(l.o[2] + l.v[2] * t, eye[2] + .6, 6)];
      p[0] += l.am * Math.sin(th + l.ph[0]) * Math.cos(l.E); p[1] += l.am * Math.sin(th + l.ph[0]) * Math.sin(l.E); p[2] += .35 * l.am * Math.cos(2 * (th + l.ph[0]));
      if (p[2] < groundZ(p[0], p[1]) + .03 || V.dist(p, eye) < .35) p[2] = -40;
      const m = M.mul(M.rot([0, 0, 1], l.E + l.sp * t), M.mul(M.rot([1, 0, 0], .85 * Math.sin(th + l.ph[0] + .6)), M.rot([0, 1, 0], .5 * Math.sin(1.3 * th + l.ph[1])))), q = M.toQuat(m);
      this.d.set([...p, l.s, q[0] * .9999, q[1] * .9999, q[2] * .9999, l.k], i * 8);
    });
    G.bind('t0', this.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4096, 1, gl.RGBA, gl.FLOAT, this.d);
  }
  draw(p) { G.bind('t0', this.tex); const l = W.leafLods[1]; G.bind('t1', l.mesh.tex); p.set({ uFall: 1, uN: l.mesh.N }); gl.bindVertexArray(this.vao.id); gl.drawElementsInstanced(gl.TRIANGLES, l.index.n, l.index.type, 0, this.n); p.set({ uFall: 0 }); }
}

// ---------------------------------------------------------------- the hollow
export function buildDen(N) {
  const dat = (l, c) => { const n = l.length / 3, o = new Uint8Array(n * 4); for (let i = 0; i < n; i++) o.set([l[i * 3], l[i * 3 + 1], l[i * 3 + 2], c ? c[i] : 0], i * 4); return o; };
  const [n, m] = N.cav_v.shape, idx = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; idx.push(a, b, b + m, a, b + m, a + m); }
  const add = (v, f, l, c, uv, kind) => ({ kind, vao: G.vao({ aPos: [v, 3], aNrm: [pack8(normals(v, f)), 4, true], aDat: [dat(l, c), 4, true], ...(uv ? { aUv: [uv, 2] } : {}) }, G.indexBuffer(f)) });
  W.den = [add(N.cav_v.f, new Uint32Array(idx), N.cav_l.raw, N.cav_c.raw, null, 0), add(N.nest_v.f, N.nest_f.raw, N.nest_l.raw, null, null, 1), add(N.nl_v.f, N.nl_f.raw, N.nl_l.raw, N.nl_c.raw, N.nl_uv.f, 2), add(N.st_v.f, N.st_f.raw, N.st_l.raw, N.st_c.raw, null, 3)];
  const a = N.nestM.f; W.cache = []; for (let k = 0; k < a.length; k += 16) W.cache.push({ m: [a[k], a[k + 1], a[k + 2], a[k + 4], a[k + 5], a[k + 6], a[k + 8], a[k + 9], a[k + 10]], p: [a[k + 3], a[k + 7], a[k + 11]] });
  W.cache.sort((x, y) => x.p[2] - y.p[2]);
}
export function drawDen(sun) {
  P.den.use({ uPass: 0, uHoleSun: sun }); 
  for (const d of W.den) { P.den.set({ uKind: d.kind }); if (d.kind === 2) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.bindVertexArray(d.vao.id); gl.drawElements(gl.TRIANGLES, d.vao.index.n, d.vao.index.type, 0); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); W.tris += d.vao.index.n / 3; }
}
export function buildHawk(H) {
  const part = k => { const v = H[k + '_v'].f, f = H[k + '_f'].raw, n = v.length / 3, d = new Uint8Array(n * 4), c = H[k + '_c'].raw, q = H[k + '_k'].raw; for (let i = 0; i < n; i++) d.set([c[i], q[i], 0, 0], i * 4); return G.vao({ aPos: [v, 3], aNrm: [pack8(normals(v, f)), 4, true], aDat: [d, 4, true], aUv: [H[k + '_uv'].f, 2] }, G.indexBuffer(f)); };
  W.hawk = { b: part('b'), a: part('a'), h: part('h') };
}
export function buildLights(L) {
  for (const [k, n] of [['play', 'tPlay'], ['wide', 'tWide']]) {
    const r = L['probe_' + k], [X_, Y_, Z_] = r.shape, top = r.k[0], raw = r.raw, o = new Float32Array(X_ * Y_ * Z_ * 6 * 3);
    for (let x = 0; x < X_; x++) for (let y = 0; y < Y_; y++) for (let z = 0; z < Z_; z++) for (let f = 0; f < 6; f++) for (let c = 0; c < 3; c++) { const v = raw[((((x * Y_ + y) * Z_ + z) * 6) + f) * 3 + c] / 255; o[(((f * Z_ + z) * Y_ + y) * X_ + x) * 3 + c] = v * v * top; }
    W[n] = G.texture3D('rg11', X_, Y_, Z_ * 6, o);
  }
  const s = L.shaft; W.tShaft = G.texture('r8', s.shape[1], s.shape[0], s.raw);
}
