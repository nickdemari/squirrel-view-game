import * as G from './gl.js';
import { gl } from './gl.js';
import * as A from './assets.js';
import * as World from './world.js';
import { W } from './world.js';
import * as Surf from './surfaces.js';
import * as Wood from './wood.js';
import * as Paw from './paw.js';
import * as Ren from './render.js';
import { R } from './render.js';
import { Squirrel } from './squirrel.js';
import { V, M, clamp, damp } from './math.js';
import { Game } from './game.js';
import * as Sound from './audio.js';
import { Input } from './input.js';

const $ = id => document.getElementById(id), canvas = $('view');
const fail = m => { $('err').textContent = m; $('play').disabled = true; $('playText').textContent = 'Cannot start'; };

async function start() {
  if (!G.init(canvas)) return fail('This game needs WebGL 2 with floating-point colour. Try a current desktop browser with graphics acceleration on.');
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (window.SV) SV.run = false; document.body.classList.add('menu'); fail('The graphics card let go of the picture. Reload the page to carry on.'); });
  const PIC = ['bark_col', 'bark_cav', 'bark_nx', 'bark_ny', 'barkfar_nx', 'barkfar_ny', 'micro_nx', 'micro_ny', 'micro_v', 'leaf_col', 'leaf_sdf', 'leaf_vein', 'humus_col', 'humus_nx', 'humus_ny', 'carpet_col', 'carpet_nx', 'carpet_ny', 'sun_ground', 'sky_ground', 'pano'], DAT = ['oak', 'floor', 'trees', 'leafsun', 'light', 'den', 'hawk', 'paw'];
  A.load.all = 53.1e6; const bar = $('bar'), txt = $('playText'); let shown = 0;
  A.load.cb = () => { const f = Math.min(A.load.got / A.load.all, 1); bar.style.width = f * 92 + '%'; const n = Math.round(A.load.got / 1e6); if (n !== shown) { shown = n; txt.textContent = `Waking up, ${n} of ${Math.round(A.load.all / 1e6)} MB`; } };
  World.programs(); Ren.programs();
  const pics = {}, dat = {};
  await Promise.all([...PIC.map(async n => pics[n] = await A.image(n + '.webp')), (async () => pics.agx = await A.image('agx.png'))(), ...DAT.map(async n => dat[n] = await A.data(n)), Sound.load()]);
  txt.textContent = 'Opening an eye'; await new Promise(r => setTimeout(r, 30));

  // several grey pictures become the channels of one texture, on the graphics card
  const join = new G.Program('join', `out vec2 u; void main() { u = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.); gl_Position = vec4(u * 2. - 1., 0., 1.); }`, `in vec2 u; out vec4 o; uniform sampler2D t0, t1, t2, t3; uniform int uN; void main() { vec4 a = texture(t0, u); o = uN == 0 ? a : uN == 1 ? vec4(a.rgb, texture(t1, u).r) : uN == 2 ? vec4(a.r, texture(t1, u).r, 0., 1.) : vec4(a.r, texture(t1, u).r, texture(t2, u).r, 1.); }`);
  const tex = (fmt, names, mode, opt = {}) => {
    const im = names.map(n => pics[n]), src = im.map((b, i) => G.texture(fmt === 'srgba8' && i === 0 ? 'srgba8' : 'rgba8', b.width, b.height, b)), w = im[0].width, h = im[0].height, t = G.texture(fmt, w, h, null, { mip: true, ...opt }), f = G.target([t]);
    src.forEach((s, i) => G.bind('t' + i, s)); G.into(f); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); join.use({ uN: mode }); G.fullscreen(); gl.deleteFramebuffer(f.id); gl.activeTexture(gl.TEXTURE31); gl.bindTexture(gl.TEXTURE_2D, t.id); if (opt.mip !== false) gl.generateMipmap(gl.TEXTURE_2D);
    src.forEach(G.free); names.forEach(n => { if (n !== 'sun_ground') pics[n].close(); }); return t;
  };
  const wrap = { wrap: true, aniso: 8 };
  W.tex = { tBark: tex('srgba8', ['bark_col', 'bark_cav'], 1, wrap), tBarkN: tex('rg8', ['bark_nx', 'bark_ny'], 2, wrap), tBarkFar: tex('rg8', ['barkfar_nx', 'barkfar_ny'], 2, wrap), tMicro: tex('rgba8', ['micro_nx', 'micro_ny', 'micro_v'], 3, wrap),
    tLeaf: tex('srgba8', ['leaf_col', 'leaf_sdf'], 1, { aniso: 8 }), tVein: G.texture('r8', pics.leaf_vein.width, pics.leaf_vein.height, pics.leaf_vein, { mip: true, aniso: 4 }), tHumus: tex('srgba8', ['humus_col'], 0, wrap), tHumusN: tex('rg8', ['humus_nx', 'humus_ny'], 2, wrap), tCarpet: tex('srgba8', ['carpet_col'], 0, wrap), tCarpetN: tex('rg8', ['carpet_nx', 'carpet_ny'], 2, wrap), tSun: tex('rg8', ['sun_ground', 'sky_ground'], 2, { mip: false }), tPano: G.texture('rgba8', pics.pano.width, pics.pano.height, pics.pano, { wrap: 's' }) };
  const px = b => { const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); return x.getImageData(0, 0, b.width, b.height); };
  const sg = px(pics.sun_ground); Surf.setSun({ d: sg.data, w: sg.width, h: sg.height });
  const la = px(pics.agx), lut = new Uint8Array(65 ** 3 * 4); lut.set(la.data);           // rows: b * 65 + g, columns: r
  const lt = G.texture3D('rgba8', 65, 65, 65, lut);
  Surf.build(dat.oak, dat.floor, dat.trees, dat.light); World.buildLights(dat.light); World.buildFloor(dat.floor); await 0; World.buildOaks(dat.oak); await 0; World.buildTrees(dat.trees, dat.leafsun); World.buildTubes(); World.buildDen(dat.den); World.buildHawk(dat.hawk); Paw.build(dat.paw); W.fall = new World.Falling();
  const m = dat.floor.log_M.f; W.logM = new Float32Array([m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, m[3], m[7], m[11], 1]);
  Ren.setup(lt); for (const k in World.P) World.P[k].finish();
  const she = new Squirrel(dat.paw), game = new Game(she, dat, $); window.SV = { she, game, R, W, Surf, Wood, Ren, G, V, M, run: true };
  canvas.width = Math.min(canvas.clientWidth, 1280); canvas.height = Math.min(canvas.clientHeight, 720); Ren.resize(canvas.width, canvas.height); canvas.style.opacity = 0; const px1 = new Uint8Array(4); let wn = 0;
  for (const _ of game.warm()) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1); bar.style.width = 92 + 8 * ++wn / 7 + '%'; await new Promise(r => setTimeout(r, 0)); }
  bar.style.width = '100%'; let shown2 = 0; const show = () => ++shown2 < 4 ? requestAnimationFrame(show) : canvas.style.opacity = ''; requestAnimationFrame(show); $('play').disabled = false; menu(game); loop(game);
}

function menu(game) {
  let ended = false; const inp = game.input = new Input(canvas, $), B = document.body, clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, set = (h, l, sc, btn, more) => { $('head').textContent = h; $('lead').textContent = l; $('score').textContent = sc || ''; $('score').hidden = !sc; $('playText').textContent = btn; $('again').hidden = !more; B.classList.add('menu'); B.classList.toggle('end', ended); inp.end(); $('play').focus({ preventScroll: true }); };
  const title = () => { set('Squirrel View', $('lead').textContent, game.best.time ? `Best time ${clock(game.best.time)}` : '', 'Open your eyes'); game.go('title'); };
  const resume = () => { game.paused = false; B.classList.remove('menu'); Sound.start(); inp.begin(); canvas.focus({ preventScroll: true }); };
  const begin = () => { game.done = 0; game.start = 0; if (game.mode === 'title' || game.mode === 'over') game.start = .001; else game.begin(); resume(); };
  $('play').onclick = () => { if (game.paused) resume(); else { ended = false; begin(); } };
  $('again').onclick = () => { game.paused = false; ended = false; begin(); };
  inp.onPause = () => { if (game.paused || ended || game.mode === 'title') return; game.paused = true; game.pausedAt = performance.now(); Sound.hush(true); set('Paused', 'The wood holds its breath.', `${game.stored} of 8 acorns home, ${clock(Math.round(game.time))}`, 'Carry on', true); };
  inp.onHide = h => { if (!game.paused) Sound.hush(h); }; addEventListener('keydown', e => { if (e.code === 'KeyP' && game.paused && !e.repeat && e.timeStamp > game.pausedAt) resume(); });
  game.onEnd = e => {
    ended = true; const lp = e.leap === 1 ? '1 leap from tree to tree' : `${e.leap} leaps from tree to tree`, dg = e.dodge === 1 ? '1 hawk dodged' : `${e.dodge} hawks dodged`;
    if (e.won) set(e.first && e.best ? 'Best winter yet' : 'The hoard is full', 'Eight acorns, a dry hollow, and nothing left to do but sleep.', `${clock(e.time)}, ${lp}, ${dg}.${e.first ? '' : ` Best time ${clock(e.best)}`}`, 'Another afternoon'); else set('The hawk wins', 'It was patient, and you were in the open.', `${e.stored} of ${e.goal} acorns home, ${clock(e.time)}, ${lp}`, 'Try again');
  };
  const o = game.best, look = $('oLook'), vol = $('oVol'), calm = $('oCalm'); look.value = o.look ?? 1; vol.value = o.vol ?? .9; calm.checked = o.calm ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const apply = () => { game.speed = +look.value; Sound.vol.v = +vol.value; game.calm = calm.checked ? .12 : 1; }; for (const e of [look, vol, calm]) e.addEventListener('input', () => { apply(); game.save({ look: +look.value, vol: +vol.value, calm: calm.checked }); }); apply();
  inp.onMute = () => { vol.value = +vol.value ? 0 : .9; apply(); }; title();
}

function loop(game) {
  let last = performance.now(), t = 0, avg = 1 / 60, trial = null, hold = 3, good = 0; const q = { s: 1 };
  const size = () => { const d = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight, top = 2560 * 1440, k = Math.min(1, Math.sqrt(top / (w * d * h * d))); const cw = Math.round(w * d * k), ch = Math.round(h * d * k); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; } Ren.resize(cw * q.s, ch * q.s); };
  addEventListener('resize', () => { R.first = true; });
  const frame = now => {
    requestAnimationFrame(frame); if (!SV.run) { last = now; return; } if (document.hidden) { last = now; return; }
    const raw = Math.max(0, now - last) / 1000, dt = Math.min(raw, .05); last = now; t += dt; size();
    // keeps the picture fluent: gives up resolution first, then hair and distance; takes it back if that did not help (a slow screen, not a slow card)
    if (!SV.fixed && raw < .25 && !game.paused) {
      avg += (raw - avg) * .05; hold -= raw;
      if (trial) { if (++trial.n > 70) { if (avg > trial.avg * .94) { q.s = trial.s; R.fur = trial.fur; R.detail = trial.det; hold = 40; } trial = null; } }
      else if (avg > 1 / 50 && hold < 0) { trial = { s: q.s, fur: R.fur, det: R.detail, avg, n: 0 }; if (q.s > .66) q.s = Math.max(.62, q.s - .12); else { R.fur = .45; R.detail = .7; } good = 0; }
      good = avg < 1 / 57 ? good + 1 : 0; if (good > 1200 && q.s < 1 && !trial) { good = 0; q.s = Math.min(1, q.s + .06); }
    }
    try { game.frame(dt, t); } catch (e) { SV.run = false; console.error(e); }
    SV.ms = (SV.ms || 16) * .95 + raw * 1000 * .05;
  };
  SV.q = q; SV.shot = (dt = 1 / 60, n = 1) => { for (let i = 0; i < n; i++) { t += dt; size(); game.frame(dt, t); } };
  requestAnimationFrame(frame);
}
start().catch(e => { console.error(e); fail('Something went wrong while loading: ' + e.message.slice(0, 300)); });
