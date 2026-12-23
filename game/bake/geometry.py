"""python geometry.py OUTDIR
Game-weight geometry from the film's own generators, and the list of points whose sunlight light.py has to work out.
Leaves become curved cards cut out by a signed-distance mask, so a leaf costs tens of triangles instead of 1800."""
import os, sys, types, json
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC, GEO, TEX = ROOT + '/src', ROOT + '/build/geo/', ROOT + '/build/tex/'
sys.path.insert(0, SRC)
import meshlib as ML
from geometry_util import euler_mat
import leafshape as LS
from noise import sample
from world import ground_z
from geo_consts import axis, radius, limb_axis, limb_r, land_axis
OUT = sys.argv[1]
L = np.load(OUT + '/layout.npz')
meta = json.loads(str(L['meta']))
D, P = {}, {}


# ------------------------------------------------------------------ trees: leaf placements and wood
def module(name, argv, patch=None):
    m = types.ModuleType(name)
    old, sys.argv = sys.argv, [name] + argv
    src = open(f'{SRC}/{name}.py').read()
    exec(compile(src, name, 'exec'), m.__dict__)
    sys.argv = old
    return m


GT = module('geo_trees', [OUT])
rec = {}
real_place = ML.place_leaves


def place(tpl, pos, ax, nr, size, tint, cell_shift=None):
    rec.setdefault('leaf', []).append((np.array(pos), ML.norm(np.array(ax)), np.array(nr), np.array(size), np.array(tint), np.array(cell_shift)))
    return dict(v=np.zeros((1, 3)), f=np.zeros((0, 4), int), uv=np.zeros((1, 2)), c=np.zeros(1))


GT.place_leaves = place


def wood(S, sides, stride, rmin=0.):
    T = []
    for p, r, m, vs, us, tip in S:
        k = sides(r[0], m)
        if k < 3 or r[0] < rmin:
            continue
        q = stride(r[0])
        i = np.unique(np.r_[np.arange(0, len(p), q), len(p) - 1])
        T.append(ML.tube(np.asarray(p)[i], np.asarray(r)[i], k, vs, us))
    return ML.merge(T)


for k in ('oakA', 'oakB', 'oakC', 'under', 'under2', 'br0', 'br1', 'br2'):
    rec.clear()
    _, _, S = GT.JOBS[k]()
    pos, ax, nr, size, tint, cell = rec['leaf'][0]
    g = np.random.default_rng(7)
    o = g.permutation(len(pos))                                  # shuffled: any prefix is a fair thinning of the crown
    nr = ML.norm(nr - ax * (nr * ax).sum(-1, keepdims=True))
    for q, a in dict(pos=pos, ax=ax, nr=nr, size=size, tint=tint, cell=cell).items():
        D[f't_{k}_{q}'] = np.asarray(a)[o].astype(np.float32)
    big = k[:3] == 'oak'
    if big:
        hi = wood(S, lambda r, m: 16 if m == 18 else 7 if r > .03 else 4 if m > 3 else 3, lambda r: 1 if r > .02 else 2)
        lo = wood(S, lambda r, m: 9 if m == 18 else 4 if m == 8 else 3, lambda r: 2 if r > .02 else 4, .006)
    else:
        near = k[:2] == 'br'
        hi = wood(S, lambda r, m: (12 if near else 8) if m == 18 else 6 if near else 4 if m > 3 else 3, lambda r: 1)
        lo = wood(S, lambda r, m: 5 if m == 18 else 3, lambda r: 2, .0024)
    for q, w in (('hi', hi), ('lo', lo)):
        for z in ('v', 'f', 'uv'):
            D[f't_{k}_{q}_{z}'] = w[z]
    print(k, 'leaves', len(pos), 'wood tris', 2 * len(hi['f']), 2 * len(lo['f']))

LV = []
for i in range(6):
    rec.clear()
    W, _ = GT.spray(60 + i, L=.34 + .05 * (i % 4), n2=5 + i % 3, cells=(0, 1, 2, 3), cw=(.52, .18, .22, .08) if i < 4 else (.15, .1, .4, .35))
    a = [np.concatenate([np.atleast_1d(r[j]) if r[j].ndim < 2 else r[j] for r in rec['leaf']]) for j in range(6)]
    a[2] = ML.norm(a[2] - a[1] * (a[2] * a[1]).sum(-1, keepdims=True))
    for q, z in zip(('pos', 'ax', 'nr', 'size', 'tint', 'cell'), a):
        D[f't_sp{i}_{q}'] = z.astype(np.float32)
    for z in ('v', 'f', 'uv'):
        D[f't_sp{i}_hi_{z}'] = W[z]

# ------------------------------------------------------------------ parameters of the curled leaves on the ground (geo_floor.litter, same random stream)
g = np.random.default_rng(5)
LP = []
for cell, n in ((2, 2), (3, 3), (4, 6), (5, 7), (6, 5), (7, 4)):
    for k in range(n):
        dry = cell >= 4
        v = int(g.integers(0, 8))
        fold, curl = g.uniform(.05, .35), g.uniform(-1.3, 1.5) if dry else g.uniform(-.4, .7)
        roll, twist = g.uniform(-.9, 1.25) if dry else g.uniform(-.2, .5), g.uniform(-1.1, 1.1) if dry else g.uniform(-.4, .4)
        wave, seed, tint = g.uniform(.02, .06) if dry else .02, int(g.integers(1e6)), g.random()
        r = np.random.default_rng(seed)
        LP.append([cell, fold, curl, roll, twist, wave, r.uniform(0, 6), r.uniform(0, 6), tint])
D['litter_params'] = np.array(LP)

# half height of the card that contains every variant's outline
t = np.linspace(0, 1, 600)
xs = np.linspace(-.02, 1.035, 33)
H = np.zeros(33)
for v in range(8):
    for sd in (1, -1):
        for a in np.linspace(.2, 1, 9):
            x, y = LS.planform(t, np.full_like(t, sd * a), v)
            i = np.clip(np.rint((x + .02) / 1.055 * 32).astype(int), 0, 32)
            np.maximum.at(H, i, np.abs(y))
H = np.maximum(np.maximum(np.roll(H, 1), np.roll(H, -1)), H)
D['leaf_hull'] = np.clip(H + .012, .03, LS.YR - .004)

# ------------------------------------------------------------------ small herbs
F = dict(np.load(GEO + 'moss.npz'))
for name, ns, nl, wide, long in (('moss0', 60, 10, 1.55, 1.25), ('moss1', 20, 6, 3.0, 1.75), ('moss2', 9, 2, 7.5, 3.4)):
    V, U_, C = [], [], []
    for q in range(5):
        v = F[f'M{q}_v'].reshape(95, 20, 4, 3)
        uv, c = F[f'M{q}_uv'].reshape(95, 20, 4, 2), F[f'M{q}_c'].reshape(95, 20, 4)
        si = np.unique(np.linspace(0, 94, ns).round().astype(int))[:ns]
        li = np.linspace(2 if nl > 2 else 7, 19, nl).round().astype(int)
        w = v[si][:, li].copy()
        base, tip = w[:, :, 0:1], w[:, :, 2:3]
        mid = .5 * (w[:, :, 1:2] + w[:, :, 3:4])
        w[:, :, 1:2] = mid + (w[:, :, 1:2] - mid) * wide
        w[:, :, 3:4] = mid + (w[:, :, 3:4] - mid) * wide
        w[:, :, 2:3] = base + (tip - base) * long
        if nl == 2:                                              # far tufts: upright blades from the ground
            w[:, :, 0:1, 2] = 0
        V.append(w.reshape(-1, 3)); U_.append(uv[si][:, li].reshape(-1, 2)); C.append(c[si][:, li].reshape(-1))
    D[name + '_v'], D[name + '_uv'], D[name + '_c'] = np.array(V), np.array(U_), np.array(C)

norm, frames, tube = ML.norm, ML.frames, ML.tube
FR = {k: [] for k in ('fern0', 'fern1', 'fern2')}
for q in range(4):                                               # geo_floor.fern with the same random stream, pinnae also as strips
    g = np.random.default_rng(70 + q)
    n = 40
    f = np.linspace(0, 1, n)
    th = np.radians(8 + (92 + 14 * q) * f ** 1.25)
    d = np.stack([np.sin(th), .10 * np.sin(3 * f + q) * f, np.cos(th)], -1)
    Pf = np.cumsum(d, 0) / n
    T, _, _ = frames(Pf, (0, 1, 0))
    lod = {k: [] for k in FR}
    for k, st, m in (('fern0', 2, 5), ('fern1', 5, 3), ('fern2', 10, 3)):
        i = np.unique(np.r_[np.arange(0, n, st), n - 1])
        tb = tube(Pf[i], np.linspace(.0052, .0008, n)[i], m, 4)
        w = np.r_[tb['v'][tb['f']]]
        lod[k].append((w, np.full(len(w), 2.)))
    for fi in np.linspace(.17, .985, 30):
        j = fi * (n - 1); j0 = int(j)
        c = Pf[j0] + (Pf[min(j0 + 1, n - 1)] - Pf[j0]) * (j - j0); tt = T[j0]
        u = (fi - .17) / .83
        Lp = .235 * (np.sin(np.pi * (.17 + .83 * u) ** .80)) ** .8 * (1 - u * .18) + .004
        nup = norm(np.cross(tt, [0, 1, 0])); nup = nup if nup[2] >= 0 or tt[2] < 0 else -nup
        for sd in (1, -1):
            ax = norm(np.array([0, sd, 0.]) + tt * (.22 + .5 * u) + g.normal(0, .05, 3))
            m = max(4, int(17 * Lp / .235)); drp = -.22 * Lp; tint = g.random(); lat = norm(np.cross(ax, nup))

            def strip(q2):
                return c + ax * (q2 * Lp)[:, None] + nup * (drp * q2 ** 2)[:, None], Lp * .185 * (1 - q2 ** 2.2 * .85) + .0012
            q2 = np.linspace(.05, 1, m); C0, wl = strip(q2); hw = Lp / m * .47
            for s2 in (1, -1):
                dv = norm(lat * s2 + ax * .32)
                tip, mid = C0 + dv * wl[:, None] - nup * (.18 * wl)[:, None], C0 + dv * (.62 * wl)[:, None]
                lod['fern0'].append((np.stack([C0 - ax * hw * .9, mid - ax * hw * 1.02, tip + ax * hw * .1, C0 + ax * hw * .95 + dv * (.35 * wl)[:, None]], 1), np.full(m, tint)))
            for k, qq in (('fern1', np.array([0, .35, .7, 1.])), ('fern2', np.array([0, 1.]))):
                C1, w1 = strip(qq); w1 = w1 * .80
                if k == 'fern2':
                    w1 = np.array([.8, .30]) * w1[0]
                a, b = C1 + lat * w1[:, None] - nup * (.12 * w1)[:, None], C1 - lat * w1[:, None] - nup * (.12 * w1)[:, None]
                lod[k].append((np.stack([a[:-1], a[1:], b[1:], b[:-1]], 1), np.full(len(qq) - 1, tint)))
    for k in FR:
        FR[k].append((np.concatenate([a for a, _ in lod[k]]), np.concatenate([b for _, b in lod[k]])))
for k, R in FR.items():
    m = max(len(a) for a, _ in R)
    D[k + '_v'] = np.array([np.concatenate([a, np.zeros((m - len(a), 4, 3))]).reshape(-1, 3) for a, _ in R])
    D[k + '_c'] = np.array([np.repeat(np.concatenate([b, np.zeros(m - len(b))]), 4) for _, b in R])


def quads(parts, name, uvkeep=True):
    """Several variants as equally long lists of loose quads (short ones padded with nothing)."""
    m = max(len(p['f']) for p in parts)
    V, U_, C = [], [], []
    for p in parts:
        f = np.concatenate([p['f'], np.zeros((m - len(p['f']), 4), int)])
        V.append(p['v'][f].reshape(-1, 3)); U_.append(p['uv'][f].reshape(-1, 2)); C.append(p['c'][f].reshape(-1))
        V[-1][len(p['f']) * 4:] = 0
    D[name + '_v'], D[name + '_uv'], D[name + '_c'] = np.array(V), np.array(U_), np.array(C)


def grid_pick(v, n, m, ri, ci, wrap):
    """Sub-grid of an n x m vertex grid with its quads."""
    a = v.reshape(n, m, -1)[np.ix_(ri, ci)]
    return a.reshape(len(ri) * len(ci), -1), ML.grid_faces(len(ri), len(ci), wrap)


SO = dict(np.load(GEO + 'sorrel.npz'))
for name, ri, ci, st in (('sorrel0', [0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6], [0, 2, 4, 6, 8]), ('sorrel1', [0, 3, 5, 7], [0, 3, 6], [0, 8])):
    parts = []
    for q in range(5):
        p = {k: SO[f'S{q}_{k}'] for k in 'v uv c'.split()}
        A = np.column_stack([p['v'], p['uv'], p['c']])
        ms = []
        a, f = grid_pick(A[:45], 9, 5, st, [0, 1, 3] if len(st) > 2 else [0, 2, 3], True)
        ms.append((a, f))
        for k in range(3):
            ms.append(grid_pick(A[45 + 56 * k:45 + 56 * (k + 1)], 8, 7, ri, ci, False))
        parts.append(ML.merge([dict(v=a[:, :3], f=f, uv=a[:, 3:5], c=a[:, 5]) for a, f in ms]))
    quads(parts, name)

TW = dict(np.load(GEO + 'twigs.npz'))


def tubes_of(v, f):
    """Splits a merge of tubes back into (first vertex, rings, sides)."""
    out, i = [], 0
    while i < len(f):
        o = f[i, 0]; m = f[i, 3] - f[i, 0]; j = i
        while j < len(f) and f[j, 0] < o + (j - i) + m and f[j, 0] == o + (j - i) and f[j, 3] - f[j, 0] == m:
            j += 1
        out.append((o, (j - i) // m + 1, m)); i = j
    return out


parts = []
for q in range(8):
    v, f, uv, c = (TW[f'W{q}_{k}'] for k in ('v', 'f', 'uv', 'c'))
    A = np.column_stack([v, uv, c]); ms = []
    for o, n, m in tubes_of(v, f):
        ri = np.unique(np.r_[np.arange(0, n, 4), n - 1])
        a, ff = grid_pick(A[o:o + n * m], n, m, ri, np.unique(np.linspace(0, m, 6)[:-1].astype(int)) if m > 6 else [0, 2, 4], True)
        ms.append(dict(v=a[:, :3], f=ff, uv=a[:, 3:5], c=a[:, 5]))
    parts.append(ML.merge(ms))
quads(parts, 'stick')
quads([{k: TW[f'G{q}_{k}'] for k in ('v', 'f', 'uv', 'c')} for q in range(3)], 'grass')

# ------------------------------------------------------------------ mushrooms, acorn
SR = dict(np.load(GEO + 'shroom.npz'))


def lathe_lod(key, n, m, rs, cs, src=SR):
    A = np.column_stack([src[key + '_v'], src[key + '_uv'], src[key + '_c']])
    ri = np.unique(np.linspace(0, n - 1, rs).round().astype(int)); ci = np.arange(0, m, m // cs)
    a, f = grid_pick(A, n, m, ri, ci, True)
    return dict(v=a[:, :3], f=f, uv=a[:, 3:5], c=a[:, 5])


whole = lambda key: {k: SR[f'{key}_{k}'] for k in ('v', 'f', 'uv', 'c')}
MUSH = {f'my{q}': [(lathe_lod(f'mycap{q}', 46, 72, 18, 24), 0), (whole(f'mygill{q}'), 1), (whole(f'mystem{q}'), 2)] for q in range(4)}
MUSH['bo'] = [(lathe_lod('bcap', 80, 128, 26, 32), 3), (lathe_lod('bstem', 40, 64, 12, 16), 4)]
MUSH['am'] = [(lathe_lod('acap', 60, 128, 22, 32), 5), (whole('agill'), 6), (lathe_lod('astem', 40, 48, 26, 16), 7), (whole('awart'), 8)]
for k, ps in MUSH.items():
    m = ML.merge([p for p, _ in ps])
    D[f'x_{k}_v'], D[f'x_{k}_f'], D[f'x_{k}_c'] = m['v'], m['f'], m['c']
    D[f'x_{k}_mat'] = np.concatenate([np.full(len(p['v']), q) for p, q in ps])
    D[f'x_{k}_u'] = m['uv'][:, 0]
AC = dict(np.load(GEO + 'acorn.npz'))
ps = [lathe_lod('nut', 120, 128, 40, 64, AC), lathe_lod('cup', 230, 360, 116, 120, AC), {k: AC['stalk_' + k] for k in ('v', 'f', 'uv', 'c')}]
m = ML.merge(ps)
D['acorn_v'], D['acorn_f'], D['acorn_c'], D['acorn_uv'] = m['v'], m['f'], m['c'], m['uv']
D['acorn_mat'] = np.concatenate([np.full(len(p['v']), q) for p, q in zip(ps, (0, 1, 1))])

# ------------------------------------------------------------------ surfaces to run on
BH = np.load(TEX + 'bark_h.npy'); BHm = float(BH.mean())
GH = module('geo_hero', [TEX, OUT])
bark = GH.bark
nth, zz = 336, np.arange(-.12, 7.62, .006)
th = np.linspace(0, 2 * np.pi, nth, endpoint=False)
Z, T = np.meshgrid(zz, th, indexing='ij')
r = GH.trunk_r(T, Z)
dy, dz = np.sin(T) * .27, Z - .06 * 0 - GH.HOLE['z']
q = np.sqrt((dy / GH.HOLE['ry']) ** 2 + (dz / GH.HOLE['rz']) ** 2); q = np.where(np.cos(T) > 0, q, 9)
mk = 1 - GH.sstep(1.15, 1.9, q)
r = r * (1 - mk) + (GH.trunk_r(T, Z, False) + .004) * mk
wrap = GH.wrap
moss = np.clip(.9 * np.exp(-np.clip(Z, 0, None) / .55) + .30 * GH.lump(3, .35, wrap(T, 3.74) * .3, Z) + .16 * GH.lump(4, .08, wrap(T, 3.74) * .3, Z) + .32 * np.cos(T - 2.5) - .28, 0, 1)
D['trunk_r'], D['trunk_moss'], D['trunk_q'], D['trunk_z'] = r, moss, q, zz

# the neighbour oak's stem, given the same relief as the film's hero trunk
Moak = next(np.array(m) for (n, _), m in zip(meta['objects'], L['obj_M']) if n.startswith('tr_oakB_10.2') and n.endswith('_w'))
rec.clear()
_, _, S = GT.JOBS['oakB']()
sp, sr = np.asarray(S[0][0]), np.asarray(S[0][1])
from scipy.interpolate import PchipInterpolator
wp = sp @ Moak[:3, :3].T + Moak[:3, 3]
zn = np.arange(-.15, 7.6, .006)
cx, cy = PchipInterpolator(wp[:, 2], wp[:, 0])(zn), PchipInterpolator(wp[:, 2], wp[:, 1])(zn)
rn = PchipInterpolator(wp[:, 2], sr)(zn)
Z, T = np.meshgrid(zn, th, indexing='ij')
fl = np.exp(-np.clip(Z - .02, 0, None) / .16) * .26 + np.exp(-np.clip(Z, 0, None) / .5) * .05
bb = np.zeros_like(Z)
for a, amp, w in ((.2, .9, .2), (1.35, 1., .17), (2.5, .8, .2), (3.45, 1., .17), (4.5, .8, .19), (5.5, 1., .18)):
    dd = (T - a + np.pi) % (2 * np.pi) - np.pi; bb += amp * np.exp(-(dd / (w * 1.25)) ** 2)
rr = rn[:, None] + fl * (.18 + .9 * bb) + .012 * GH.lump(21, .5, wrap(T, 0.) * .3, Z) + bark(T / (2 * np.pi) * 2 + .37, Z / 1.75 + .21) * .66
mo = np.clip(.9 * np.exp(-np.clip(Z, 0, None) / .55) + .30 * GH.lump(23, .35, wrap(T, 0.) * .3, Z) + .16 * GH.lump(24, .08, wrap(T, 0.) * .3, Z) + .32 * np.cos(T - 2.5) - .28, 0, 1)
D['nb_r'], D['nb_moss'], D['nb_z'], D['nb_c'] = rr, mo, zn, np.stack([cx, cy], 1)


def limb_lod(file, n, m, si, ai):
    d = dict(np.load(GEO + file + '.npz'))
    A = np.column_stack([d['m_v'], d['m_uv'], d['m_c']]).reshape(n, m, 6)[np.ix_(si, ai)]
    return A


s_l = np.arange(.16, 4.75, .0017); s_n = np.arange(0, 3.4, .0024)
n1, n2 = len(s_l), len(s_n)
D['limb'] = limb_lod('limb', n1, 330, np.unique(np.r_[np.arange(0, n1, 2), n1 - 1]), np.arange(0, 330, 3))
D['land'] = limb_lod('land', n2, 180, np.unique(np.r_[np.arange(0, n2, 2), n2 - 1]), np.arange(0, 180, 2))
D['limb_s'], D['land_s'] = s_l[np.unique(np.r_[np.arange(0, n1, 2), n1 - 1])], s_n[np.unique(np.r_[np.arange(0, n2, 2), n2 - 1])]
C = dict(np.load(GEO + 'cavity.npz'))
print('cavity', C['m_v'].shape, C['m_f'][0], C['m_f'][-1])

# ------------------------------------------------------------------ points that need to know whether the sun reaches them
x0, x1, y0, y1, st = L['play']
_H = np.load(TEX + 'humus_h.npy').astype(float); _H = (_H - _H.mean()) * 1.4


def gz(x, y): return ground_z(x, y) + sample(_H, (y % 1) * _H.shape[0], (x % 1) * _H.shape[1])


X, Y = np.meshgrid(np.arange(x0, x1, .01) + .005, np.arange(y0, y1, .01) + .005, indexing='ij')
P['ground'] = np.stack([X, Y, ground_z(X, Y) + .022], -1)
gx, gy = np.arange(x0, x1 + 1e-6, st), np.arange(y0, y1 + 1e-6, st)
GX, GY = np.meshgrid(gx, gy, indexing='ij')
D['ground_z'] = gz(GX, GY)


def cyl(ce, R, z, k, off=.008):
    """Points just off a trunk: k angles, given heights."""
    a = (np.arange(k) + .5) * 2 * np.pi / k
    Zc, A = np.meshgrid(z, a, indexing='ij')
    return np.stack([ce[:, 0:1] + (R + off) * np.cos(A), ce[:, 1:2] + (R + off) * np.sin(A), Zc], -1)


zt = np.arange(0, 7.6, .0125) + .00625
ri = lambda R, zs, z, k: np.stack([np.interp(z, zs, R[:, int((j + .5) / k * R.shape[1])]) for j in range(k)], 1)
P['trunk'] = cyl(axis(zt), ri(D['trunk_r'], zz, zt, 192), zt, 192)
P['nb'] = cyl(np.stack([np.interp(zt, zn, cx), np.interp(zt, zn, cy)], 1), ri(rr, zn, zt, 192), zt, 192)
for k in ('limb', 'land'):
    A = D[k][..., :3]
    a = A[::3, ::2] if k == 'limb' else A[::2, ::2]
    ce = A.mean(1)[::3 if k == 'limb' else 2][:, None]
    n = a - ce
    P[k] = a + n / np.linalg.norm(n, axis=-1, keepdims=True) * .006
MO = [(n, d, np.array(m)) for (n, d), m in zip(meta['objects'], L['obj_M'])]
trees = [(n, d, m) for n, d, m in MO if n.startswith('tr_') and n.endswith('_l')]
near = [(n, d, m) for n, d, m in trees if np.hypot(m[0, 3] - 4, m[1, 3] - .5) < 46]
crown = next(m for n, _, m in MO if n == 'crown_l')
inst = [dict(kind=n.split('_')[1].rstrip('+'), M=m) for n, _, m in near] + [dict(kind='oakB', M=crown, crown=1)]
for n, d, m in MO:
    if n[:2] == 'br' and n.endswith('_l'):
        inst.append(dict(kind=d.split('_')[0], M=m, wood=1))
    if n[:2] in ('sp', 'la') and n.endswith('_l') and n[2].isdigit():
        inst.append(dict(kind='sp' + d.split('_')[1][1:], M=m, wood=1, land=int(n[:2] == 'la')))
D['tree_kind'] = np.array([i['kind'] for i in inst]); D['tree_M'] = np.array([i['M'] for i in inst])
D['tree_flag'] = np.array([[i.get('crown', 0), i.get('wood', 0), i.get('land', 0)] for i in inst])
lp = []
for i in inst:
    k = i['kind']
    c = D[f't_{k}_pos'] + D[f't_{k}_ax'] * D[f't_{k}_size'][:, None] * .5
    lp.append(c @ i['M'][:3, :3].T + i['M'][:3, 3])
P['leaves'] = np.concatenate(lp)
D['tree_n'] = np.array([len(a) for a in lp])
tw = []
for i in inst:                                                   # eight sides of the stem at 32 heights
    k = i['kind']
    v = D[f't_{k}_hi_v'][:4000]
    top = 9. if k[:3] == 'oak' else float(v[:, 2].max())
    z = (np.arange(32) + .5) / 32 * top
    a = (np.arange(8) + .5) * np.pi / 4
    Zc, A = np.meshgrid(z, a, indexing='ij')
    R = {'oakA': .3, 'oakB': .34, 'oakC': .24}.get(k, .07)
    c = np.stack([R * np.cos(A), R * np.sin(A), Zc], -1).reshape(-1, 3)
    tw.append(c @ i['M'][:3, :3].T + i['M'][:3, 3])
P['stems'] = np.array(tw)
for k in ('moss_limb', 'moss_land', 'moss_trunk'):
    e = euler_mat(L[f's_{k}_eul'])
    P[k] = L[f's_{k}_pos'] + e[:, :, 2] * .012
np.savez(OUT + '/geo.npz', **D)
np.savez(OUT + '/points.npz', **{k: v.astype(np.float32) for k, v in P.items()})
print('trees kept', len(near), 'of', len(trees), 'leaf points', len(P['leaves']), {k: v.shape for k, v in P.items()})
print('hull', np.round(D['leaf_hull'], 3))
