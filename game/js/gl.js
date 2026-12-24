// Thin WebGL2 layer: programs with reflected uniforms, textures, targets, vertex arrays.
export let gl, caps = {};

export function init(canvas) {
  gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return false;
  if (!gl.getExtension('EXT_color_buffer_float')) return false;
  gl.getExtension('OES_texture_float_linear');
  caps.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  caps.maxAniso = caps.aniso ? gl.getParameter(caps.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
  caps.samples = Math.min(4, ...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES).slice(0, 1));
  caps.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  caps.parallel = gl.getExtension('KHR_parallel_shader_compile');
  const d = gl.getExtension('WEBGL_debug_renderer_info');
  caps.name = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '';
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.vertexAttribI4ui(5, 0, 0, 0, 0);                          // things drawn once have no instance number
  return true;
}

// ---------------------------------------------------------------- texture units: every sampler name has one fixed unit
const UNIT = {};
let nextUnit = 0;
export function unit(name) { return UNIT[name] ??= nextUnit++; }
const bound = [];
export function bind(name, tex) {
  const u = unit(name);
  if (bound[u] === tex) return;
  bound[u] = tex;
  gl.activeTexture(gl.TEXTURE0 + u);
  gl.bindTexture(tex.target, tex.id);
}
export function unbindAll() {
  for (let u = 0; u < bound.length; u++) if (bound[u]) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(bound[u].target, null); bound[u] = null; }
}

// ---------------------------------------------------------------- programs
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DShadow; precision highp usampler2D;
`;
export class Program {
  constructor(name, vs, fs, defs = {}) {
    const d = Object.entries(defs).map(([k, v]) => `#define ${k} ${v}\n`).join('');
    this.name = name;
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, HEAD + d + src); gl.compileShader(s); return s; };
    this.vs = mk(gl.VERTEX_SHADER, vs);
    this.fs = mk(gl.FRAGMENT_SHADER, fs);
    this.id = gl.createProgram();
    gl.attachShader(this.id, this.vs); gl.attachShader(this.id, this.fs);
    ['aPos', 'aNrm', 'aUv', 'aTan', 'aDat', 'aId', 'aB', 'aC'].forEach((n, i) => gl.bindAttribLocation(this.id, i, n));
    gl.linkProgram(this.id);
    this.u = null;
  }
  finish() {
    if (this.u) return;
    if (!gl.getProgramParameter(this.id, gl.LINK_STATUS)) {
      const log = [this.vs, this.fs].map(s => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(this.id);
      throw new Error(`shader ${this.name}: ${log}`);
    }
    this.u = {};
    gl.useProgram(this.id);
    const n = gl.getProgramParameter(this.id, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(this.id, i), k = a.name.replace(/\[0\]$/, ''), l = gl.getUniformLocation(this.id, a.name);
      if (!l) continue;
      const T = a.type;
      if (T === gl.SAMPLER_2D || T === gl.SAMPLER_3D || T === gl.SAMPLER_2D_SHADOW || T === gl.UNSIGNED_INT_SAMPLER_2D) gl.uniform1i(l, unit(k));
      else this.u[k] = [l, T];
    }
    const b = gl.getUniformBlockIndex(this.id, 'Frame');
    if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(this.id, b, 0);
  }
  use(v) {
    if (!this.u) this.finish();
    if (Program.now !== this.id) { gl.useProgram(this.id); Program.now = this.id; }
    return v ? this.set(v) : this;
  }
  set(v) {
    for (const k in v) {
      const e = this.u[k];
      if (!e) continue;
      const [l, t] = e, x = v[k];
      if (t === gl.FLOAT) typeof x === 'number' ? gl.uniform1f(l, x) : gl.uniform1fv(l, x);
      else if (t === gl.INT || t === gl.BOOL) gl.uniform1i(l, x);
      else if (t === gl.FLOAT_VEC2) gl.uniform2fv(l, x);
      else if (t === gl.FLOAT_VEC3) gl.uniform3fv(l, x);
      else if (t === gl.FLOAT_VEC4) gl.uniform4fv(l, x);
      else if (t === gl.FLOAT_MAT3) gl.uniformMatrix3fv(l, false, x);
      else if (t === gl.FLOAT_MAT4) gl.uniformMatrix4fv(l, false, x);
    }
    return this;
  }
}

// ---------------------------------------------------------------- textures and targets
const FMT = () => ({
  r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE], rg8: [gl.RG8, gl.RG, gl.UNSIGNED_BYTE], rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], srgba8: [gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE],
  rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT], r16f: [gl.R16F, gl.RED, gl.HALF_FLOAT], rg16f: [gl.RG16F, gl.RG, gl.FLOAT], rg11: [gl.R11F_G11F_B10F, gl.RGB, gl.FLOAT], rgba32f: [gl.RGBA32F, gl.RGBA, gl.FLOAT], r32f: [gl.R32F, gl.RED, gl.FLOAT],
  d32: [gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT], d24: [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT],
});
export function texture(fmt, w, h, data = null, { wrap = false, linear = true, mip = false, aniso = 1, shadow = false } = {}) {
  const [i, f, t] = FMT()[fmt], id = gl.createTexture(), T = gl.TEXTURE_2D;
  gl.activeTexture(gl.TEXTURE31); gl.bindTexture(T, id);
  if (data && data.width !== undefined && !(data instanceof Uint8Array)) gl.texImage2D(T, 0, i, w, h, 0, f, t, data);
  else gl.texImage2D(T, 0, i, w, h, 0, f, t, data);
  const W = wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, W); gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap === 's' ? gl.CLAMP_TO_EDGE : W);
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : linear ? gl.LINEAR : gl.NEAREST);
  if (shadow) { gl.texParameteri(T, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(T, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
  if (aniso > 1 && caps.aniso) gl.texParameterf(T, caps.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, caps.maxAniso));
  if (mip && data) gl.generateMipmap(T);
  return { id, target: T, w, h, fmt };
}
export function texture3D(fmt, w, h, d, data, linear = true) {
  const [i, f, t] = FMT()[fmt], id = gl.createTexture(), T = gl.TEXTURE_3D;
  gl.activeTexture(gl.TEXTURE31); gl.bindTexture(T, id);
  gl.texImage3D(T, 0, i, w, h, d, 0, f, t, data);
  for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(T, a, gl.CLAMP_TO_EDGE);
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
  return { id, target: T, w, h, d };
}
export function free(t) { if (t) { for (let u = 0; u < bound.length; u++) if (bound[u] === t) bound[u] = null; gl.deleteTexture(t.id); } }
export function target(cols, depth = null) {
  const id = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, id);
  cols.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c.id, 0));
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.id, 0);
  if (!cols.length) { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); } else if (cols.length > 1) gl.drawBuffers(cols.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (s !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer ' + s);
  const q = cols[0] || depth;
  return { id, w: q.w, h: q.h, cols, depth };
}
export function msaa(w, h, n) {
  const id = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, id);
  gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h);
  gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT32F, w, h);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('msaa framebuffer');
  return { id, w, h, rb: [c, d] };
}
export function drop(t) {
  if (!t) return;
  gl.deleteFramebuffer(t.id);
  (t.rb || []).forEach(r => gl.deleteRenderbuffer(r));
  (t.cols || []).forEach(free);
  if (t.depth) free(t.depth);
}
export function into(t, clear) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.id : null);
  gl.viewport(0, 0, t ? t.w : gl.drawingBufferWidth, t ? t.h : gl.drawingBufferHeight);
  if (clear) gl.clear(clear);
}

// ---------------------------------------------------------------- vertex arrays: {name: [array, size, normalised?, divisor?, stride?, offset?]}
const LOC = { aPos: 0, aNrm: 1, aUv: 2, aTan: 3, aDat: 4, aId: 5, aB: 6, aC: 7 };
export function buffer(data, usage) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW); return b; }
export function indexBuffer(a) {
  const b = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  return { b, n: a.length, type: a instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, size: a.BYTES_PER_ELEMENT };
}
const TYPE = a => a instanceof Float32Array ? gl.FLOAT : a instanceof Uint8Array ? gl.UNSIGNED_BYTE : a instanceof Int8Array ? gl.BYTE : a instanceof Uint16Array ? gl.UNSIGNED_SHORT : a instanceof Int16Array ? gl.SHORT : gl.UNSIGNED_INT;
export function attrs(o) { for (const k in o) { const [a] = o[k]; o[k].buf = a.buf || buffer(a); o[k].type = a.type || TYPE(a); o[k].bpe = a.BYTES_PER_ELEMENT || a.bpe; } return o; }
export function vao(o, index, base = 0) {
  const id = gl.createVertexArray();
  gl.bindVertexArray(id);
  for (const k in o) {
    const e = o[k]; if (!e.buf) attrs({ [k]: e });
    const [, n, norm, div = 0, stride = 0, off = 0] = e, l = LOC[k];
    gl.bindBuffer(gl.ARRAY_BUFFER, e.buf); gl.enableVertexAttribArray(l);
    const o2 = off + (div ? 0 : base * (stride || n * e.bpe));
    if (e.type === gl.UNSIGNED_INT || (e.int)) gl.vertexAttribIPointer(l, n, e.type, stride, o2); else gl.vertexAttribPointer(l, n, e.type, !!norm, stride, o2);
    if (div) gl.vertexAttribDivisor(l, div);
  }
  if (index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index.b);
  gl.bindVertexArray(null);
  return { id, index };
}
let empty;
export function fullscreen() { empty ??= gl.createVertexArray(); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }
export function noArray() { empty ??= gl.createVertexArray(); gl.bindVertexArray(empty); }
