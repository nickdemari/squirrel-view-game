// Hands on the game: keys and mouse (with or without pointer lock), touch, gamepad.
import { clamp } from './math.js';

export class Input {
  constructor(canvas, $) {
    this.k = {}; this.c = canvas; this.dx = 0; this.dy = 0; this.once = {}; this.on = false; this.touch = false; this.pad = false; this.stick = [0, 0]; this.locked = false; this.free = false; this.loose = false; this.peer = false; this.stir = 0;
    const GAME = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyQ', 'KeyC']);
    addEventListener('keydown', e => { if (!this.on || e.metaKey || e.ctrlKey) return; if (GAME.has(e.code)) e.preventDefault(); if (!e.repeat) { this.k[e.code] = 1; if (e.code === 'Space') this.once.jump = 1; if (e.code === 'KeyE') this.once.use = 1; if (e.code === 'KeyQ') this.once.sniff = 1; if (e.code === 'KeyM') this.onMute?.(); if (e.code === 'Escape' || e.code === 'KeyP') this.onPause?.(); } });
    addEventListener('keyup', e => { this.k[e.code] = 0; }); addEventListener('blur', () => { this.k = {}; this.peer = false; if (this.on) this.onPause?.(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.on) this.onPause?.(); this.onHide?.(document.hidden); });
    document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === canvas; if (this.locked && !l && this.on) this.onPause?.(); this.locked = l; if (l) this.loose = this.free = false; });
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { this.useTouch(); this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); return; } if (!this.on) return; this.drag = true; if (!this.locked) { try { canvas.setPointerCapture(e.pointerId); } catch { /* already captured */ } if (!this.free) this.lock(true); } });
    // right button held (or Ctrl and click on a Mac): look around freely
    const right = e => e.button === 2 || (e.button === 0 && e.ctrlKey); canvas.addEventListener('mousedown', e => { if (this.on && right(e)) { this.peer = true; this.pb = e.button; e.preventDefault(); } }); addEventListener('mouseup', e => { if (this.peer && e.button === this.pb) this.peer = false; });
    addEventListener('contextmenu', e => { if (this.on || e.target === canvas) e.preventDefault(); });
    addEventListener('pointerup', e => { this.drag = false; if (this.look?.id === e.pointerId) this.look = null; });
    addEventListener('pointermove', e => {
      if (!this.on) return; if (e.pointerType === 'touch') { if (this.look?.id === e.pointerId) { this.dx += (e.clientX - this.look.x) * 2.2; this.dy += (e.clientY - this.look.y) * 2.2; this.look.x = e.clientX; this.look.y = e.clientY; } return; }
      this.at = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1]; if (this.locked || this.drag || this.free || this.loose) { const mx = clamp(e.movementX, -160, 160), my = clamp(e.movementY, -160, 160); this.dx += mx; this.dy += my; this.stir += Math.abs(mx) + Math.abs(my); }
    });
    const st = $('stick'), nub = st.firstElementChild, mv = e => { const r = st.getBoundingClientRect(), R = r.width / 2, x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R, l = Math.max(1, Math.hypot(x, y)); this.stick = [x / l, -y / l]; nub.style.transform = `translate(${x / l * R * .6}px,${y / l * R * .6}px)`; };
    st.addEventListener('pointerdown', e => { st.setPointerCapture(e.pointerId); this.sid = e.pointerId; mv(e); e.preventDefault(); }); st.addEventListener('pointermove', e => { if (this.sid === e.pointerId) mv(e); }); const end = () => { this.sid = null; this.stick = [0, 0]; nub.style.transform = ''; }; st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
    $('bPause').addEventListener('pointerdown', e => { this.onPause?.(); e.preventDefault(); });
    for (const [id, a] of [['bJump', 'jump'], ['bUse', 'use'], ['bSniff', 'sniff']]) $(id).addEventListener('pointerdown', e => { this.once[a] = 1; e.preventDefault(); });
    this.useTouch = () => { if (!this.touch) { this.touch = true; document.body.classList.add('touch'); $('touch').hidden = false; } }; if (matchMedia('(hover: none) and (pointer: coarse)').matches) this.useTouch();
  }
  // The browser may refuse the mouse, above all in the second after Esc. It is asked again, then the player is asked to click; only a page that can never have it steers with the bare mouse.
  lock(click = false, tries = 0) {
    if (this.touch || this.locked || !this.on) return; const c = this.c, no = e => {
      if (this.locked || !this.on || this.free) return;
      if (/sandbox/i.test(e?.message || '') || (click && tries > 1)) { this.free = true; this.loose = false; } else if (tries < 2) { clearTimeout(this.again); this.again = setTimeout(() => this.lock(click, tries + 1), 750); if (tries) this.loose = true; } else this.loose = true;
    };
    if (!c.requestPointerLock) { this.free = true; return; } let p; try { p = c.requestPointerLock(); } catch (e) { return no(e); }
    if (p && p.catch) p.catch(no); else setTimeout(() => no(), 500);
  }
  begin() { this.on = true; this.at = null; this.peer = false; this.k = {}; this.once = {}; this.dx = this.dy = 0; this.lock(); }
  end() { this.on = false; this.peer = this.loose = false; clearTimeout(this.again); this.once = {}; if (this.locked) { this.locked = false; document.exitPointerLock?.(); } }
  read(dt) {
    const k = this.k, o = { x: (k.KeyD || 0) - (k.KeyA || 0) + this.stick[0], y: (k.KeyW || k.ArrowUp || 0) - (k.KeyS || k.ArrowDown || 0) + this.stick[1], run: !!(k.ShiftLeft || k.ShiftRight) || Math.hypot(...this.stick) > .96, sneak: !!k.KeyC, jump: this.once.jump, use: this.once.use, sniff: this.once.sniff, peer: this.peer, lx: this.dx * .0023, ly: this.dy * .0023 };
    const t = ((k.ArrowRight || 0) - (k.ArrowLeft || 0)) * 2.2 * dt; o.lx += t; if (this.free && !this.locked && !this.touch && this.at) { const g = v => Math.sign(v) * clamp((Math.abs(v) - .84) / .15) ** 1.6; o.lx += g(this.at[0]) * 2.0 * dt; o.ly += g(this.at[1]) * .8 * dt; } this.dx = this.dy = 0;      // at the window's edge a free mouse keeps turning her
    this.once = {};
    const g = this.on && navigator.getGamepads ? [...navigator.getGamepads()].find(p => p && p.connected && p.mapping === 'standard') : null;
    if (g) {
      const d = v => Math.abs(v) < .14 ? 0 : (v - Math.sign(v) * .14) / .86, b = i => g.buttons[i] && g.buttons[i].pressed, was = this.gb || {}, hit = i => b(i) && !was[i], x = d(g.axes[0]), y = d(g.axes[1]), u = d(g.axes[2]), v = d(g.axes[3]); if (x || y || u || v || b(0)) this.pad = true;
      o.x += x; o.y -= y; o.lx += u * Math.abs(u) * 3.4 * dt; o.ly += v * Math.abs(v) * 2.4 * dt; if (b(7) || b(6) || b(10)) o.run = true; if (b(4)) o.peer = true; if (hit(0)) o.jump = 1; if (hit(2)) o.use = 1; if (hit(3)) o.sniff = 1; if (hit(9)) this.onPause?.(); this.gb = Object.fromEntries(g.buttons.map((q, i) => [i, q.pressed]));
    }
    if (!this.on) return { x: 0, y: 0, lx: 0, ly: 0 }; return o;
  }
}
