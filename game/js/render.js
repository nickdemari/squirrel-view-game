// One frame: near shadows, the wood through the fisheye, then occlusion, shafts, lens blur, glare, eyelids and tone.
import * as G from './gl.js';
import { gl } from './gl.js';
import * as X from './shaders.js';
import { V, M, SUN, clamp, damp } from './math.js';
import * as World from './world.js';
import { P, W } from './world.js';
import * as Paw from './paw.js';

const F = new Float32Array(22 * 4), LENS = 2.3333;
let ubo, T = null, SH, LUT, ex = 0, fo = 0, E, FO, c1 = null, bodyVao, prev = null, frame = 0;
export const R = { w: 0, h: 0, scale: 1, lens: 1, fur: 1, detail: 1, exposure: [-.6, .9, 0], stop: .0009, focus: 0, focusSpeed: 6, nearFocus: .07, lid: [0, 1, 0, 0], fx: [.45, .34], shutter: .5, first: true, shafts: true, dof: true };

export function programs() {
  const p = (n, f) => P[n] = new G.Program(n, X.quadVS, f);
  p('ao', X.aoFS); p('shaft', X.shaftFS); p('blur', X.blurFS); p('compose', X.composeFS); p('down', X.downFS); p('up', X.upFS); p('meter', X.meterFS); p('focus', X.focusFS); p('dof', X.dofFS); p('dof2', X.dof2FS); p('final', X.finalFS);
}
export function setup(lut) {
  ubo = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferData(gl.UNIFORM_BUFFER, F.byteLength, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
  LUT = lut; const sm = n => { const d = G.texture('d24', n, n, null, { shadow: true }); return G.target([], d); }; SH = [sm(4096), sm(4096)];
  const one = () => G.target([G.texture('rgba16f', 1, 1, null, { linear: false })]); E = [one(), one()]; FO = [one(), one()];
  // her head and ears, seen only as a shadow (src/extras.py)
  const v = [], f = [], add = (c, r, tilt) => { const b0 = v.length / 3; for (let i = 0; i <= 8; i++) for (let j = 0; j < 14; j++) { const a = Math.PI * i / 8, b = j / 14 * 6.2832, q = [Math.cos(a) * r[0], Math.sin(a) * Math.cos(b) * r[1], Math.sin(a) * Math.sin(b) * r[2]], s = Math.sin(tilt), k = Math.cos(tilt); v.push(c[0] + q[0], c[1] + q[1] * k + q[2] * s, c[2] - q[1] * s + q[2] * k); if (i < 8) { const x = b0 + i * 14 + j, y = b0 + i * 14 + (j + 1) % 14; f.push(x, y, y + 14, x, y + 14, x + 14); } } };
  for (const [c, r, t] of [[[-.012, 0, -.004], [.024, .0165, .017], 0], [[.008, 0, -.010], [.013, .009, .009], 0], [[-.028, .0125, .024], [.0055, .0066, .0190], .22], [[-.028, -.0125, .024], [.0055, .0066, .0190], -.22]]) add(c, r, t);
  bodyVao = G.vao({ aPos: [new Float32Array(v), 3] }, G.indexBuffer(new Uint16Array(f)));
}
export function resize(w, h) {
  w = Math.max(2, Math.round(w / 2) * 2); h = Math.max(2, Math.round(h / 2) * 2); if (T && R.w === w && R.h === h) return;
  if (T) Object.values(T).flat().forEach(G.drop); R.w = w; R.h = h; R.first = true; const col = (a, b, f = 'rgba16f') => G.target([G.texture(f, a, b)]), H = [w >> 1, h >> 1];
  const depth = G.texture('d32', w, h, null, { linear: false }), scene = G.target([G.texture('rgba16f', w, h)], depth);
  T = { ms: G.msaa(w, h, G.caps.samples), scene, comp: col(w, h), ao: [col(...H), col(...H)], sh: [col(...H), col(...H)], dof: col(...H), dof2: col(...H), mip: [] };
  for (let i = 0, a = H[0], b = H[1]; i < 6; i++) { T.mip.push(col(Math.max(a, 2), Math.max(b, 2), 'rgba16f')); a >>= 1; b >>= 1; }
}
const LR = V.unit(V.cross([0, 0, 1], SUN)), LU = V.cross(SUN, LR);
function light(o, c, h, dz, n) {
  const tx = 2 * h / n, a = Math.round(V.dot(c, LR) / tx) * tx, b = Math.round(V.dot(c, LU) / tx) * tx, d = V.dot(c, SUN);
  F.set([...V.mul(LR, 1 / h), -a / h, ...V.mul(LU, 1 / h), -b / h, ...V.mul(SUN, -1 / dz), d / dz], o * 4);
}
// where a point of the wood falls in the picture: x, y in -1..1 and how large a metre looks there; null behind her
export function screen(p, cam) {
  const asp = R.w / R.h, lx = Math.max(LENS, 2.1 / asp) * R.lens, d = V.sub(p, cam.eye), l = V.len(d), x = V.dot(d, cam.right) / l, y = V.dot(d, cam.up) / l, z = V.dot(d, cam.fwd) / l; if (z < .2) return null;
  const s = Math.sqrt(Math.max(0, .5 - .5 * z)) / (Math.hypot(x, y) + 1e-7); return [x * s * lx, y * s * lx * asp, .5 * lx / l];
}
const pass = (to, p, u) => { G.into(to); p.use(u); G.fullscreen(); };

export function draw(dt, t, cam, S) {                          // S: squirrel, arms, inside, items, hawk, sun on her ...
  if (R.skip) return; frame++; const { eye, right, up, back, fwd } = cam, asp = R.w / R.h, lx = Math.max(LENS, 2.1 / asp) * R.lens, ly = lx * asp;
  if (!prev || R.first) prev = { right, up, back, eye, lx, ly };
  const cut = V.dist(prev.eye, eye) > .6;
  F.set([...right, lx, ...up, ly, ...back, t, ...eye, S.wind], 0); F.set([...SUN, S.inside, 3.024, 2.510, 1.875, 1], 16);
  light(6, S.fig ? S.pose.C : V.mad(eye, fwd, S.inside ? 0 : .28), .85, 2.6, 4096);
  if (!c1 || V.dist(c1, eye) > .9) { c1 = V.mad(eye, fwd, .8); light(9, c1, 4.6, 8, 4096); c1 = [...eye]; W.redo = true; }
  const q = cut ? { right, up, back, eye, lx, ly } : prev; F.set([...q.right, q.lx, ...q.up, q.ly, ...q.back, 0, ...q.eye, 0], 48);
  F.set([R.w, R.h, 1 / R.w, 1 / R.h, ...S.hawk.p, S.hawk.on, ...S.hawk.f, S.hawk.fold, ...S.body, S.part, R.detail, frame % 1024, S.sun, R.shutter, ...(S.fig ? S.pose.C : [0, 0, 0]), S.fig ? S.show : 0], 64);
  gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, F); prev = { right, up, back, eye, lx, ly };
  W.tris = 0; W.calls = 0; W.Q = R.detail; W.logM ??= S.logM; gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);

  World.sag(S.sag || 0);
  // near shadows: a crisp one that follows her, a wide one redrawn when she has moved on
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); const c0 = S.fig ? S.pose.C : V.mad(eye, fwd, .28);
  G.into(SH[0], gl.DEPTH_BUFFER_BIT);
  if (S.inside < .5) { World.selectShadow('s0', c0, 1.0); World.drawShadow('s0', 1, c0, 1.0); P.propS.use({ uPass: 1, uInst: 0, uM: S.bodyM }); if (!S.fig) { gl.bindVertexArray(bodyVao.id); gl.drawElements(gl.TRIANGLES, bodyVao.index.n, bodyVao.index.type, 0); } for (const a of S.acorns) if (V.dist(a.p, eye) < 1.3) { P.propS.set({ uM: a.m }); gl.bindVertexArray(W.acorn.id); gl.drawElements(gl.TRIANGLES, W.acorn.index.n, W.acorn.index.type, 0); } }
  if (S.armsOn) Paw.shadow(S.arms, 1); if (S.fig) S.fig.shadow(S.pose, 1); else if (S.trunk && S.inside < .5) S.trunk.shadow(1, R.fur);
  if (W.redo && S.inside < .5) { W.redo = false; G.into(SH[1], gl.DEPTH_BUFFER_BIT); World.selectShadow('s1', V.mad(eye, fwd, .8), 5.4); World.drawShadow('s1', 2, eye, 5.4); }
  gl.disable(gl.POLYGON_OFFSET_FILL);

  // the picture
  G.bind('tS0', SH[0].depth); G.bind('tS1', SH[1].depth); G.bind('tPlay', W.tPlay); G.bind('tWide', W.tWide); G.bind('tShaft', W.tShaft); for (const k in W.tex) G.bind(k, W.tex[k]);
  G.into(T.ms, gl.DEPTH_BUFFER_BIT); World.select(eye, fwd);
  if (S.armsOn && (!S.fig || S.show > .3)) Paw.draw(S.arms, R.fur, S.bib || 0, S.fig ? 1 : 0); if (S.fig) S.fig.draw(S.pose, R.fur, S.show); else if (S.trunk && S.inside < .5 && S.trunk.seen(cam)) S.trunk.draw();
  for (const a of S.acorns) { P.acorn.use({ uPass: 0, uInst: 0, uM: a.m, uS: a.s, uBib: a.bib || 0 }); gl.bindVertexArray(W.acorn.id); gl.drawElements(gl.TRIANGLES, W.acorn.index.n, W.acorn.index.type, 0); }
  if (V.dist(eye, [.2, 0, 6.56]) < 2.6) World.drawDen(S.holeSun);
  World.drawWorld(eye, fwd, S.inside > .5);
  if (S.hawk.parts) { P.hawk.use({ uPass: 0, uInst: 0 }); for (const h of S.hawk.parts) { P.hawk.set({ uM: h.m }); const v = W.hawk[h.k]; gl.bindVertexArray(v.id); gl.drawElements(gl.TRIANGLES, v.index.n, v.index.type, 0); } }
  P.sky.use(); G.fullscreen();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); P.dust.use({ uPass: 0, uDen: S.inside > .5 ? 1 : 0 }); G.noArray(); gl.drawArrays(gl.POINTS, 0, S.inside > .5 ? 900 : 1500); if (S.scent) S.scent(); gl.disable(gl.BLEND); gl.depthMask(true);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms.id); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.id); gl.blitFramebuffer(0, 0, R.w, R.h, 0, 0, R.w, R.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);

  gl.disable(gl.DEPTH_TEST); const c = T.scene.cols[0], z = T.scene.depth, tx = f => f.cols[0];
  G.bind('t0', z); pass(T.ao[0], P.ao); pass(T.sh[0], P.shaft);
  G.bind('t0', tx(T.ao[0])); pass(T.ao[1], P.blur, { uDir: [1, 0], uAo: 1 }); G.bind('t0', tx(T.ao[1])); pass(T.ao[0], P.blur, { uDir: [0, 1], uAo: 1 });
  G.bind('t0', tx(T.sh[0])); pass(T.sh[1], P.blur, { uDir: [1.5, 0], uAo: 0 }); G.bind('t0', tx(T.sh[1])); pass(T.sh[0], P.blur, { uDir: [0, 1.5], uAo: 0 });
  G.bind('t0', c); G.bind('t1', z); G.bind('t2', tx(T.ao[0])); G.bind('t3', tx(T.sh[0])); pass(T.comp, P.compose);
  let src = T.comp; T.mip.forEach((m, i) => { G.bind('t0', tx(src)); pass(m, P.down, { uPx: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); src = m; });
  G.bind('t0', tx(T.mip[4])); G.bind('t1', tx(E[ex])); ex ^= 1; pass(E[ex], P.meter, { uE: [R.exposure[0], R.exposure[1], R.first ? 1 : damp(dt, 2.6), R.exposure[2]] });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = T.mip.length - 1; i > 0; i--) { G.bind('t0', tx(T.mip[i])); pass(T.mip[i - 1], P.up, { uPx: [1 / T.mip[i].w, 1 / T.mip[i].h], uMix: .82 }); } gl.disable(gl.BLEND);
  G.bind('t0', z); G.bind('t1', tx(FO[fo])); fo ^= 1; pass(FO[fo], P.focus, { uF: [R.focus, R.first ? 1 : damp(dt, R.focusSpeed), R.nearFocus, 0] });
  G.bind('t0', tx(T.comp)); G.bind('t1', z); G.bind('t2', tx(FO[fo])); pass(T.dof, P.dof, { uStop: [R.stop, R.h * .016] });
  G.bind('t0', tx(T.dof)); pass(T.dof2, P.dof2); G.bind('t0', tx(T.comp));
  G.bind('t2', tx(T.dof2)); G.bind('t3', tx(T.mip[0])); G.bind('t4', tx(E[ex])); G.bind('tLut', LUT); pass(null, P.final, { uLid: R.lid, uFx: [R.fx[0], R.fx[1], 0] });
  R.first = false;
}
export function peek() { const a = new Float32Array(4), r = i => { gl.bindFramebuffer(gl.FRAMEBUFFER, i.id); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, a); return a[0]; }; return { ev: r(E[ex]), focus: Math.exp(r(FO[fo])) }; }
