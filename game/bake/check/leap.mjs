// node leap.mjs   Runs the squirrel's body without any picture: every landing the ring promises must come true, at any frame rate, and she must never leave the surface.
import fs from 'node:fs';
globalThis.WebGL2RenderingContext = class {};
const root = new URL('../../', import.meta.url), { V, groundZ } = await import(new URL('js/math.js', root)), S = await import(new URL('js/surfaces.js', root)), Wood = await import(new URL('js/wood.js', root)), { Squirrel } = await import(new URL('js/squirrel.js', root));
const T = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, u32: Uint32Array, f32: Float32Array }, D = Math.PI / 180;
const read = n => { const o = {}; for (const e of JSON.parse(fs.readFileSync(new URL(`assets/${n}.json`, root)))) { const u = Uint8Array.from(Buffer.from(e.d, 'base64')), raw = new T[e.t](u.buffer), m = e.lo ? e.lo.length : 0; o[e.n] = { raw, shape: e.s, f: e.t === 'f32' ? raw : Float32Array.from(raw, (v, i) => m ? e.lo[i % m] + e.k[i % m] * v : v) }; } return o; };
S.build(read('oak'), read('floor'), read('trees'), read('light')); const she = new Squirrel(read('paw')), R = (s => () => (s = s + 0x6D2B79F5 | 0, ((Math.imul(s ^ s >>> 15, 1 | s) ^ s >>> 7) >>> 0) / 4294967296))(7); let bad = 0;
const say = (ok, m) => { if (!ok) bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + m); }, fly = dt => { let t = 0; while (she.mode === 'air' && t < 4) { she.step(dt, { x: 0, y: 0 }); t += dt; } return t; };

{                                                              // the gap between the two old oaks, from many places and headings
  let n = 0, ok = 0; const miss = [];
  for (const way of [1, -1]) for (const s0 of way > 0 ? [4.0, 4.2, 4.4, 4.5] : [.2, .4, .7]) for (const yaw of [-8, -4, 0, 4, 8]) for (const run of [0, 1]) for (const fps of [30, 60, 120]) {
    she.reset(); const x = way > 0 ? s0 - .9 : 6.55 + s0 + .9; she.place(way > 0 ? [x, 0, 6.8] : [x, 0, 6.35], [way, 0, 0], -6 * D); const dt = 1 / fps; let t = 0; while (way * (she.p[0] - (way > 0 ? s0 : 6.55 + s0)) < -.01 && t < 4) { she.step(dt, { x: 0, y: 1, run: !!run }); t += dt; }
    she.turn(yaw * D, way > 0 ? 0 : -14 * D); she.jump(); fly(dt); n++; if (she.kind !== 'ground' && she.p[2] > 5.4) ok++; else miss.push(`${way} s ${s0} yaw ${yaw} run ${run} fps ${fps} -> ${she.kind} ${she.p.map(v => v.toFixed(2))}`);
  }
  say(ok === n, `old gap: ${ok} of ${n} leaps stay in the trees ${miss.slice(0, 4).join(' | ')}`);
}
{                                                              // from all over the wood, looking about: does she land in the ring?
  let rings = 0, ok = 0, worst = 0, tries = 0, view = 0; const miss = [], far = [], linked = new Map(), t0 = performance.now(); let aims = 0;
  const spots = []; for (const t of Wood.F.tubes) if (!t.old && t.len > .8 && t.r0 > .012 && Math.hypot(t.c[0] - 4.5, t.c[1] - .8) < 15 && t.c[2] < 12) spots.push(t);
  for (let i = 0; i < 1500; i++) {
    const t = spots[R() * spots.length | 0], x = t.a + (t.b - t.a) * (.1 + .8 * R()), a = Wood.at(t.id, x); if (a.r < .0105) continue; const an = R() * 6.28, n = t.up > .6 ? V.add(V.mul(a.N, Math.cos(an)), V.mul(a.B, Math.sin(an))) : V.perp([0, 0, 1], a.T); she.reset(); she.place(V.mad(a.c, n, a.r + .05), V.unit([R() - .5, R() - .5, R() - .5]), (R() * 129 - 40) * D); she.pitch = Math.min(she.pitch, she.most()); tries++; const g = she.aim(); aims++; if (!g) continue; rings++;
    const F0 = she.look(), dt = 1 / [30, 60, 120][i % 3], from = Wood.F.tubes[t.id].tree; she.jump(); const F1 = she.look(); view = Math.max(view, Math.acos(Math.min(1, V.dot(F0, F1))) / D); fly(dt); const d = V.dist(V.mad(she.p, she.kind === 'ground' ? [0, 0, 1] : g.n, 0), g.q); far.push(Math.hypot(g.q[0] - t.c[0], g.q[1] - t.c[1])); if (d < .07 && she.mode === 'run') { ok++; const to = g.tube >= 0 ? Wood.F.tubes[g.tube].tree : g.kind; if (to !== from) linked.set(from + '>' + to, 1); } else miss.push(`${t.id}->${g.kind}${g.tube} off ${d.toFixed(2)} now ${she.kind}`); worst = Math.max(worst, d);
  }
  say(ok >= rings * .985, `ring: ${ok} of ${rings} landings within 7 cm (${tries} places tried, ${linked.size} tree-to-tree routes seen, ${((performance.now() - t0) / aims).toFixed(2)} ms each) ${miss.slice(0, 5).join(' | ')}`); say(view < .5, `take-off moves the view by at most ${view.toFixed(2)} deg`);
}
{                                                              // clinging to a stem she can look all the way round, straight out at the next tree included, with an even hand
  let stuck = 0, n = 0, worst = 0; for (const way of ['turn', 'peer']) for (const id of Wood.F.trees.filter(t => t.i >= 0 && !t.old && Math.hypot(t.p[0] - 4.5, t.p[1] - .8) < 12).slice(0, 12).map(t => t.tubes[0].id)) for (const tilt of [0, .2, -.3]) {
    const t = Wood.F.tubes[id], a = Wood.at(id, t.a + 45), an = R() * 6.28, o = [Math.cos(an), Math.sin(an), 0]; she.reset(); she.place(V.mad(a.c, o, a.r + .05), [0, 0, 1], 0); const side = V.cross([0, 0, 1], she.up); she.aimAt(V.unit([side[0], side[1], tilt])); she.view(1 / 60); let sum = 0, low = 9; n++;
    for (let i = 0; i < 140; i++) { const F = she.look(); she[way](.023, 0); she.view(1 / 60); const d = Math.acos(Math.min(1, V.dot(F, she.look()))) / D; sum += d; low = Math.min(low, d); } if (low < .8 || Math.abs(sum - 140 * .023 / D * Math.cos(Math.atan(tilt))) > 25) stuck++; worst = Math.max(worst, 1.3 - low); }
  say(!stuck, `looking round from a stem: ${n - stuck} of ${n} sweeps run evenly through 180 deg and more`);
}
{                                                              // running out along every branch with a heading that is a little off: she keeps to the top and stops at the tip
  let n = 0, fell = 0, tipped = 0, worst = 0; const miss = [];
  for (const t of Wood.F.tubes) {
    if (t.old || t.stem || t.len < 1.2 || t.up > .55 || t.c[2] > 13 || Math.hypot(t.c[0] - 4.5, t.c[1] - .8) > 14.5) continue; const a = Wood.at(t.id, t.a + 8); if (a.r < .012) continue; n++; const off = (R() - .5) * 40 * D; she.reset(); she.place(V.mad(a.c, V.perp([0, 0, 1], a.T), a.r + .05), a.T, 0); she.turn(off, 0); let top = 0, gone = 0;
    for (let i = 0; i < 60 * 5; i++) { she.step(1 / 60, { x: 0, y: 1, run: i % 120 > 40 }); if (she.kind === 'ground') { gone = 1; break; } if (she.kind === 'branch' && i > 30) { const L = S.line(she.p, she.kind, she.tube); if (L.lie > .6) { const q = Math.acos(Math.min(1, V.dot(L.out, V.perp([0, 0, 1], L.T)))) / D; top = Math.max(top, q); } } } if (gone) { fell++; miss.push(t.id); } if (top > 75) { tipped++; if (globalThis.process.env.DBG) console.log('      tipped', t.id, 'len', t.len.toFixed(1), 'r', t.r0.toFixed(3), 'up', t.up.toFixed(2), top.toFixed(0)); } worst = Math.max(worst, top);
  }
  say(!fell && tipped < n * .03, `branches: ${n} run to the tip, ${fell} falls, ${tipped} times past 75 deg from the top (worst ${worst.toFixed(0)}) ${miss.slice(0, 5)}`);
}
{                                                              // all the way round a branch and back by strafing alone
  she.reset(); she.place([2.5, 0, 6.7], [1, 0, 0], 0); let sum = 0, u = she.up; for (let i = 0; i < 60 * 8 && sum < 6.3; i++) { she.step(1 / 60, { x: 1, y: 0 }); sum += Math.acos(Math.min(1, V.dot(u, she.up))); u = she.up; } say(sum >= 6.28 && Math.abs(she.p[0] - 2.5) < .35, `strafing takes her ${(sum / 6.283 * 360).toFixed(0)} deg round the limb, ${((she.p[0] - 2.5) * 100).toFixed(0)} cm along it`);
}
{                                                              // up and down through the joins of the two old oaks
  let ok = 0, n = 0; for (const c of [[0, 0], [10.3, -.2]]) for (let k = 0; k < 8; k++) for (const way of [1, -1]) { const a = k * Math.PI / 4 + .2; she.reset(); she.place([c[0] + .35 * Math.cos(a), c[1] + .35 * Math.sin(a), way > 0 ? 7.0 : 8.1], [0, 0, way], 0); let w = 0; for (let i = 0; i < 90; i++) { const u = she.up; she.step(1 / 60, { x: 0, y: 1 }); w = Math.max(w, Math.acos(Math.min(1, V.dot(u, she.up))) / D); } n++; if ((way > 0 ? she.p[2] > 7.75 : she.p[2] < 7.3) && w < 14) ok++; else console.log('      join', c, k, way, she.p.map(v => v.toFixed(2)).join(' '), she.kind, w.toFixed(1)); } say(ok >= n - 2, `joins of the old oaks: ${ok} of ${n} climbs go straight through`);
}
{                                                              // running past and at the trees: a graze goes round, a straight run goes up
  let past = 0, up = 0, n = 0; const miss = []; for (const t of Wood.F.trees) { if (t.i < 0 || t.old || Math.hypot(t.p[0] - 4.5, t.p[1] - .8) > 14) continue; const r = Wood.F.tubes[t.tubes[0].id].r0, a = R() * 6.28, f = [Math.cos(a), Math.sin(a), 0], s = [f[1], -f[0], 0];
    for (const [off, want] of [[.75, 0], [-.75, 0], [.15, 1]]) { const w = r * off + Math.sign(off) * (want ? 0 : .02), p = [t.p[0] - f[0] * .8 + s[0] * w, t.p[1] - f[1] * .8 + s[1] * w]; if (S.nearest([p[0], p[1], groundZ(...p) + .05])[0] !== 'ground') continue; she.reset(); she.place([p[0], p[1], groundZ(...p) + .06], f, 0); let top = 0; for (let i = 0; i < 80; i++) { she.step(1 / 60, { x: 0, y: 1, run: i > 20 }); top = Math.max(top, she.p[2] - groundZ(she.p[0], she.p[1])); } if (want) { if (top > .5) up++; } else { n++; if (top < .16) past++; else miss.push(`${t.k} r ${r.toFixed(2)} ${off}`); } } }
  say(past >= n * .93 && up >= n / 2 * .9, `stems: ${past} of ${n} grazes slip past, ${up} of ${n / 2 | 0} straight runs climb ${miss.slice(0, 6).join(' | ')}`);
}
{                                                              // a long run over everything
  let worst = 0, off = 0, step = 0, lost = 0; const seen = new Set(), kinds = {}; she.reset(); let look = 0, tilt = 0, inp = { x: 0, y: 1 };
  for (let i = 0; i < 60 * 900; i++) {
    if (i % 50 === 0) { look = (R() - .5) * 3; tilt = (R() - .5) * 2; } if (i % 170 === 0) inp = { x: R() < .3 ? R() * 2 - 1 : 0, y: R() < .9 ? 1 : -1, run: R() < .6 }; if (i % 130 === 0) she.jump(); if (i % 5400 === 0) { const t = Wood.F.trees[R() * (Wood.F.trees.length - 1) | 0]; if (Math.hypot(t.p[0] - 4.5, t.p[1] - .8) < 15.5) she.place([t.p[0] + .4, t.p[1], groundZ(t.p[0] + .4, t.p[1]) + .1], [-1, 0, 0], 0); }
    she.turn(look / 60, tilt / 60); if (Math.abs(she.pitch) > 1) she.pitch *= .97; const u = she.up, p = she.p, m = she.mode, land = she.landT; she.step(1 / 60, inp); worst = Math.max(worst, Math.acos(Math.min(1, V.dot(u, she.up))) / D); if (she.mode === 'run') off = Math.max(off, Math.abs(S.field(she.p) - .042)); if (she.mode === 'run' && m === 'run') { const q = V.dist(p, she.p); if (q > .075 && process.env.DBG) console.log('      step', i, q.toFixed(2), she.kind, p.map(v => v.toFixed(2)).join(' '), she.p.map(v => v.toFixed(2)).join(' ')); step = Math.max(step, q); } if (she.p.some(v => !isFinite(v)) || she.p[2] < -1) { lost = i; break; } kinds[she.kind] = (kinds[she.kind] || 0) + 1; if (she.tube >= 0) seen.add(Wood.F.tubes[she.tube].tree);
  }
  say(!lost && worst < 26 && off < .045 && step < .075, `15 minutes at random over ${seen.size} trees: turns at most ${worst.toFixed(1)} deg a frame, strays at most ${(off * 1000).toFixed(1)} mm, largest step ${(step * 100).toFixed(1)} cm${lost ? ', LOST at ' + lost : ''} ${JSON.stringify(kinds)}`);
}
process.exit(bad ? 1 : 0);
