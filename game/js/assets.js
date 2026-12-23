// Loads pictures, sounds and quantised data records, and reports real progress in bytes.
export const load = { got: 0, all: 1, cb: null };

async function bytes(url, tries = 3) {
  try { return await once(url); } catch (e) { if (tries <= 1) throw e; await new Promise(r => setTimeout(r, 400 * (4 - tries))); return bytes(url, tries - 1); }
}
async function once(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  if (!r.body) { const b = await r.arrayBuffer(); load.got += b.byteLength; load.cb?.(); return new Blob([b]); }
  const rd = r.body.getReader(), parts = [];
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value); load.got += value.length; load.cb?.();
  }
  return new Blob(parts, { type: url.endsWith('.webp') ? 'image/webp' : url.endsWith('.png') ? 'image/png' : '' });
}

function b64(s) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
  const b = atob(s), n = b.length, a = new Uint8Array(n);
  for (let i = 0; i < n; i++) a[i] = b.charCodeAt(i);
  return a;
}
const TYPES = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, u32: Uint32Array, f32: Float32Array };

// A record as floats (dequantised); raw = the stored integers, shape = its dimensions.
class Rec {
  constructor(e) {
    const u = b64(e.d), T = TYPES[e.t];
    this.raw = T === Uint8Array ? u : new T(u.buffer, u.byteOffset, u.byteLength / T.BYTES_PER_ELEMENT);
    this.shape = e.s; this.lo = e.lo; this.k = e.k;
  }
  get f() {
    if (this._f) return this._f;
    if (this.raw instanceof Float32Array) return this._f = this.raw;
    const n = this.raw.length, o = new Float32Array(n), r = this.raw;
    if (!this.lo) { for (let i = 0; i < n; i++) o[i] = r[i]; return this._f = o; }
    const m = this.lo.length;
    for (let i = 0, j = 0; i < n; i++, j = j + 1 === m ? 0 : j + 1) o[i] = this.lo[j] + this.k[j] * r[i];
    return this._f = o;
  }
}
export async function data(name) {
  const t = await (await bytes(`assets/${name}.json`)).text(), o = {};
  for (const e of JSON.parse(t)) o[e.n] = new Rec(e);
  return o;
}
export async function image(name) {
  return createImageBitmap(await bytes('assets/' + name), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}
export async function sound(name) { return (await bytes(`assets/snd/${name}.mp3`)).arrayBuffer(); }
