// Every shader of the wood. Light values are irradiance / pi, as in the bake: radiance = albedo * light.
export const FRAME = `
layout(std140) uniform Frame {
  vec4 cam[3];            // right, up, back; w: lens x, lens y, seconds
  vec4 eye;               // w: wind time
  vec4 sunD;              // direction to the sun; w: 1 inside the hollow
  vec4 sunC;              // sunlight / pi; w: exposure
  vec4 s0[3]; vec4 s1[3]; // the two near shadow maps
  vec4 pcam[3]; vec4 peye;
  vec4 res;               // w, h, 1/w, 1/h
  vec4 hawk; vec4 hawkF;  // position, visible; heading, wing fold
  vec4 body;              // the squirrel; w: how strongly she parts the leaves
  vec4 misc;              // detail, frame number, sun on her, shutter
  vec4 her;               // the middle of her body; w: 1 when she is seen from behind
};
const float ZN = .004, LZ = 11.512925;                        // depth = log(d / 4 mm) / log(400 m / 4 mm)
const float PI = 3.14159265;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float hash(float n) { return fract(sin(n) * 43758.5453); }
float hash3(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return .5 * vnoise(p) + .28 * vnoise(p * 2.03 + 7.1) + .22 * vnoise(p * 4.1 + 3.7); }
float veil(vec3 p) {                                          // thins out what hangs between the camera and her
  if (her.w <= 0.) return 1.; vec3 a = her.xyz - eye.xyz, d = p - eye.xyz; float L = length(a), t = dot(d, a) / (L * L); if (t > .93) return 1.;
  float r = length(d - a * t); return mix(1., max(smoothstep(.55, 1.25, r / (.035 + .085 * max(t, 0.))), smoothstep(.80, .93, t)) * smoothstep(.05, .16, length(d)), her.w);
}
float rng(float x, float a, float b, float c, float d) { return mix(c, d, clamp((x - a) / (b - a), 0., 1.)); }
vec3 hsv(vec3 c, float h, float s, float v) {                 // Blender's hue/saturation/value node
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), d = mx - mn + 1e-6, H;
  if (mx == c.r) H = (c.g - c.b) / d; else if (mx == c.g) H = 2. + (c.b - c.r) / d; else H = 4. + (c.r - c.g) / d;
  H = fract(H / 6. + h - .5 + 1.); float S = clamp(d / (mx + 1e-6) * s, 0., 1.);
  return mx * v * mix(vec3(1.), clamp(abs(fract(H + vec3(0., 2. / 3., 1. / 3.)) * 6. - 3.) - 1., 0., 1.), S);
}
vec3 octD(vec2 e) { vec3 v = vec3(e, 1. - abs(e.x) - abs(e.y)); if (v.z < 0.) v.xy = (1. - abs(v.yx)) * vec2(v.x >= 0. ? 1. : -1., v.y >= 0. ? 1. : -1.); return normalize(v); }
vec3 qrot(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;

export const PROJECT = `
uniform int uPass;
vec4 project(vec3 w) {
  vec4 p4 = vec4(w, 1.);
  if (uPass == 1) return vec4(dot(s0[0], p4), dot(s0[1], p4), dot(s0[2], p4), 1.);
  if (uPass == 2) return vec4(dot(s1[0], p4), dot(s1[1], p4), dot(s1[2], p4), 1.);
  vec3 d = w - eye.xyz; float l = length(d) + 1e-6;
  vec3 v = vec3(dot(d, cam[0].xyz), dot(d, cam[1].xyz), -dot(d, cam[2].xyz)) / l;
  float s = sqrt(max(.5 - .5 * v.z, 0.));                     // equisolid fisheye: picture radius = 2 f sin(angle / 2)
  vec2 p = v.xy / (length(v.xy) + 1e-7) * s * vec2(cam[0].w, cam[1].w);
  float z = 2. * log(l / ZN) / LZ - 1.;
  if (v.z < -.35) z = 3.;
  return vec4(p, z, 1.) * l;
}
`;

// probe volumes: six faces stacked along z
export const AMBIENT = `
uniform sampler3D tPlay, tWide;
vec3 cube(sampler3D t, vec3 g, vec3 N, vec3 n) {
  vec3 q = vec3((g.xy + .5) / N.xy, clamp(g.z + .5, .5, N.z - .5)), k = n * n; float D = 6. * N.z;
  return k.x * texture(t, vec3(q.xy, (q.z + (n.x > 0. ? 0. : N.z)) / D)).rgb
       + k.y * texture(t, vec3(q.xy, (q.z + (n.y > 0. ? 2. : 3.) * N.z) / D)).rgb
       + k.z * texture(t, vec3(q.xy, (q.z + (n.z > 0. ? 4. : 5.) * N.z) / D)).rgb;
}
vec3 ambient(vec3 p, vec3 n) {
  vec3 g = (p - vec3(-2.8, -4.4, .12)) / .4; vec2 e = min(g.xy, vec2(39., 23.) - g.xy);
  float in_ = clamp(min(min(e.x, e.y), 20.5 - g.z) * .5, 0., 1.);
  vec3 c = vec3(0.);
  if (in_ > 0.) c = cube(tPlay, g, vec3(40., 24., 21.), n) * in_;
  if (in_ < 1.) {
    float h = p.z, i = h < 2.4 ? (h - .6) / 1.8 : h < 5. ? 1. + (h - 2.4) / 2.6 : 2. + (h - 5.) / 3.5;
    c += cube(tWide, vec3((p.xy + 44.) / 4., i), vec3(25., 23., 7.), n) * (1. - in_);
  }
  return c;
}
`;

export const LIGHT = `
uniform sampler2DShadow tS0, tS1;
uniform sampler2D tSun, tShaft;
float pcf(sampler2DShadow t, vec3 q, float r) {
  float a = ign(gl_FragCoord.xy + misc.y * 5.588) * 6.2832, s = 0.;
  for (int i = 0; i < 6; i++) { float b = a + float(i) * 2.39996; s += texture(t, vec3(q.xy + vec2(cos(b), sin(b)) * r * sqrt((float(i) + .5) / 6.), q.z)); }
  return s / 6.;
}
float hawkShade(vec3 p) {
  if (hawk.w <= 0.) return 1.;
  vec3 r = hawk.xyz - p; float k = dot(r, sunD.xyz); if (k < 0.) return 1.;
  vec3 o = sunD.xyz * k - r, L = normalize(cross(vec3(0, 0, 1), hawkF.xyz)); float x = dot(o, hawkF.xyz), y = abs(dot(o, L)) / mix(1., .45, hawkF.w), s = .012 + k * .011;
  float b = max(abs(y) - .045, abs(x) - .20), w = max(abs(x - .05 + y * .16) - .085 + y * .05, y - .55), t = max(abs(x + .27) - .11, y - .05 - .16 * max(-x - .17, 0.));
  return mix(1., smoothstep(-s, s, min(min(b, w), t)), hawk.w * .92);
}
float nearSun(vec3 p, vec3 n) {
  vec4 b = vec4(p + n * .0010 + sunD.xyz * .0016, 1.); vec3 q = vec3(dot(s0[0], b), dot(s0[1], b), dot(s0[2], b)) * .5 + .5;
  float e = max(abs(q.x - .5), abs(q.y - .5)) * 2., f0 = 1., f1 = 1.;
  bool in0 = e < .985 && q.z < 1. && q.z > 0.;
  if (in0) f0 = pcf(tS0, q, .00034);
  b = vec4(p + n * .004 + sunD.xyz * (in0 ? .07 : .010), 1.); q = vec3(dot(s1[0], b), dot(s1[1], b), dot(s1[2], b)) * .5 + .5;
  float e1 = max(abs(q.x - .5), abs(q.y - .5)) * 2.;
  if (e1 < .99 && q.z < 1.) f1 = mix(pcf(tS1, q, .00045), 1., smoothstep(.86, .98, e1));
  return min(mix(f0, 1., smoothstep(.9, .98, e)), f1) * hawkShade(p);
}
float groundSun(vec2 xy, float h) {                           // sunlight on the soil, followed up the ray by height h
  vec2 q = xy - sunD.xy / sunD.z * (h - .022); vec2 u = (q - vec2(-2.6, -4.3)) / vec2(15.4, 9.);
  vec2 e = min(u, 1. - u); return texture(tSun, u).r * step(0., min(e.x, e.y));
}
float groundSky(vec2 xy) {
  vec2 u = (xy - vec2(-2.6, -4.3)) / vec2(15.4, 9.), e = min(u, 1. - u); return mix(1., mix(.35, 1.12, clamp(texture(tSun, u).g / .72, 0., 1.)), clamp(min(e.x, e.y) * 40., 0., 1.));
}
float farSun(vec3 p) {                                        // coarse shadow of the wide wood
  vec3 d = p - vec3(4., .5, 9.); vec3 R = normalize(cross(vec3(0, 0, 1), sunD.xyz)), U = cross(sunD.xyz, R);
  vec2 u = vec2(dot(d, R), -dot(d, U)) / 104. + .5; float z = 170. - dot(d, sunD.xyz), s = 0.;
  for (int i = 0; i < 4; i++) { vec2 o = (vec2(i & 1, i >> 1) - .5) / 1024.; s += smoothstep(-.4, .9, texture(tShaft, u + o).r * 160. + 90. - z + 1.6); }
  return s * .25;
}
float sunAt(vec3 p, float h) {
  vec2 e = min(p.xy - vec2(-2.6, -4.3), vec2(12.8, 4.7) - p.xy); float k = clamp(min(e.x, e.y) * 1.5, 0., 1.);
  return k <= 0. ? farSun(p) : k >= 1. ? groundSun(p.xy, h) : mix(farSun(p), groundSun(p.xy, h), k);
}
float holeSun(vec3 p) {                                       // inside the hollow the sun comes through the mouth only
  float t = (.248 - p.x) / sunD.x; vec2 h = (p.yz + sunD.yz * t - vec2(0., 6.56)) / vec2(.047, .056); float r = length(h), s = .02 + t * .10;
  return p.x > .248 ? 1. : 1. - smoothstep(1. - s, 1. + s, r + .04 * sin(atan(h.y, h.x) * 7.));
}
vec3 denAmb(vec3 n) { return vec3(.105, .092, .076) + vec3(.34, .37, .40) * pow(max(dot(n, normalize(vec3(1., 0., .15))) * .5 + .5, 0.), 2.5) + vec3(.10, .06, .025) * max(-n.z, 0.); }
vec3 haze(vec3 c, vec3 p) {                                   // src/air.py: single scattering along the view ray
  vec3 d = p - eye.xyz; float L = length(d), f = 1. - exp(-max(L - 1., 0.) * .005); vec3 inc = -d / L;
  float co = max(dot(inc, -sunD.xyz), 0.), w = pow(co, 4.) * .34 + pow(co, 40.) * .85;
  return mix(c, vec3(.23, .29, .35) * (inc.z * -.45 + .9) + vec3(1., .80, .55) * w, f);
}
float ggx(vec3 N, vec3 V, float rough, float f0) {
  vec3 H = normalize(V + sunD.xyz); float nl = max(dot(N, sunD.xyz), 0.), nv = abs(dot(N, V)) + 1e-3, nh = max(dot(N, H), 0.), a = rough * rough, a2 = a * a, d = nh * nh * (a2 - 1.) + 1.;
  float F = f0 + (1. - f0) * pow(1. - max(dot(V, H), 0.), 5.);
  return min(nl * a2 / (d * d) * .5 / mix(2. * nl * nv + 1e-4, nl + nv, a) * F, .55);       // times pi, for light given as E / pi
}
vec3 lit(vec3 p, vec3 N, vec3 V, vec3 alb, float rough, float spec, float tr, vec3 talb, float sun, float ao) {
  float nl = dot(N, sunD.xyz), f0 = .08 * spec, nv = max(dot(N, V), 0.); vec3 S = sunC.rgb * sun;
  vec3 aF = mix(ambient(p, N), denAmb(N), sunD.w), c = S * (1. - tr) * alb * max(nl, 0.) + ao * (1. - tr) * alb * aF;
  if (tr > 0.) c += tr * talb * (S * max(-nl, 0.) + ao * mix(ambient(p, -N), denAmb(-N), sunD.w));
  c += S * ggx(N, V, rough, f0);
  vec3 R = reflect(-V, N); float fr = f0 + (max(1. - rough, f0) - f0) * pow(1. - nv, 5.);
  return c + mix(ambient(p, R), denAmb(R), sunD.w) * fr * ao;
}
`;

export const OUT = `out vec4 o;\n`;

// ---------------------------------------------------------------- leaves
export const LEAF = `
uniform sampler2D tLeaf, tVein;
float leafAlpha(float a, vec2 uv) { float l = log2(max(length(dFdx(uv)), length(dFdy(uv))) * 4096. + 1e-6); return mix(clamp((a - .5) / max(fwidth(a), 1e-3) + .5, 0., 1.), step(.42, a), smoothstep(2.6, 3.8, l)); }     // tiny leaves: a plain cut, no dither
struct Leaf { vec3 face, back; float tr, rough, spec, ve; };
Leaf leafMat(vec4 t, vec2 uv, float c, float r2, bool back) {
  float dead = step(.5, uv.y), ve = texture(tVein, uv).r; Leaf L; vec3 col = hsv(t.rgb, mix(.485, .512, r2), mix(.92, 1.12, c), mix(.74, 1.22, r2));
  L.face = back ? mix(col, vec3(.26, .27, .19), .32) : col; L.back = mix(hsv(col, .492, 1.10, 1.75), col * .75, ve * .55);
  L.tr = mix(.50, .27, dead); L.rough = mix(.40, .66, dead); L.spec = mix(.42, .15, dead); L.ve = ve; return L;
}
vec3 veinBump(vec3 N, vec3 T, vec2 uv, float ve, float size, float s) {
  float e = 1.5 / 4096., k = s * .00056 / (e * 4. * 1.18 * size);
  float du = texture(tVein, uv + vec2(e, 0.)).r - ve, dv = texture(tVein, uv + vec2(0., e * 3.2)).r - ve;
  vec3 B = cross(N, T); return normalize(N - T * du * k - B * dv * k * .8);
}
`;

// leaves lying on the ground, falling leaves, leaves on the far floor
export const litterVS = FRAME + PROJECT + `
uniform sampler2D t0, t1; uniform float uFall; uniform int uN;
in uint aId; out vec3 vP, vN, vT; out vec2 vUv; flat out vec4 vK; out float vH;
void main() {
  int i = int(aId); ivec2 ic = ivec2(i % 2048 * 2, i / 2048);
  vec4 a = texelFetch(t0, ic, 0), b = texelFetch(t0, ic + ivec2(1, 0), 0), q = vec4(b.xyz, sqrt(max(0., 1. - dot(b.xyz, b.xyz))));
  int v = int(b.w); float r = fract(b.w);
  int vk = v * uN + gl_VertexID; ivec2 mc = ivec2(vk % 2048 * 2, vk / 2048); vec4 m = texelFetch(t1, mc, 0), n = texelFetch(t1, mc + ivec2(1, 0), 0);
  vec3 p = a.xyz + qrot(q, m.xyz) * a.w;
  if (uFall < .5) { float l = length(p.xy - body.xy), k = body.w * smoothstep(.27, .11, l), top = min(max(body.z + .10 * l, a.z + .004), a.z + .005 + .55 * max(l - .115, 0.)); p.z = mix(p.z, min(p.z, top), k); }
  vP = p; vN = qrot(q, octD(n.xy)); vT = qrot(q, normalize(vec3(1., 0., 0.))); vUv = n.zw; vK = vec4(m.w, hash(float(i) * 1.37), a.w, r); vH = uFall > .5 ? 1. : p.z - a.z;
  gl_Position = project(p);
}`;
export const litterFS = FRAME + AMBIENT + LIGHT + LEAF + OUT + `
in vec3 vP, vN, vT; in vec2 vUv; flat in vec4 vK; in float vH; uniform float uFall;
void main() {
  vec4 t = texture(tLeaf, vUv); float al = leafAlpha(t.a, vUv) * veil(vP); if (al < .02) discard;
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN), T = normalize(vT - N * dot(vT, N)); bool back = dot(N, V) < 0.;
  Leaf L = leafMat(t, vUv, vK.x, fract(vK.x * 7.31 + vK.y * 3.7), back); float d = length(eye.xyz - vP);
  if (d < 1.2) N = veinBump(N, T, vUv, L.ve, vK.z, 1. - d / 1.2); if (back) N = -N;
  float under = smoothstep(-.012, .016, vH), sun = (uFall > .5 ? farSun(vP) : sunAt(vP, vH + .004)) * nearSun(vP, N);
  vec3 c = lit(vP, N, V, L.face, L.rough, L.spec, L.tr, L.back, sun, uFall > .5 ? 1. : mix(.38, 1., under) * groundSky(vP.xy));
  o = vec4(haze(c, vP), al);
}`;

export const cutFS = FRAME + LEAF + OUT + `in vec2 vUv; void main() { if (texture(tLeaf, vUv).a < .5) discard; o = vec4(1.); }`;
export const solidFS = FRAME + OUT + `void main() { o = vec4(1.); }`;

// ---------------------------------------------------------------- moss, ferns, sorrel, grass, sticks: variants of loose quads
export const herbVS = FRAME + PROJECT + `
uniform sampler2D t0, t1; uniform float uSway, uLay; uniform int uN; uniform vec4 uBend;
in uint aId; out vec3 vP, vN; out vec3 vK; out float vH; flat out float vR, vS; out vec2 vQ;
void main() {
  int i = int(aId); { int c4 = gl_VertexID % 4; vQ = vec2(c4 == 1 || c4 == 2 ? 1. : 0., c4 > 1 ? 1. : 0.); } ivec2 ic = ivec2(i % 2048 * 2, i / 2048);
  vec4 a = texelFetch(t0, ic, 0), b = texelFetch(t0, ic + ivec2(1, 0), 0), q = vec4(b.xyz, sqrt(max(0., 1. - dot(b.xyz, b.xyz))));
  int v = int(b.w);
  int vk = v * uN + gl_VertexID; ivec2 mc = ivec2(vk % 2048 * 2, vk / 2048); vec4 m = texelFetch(t1, mc, 0), n = texelFetch(t1, mc + ivec2(1, 0), 0);
  vec3 p = a.xyz + qrot(q, m.xyz) * a.w; float h = length(p - a.xyz), ph = hash(float(i)) * 6.28;
  p.xy += uSway * h * h * vec2(sin(eye.w * 1.7 + ph + p.x * 2.), cos(eye.w * 1.3 + ph * 1.7 + p.y * 2.));
  { float l = length(p.xy - body.xy), k = body.w * uLay * smoothstep(.24, .09, l), top = max(body.z + .16 * l, a.z + .004); p.z = mix(p.z, min(p.z, top), clamp(k, 0., 1.)); vec2 e = normalize(p.xy - body.xy + 1e-4); p.xy += e * k * .035 * smoothstep(.0, .05, h) * step(abs(p.z - body.z), .16); }
  { float b = uBend.x * clamp((uBend.y - p.x) / uBend.z, 0., 1.); p.z += b * b * sign(uBend.x) * uBend.w; }
  vP = p; vN = qrot(q, octD(n.xy)); vK = vec3(n.zw, m.w); vH = p.z - a.z; vR = hash(float(i) * 2.17); vS = fract(b.w);
  gl_Position = project(p);
}`;
export const herbFS = FRAME + AMBIENT + LIGHT + OUT + `
in vec3 vP, vN; in vec3 vK; in float vH; flat in float vR, vS; in vec2 vQ; uniform int uLod;
uniform vec3 uA, uB; uniform vec4 uM; uniform int uKind;       // trans, warm, rough, spec
void main() {
  float seen = veil(vP); if (seen < .99 && ign(gl_FragCoord.xy + misc.y * 3.1) > seen) discard;
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N;
  float g = uKind == 1 ? vK.y : vK.x, c = vK.z, ao = 1., tr = uM.x, sun;
  vec3 col = mix(uA, uB, clamp(g, 0., 1.)) * mix(.70, 1.28, fract(c + vR)); col = hsv(col, mix(.48, .515, vR), 1., 1.);
  if (uKind == 0) { ao = mix(.30, 1., smoothstep(.1, .9, g)); sun = vS > .001 ? (vS - .002) / .99 : sunAt(vP, vH + .006); }
  else { sun = sunAt(vP, vH + .004); ao = mix(.55, 1., smoothstep(0., .07, vH)) * groundSky(vP.xy); if (c > 1.2) { col = uKind == 2 ? vec3(.16, .11, .05) : uKind == 1 ? vec3(.17, .07, .04) : col; tr = 0.; } }
  if (uKind == 1 && uLod == 0 && c <= 1.2) { float y = vQ.y * 2. - 1.; if (vQ.x > 1. - y * y * .42) discard; col *= mix(.72, 1.12, smoothstep(0., .5, vQ.x)); }
  if (uKind == 2 && c <= 1.2) { float m = abs(vK.y - .5), vn = abs(fract(vK.x * 7. - m * 5.) - .5); col *= mix(.86, 1.10, smoothstep(.10, .30, vn)) * (.9 + .2 * vnoise(vP * 420.)); col = mix(col, col * 1.5 + .012, smoothstep(.045, .0, m)); }
  if (uKind == 3) { col = mix(vec3(.050, .034, .022), vec3(.13, .10, .07), fbm(vP * 90.)); tr = 0.; }
  sun *= nearSun(vP, N);
  o = vec4(haze(lit(vP, N, V, col, uM.z, uM.w, tr, col * uM.y, sun, ao), vP), 1.);
}`;

// ---------------------------------------------------------------- crowns: leaf cards pulled from a table; one instance = one tree
export const TREE = `
uniform sampler2D t0, t1, t2;
vec3 treePos(mat3 R, vec3 T, vec3 p, float w, float seed) {
  vec3 q = R * p; float h = length(p), t = eye.w; vec2 s = vec2(sin(t * 1.15 + seed), cos(t * .93 + seed * 1.7)) * .55 + vec2(sin(t * 2.6 + seed * 2.), cos(t * 2.2 + seed * 3.)) * .3;
  q.xyz += w * h * vec3(s, -.35 * s.x); return T + q;
}
void tree(uint id, out mat3 R, out vec3 T, out vec4 k) {
  int i = int(id); vec4 a = texelFetch(t0, ivec2(0, i), 0), b = texelFetch(t0, ivec2(1, i), 0), c = texelFetch(t0, ivec2(2, i), 0); k = texelFetch(t0, ivec2(3, i), 0);
  R = mat3(a.x, b.x, c.x, a.y, b.y, c.y, a.z, b.z, c.z); T = vec3(a.w, b.w, c.w);
}
`;
export const crownVS = FRAME + PROJECT + AMBIENT + TREE + `
in uint aId; uniform int uBase; uniform ivec2 uGrid; uniform float uGrow;
out vec3 vP, vN, vT; out vec2 vUv; flat out vec3 vK; out vec3 vA, vB;
void main() {
  mat3 R; vec3 T; vec4 k; tree(aId, R, T, k);
  int per = uGrid.x * uGrid.y * 6, lf = gl_VertexID / per, c = gl_VertexID % per, qd = c / 6, cr = c % 6, j = uBase + lf;
  ivec2 ic = ivec2(j % 2048 * 2, j / 2048); vec4 a = texelFetch(t1, ic, 0), b = texelFetch(t1, ic + ivec2(1, 0), 0);
  vec3 ax = octD(b.xy), nr = octD(vec2(floor(b.z), fract(b.z) * 256.) / 127.5 - 1.), by = cross(nr, ax);
  vec2 g = vec2(qd / uGrid.y, qd % uGrid.y) + vec2(cr == 1 || cr == 2 || cr == 4 ? 1 : 0, cr == 2 || cr == 4 || cr == 5 ? 1 : 0);
  vec2 f = g / vec2(uGrid); float x = mix(-.10, 1.035, f.x), y = (f.y * 2. - 1.) * .287, sz = a.w * uGrow, r = hash(float(lf) * .731), cu = mix(.1, .55, r);
  float fl = sin(eye.w * (3. + 3. * r) + r * 40. + T.x) * (.05 + .07 * r); nr = normalize(nr + by * fl); by = cross(nr, ax);
  vec3 lp = a.xyz + sz * (ax * x + by * y + nr * (cu * .5 * x * x + .22 * abs(y) + .4 * y * y));
  vP = treePos(R, T, lp, abs(k.w), k.z); if (abs(k.w) < .001) vP += .010 * vec3(sin(eye.w * 1.4 + r * 9. + lp.x * 2.), cos(eye.w * 1.1 + r * 7. + lp.y * 2.), .6 * sin(eye.w * 1.7 + r * 11.)) * (.4 + r); mat3 Q = mat3(normalize(R[0]), normalize(R[1]), normalize(R[2]));
  vN = Q * normalize(nr - ax * cu * x - by * (sign(y) * .22 + .8 * y)); vT = Q * ax; float cell = mod(b.w, 8.);
  vUv = (vec2(mod(cell, 4.), floor(cell / 4.)) + vec2((x + .14) / 1.18, y / .72 + .5)) / vec2(4., 2.);
  int s = int(k.x) + lf; float sb = texelFetch(t2, ivec2(s % 4096, s / 4096), 0).r * 255.; float sky = floor(sb / 16.) / 15.;
  vK = vec3(floor(b.w / 8.) / 31., (sb - floor(sb / 16.) * 16.) / 15., sz);
  if (uPass == 0) { float ao = mix(.42, 1.25, sky); vA = ambient(vP, vN) * ao; vB = ambient(vP, -vN) * ao; }
  gl_Position = project(vP);
}`;
export const crownFS = FRAME + LEAF + `
uniform sampler2DShadow tS0, tS1; uniform sampler2D tSun, tShaft; uniform sampler3D tPlay, tWide;
` + LIGHT.replace(/uniform sampler2D(Shadow)? [^;]+;/g, '').replace(/vec3 lit\([\s\S]*?\n}\n/, '') + OUT + `
in vec3 vP, vN, vT; in vec2 vUv; flat in vec3 vK; in vec3 vA, vB;
void main() {
  float d = length(eye.xyz - vP); vec4 t = texture(tLeaf, vUv); float al = leafAlpha(t.a + .02, vUv) * smoothstep(.05, .13, d) * veil(vP); if (al < .02) discard;
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN); bool back = dot(N, V) < 0.;
  Leaf L = leafMat(t, vUv, vK.x, fract(vK.x * 7.31 + vK.z * 91.7), back); vec3 T = normalize(vT - N * dot(vT, N));
  if (d < 1.5) N = veinBump(N, T, vUv, L.ve, vK.z, 1. - d / 1.5); if (back) N = -N;
  float nl = dot(N, sunD.xyz); vec3 S = sunC.rgb * vK.y * hawkShade(vP), aF = back ? vB : vA, aB = back ? vA : vB;
  vec3 c = (1. - L.tr) * L.face * (S * max(nl, 0.) + aF) + L.tr * L.back * (S * max(-nl, 0.) + aB) + S * ggx(N, V, L.rough, .08 * L.spec) + aF * .08 * L.spec * .6;
  o = vec4(haze(c, vP), al);
}`;

// ---------------------------------------------------------------- wood of the forest and of the branches
export const woodVS = FRAME + PROJECT + TREE + `
in vec3 aPos; in vec4 aNrm; in vec2 aUv; in uint aId; uniform sampler2D t3; uniform float uTop;
out vec3 vP, vN; out vec2 vUv; out vec3 vL; flat out vec2 vK; out float vS, vCut;
void main() {
  mat3 R; vec3 T; vec4 k; tree(aId, R, T, k); vec3 q0 = aPos; if (k.w < 0.) q0.xy *= mix(.86, 1., smoothstep(7.2, 7.6, aPos.z)); vP = treePos(R, T, q0, abs(k.w), k.z);
  vN = normalize(mat3(normalize(R[0]), normalize(R[1]), normalize(R[2])) * aNrm.xyz); vCut = abs(k.w) < .001 ? aNrm.w / 8. * length(R[0]) : 0.; vUv = aUv; vL = aPos; vK = vec2(hash(k.z * 3.1), k.y);
  float an = atan(aPos.y, aPos.x) / 6.2832, r = length(aPos.xy);
  vS = 0.; int ro = int(clamp(aPos.z / uTop, 0., .999) * 32.);
  float f = fract(an + 1.) * 8. - .5; int c0 = int(floor(f + 8.)) % 8, c1 = (c0 + 1) % 8;
  if (r < .75) vS = mix(texelFetch(t3, ivec2(ro * 8 + c0, int(k.y)), 0).r, texelFetch(t3, ivec2(ro * 8 + c1, int(k.y)), 0).r, fract(f));
  else for (int q = 0; q < 8; q += 2) vS += .25 * texelFetch(t3, ivec2(ro * 8 + q, int(k.y)), 0).r;
  gl_Position = project(vP);
}`;
export const woodFS = FRAME + AMBIENT + LIGHT + OUT + `
in vec3 vP, vN; in vec2 vUv; in vec3 vL; flat in vec2 vK; in float vS, vCut; uniform sampler2D tBark, tBarkFar; uniform float uFine;
void main() {
  float seen = veil(vP); if (seen < .99 && ign(gl_FragCoord.xy + misc.y * 3.1) > seen) discard;
  if (vCut > .0088 && length(eye.xyz - vP) < (vCut > .061 ? 7.5 : 4.2)) discard;      // here the tubes of world.js take over
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN), T = normalize(cross(vec3(0., 0., 1.), N) + 1e-4), B = cross(N, T);
  vec4 bc = texture(tBark, vUv); vec2 n = texture(tBarkFar, vUv).rg * 2. - 1.; n *= mix(1., .35, uFine);
  N = normalize(T * n.x + B * n.y + N * sqrt(max(1. - dot(n, n), .1)));
  float g = clamp(1. - (vL.z - .1) / 2.5, 0., 1.) * rng(fbm(vL * 2.2), .42, .62, 0., 1.);
  vec3 col = hsv(bc.rgb, .5, .9, mix(.75, 1.15, vK.x)); col = mix(col, vec3(.060, .085, .016), g * .75 * (1. - uFine));
  o = vec4(haze(lit(vP, N, V, col, .85, .32, 0., vec3(0.), vS * hawkShade(vP), mix(.5, 1., bc.a)), vP), 1.);
}`;

// ---------------------------------------------------------------- bark to run on
export const barkVS = FRAME + PROJECT + `
in vec3 aPos; in vec4 aNrm, aTan; in vec2 aUv; in vec4 aDat; uniform mat4 uM; uniform vec4 uBend;
out vec3 vP, vL; out vec3 vN, vT; out vec2 vUv; out vec4 vD;
void main() {
  vec3 p = (uM * vec4(aPos, 1.)).xyz; float b = uBend.x * clamp((uBend.y - p.x) / uBend.z, 0., 1.); p.z += b * b * sign(uBend.x) * uBend.w;
  vP = p; vL = aPos; vN = mat3(uM) * aNrm.xyz; vT = mat3(uM) * aTan.xyz; vUv = aUv; vD = aDat; gl_Position = project(p);
}`;
export const barkFS = FRAME + AMBIENT + LIGHT + OUT + `
in vec3 vP, vL; in vec3 vN, vT; in vec2 vUv; in vec4 vD; uniform sampler2D tBark, tBarkN, tMicro; uniform vec3 uK;   // relief, hole, own sun
void main() {
  if (uK.y > .5 && vL.x > 0.) { vec2 h = (vL.yz - vec2(0., 6.56)) / vec2(.050, .060); if (dot(h, h) < 1.12) discard; }
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN), T = normalize(vT - N * dot(vT, N)), B = cross(N, T); float d = length(eye.xyz - vP);
  vec4 bc = texture(tBark, vUv); vec2 mu = vUv * vec2(8., 16.); vec4 mi = texture(tMicro, mu); float mk = 1. - smoothstep(.5, 2.5, d);
  vec2 n = (texture(tBarkN, vUv).rg * 2. - 1.) * uK.x + (mi.rg * 2. - 1.) * .8 * mk;
  float big = fbm(vL * 3.1), fine = fbm(vL * 140.), vf = vnoise(vL * 900.); fine = mix(fine, .5, smoothstep(1., 4., d)); vf = mix(vf, .5, smoothstep(.15, .7, d));
  vec3 col = hsv(bc.rgb * mix(1., mi.b * 2., mk * .8 + .2), .5, rng(big, .3, .7, .85, 1.15), rng(big, .3, .7, 1.18, .84));
  float k = smoothstep(.34, .60, vD.x + (fine - .5) * 1.1); vec3 gc = mix(vec3(.030, .048, .008), vec3(.165, .205, .030), vf); gc = mix(gc, hsv(gc, .47, .9, 1.25), rng(big, .35, .65, 0., 1.));
  col = mix(col, gc, k); n = mix(n, n * .4 + vec2(fine - .5, vf - .5) * .9, k);
  N = normalize(T * n.x + B * n.y + N * sqrt(max(1. - dot(n, n), .08)));
  float sun = vD.y * nearSun(vP, normalize(vN)), ao = mix(.42, 1.08, bc.a) * mix(.55, 1.15, vD.z);
  o = vec4(haze(lit(vP, N, V, col, mix(.80, .95, k), .32, k * .12, col * 1.3, sun, ao), vP), 1.);
}`;

// ---------------------------------------------------------------- bark of every other tree she can climb, close by: a grid wrapped round a stretch of centre line
export const tubeVS = FRAME + PROJECT + `
uniform sampler2D t0, t1, t3, tRel; uniform ivec2 uGrid; in uint aId;
out vec3 vP, vL; out vec3 vN, vT; out vec2 vUv; out vec4 vD; flat out float vTint;
vec4 nd(int i, int k) { return texelFetch(t0, ivec2(i % 2048 * 2 + k, i / 2048), 0); }
void main() {
  int id = int(aId); ivec2 ic = ivec2(id % 1024 * 4, id / 1024); vec4 A = texelFetch(t1, ic, 0), B = texelFetch(t1, ic + ivec2(1, 0), 0), C = texelFetch(t1, ic + ivec2(2, 0), 0), E = texelFetch(t1, ic + ivec2(3, 0), 0);
  int col = gl_VertexID % (uGrid.y + 1), row = gl_VertexID / (uGrid.y + 1); float x = mix(A.x, A.y, float(row) / float(uGrid.x)), a = float(col) / float(uGrid.y);
  int lo = int(A.z), hi = int(A.w), i = clamp(int(floor(x)), lo, hi - 1); float f = x - float(i); vec4 c0 = nd(max(i - 1, lo), 0), c1 = nd(i, 0), c2 = nd(i + 1, 0), c3 = nd(min(i + 2, hi), 0), f1 = nd(i, 1), f2 = nd(i + 1, 1);
  vec3 c = mix(c1.xyz, c2.xyz, f), T = normalize(mix(c2.xyz - c0.xyz, c3.xyz - c1.xyz, f)), N0 = mix(f1.xyz, f2.xyz, f); N0 = normalize(N0 - T * dot(N0, T)); vec3 B0 = cross(T, N0); float r = mix(c1.w, c2.w, f), s = mix(f1.w, f2.w, f);
  float an = a * 6.2831853, amp = B.z * clamp(r / .17, 0., 1.), du = 1. / 336., dv = 1. / 1291.; vec3 n = N0 * cos(an) + B0 * sin(an), t = B0 * cos(an) - N0 * sin(an);
  #define REL(o) dot(textureLod(tRel, vec2(a + B.x + (o).x + .5 / 336., (abs(mod((s + B.y) / 7.746 + (o).y + 1., 2.) - 1.) * 1291. + .5) / 1292.), 0.).rg, B.w > .5 ? vec2(0., 1.) : vec2(1., 0.))
  float h = REL(vec2(0.)), hu = REL(vec2(2. * du, 0.)) - REL(vec2(-2. * du, 0.)), hv = REL(vec2(0., 2. * dv)) - REL(vec2(0., -2. * dv)); float g = (c2.w - c1.w) / max(length(c2.xyz - c1.xyz), 1e-4);
  vec3 p = c + n * (r + h * amp); vN = normalize(n - t * (hu * amp / (4. * du * 6.2831853 * r)) - T * (hv * amp / .024 + g)); vT = t; vP = p; vL = p; vUv = vec2(a * C.x + C.y, s * C.z + C.w); vTint = E.y;
  int ro = int(clamp(E.w, 0., .999) * 32.); float q = 0., w = fract(atan(n.y, n.x) / 6.2831853 + 1.) * 8. - .5; int q0 = int(floor(w + 8.)) % 8;
  if (E.z > .5) q = mix(texelFetch(t3, ivec2(ro * 8 + q0, int(E.x)), 0).r, texelFetch(t3, ivec2(ro * 8 + (q0 + 1) % 8, int(E.x)), 0).r, fract(w)); else for (int k = 0; k < 8; k += 2) q += .25 * texelFetch(t3, ivec2(ro * 8 + k, int(E.x)), 0).r;
  float moss = E.z > .5 ? clamp(1.2 - p.z / 2.2, 0., 1.) * rng(fbm(p * 2.2), .40, .60, 0., 1.) * .8 : smoothstep(.1, .9, n.z) * smoothstep(.018, .05, r) * rng(fbm(p * 2.7 + 4.), .42, .62, 0., 1.) * .75; vD = vec4(moss, q, .72, 0.);
  gl_Position = project(p);
}`;
export const tubeFS = barkFS.replace('void main() {\n', 'void main() {\n  float seen = veil(vP); if (seen < .99 && ign(gl_FragCoord.xy + misc.y * 3.1) > seen) discard;\n').replace('uniform vec3 uK;', 'uniform vec3 uK; flat in float vTint;').replace('float sun = vD.y * nearSun', 'col *= vTint; float sun = mix(farSun(vP), vD.y, smoothstep(2.5, 6., d)) * nearSun');

// ---------------------------------------------------------------- soil
export const groundVS = FRAME + PROJECT + `
in vec3 aPos; in vec4 aNrm; in vec4 aDat; out vec3 vP, vN; out vec4 vD; uniform vec2 uTile;
float hill(vec2 p) {                                          // groundZ of math.js
  float d = length(p), z = .034 * sin(p.x * 1.7 + .8) * cos(p.y * 1.3 - .4) + .022 * sin(p.x * 3.1 - p.y * 2.3 + 1.1) + .011 * sin(p.x * 6.3 + p.y * 5.1); z = z * clamp(d / 1.2, 0., 1.) + .075 * exp(-max(d - .38, 0.) / .34);
  return z + clamp((d - 6.) / 20., 0., 1.) * (.55 * sin(p.x * .13 + 1.) * cos(p.y * .11) + .35 * sin(p.x * .05 - p.y * .07));
}
void main() {
  vP = aPos; vN = aNrm.xyz; vD = aDat;
  if (uTile.x != 0. || uTile.y != 0.) { vec2 a = aPos.xy, b = a + uTile, e = vec2(.01, 0.); vP = vec3(b, aPos.z + hill(b) - hill(a)); vec2 g = vec2(hill(b + e) - hill(b - e) - hill(a + e) + hill(a - e), hill(b + e.yx) - hill(b - e.yx) - hill(a + e.yx) + hill(a - e.yx)) / .02; vN = vec3(aNrm.xy / max(aNrm.z, .05) - g, 1.); }
  gl_Position = project(vP);
}`;
export const groundFS = FRAME + AMBIENT + LIGHT + OUT + `
in vec3 vP, vN; in vec4 vD; uniform sampler2D tHumus, tHumusN, tCarpet, tCarpetN; uniform float uFar;
void main() {
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN); float d = length(eye.xyz - vP);
  float k = uFar > .5 ? 1. : smoothstep(1.6, 6., d); vec3 col = vec3(0.); vec2 n = vec2(0.);
  if (k < 1.) { vec2 q = mat2(.8, .6, -.6, .8) * vP.xy * 3.1; vec3 h2 = texture(tHumus, q).rgb; col += texture(tHumus, vP.xy).rgb * (.55 + h2 / (dot(h2, vec3(.333)) + .02) * .45) * mix(.8, 1.2, h2.r * 9.) * (1. - k) * rng(fbm(vP * 1.7), .3, .7, .65, 1.05); n += ((texture(tHumusN, vP.xy).rg * 2. - 1.) * .42 + (texture(tHumusN, q).rg * 2. - 1.) * .38) * (1. - k); }
  if (k > 0.) {
    vec2 u = vP.xy * .5, w = vec2(vP.x * .31 + vP.y * .39, vP.y * .31 - vP.x * .39); float s = smoothstep(.40, .60, fbm(vec3(vP.xy * .45, 1.)));
    col += mix(texture(tCarpet, u).rgb, texture(tCarpet, w).rgb, s) * k; n += (mix(texture(tCarpetN, u).rg, texture(tCarpetN, w).rg, s) * 2. - 1.) * k;
    float g = smoothstep(.50, .66, fbm(vec3(vP.xy * .35, 5.))) * .55 * k; col = mix(col, vec3(.050, .060, .016) * (.6 + .8 * vnoise(vP * 9.)), g);
  }
  if (uFar < .5) { float m = vD.x; col = mix(col, mix(vec3(.028, .045, .008), vec3(.10, .14, .025), vnoise(vP * 160.)), m * .8); }
  N = normalize(N + vec3(n, 0.));
  float sun = (uFar > .5 ? farSun(vP) : sunAt(vP, .022)) * nearSun(vP, normalize(vN));
  o = vec4(haze(lit(vP, N, V, col, .88, .25, 0., vec3(0.), sun, mix(.55, .95, k) * (uFar > .5 ? 1. : groundSky(vP.xy))), vP), 1.);
}`;

// ---------------------------------------------------------------- mushrooms, acorns, hawk: small solid things
export const propVS = FRAME + PROJECT + `
in vec3 aPos; in vec4 aNrm; in vec4 aDat; in vec2 aUv; in uint aId; uniform mat4 uM; uniform int uInst; uniform sampler2D t0;
out vec3 vP, vN, vL; out vec4 vD; out vec2 vUv; out float vH;
void main() {
  vec3 p; if (uInst > 0) {
    int i = int(aId); ivec2 ic = ivec2(i % 2048 * 2, i / 2048); vec4 a = texelFetch(t0, ic, 0), b = texelFetch(t0, ic + ivec2(1, 0), 0), q = vec4(b.xyz, sqrt(max(0., 1. - dot(b.xyz, b.xyz))));
    p = a.xyz + qrot(q, aPos) * a.w; vN = qrot(q, aNrm.xyz); vH = p.z - a.z + fract(b.w) * .1;
  } else { p = (uM * vec4(aPos, 1.)).xyz; vN = mat3(uM) * aNrm.xyz; vH = 1.; }
  vP = p; vL = aPos; vD = aDat; vUv = aUv; gl_Position = project(p);
}`;
export const shroomFS = FRAME + AMBIENT + LIGHT + OUT + `
in vec3 vP, vN, vL; in vec4 vD; in vec2 vUv; in float vH;
void main() {
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N; int m = int(vD.y * 255. + .5); float c = vD.x, n = fbm(vL * 260.);
  vec3 A, E; vec4 q;                                          // centre, rim; trans, rough, spec, streak
  if (m == 0) { A = vec3(.34, .235, .150); E = vec3(.62, .54, .43); q = vec4(.52, .35, .45, .45); }
  else if (m == 1) { A = E = vec3(.62, .55, .46); q = vec4(.5, .6, .5, 0.); } else if (m == 2) { A = E = vec3(.42, .33, .25); q = vec4(.35, .4, .5, 0.); }
  else if (m == 3) { A = vec3(.235, .105, .040); E = vec3(.36, .20, .09); q = vec4(.10, .38, .45, 0.); } else if (m == 4) { A = E = vec3(.52, .42, .29); q = vec4(.12, .7, .5, 0.); }
  else if (m == 5) { A = vec3(.60, .030, .012); E = vec3(.66, .085, .018); q = vec4(.16, .22, .5, 0.); c = clamp(1. - length(vL.xy) / .04, 0., 1.); }
  else if (m == 6) { A = E = vec3(.74, .70, .60); q = vec4(.4, .6, .5, 0.); } else if (m == 7) { A = E = vec3(.70, .66, .55); q = vec4(.2, .6, .5, 0.); } else { A = E = vec3(.78, .72, .58); q = vec4(.15, .8, .5, 0.); }
  vec3 k = mix(E, A, clamp(c / .9, 0., 1.)) * rng(n, .3, .7, .82, 1.12); k = mix(k, hsv(k, .5, 1.1, .55), pow(abs(sin(vD.z * 94.25)), 3.) * q.w);
  float sun = sunAt(vP, vH) * nearSun(vP, N);
  o = vec4(haze(lit(vP, N, V, k, q.y, q.z, q.x, k * 1.35, sun, mix(.55, 1., smoothstep(0., .03, vH))), vP), 1.);
}`;
export const acornFS = FRAME + AMBIENT + LIGHT + OUT + `
in vec3 vP, vN, vL; in vec4 vD; in vec2 vUv; in float vH; uniform vec4 uS; uniform float uBib;     // sun, ambient occlusion, glint, in the hollow; light from her chest
void main() {
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN), col; if (dot(N, V) < 0.) N = -N; float rough, spec;
  if (vD.y < .001) {
    float st = fbm(vL * vec3(900., 900., 60.)), bl = fbm(vL * 130.), f = st * .7 + bl * .3, s = vUv.y;
    col = f < .5 ? mix(vec3(.085, .032, .010), vec3(.255, .105, .030), clamp((f - .30) / .2, 0., 1.)) : mix(vec3(.255, .105, .030), vec3(.44, .215, .070), clamp((f - .5) / .2, 0., 1.));
    col = mix(col, vec3(.42, .30, .16), rng(s, .10, .02, 0., 1.)); col = mix(col, vec3(.46, .30, .13), rng(s, .50, .62, 0., .55)); rough = rng(bl, .3, .7, .20, .34); spec = .75;
  } else { float n = fbm(vL * 1500.); col = mix(vec3(.060, .036, .018), vec3(.30, .235, .150), rng(vD.x, .1, .95, 0., 1.)) * rng(n, .3, .7, .7, 1.25); rough = .85; spec = .2; }
  float sun = uS.w > .5 ? holeSun(vP) * uS.x : uS.x * nearSun(vP, N);
  vec3 c = lit(vP, N, V, col, rough, spec, 0., vec3(0.), sun, uS.y); if (vD.y < .001) c += sunC.rgb * sun * ggx(N, V, .13, .05) * 1.4 + ambient(vP, reflect(-V, N)) * (1. - sunD.w) * .05 * uS.y; c += col * vec3(1., .85, .66) * uBib * (max(dot(N, V), 0.) * .75 + .25 * max(-N.z, 0.) + .1) + pow(max(dot(N, V), 0.), 24.) * uBib * (vD.y < .001 ? .05 : 0.); c += col * uS.z * (.5 + pow(1. - max(dot(N, V), 0.), 3.) * 2.);
  o = vec4(haze(c, vP), 1.);
}`;
export const hawkFS = FRAME + AMBIENT + LIGHT + OUT + `
in vec3 vP, vN, vL; in vec4 vD; in vec2 vUv; in float vH;
void main() {
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N; float c = vD.x, k = vD.y, b = fract(vUv.y + (fbm(vL * 60.) - .5) * .55);
  float bar = smoothstep(.04, .16, b) * (1. - smoothstep(.42, .56, b)); vec3 pale = mix(vec3(.40, .36, .30), vec3(.58, .54, .48), c), dark = mix(vec3(.10, .08, .064), vec3(.15, .124, .102), c), col = mix(mix(pale, dark, bar * .92), vec3(.060, .050, .044), k);
  o = vec4(haze(lit(vP, N, V, col, .62, .25, .30, col * .9, 1., 1.), vP), 1.);
}`;

// ---------------------------------------------------------------- the hollow: light baked per vertex, sun through the mouth per pixel
export const denVS = FRAME + PROJECT + `
in vec3 aPos; in vec4 aNrm; in vec4 aDat; in vec2 aUv; out vec3 vP, vN; out vec4 vD; out vec2 vUv;
void main() { vP = aPos; vN = aNrm.xyz; vD = aDat; vUv = aUv; gl_Position = project(aPos); }`;
export const denFS = FRAME + AMBIENT + LIGHT + LEAF + OUT + `
in vec3 vP, vN; in vec4 vD; in vec2 vUv; uniform int uKind; uniform float uHoleSun;
void main() {
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN), col, back = vec3(0.); if (dot(N, V) < 0.) N = -N; float tr = 0., al = 1., rough = .85, c = vD.w;
  if (uKind == 0) {
    float fib = fbm(vP * vec3(170., 170., 15.)) * .68 + fbm(vP * vec3(640., 640., 60.)) * .32, cr = rng(fbm(vP * vec3(74., 74., 9.)), .36, .45, .30, 1.), gr = fbm(vP * 420.), bl = fbm(vP * 26.);
    vec3 a = mix(vec3(.060, .047, .034), vec3(.225, .180, .125), fib); a = mix(a, mix(vec3(.030, .045, .010), vec3(.120, .150, .040), gr), rng(fbm(vP * 38.), .46, .62, 0., 1.));
    vec3 gn = mix(vec3(.20, .105, .048), vec3(.44, .275, .145), fib), in_ = mix(vec3(.036, .020, .011), vec3(.175, .098, .050), fib); in_ = mix(in_, in_ * .55, rng(bl, .45, .65, 0., 1.)) * cr;
    float k = c + (bl - .5) * .25; col = mix(mix(a, gn, rng(k, .02, .18, 0., 1.)), in_, rng(k, .55, .98, 0., 1.)) * rng(gr, .3, .7, .7, 1.2);
    vec3 g = vec3(dFdx(fib), dFdy(fib), 0.); vec3 px = dFdx(vP), py = dFdy(vP); vec3 r1 = cross(py, N), r2 = cross(N, px); float de = dot(px, r1); N = normalize(abs(de) * N - sign(de) * (g.x * r1 + g.y * r2) * .0036);
  } else if (uKind == 1) { float f = fbm(vP * vec3(110., 420., 300.)) * .5 + fbm(vP * vec3(430., 130., 300.)) * .5, d = fbm(vP * 900.); col = mix(vec3(.020, .012, .007), vec3(.165, .100, .054), rng(f, .32, .68, 0., 1.)) * rng(d, .3, .7, .7, 1.25); }
  else if (uKind == 2) { vec4 t = texture(tLeaf, vUv); al = leafAlpha(t.a, vUv); if (al < .02) discard; Leaf L = leafMat(t, vUv, c, fract(c * 7.31), false); col = L.face; back = L.back; tr = L.tr; rough = L.rough; }
  else { col = mix(mix(vec3(.05, .028, .015), vec3(.15, .088, .045), clamp(c / .55, 0., 1.)), vec3(.40, .31, .19), clamp((c - .55) / .45, 0., 1.)) * rng(fbm(vP * 700.), .3, .7, .65, 1.25); }
  vec3 A = vD.rgb * vD.rgb * 1.5; float sun = holeSun(vP) * uHoleSun, nl = dot(N, sunD.xyz); if (vP.x > .25) sun *= nearSun(vP, N);
  vec3 S = sunC.rgb * sun, o3 = col * (A + S * (1. - tr) * max(nl, 0.)) + tr * back * S * max(-nl, 0.) + S * ggx(N, V, rough, .02) + A * .02;
  o = vec4(o3, al);
}`;

// ---------------------------------------------------------------- the squirrel's own arms
const BONES = `
uniform vec4 uBone[54];                                       // 18 affine 3 x 4 matrices
uniform float uSide;
vec3 bp(int b, vec3 p) { return vec3(dot(uBone[b * 3], vec4(p, 1.)), dot(uBone[b * 3 + 1], vec4(p, 1.)), dot(uBone[b * 3 + 2], vec4(p, 1.))); }
vec3 bd(int b, vec3 p) { return vec3(dot(uBone[b * 3].xyz, p), dot(uBone[b * 3 + 1].xyz, p), dot(uBone[b * 3 + 2].xyz, p)); }
`;
export const skinVS = FRAME + PROJECT + BONES + `
in vec3 aPos; in vec4 aNrm; in vec4 aB; in vec4 aC; out vec3 vP, vN, vL; out float vC; uniform float uClaw;
void main() {
  vec3 q = aPos * vec3(1., uSide, 1.), n = aNrm.xyz * vec3(1., uSide, 1.), p = vec3(0.), m = vec3(0.);
  for (int i = 0; i < 4; i++) if (aC[i] > 0.) { p += aC[i] * bp(int(aB[i]), q); m += aC[i] * bd(int(aB[i]), n); }
  float s = aC.x + aC.y + aC.z + aC.w; p /= s; vP = p; vN = m; vL = aPos; vC = aNrm.w; gl_Position = project(p);
}`;
export const skinFS = FRAME + AMBIENT + LIGHT + OUT + `
in vec3 vP, vN, vL; in float vC; uniform float uClaw, uNear, uSelf;
void main() {
  if (length(eye.xyz - vP) < uNear) discard; vec3 V = normalize(eye.xyz - vP), N = normalize(vN), col; if (dot(N, V) < 0.) N = -N; float rough = .46, spec = .45;
  if (uClaw > .5) { col = vC < .45 ? mix(vec3(.030, .018, .013), vec3(.050, .030, .020), vC / .45) : mix(vec3(.050, .030, .020), vec3(.32, .24, .17), (vC - .45) / .55); rough = .24; spec = .55; }
  else {
    float n = fbm(vL * 1400.); col = mix(vec3(.034, .022, .019), vec3(.088, .056, .046), n); col = mix(col, vec3(.125, .076, .064), rng(vL.z, -.0005, -.0025, 0., 1.));
    vec3 px = dFdx(vP), py = dFdy(vP), r1 = cross(py, N), r2 = cross(N, px); float de = dot(px, r1); N = normalize(abs(de) * N - sign(de) * (dFdx(n) * r1 + dFdy(n) * r2) * .00022);
    if (vL.x < .004) col *= .55; if (uSelf > 0.) { col = mix(vec3(.030, .011, .005), vec3(.075, .027, .010), n); rough = .9; spec = .1; }      // undercoat
  }
  float sun = misc.z * (sunD.w > .5 ? holeSun(vP) : mix(nearSun(vP, N), hawkShade(vP), uSelf));
  o = vec4(lit(vP, N, V, col, rough, spec, 0., vec3(0.), sun, .85), .0);
}`;
export const furVS = FRAME + PROJECT + BONES + `
in vec3 aPos, aTan, aDat, aC; in vec4 aNrm, aB; in vec2 aUv; uniform float uWide, uNear, uRed;      // root, three offsets along the hair; bones, dorsal; place on the limb, hue
out vec3 vP, vT, vN, vCol; out float vIc;
vec3 ramp(float x, float m, vec3 a, vec3 b, vec3 c) { return x < m ? mix(a, b, x / m) : mix(b, c, (x - m) / (1. - m)); }
void main() {
  int k = gl_VertexID / 2; float sd = float(gl_VertexID % 2) * 2. - 1.; vec3 S = vec3(1., uSide, 1.);
  vec3 of[4]; of[0] = vec3(0.); of[1] = aTan * S; of[2] = aDat * S; of[3] = aC * S;
  int b0 = int(aB.x), b1 = int(aB.y); float w = aB.z / 255., hz = aB.w / 127.5 - 1., hx = aUv.x, hue = aUv.y, ic = float(k) / 3.;
  vec3 r = aPos * S, tt = of[min(k + 1, 3)] - of[max(k - 1, 0)], p = mix(bp(b1, r + of[k]), bp(b0, r + of[k]), w);
  vT = normalize(mix(bd(b1, tt), bd(b0, tt), w)); vN = normalize(mix(bd(b1, aNrm.xyz * S), bd(b0, aNrm.xyz * S), w));
  vec3 V = eye.xyz - p; float d = length(V); V /= d;
  float rad = (hx > .010 ? .000030 : hx > -.004 ? .000036 : .000043) * (hue > 1.2 ? 1.35 : 1.) * (k == 0 ? 1. : k == 1 ? .95 : k == 2 ? .66 : .14) * uWide, px = d * 2. / (cam[0].w * res.x);
  rad = max(rad, px * .40); 
  p += normalize(cross(vT, V)) * rad * sd; vP = p; vIc = ic; vec3 rp = mix(bp(b1, r), bp(b0, r), w), rn = normalize(mix(bd(b1, aNrm.xyz * S), bd(b0, aNrm.xyz * S), w)); bool hid = uPass == 0 && (dot(rn, normalize(eye.xyz - rp)) < -.6 || length(eye.xyz - rp) < uNear);
  float h = min(hue, 1.);                                      // agouti: slate base, russet band, dark or pale tip, cream underside
  vec3 arm = h < .45 ? mix(vec3(.026, .0085, .0035), vec3(.070, .0205, .0060), h / .45) : ramp((h - .45) / .55, .636, vec3(.070, .0205, .0060), vec3(.118, .040, .0115), vec3(.165, .072, .026));
  vec3 hand = ramp(h, .5, vec3(.017, .0070, .0036), vec3(.042, .0145, .0055), vec3(.105, .042, .0150)), fin = ramp(h, .5, vec3(.013, .0065, .0042), vec3(.030, .0125, .0065), vec3(.070, .032, .0150));
  vec3 c = mix(arm, hand, smoothstep(-.020, .002, hx)); c = mix(c, fin, smoothstep(.010, .016, hx)); c = mix(c, mix(vec3(.20, .145, .092), vec3(.40, .31, .215), h), rng(hz, -.22, -.70, 0., 1.) * rng(hx, 0., -.006, 0., 1.) * mix(1., rng(hx, -.050, -.028, 0., 1.), uRed));
  c = mix(hsv(c, .5, .38, .42), c, rng(ic, .05, .50, 0., 1.)); if (hue * 7.31 > 3.2) c = mix(c, hsv(c, .512, .80, 1.7), rng(ic, .70, .92, 0., 1.));
  if (hue > 1.2) c = mix(c, vec3(.0095, .0060, .0045), rng(ic, .15, .5, 0., 1.)); vCol = hsv(c, .513, 1.08, 1.3) * mix(vec3(1.), vec3(1.10, .80, .62), uRed * (1. - rng(hz, -.22, -.70, 0., 1.) * rng(hx, -.050, -.028, 0., 1.))); gl_Position = hid ? vec4(0., 0., 3., 1.) : project(p);
}`;
export const furFS = FRAME + AMBIENT + LIGHT + OUT + `
in vec3 vP, vT, vN, vCol; in float vIc; uniform float uBib, uSelf;
void main() {
  vec3 V = normalize(eye.xyz - vP), T = normalize(vT), N = normalize(vN), L = sunD.xyz, H = normalize(L + V);
  float sun = misc.z * (sunD.w > .5 ? holeSun(vP) : mix(nearSun(vP + N * .0012, N), hawkShade(vP), uSelf)), nl = dot(N, L), tl = dot(T, L), sl = sqrt(max(1. - tl * tl, 0.)), wr = clamp((nl + .30) / 1.30, 0., 1.);
  float in_ = mix(.22, 1., smoothstep(0., .75, vIc)); vec3 S = sunC.rgb * sun, c = vCol * 2.7 * S * sl * wr * in_;
  float t1 = dot(normalize(T + N * .10), H), t2 = dot(normalize(T - N * .16), H), s1 = pow(max(1. - t1 * t1, 0.), 45.), s2 = pow(max(1. - t2 * t2, 0.), 11.);
  c += S * wr * in_ * (s1 * .055 + s2 * .9 * vCol) + S * vCol * 2.2 * pow(max(dot(-V, L), 0.), 5.) * smoothstep(-.7, .2, nl) * vIc;
  vec3 n = normalize(N + T * .25), a = mix(ambient(vP, n), denAmb(n), sunD.w); c += vCol * 2.1 * a * mix(.30, 1.05, vIc) + a * .014 * vIc + vCol * 2.1 * vec3(1., .85, .66) * uBib * max(dot(N, V), 0.) * mix(.3, 1., vIc);
  o = vec4(c, 0.);
}`;

// ---------------------------------------------------------------- her whole body from outside: every hair brings its own colour
export const coatVS = furVS.replace('in vec2 aUv;', 'in vec2 aUv; in uint aId;').replace(/float h = min\(hue, 1\.\);[\s\S]*?vCol = hsv\(c, \.513, 1\.08, 1\.3\)[^;]*;/, `
  vec3 c = vec3(float(aId >> 16 & 255u), float(aId >> 8 & 255u), float(aId & 255u)) / 255.; c *= c;
  float pale = smoothstep(.10, .30, c.g); c = mix(c * mix(vec3(.34, .30, .30), vec3(.74, .70, .64), pale), c, smoothstep(.04, .55, ic)); float band = fract(hue * 7.31); c = mix(c, c * 1.5 + .006 * smoothstep(.01, .04, c.g), step(.45, band) * smoothstep(.62, .95, ic)); if (band < .10) c = mix(c, c * .35, smoothstep(.4, .8, ic)); vCol = c * 1.12;`);
export const coatFS = furFS.replace('uniform float uBib, uSelf;', 'uniform float uBib, uSelf, uShow;').replace('void main() {\n', 'void main() {\n  float seen = uShow * smoothstep(.06, .17, length(eye.xyz - vP)); if (seen < .99 && ign(gl_FragCoord.xy + misc.y * 3.1) > seen) discard;\n');
export const hideFS = FRAME + AMBIENT + LIGHT + OUT + `
in vec3 vP, vN, vL; in float vC; uniform float uClaw, uShow, uLids; uniform int uKind;
void main() {
  float seen = uShow * smoothstep(.06, .17, length(eye.xyz - vP)); if (seen < .99 && ign(gl_FragCoord.xy + misc.y * 3.1) > seen) discard;
  vec3 V = normalize(eye.xyz - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N; float sun = misc.z * nearSun(vP, N);
  if (uKind == 0) {                                            // skin under the coat: russet, pale below, dark on toes and claws
    vec3 col = vC > 0. ? mix(vec3(.060, .021, .0070), vec3(.24, .185, .130), vC) : mix(vec3(.060, .021, .0070), vec3(.020, .012, .009), -vC); float n = fbm(vL * 900.); col *= mix(.7, 1.25, n); float claw = step(vC, -.9);
    o = vec4(lit(vP, N, V, col, mix(.9, .28, claw), mix(.08, .5, claw), 0., vec3(0.), sun, .8), 0.); return;
  }
  bool nose = abs(vC) < .5; vec3 col = nose ? vec3(.050, .026, .021) * mix(.7, 1.3, fbm(vL * 2600.)) : vec3(.0095, .0050, .0032); vec3 R = reflect(-V, N); float fr = .022 + .978 * pow(1. - max(dot(N, V), 0.), 5.);
  if (nose) { o = vec4(lit(vP, N, V, col, .38, .6, 0., vec3(0.), sun, .9), 0.); return; }
  float lid = (vL.z - ${'.0388'}) / .0051; if (abs(lid) > 1.02 - uLids * 1.1) { o = vec4(lit(vP, N, V, vec3(.075, .034, .017), .7, .2, 0., vec3(0.), sun, .8), 0.); return; }
  float iris = smoothstep(.55, .95, max(dot(N, V), 0.)); col = mix(col, vec3(.030, .0135, .0060), 1. - iris); vec3 sky = ambient(vP, R); float up = smoothstep(.12, .55, R.z + .25 * (vnoise(R * 7.) - .5));
  o = vec4(col * ambient(vP, N) * .7 + sky * fr * mix(.35, 2.1, up) + sunC.rgb * sun * (ggx(N, V, .10, .05) * 1.6 + pow(max(dot(R, sunD.xyz), 0.), 260.) * 1.2), 0.);
}`;

// ---------------------------------------------------------------- sky and far wood, dust
export const skyVS = `out vec2 vQ; void main() { vQ = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(vQ, 1., 1.); }`;
export const LENS = `
vec3 ray(vec2 q) { vec2 p = q / vec2(cam[0].w, cam[1].w); float s = dot(p, p), c = sqrt(max(1. - s, 0.)); return normalize(cam[0].xyz * 2. * c * p.x + cam[1].xyz * 2. * c * p.y - cam[2].xyz * (1. - 2. * s)); }
float dist(float z) { return ZN * exp(z * LZ); }
vec2 lensOf(vec3 d, vec4 c[3]) { vec3 v = normalize(vec3(dot(d, c[0].xyz), dot(d, c[1].xyz), -dot(d, c[2].xyz))); return v.xy / (length(v.xy) + 1e-7) * sqrt(max(.5 - .5 * v.z, 0.)) * vec2(c[0].w, c[1].w); }
`;
export const skyFS = FRAME + LENS + OUT + `
in vec2 vQ; uniform sampler2D tPano;
void main() {
  vec3 d = ray(vQ); float u = .5 + atan(d.x, d.y) / 6.2831853, v = (90. - degrees(asin(clamp(d.z, -1., 1.)))) / 112.;
  vec2 g = vec2(length(vec2(dFdx(d.x), dFdx(d.y))), 0.); vec3 c = textureLod(tPano, vec2(u, min(v, .999)), 0.).rgb; c = pow(c, vec3(2.4)) * 4.;
  float s = dot(d, sunD.xyz); c += vec3(1., .93, .80) * (smoothstep(.999952, .999972, s) * 260. + 2.2 * pow(max(s, 0.), 900.)) * step(v, .72);
  o = vec4(c, 1.);
}`;
export const dustVS = FRAME + PROJECT + AMBIENT + `
uniform sampler2D tSun, tShaft; uniform float uDen; out float vA; out vec3 vC; out float vR;
` + LIGHT.match(/float farSun[\s\S]*?\n}\n/)[0] + LIGHT.match(/float groundSun[\s\S]*?\n}\n/)[0] + LIGHT.match(/float sunAt[\s\S]*?\n}\n/)[0] + LIGHT.match(/float holeSun[\s\S]*?\n}\n/)[0] + `
void main() {
  float i = float(gl_VertexID); vec3 h = vec3(hash(i * 1.13), hash(i * 2.71 + 3.), hash(i * 5.37 + 9.)), B = uDen > .5 ? vec3(.36, .26, .30) : vec3(3.2, 3.2, 2.2);
  vec3 q = h * B + (uDen > .5 ? vec3(.0018, .0012, .0022) : vec3(.05, .035, -.02)) * eye.w + (uDen > .5 ? .006 : .05) * sin(eye.w * (.3 + h.zxy * .5) + h * 40.);
  vec3 c = uDen > .5 ? vec3(.10, 0., 6.60) : eye.xyz; vec3 p = c + mod(q - c + B * .5, B) - B * .5; float d = length(p - eye.xyz);
  float s = uDen > .5 ? holeSun(p) * step(p.x, .25) : sunAt(p, p.z); float sz = uDen > .5 ? mix(.00006, .00022, h.x * h.x) : mix(.0004, .0016, h.x * h.x * h.x);
  float px = sz * cam[0].w * res.x * .5 / d; vec3 V = normalize(p - eye.xyz); float ph = .25 + 2.2 * pow(max(dot(V, sunD.xyz), 0.), 6.);
  vA = min(px * px, 1.) * smoothstep(.03, .12, d) * (1. - smoothstep(.40, .5, max(abs(p.x - c.x) / B.x, max(abs(p.y - c.y) / B.y, abs(p.z - c.z) / B.z)))); vC = sunC.rgb * s * ph * .55 + (uDen > .5 ? vec3(.020, .014, .008) : ambient(p, vec3(0, 0, 1)) * .12);
  gl_Position = project(p); gl_PointSize = clamp(px * 1.6 + 1., 1.5, 14.); vR = h.y;
}`;
export const dustFS = FRAME + OUT + `in float vA, vR; in vec3 vC; void main() { vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1.) discard; o = vec4(vC * vA * (1. - r * .6), 0.); }`;

// a scent, drifting from where it comes to her nose
export const scentVS = FRAME + PROJECT + `
uniform vec3 uFrom, uTo; uniform vec2 uLife; out float vA;
void main() {
  float i = float(gl_VertexID), h = hash(i * 1.71 + uLife.y * 13.7), k = fract(h + eye.w * (.07 + .05 * hash(i * 3.1))), L = length(uTo - uFrom), b = sin(k * PI);
  vec3 p = mix(uTo, uFrom, k), q = p * 2.1 + vec3(0., 0., eye.w * .22);
  p += (vec3(vnoise(q), vnoise(q + 17.3), vnoise(q + 41.7)) - .5) * min(L * .30, .42) * b + (vec3(hash(i), hash(i + 7.), hash(i + 19.)) - .5) * .05; p.z += min(L, 2.5) * .05 * b;
  float d = length(p - eye.xyz); vA = uLife.x * smoothstep(0., .12, k) * smoothstep(1., .86, k) * smoothstep(.10, .30, d) * (.35 + .65 * hash(i * 5.3));
  gl_Position = project(p); gl_PointSize = clamp((.0022 + .0050 * hash(i * 9.7)) / d * cam[0].w * res.x * .5, 2.5, 20.);
}`;
export const scentFS = FRAME + OUT + `in float vA; uniform vec3 uTint; void main() { vec2 q = gl_PointCoord * 2. - 1.; o = vec4(uTint * vA * exp(-dot(q, q) * 3.5), 0.); }`;

// ---------------------------------------------------------------- after the picture: occlusion, shafts, lens, glare, eyelids, tone
export const quadVS = skyVS;
const POST = FRAME + LENS + OUT + `in vec2 vQ; uniform sampler2D t0, t1, t2, t3, t4, t5;\n`;
export const aoFS = POST + `
vec3 at(vec2 u) { float z = textureLod(t0, u, 0.).r; return ray(u * 2. - 1.) * dist(z); }
void main() {
  vec2 u = vQ * .5 + .5; float z = textureLod(t0, u, 0.).r, d = dist(z); if (d > 9.) { o = vec4(1., d, 0., 1.); return; }
  vec3 p = at(u); vec2 e = res.zw * 2.; vec3 a = at(u + vec2(e.x, 0.)) - p, b = p - at(u - vec2(e.x, 0.)), c = at(u + vec2(0., e.y)) - p, f = p - at(u - vec2(0., e.y));
  vec3 N = normalize(cross(dot(a, a) < dot(b, b) ? a : b, dot(c, c) < dot(f, f) ? c : f)); if (dot(N, p) > 0.) N = -N;
  float R = clamp(d * .20, .010, .55), pr = R / d * cam[0].w * .25, s = 0., ph = ign(gl_FragCoord.xy + misc.y * 3.7) * 6.2832; pr = min(pr, .09);
  for (int i = 0; i < 12; i++) {
    float r = (float(i) + .5) / 12., an = ph + float(i) * 2.39996; vec2 q = u + vec2(cos(an), sin(an) * res.x / res.y) * pr * r; vec3 v = at(q) - p; float l2 = dot(v, v);
    s += max(dot(v, N) - .0016 * d - .0002, 0.) / (l2 + .0004 * d * d + 1e-7) * sqrt(l2) * smoothstep(R * R * 1.6, 0., l2);
  }
  o = vec4(clamp(1. - s / 12. * 2.1, 0., 1.), d, 0., 1.);
}`;
export const shaftFS = POST + LIGHT.match(/float holeSun[\s\S]*?\n}\n/)[0] + `uniform sampler2D tShaft, tSun;\n` + LIGHT.match(/float farSun[\s\S]*?\n}\n/)[0] + LIGHT.match(/float groundSun[\s\S]*?\n}\n/)[0] + `
void main() {
  vec2 u = vQ * .5 + .5; float d = dist(textureLod(t0, u, 0.).r), j = ign(gl_FragCoord.xy + misc.y * 7.13), s = 0.; vec3 r = ray(vQ);
  if (sunD.w > .5) {
    vec3 lo = (vec3(-.055, -.135, 6.445) - eye.xyz) / r, hi = (vec3(.248, .135, 6.775) - eye.xyz) / r, a = min(lo, hi), b = max(lo, hi); float t0_ = max(max(a.x, a.y), max(a.z, .004)), t1_ = min(min(b.x, b.y), min(b.z, d)), dt = max(t1_ - t0_, 0.) / 24.;
    for (int i = 0; i < 24; i++) { vec3 p = eye.xyz + r * (t0_ + (float(i) + j) * dt); s += holeSun(p) * dt * (.6 + .8 * vnoise(p * 38. + eye.w * .12)); }
    o = vec4(vec3(1., .84, .62) * sunC.rgb * s * .34, d); return;
  }
  float L = min(d, 34.), co = max(dot(r, sunD.xyz), 0.), w = .025 + pow(co, 4.) * .30 + pow(co, 24.) * .55, tr = 0.;
  for (int i = 0; i < 20; i++) {
    float f = (float(i) + j) / 20., t = L * f * f; vec3 p = eye.xyz + r * t; float dt = L * 2. * f / 20., h = p.z;
    float lit_ = h < 1.6 && p.x > -2.4 && p.x < 12.6 && p.y > -4.1 && p.y < 4.5 ? groundSun(p.xy, h) : farSun(p); s += lit_ * dt * exp(-t * .02);
  }
  o = vec4(vec3(1., .80, .55) * sunC.rgb * s * w * .0021, d);
}`;
export const blurFS = POST + `
uniform vec2 uDir; uniform float uAo;                          // keeps edges: weights by distance
void main() {
  vec2 u = vQ * .5 + .5; vec4 c = texture(t0, u), s = c; float dc = uAo > .5 ? c.y : c.w, W = 1.; vec2 e = uDir * res.zw * 2.;
  for (int i = -4; i <= 4; i++) if (i != 0) { vec4 q = texture(t0, u + e * float(i)); float dq = uAo > .5 ? q.y : q.w, w = exp(-float(i * i) * .10) * exp(-abs(dq - dc) / (dc * .06 + .002) * (uAo > .5 ? 1. : .3)); s += q * w; W += w; }
  o = s / W; if (uAo > .5) o.y = c.y; else o.w = c.w;
}`;
export const composeFS = POST + `
void main() {                                                  // occlusion and shafts over the resolved picture
  vec2 u = vQ * .5 + .5; vec4 c = texture(t0, u); float d = dist(textureLod(t1, u, 0.).r); vec2 e = res.zw * 2., b = u; float A = 0., W = 0.; vec3 S = vec3(0.);
  for (int i = 0; i < 4; i++) { vec2 q = (floor(u / e - .5) + vec2(i & 1, i >> 1) + .5) * e; vec4 a = textureLod(t2, q, 0.); float w = 1. / (abs(a.y - d) / d + .02); A += a.x * w; S += textureLod(t3, q, 0.).rgb * w; W += w; }
  float ao = A / W, l = dot(c.rgb, vec3(.3, .6, .1)); ao = mix(ao, 1., smoothstep(3., 9., d)); ao = mix(ao, 1., .55 * smoothstep(.25, 1.3, l));
  o = vec4(c.rgb * ao + S / W, c.a);
}`;
export const downFS = POST + `
uniform vec2 uPx; uniform float uFirst; vec3 T(vec2 u) { vec3 c = texture(t0, u).rgb; return uFirst > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .02) : c; }
void main() { vec2 u = vQ * .5 + .5, p = uPx; o = vec4((T(u) * 4. + T(u + p * vec2(-1., -1.)) + T(u + p * vec2(1., -1.)) + T(u + p * vec2(-1., 1.)) + T(u + p * vec2(1., 1.))) / 8. * .5 + (T(u + p * vec2(-2., 0.)) + T(u + p * vec2(2., 0.)) + T(u + p * vec2(0., -2.)) + T(u + p * vec2(0., 2.))) / 8., 1.); }`;
export const upFS = POST + `
uniform vec2 uPx; uniform float uMix; void main() { vec2 u = vQ * .5 + .5, p = uPx; vec3 s = texture(t0, u).rgb * 4.;
  for (int i = 0; i < 4; i++) { vec2 q = vec2(i & 1, i >> 1) * 2. - 1.; s += texture(t0, u + p * q).rgb + texture(t0, u + p * vec2(q.x, 0.) * (i < 2 ? 1. : 0.) + p * vec2(0., q.x) * (i < 2 ? 0. : 1.)).rgb * 2.; }
  o = vec4(s / 16. * uMix, 1.); }`;
export const meterFS = POST + `
uniform vec4 uE;                                               // lowest and highest exposure, speed of adaptation, bias
void main() { float s = 0., w = 0.; for (int y = 0; y < 8; y++) for (int x = 0; x < 14; x++) { vec2 u = (vec2(x, y) + .5) / vec2(14., 8.), q = u * 2. - 1.; float k = exp(-dot(q, q) * 1.3); s += k * log2(max(dot(texture(t0, u).rgb, vec3(.27, .67, .06)), 1e-4)); w += k; }
  float ev = clamp(-(s / w) * .62 - 1.62 + uE.w, uE.x, uE.y), p = texelFetch(t1, ivec2(0), 0).r; o = vec4(uE.z >= 1. || p != p ? ev : mix(p, ev, uE.z), 0., 0., 1.); }`;
export const focusFS = POST + `
uniform vec4 uF;                                               // forced distance (0 = look), speed, nearest
void main() { float a = 0., w = 0.; for (int i = 0; i < 21; i++) { float r = sqrt(float(i) / 21.) * .13, b = float(i) * 2.39996; vec2 q = vec2(cos(b), sin(b) * res.x / res.y) * r; float d = dist(textureLod(t0, q * .5 + .5, 0.).r), k = exp(-r * r * 90.); a += k / clamp(d, uF.z, 60.); w += k; }
  float f = log(uF.x > 0. ? uF.x : w / a), p = texelFetch(t1, ivec2(0), 0).r; o = vec4(uF.y >= 1. || p != p ? f : mix(p, f, uF.y), 0., 0., 1.); }`;
export const dofFS = POST + `
uniform vec2 uStop;                                            // lens opening (m), limit in pixels
float coc(float d, float f) { return clamp(uStop.x * .021 / (f - .021) * (d - f) / d / .036 * res.x * .5, -uStop.y, uStop.y); }
void main() {                                                  // half size; disc gather, near things spread over what lies behind them
  vec2 u = vQ * .5 + .5; float f = exp(texelFetch(t2, ivec2(0), 0).r), dc = dist(textureLod(t1, u, 0.).r), cc = abs(coc(dc, f)); vec3 s = texture(t0, u).rgb; s = min(s, vec3(30.)); float W = 1., mx = cc, rad = .7, ph = ign(gl_FragCoord.xy + misc.y * 2.3) * 6.2832;
  for (int i = 0; i < 44; i++) {
    float an = ph + float(i) * 2.39996; rad = sqrt((float(i) + .6) / 44.) * uStop.y; vec2 q = u + vec2(cos(an), sin(an)) * rad * res.zw * 2.; float d = dist(textureLod(t1, q, 0.).r), c = abs(coc(d, f)); if (d > dc) c = min(c, cc * 2.);
    float m = smoothstep(rad - .75, rad + .75, c); s += mix(s / W, min(texture(t0, q).rgb, vec3(30.)), m); W += 1.; mx = max(mx, c * m);
  }
  o = vec4(s / W, mx);
}`;
export const dof2FS = POST + `
void main() { vec2 u = vQ * .5 + .5; vec4 c = texture(t0, u); float r = min(c.a * .16, 2.6); vec2 e = res.zw * 2. * r; vec4 s = c; float W = 1.;
  for (int i = 0; i < 8; i++) { float a = float(i) * .7854; vec4 q = texture(t0, u + vec2(cos(a), sin(a)) * e); float w = exp(-abs(q.a - c.a) / (c.a * .5 + .5)); s += q * w; W += w; } o = vec4(s.rgb / W, c.a); }`;
export const finalFS = POST + `
uniform sampler3D tLut; uniform vec4 uLid;                     // eyelids: how far shut, redness; hurt, vision (sniffing)
uniform vec3 uFx;                                              // colour fringe, vignette, speed blur
vec3 agx(vec3 c) { vec3 q = clamp((log2(max(c, 6.2e-5)) + 14.) / 22., 0., 1.); return texture(tLut, (q * 64. + .5) / 65.).rgb; }
vec4 pick(vec2 u) { vec4 a = textureLod(t0, u, 0.); vec4 b = texture(t2, u); float k = smoothstep(.45, 1.6, b.a); return vec4(min(mix(a.rgb, b.rgb, k), vec3(9.)), a.a); }
vec4 fringed(vec2 u, vec2 f, bool on) { vec4 c = pick(u); if (on) { c.r = pick(u + f).r; c.b = pick(u - f).b; } return c; }
void main() {
  vec2 u = vQ * .5 + .5; float z = textureLod(t1, u, 0.).r; vec3 r = ray(vQ), P = eye.xyz + r * dist(z);
  float rr = dot(vQ * vec2(1., res.y / res.x), vQ * vec2(1., res.y / res.x)); vec2 f = vQ * min(rr, 1.35) * uFx.x * res.zw * 3.; bool fr = length(f * res.xy) > .35;
  vec4 c0 = fringed(u, f, fr); vec2 v = vec2(0.);
  if (c0.a > .5) { vec2 pv = lensOf(P - peye.xyz, pcam); v = (vQ - pv) * .5 * misc.w; float l = length(v * res.xy); v *= min(1., 46. / max(l, 1e-3)); }
  vec3 c = c0.rgb; float W = 1., j = ign(gl_FragCoord.xy + misc.y * 1.7) - .5;
  if (length(v * res.xy) > .8) for (int i = 0; i < 9; i++) { float t = (float(i) + .5 + j) / 9. - .5; vec4 q = fringed(u + v * t, f, fr && (i & 1) == 0); float w = step(.5, q.a) * .999 + .001; c += q.rgb * w; W += w; }
  c /= W;
  c = mix(c, texture(t3, u).rgb, .034); c *= 1. - uFx.y * smoothstep(.25, 1.5, rr);
  if (uLid.w > 0.) { float l = dot(c, vec3(.3, .6, .1)); c = mix(c, vec3(l) * vec3(.94, 1., 1.02) * .8, uLid.w * .62 * (1. - smoothstep(1.2, 3., c.r / (c.b + .02)) * smoothstep(.25, .9, c.r))); }
  c *= exp2(texelFetch(t4, ivec2(0), 0).r + .35); c = mix(c, c * vec3(1.25, .55, .45), uLid.z);
  if (uLid.x > 0.) {                                           // two curved lids, blood-warm where light comes through their rims
    float x = vQ.x * .55, up = mix(1.35, -.10, uLid.x) - x * x * .8, dn = mix(-1.35, -.10, uLid.x) + x * x * .55, s = .16 * (1. - uLid.x * .6) + .02;
    float hair = .035 * sin(vQ.x * 71. + sin(vQ.x * 23.) * 3.) * (1. - uLid.x); float a = smoothstep(up + s, up - s, vQ.y + hair) * smoothstep(dn - s, dn + s, vQ.y); vec3 lid = vec3(.020, .0062, .0030) * (1. + 2.5 * smoothstep(-.6, 1., vQ.y)) * uLid.y; c = mix(lid, c, a);
  }
  vec3 k = agx(c); float g = hash3(vec3(gl_FragCoord.xy, mod(misc.y, 61.))) + hash3(vec3(gl_FragCoord.yx + 17., mod(misc.y, 53.))) - 1.; k += g * .012 * (1. - .55 * dot(k, vec3(.333)));
  o = vec4(k, 1.);
}`;
